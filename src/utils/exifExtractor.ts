import ExifReader from 'exifreader';

export interface ExifData {
  lat: number | null;
  lng: number | null;
  capturedAt: string | null;
  deviceMake: string | null;
  deviceModel: string | null;
  directionDegrees: number | null;
  focalLength: number | null;
  zoomRatio: number | null;
  orbitRadiusMeters: number;
  /** true when the file carries any EXIF/XMP block at all */
  hasMetadata: boolean;
  /** where the coordinates were read from */
  gpsSource: 'exif' | 'xmp' | null;
}

const IMAGE_EXT = /\.(jpe?g|heic|heif|png|webp|tiff?|avif|dng)$/i;

/** Accept images even when the browser reports an empty MIME type (common for HEIC on Windows). */
export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || IMAGE_EXT.test(file.name);
}

const round6 = (n: number) => Number(n.toFixed(6));

function validCoords(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) && Number.isFinite(lng) &&
    Math.abs(lat) <= 90 && Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

/** Rational value from ExifReader: number | [num, den] */
function rational(v: any): number {
  if (Array.isArray(v)) return v[1] ? v[0] / v[1] : Number(v[0]);
  return Number(v);
}

/** Read degrees from a raw EXIF GPS tag (array of 3 rationals) + ref tag. */
function rawGpsToDecimal(tag: any, refTag: any, negativeRef: string): number | null {
  if (!tag) return null;
  let value: number | null = null;
  if (Array.isArray(tag.value) && tag.value.length >= 1 && Array.isArray(tag.value[0])) {
    const [d, m = [0, 1], s = [0, 1]] = tag.value;
    value = rational(d) + rational(m) / 60 + rational(s) / 3600;
  } else if (tag.description !== undefined) {
    value = parseFloat(String(tag.description));
  }
  if (value === null || !Number.isFinite(value)) return null;
  const ref = String(refTag?.value?.[0] ?? refTag?.description ?? '').trim().toUpperCase();
  if (ref.startsWith(negativeRef)) value = -Math.abs(value);
  return value;
}

/** XMP form: "32,53.2214N" or "32.887N" or plain decimal. */
function xmpCoordToDecimal(raw: any): number | null {
  const s = String(raw?.value ?? raw?.description ?? '').trim();
  if (!s) return null;
  const m = s.match(/^(-?\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?))?(?:,(\d+(?:\.\d+)?))?\s*([NSEW])?$/i);
  if (!m) return null;
  let v = parseFloat(m[1]) + (m[2] ? parseFloat(m[2]) / 60 : 0) + (m[3] ? parseFloat(m[3]) / 3600 : 0);
  const ref = (m[4] || '').toUpperCase();
  if (ref === 'S' || ref === 'W') v = -Math.abs(v);
  return v;
}

