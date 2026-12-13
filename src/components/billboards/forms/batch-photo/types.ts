export interface PhotoItem {
  id: string;
  file: File;
  previewUrl: string;
  fileName: string;
  fileSizeMB: string;
  lat: number | null;
  lng: number | null;
  hasGps: boolean;
  district: string;
  nearestLandmark: string;
  nearbyLandmarks?: string[];
  size: string;
  municipality: string;
  city: string;
  billboardType: string;
  facesCount: string;
  level: string;
  status: string;
  isGeocoding?: boolean;
  /** reverse geocoding already filled district/landmark for the current coords */
  geocodedKey?: string;
  capturedAt?: string | null;
  deviceModel?: string | null;
  direction?: number | null;
  gpsSource?: 'exif' | 'xmp' | 'manual' | 'device' | null;
  /** why the photo has no coordinates (Arabic) */
  gpsNote?: string | null;
  municipalityTouched?: boolean;
  cityTouched?: boolean;
}

export const coordKey = (lat: number, lng: number) => `${lat.toFixed(6)},${lng.toFixed(6)}`;

export const GPS_SOURCE_LABEL: Record<NonNullable<PhotoItem['gpsSource']>, string> = {
  exif: 'من بيانات الصورة',
  xmp: 'من بيانات الصورة (XMP)',
  manual: 'محدد يدوياً على الخريطة',
  device: 'من موقع الجهاز',
};