/** EXIF "2024:01:15 14:30:00" (+ optional offset "+02:00") → ISO string, or null. */
function parseExifDate(dateStr?: string, offset?: string): string | null {
  if (!dateStr) return null;
  const m = String(dateStr).match(/^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  if (y === '0000') return null;
  let date: Date;
  if (offset && /^[+-]\d{2}:\d{2}$/.test(offset.trim())) {
    date = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}${offset.trim()}`);
  } else {
    date = new Date(+y, +mo - 1, +d, +h, +mi, +s);
  }
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Estimate orbit radius in meters based on focal length and zoom
 * Base: 26mm wide ≈ 10m, 150mm tele ≈ 60m
 */
function estimateOrbitRadius(focalLength: number | null, zoomRatio: number | null): number {
  if (focalLength && focalLength > 0) return Math.round((focalLength / 26) * 10);
  if (zoomRatio && zoomRatio > 1) return Math.round(zoomRatio * 20);
  return 50;
}

function emptyResult(): ExifData {
  return {
    lat: null, lng: null, capturedAt: null, deviceMake: null, deviceModel: null,
    directionDegrees: null, focalLength: null, zoomRatio: null, orbitRadiusMeters: 50,
    hasMetadata: false, gpsSource: null,
  };
}

function parseTags(tags: any): ExifData {
  const result = emptyResult();
  const exif = tags.exif || {};
  const xmp = tags.xmp || {};
  const meaningful = Object.keys(exif).filter(k => k !== 'ExifVersion' && k !== 'Exif IFD Pointer');
  result.hasMetadata = meaningful.length > 0;

  // 1) GPS — computed group, then raw EXIF tags, then XMP
  let lat: number | null = null;
  let lng: number | null = null;
  if (typeof tags.gps?.Latitude === 'number' && typeof tags.gps?.Longitude === 'number') {
    lat = tags.gps.Latitude; lng = tags.gps.Longitude;
  }
  if (lat === null || lng === null || !validCoords(lat, lng)) {
    lat = rawGpsToDecimal(exif.GPSLatitude, exif.GPSLatitudeRef, 'S');
    lng = rawGpsToDecimal(exif.GPSLongitude, exif.GPSLongitudeRef, 'W');
  }
  if (lat !== null && lng !== null && validCoords(lat, lng)) {
    result.lat = round6(lat); result.lng = round6(lng); result.gpsSource = 'exif';
  } else {
    const xLat = xmpCoordToDecimal(xmp.GPSLatitude);
    const xLng = xmpCoordToDecimal(xmp.GPSLongitude);
    if (xLat !== null && xLng !== null && validCoords(xLat, xLng)) {
      result.lat = round6(xLat); result.lng = round6(xLng); result.gpsSource = 'xmp';
      result.hasMetadata = true;
    }
  }

  // 2) Capture time
  result.capturedAt =
    parseExifDate(exif.DateTimeOriginal?.description, exif.OffsetTimeOriginal?.description) ||
    parseExifDate(exif.DateTimeDigitized?.description, exif.OffsetTimeDigitized?.description) ||
    parseExifDate(exif.DateTime?.description, exif.OffsetTime?.description) ||
    parseExifDate(xmp.DateCreated?.description);

  // 3) Device
  const make = exif.Make?.description?.trim();
  const model = exif.Model?.description?.trim();
  if (make) result.deviceMake = make;
  if (model) result.deviceModel = model;

  // 4) Compass direction
  const dirTag = exif.GPSImgDirection ?? exif.GPSDestBearing;
  if (dirTag) {
    const d = Array.isArray(dirTag.value) ? rational(dirTag.value) : parseFloat(dirTag.description);
    if (Number.isFinite(d)) result.directionDegrees = Math.round(((d % 360) + 360) % 360);
  }

  // 5) Lens
  const f35 = parseFloat(exif.FocalLengthIn35mmFilm?.description);
  const f = parseFloat(exif.FocalLength?.description);
  if (Number.isFinite(f35) && f35 > 0) result.focalLength = f35;
  else if (Number.isFinite(f) && f > 0) result.focalLength = f;
  const zr = parseFloat(exif.DigitalZoomRatio?.description);
  if (Number.isFinite(zr) && zr > 0) result.zoomRatio = zr;

  result.orbitRadiusMeters = estimateOrbitRadius(result.focalLength, result.zoomRatio);
  return result;
}

const HEAD_BYTES = 512 * 1024;

/**
 * Extract EXIF data from an image file.
 * Reads only the file head first (fast for large photos) and falls back to the
 * whole file when the head has no GPS (HEIC and some Samsung files keep EXIF further in).
 * Must be called on the ORIGINAL file — canvas compression strips all metadata.
 */
export async function extractExifData(file: File): Promise<ExifData> {
  const load = async (blob: Blob) =>
    parseTags(ExifReader.load(await blob.arrayBuffer(), { expanded: true, includeUnknown: false } as any));

  try {
    if (file.size > HEAD_BYTES) {
      try {
        const head = await load(file.slice(0, HEAD_BYTES));
        if (head.lat !== null) return head;
      } catch { /* truncated parse failed — read the whole file */ }
    }
    return await load(file);
  } catch (err) {
    console.warn('Failed to extract EXIF data:', file.name, err);
    return emptyResult();
  }
}

/** Arabic explanation for a photo without coordinates. */
export function describeMissingGps(exif: ExifData): string {
  return exif.hasMetadata
    ? 'الصورة تحتوي بيانات الكاميرا لكن بدون موقع GPS (خدمة الموقع في الكاميرا كانت مغلقة).'
    : 'بيانات الصورة محذوفة بالكامل (غالباً أُرسلت عبر واتساب/تلغرام أو بخيار «إزالة الموقع»). ارفع الصورة الأصلية من المعرض أو حدّد الموقع يدوياً.';
}
