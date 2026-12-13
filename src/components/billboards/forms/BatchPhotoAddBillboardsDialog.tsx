import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import {
  Camera,
  Crosshair,
  ImagePlus,
  Loader2,
  MapPin,
  MapPinOff,
  Save,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import imageCompression from 'browser-image-compression';
import { extractExifData, isImageFile, describeMissingGps } from '@/utils/exifExtractor';
import { reverseGeocode, saveLandmarkToMemory } from '@/utils/geocoding';
import { cn } from '@/lib/utils';
import { type PhotoItem, coordKey, GPS_SOURCE_LABEL } from './batch-photo/types';
import { LocationMap } from './batch-photo/LocationMap';
import { PhotoRail } from './batch-photo/PhotoRail';
import { PhotoViewer } from './batch-photo/PhotoViewer';
import { BillboardDetailsForm } from './batch-photo/BillboardDetailsForm';

export type { PhotoItem } from './batch-photo/types';

interface BatchPhotoAddBillboardsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => Promise<void>;
  municipalities?: any[];
  sizes?: any[];
  citiesList?: string[];
  billboardTypes?: string[];
  levels?: string[];
}

const EXIF_CONCURRENCY = 6;
const isSocietSize = (v: string) => v.includes('سوسيت') || v.toLowerCase().includes('societ');
const asLandmark = (p: string) => (p.startsWith('بالقرب') ? p : `بالقرب من ${p}`);

export const BatchPhotoAddBillboardsDialog: React.FC<BatchPhotoAddBillboardsDialogProps> = ({
  open,
  onOpenChange,
  onSuccess,
  municipalities = [],
  sizes = [],
  citiesList = [],
  billboardTypes = [],
  levels = [],
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Settings lists (props first, database as fallback) ──
  const [dbTypes, setDbTypes] = useState<string[]>([]);
  const [dbSizes, setDbSizes] = useState<string[]>([]);
  const [dbMunis, setDbMunis] = useState<string[]>([]);
  const [dbLevels, setDbLevels] = useState<string[]>([]);
  const [dbCities, setDbCities] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    const names = (r: { data: any[] | null }, key = 'name') =>
      (r.data || []).map(x => x[key]).filter(Boolean) as string[];
    const jobs: PromiseLike<unknown>[] = [];
    if (!billboardTypes.length) jobs.push(supabase.from('billboard_types').select('name').order('name').then(r => setDbTypes(names(r))));
    if (!sizes.length) jobs.push(supabase.from('sizes').select('name').order('name').then(r => setDbSizes(names(r))));
    if (!municipalities.length) jobs.push(supabase.from('municipalities').select('name').order('name').then(r => setDbMunis(names(r))));
    if (!levels.length) jobs.push(supabase.from('levels').select('name').order('name').then(r => setDbLevels(names(r))));
    if (!citiesList.length) {
      jobs.push(
        supabase.from('billboards').select('City').not('City', 'is', null).limit(1000)
          .then(r => setDbCities([...new Set(names(r, 'City'))]))
      );
    }
    Promise.all(jobs).catch(err => console.error('Error fetching settings for photo dialog:', err));
  }, [open, billboardTypes, sizes, municipalities, levels, citiesList]);

  const options = useMemo(() => {
    const uniq = (a: (string | undefined)[]) => Array.from(new Set(a.filter(Boolean))) as string[];
    return {
      types: uniq([...billboardTypes, ...dbTypes]),
      sizes: uniq([...sizes.map(s => (typeof s === 'string' ? s : s?.name)), ...dbSizes]),
      municipalities: uniq([...municipalities.map(m => (typeof m === 'string' ? m : m?.name)), ...dbMunis]),
      levels: uniq([...levels, ...dbLevels]),
      cities: uniq([...citiesList, ...dbCities]),
    };
  }, [billboardTypes, dbTypes, sizes, dbSizes, municipalities, dbMunis, levels, dbLevels, citiesList, dbCities]);

  // ── Photos ──
  const [photoItems, setPhotoItems] = useState<PhotoItem[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const selectedItem = photoItems.find(i => i.id === selectedItemId) || photoItems[0];

  const [extracting, setExtracting] = useState({ done: 0, total: 0 });
  const [importing, setImporting] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [locatingDevice, setLocatingDevice] = useState(false);

  const withGpsCount = photoItems.filter(i => i.hasGps).length;
  const noGpsCount = photoItems.length - withGpsCount;
  const isExtracting = extracting.total > 0;

  const patchItem = (id: string, patch: Partial<PhotoItem> | ((p: PhotoItem) => Partial<PhotoItem>)) =>
    setPhotoItems(prev => prev.map(p => (p.id === id ? { ...p, ...(typeof patch === 'function' ? patch(p) : patch) } : p)));

  const detectMunicipalityAndCity = (geo: any) => {
    let muni = '';
    let city = '';
    if (geo) {
      const blob = `${geo.suburb} ${geo.location_text} ${geo.city} ${geo.display_name}`.toLowerCase();
      muni = options.municipalities.find(m => blob.includes(m.toLowerCase())) || '';
      city = options.cities.find(c => blob.includes(c.toLowerCase())) || '';
      if (!city && geo.city) city = options.cities.find(c => String(geo.city).toLowerCase().includes(c.toLowerCase())) || '';
    }
    return {
      municipality: muni || options.municipalities[0] || 'طرابلس المركز',
      city: city || options.cities[0] || 'طرابلس',
    };
  };

  /**
   * Reverse-geocode one item. force=true replaces place fields (pin moved / auto-fill button);
   * force=false only fills empty fields so manual edits survive.
   */
  const geocodeItem = async (id: string, lat: number, lng: number, force: boolean) => {
    const key = coordKey(lat, lng);
    patchItem(id, { isGeocoding: true });
    try {
      const geo = await reverseGeocode(lat, lng);
      setPhotoItems(prev =>
        prev.map(p => {
          if (p.id !== id) return p;
          if (p.lat == null || p.lng == null || coordKey(p.lat, p.lng) !== key) return { ...p, isGeocoding: false };
          if (!geo) return { ...p, isGeocoding: false, geocodedKey: key };
          const detected = detectMunicipalityAndCity(geo);
          const placeholder = !p.district || p.district.startsWith('صورة ');
          let landmark = geo.nearest_landmark || '';
          if (force && geo.nearby_landmarks?.length) landmark = asLandmark(geo.nearby_landmarks[0]);
          return {
            ...p,
            district: force || placeholder ? geo.location_text || p.district : p.district,
            nearestLandmark: force || !p.nearestLandmark ? landmark || p.nearestLandmark : p.nearestLandmark,
            nearbyLandmarks: geo.nearby_landmarks || [],
            municipality: force || !p.municipalityTouched ? detected.municipality : p.municipality,
            city: force || !p.cityTouched ? detected.city : p.city,
            isGeocoding: false,
            geocodedKey: key,
          };
        })
      );
    } catch {
      patchItem(id, { isGeocoding: false });
    }
  };

  // Geocode the selected photo once per coordinates
  useEffect(() => {
    const it = selectedItem;
    if (it?.lat != null && it?.lng != null && !it.isGeocoding && it.geocodedKey !== coordKey(it.lat, it.lng)) {
      geocodeItem(it.id, it.lat, it.lng, false);
    }
  }, [selectedItem?.id, selectedItem?.lat, selectedItem?.lng]);

  // Read EXIF from the ORIGINAL files in parallel, show them at once, geocode in the background
  const addFiles = async (incoming: File[]) => {
    const files = incoming.filter(isImageFile);
    if (files.length < incoming.length) toast.warning('تم تجاهل الملفات التي ليست صوراً');
    if (!files.length) return;

    const startIndex = photoItems.length;
    const newItems: PhotoItem[] = new Array(files.length);
    setExtracting({ done: 0, total: files.length });

    for (let b = 0; b < files.length; b += EXIF_CONCURRENCY) {
      const slice = files.slice(b, b + EXIF_CONCURRENCY);
      await Promise.all(
        slice.map(async (file, j) => {
          const i = b + j;
          const exif = await extractExifData(file);
          const hasGps = exif.lat !== null && exif.lng !== null;
          newItems[i] = {
            id: `photo-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            file,
            previewUrl: URL.createObjectURL(file),
            fileName: file.name,
            fileSizeMB: (file.size / (1024 * 1024)).toFixed(2) + ' MB',
            lat: exif.lat,
            lng: exif.lng,
            hasGps,
            district: `صورة ${startIndex + i + 1}`,
            nearestLandmark: '',
            nearbyLandmarks: [],
            size: options.sizes[0] || '8×3',
            municipality: options.municipalities[0] || 'طرابلس المركز',
            city: options.cities[0] || 'طرابلس',
            billboardType: options.types[0] || 'مضيئة',
            facesCount: '2',
            level: options.levels[0] || 'A',
            status: 'متاح',
            capturedAt: exif.capturedAt,
            deviceModel: exif.deviceModel ? `${exif.deviceMake || ''} ${exif.deviceModel}`.trim() : null,
            direction: exif.directionDegrees,
            gpsSource: exif.gpsSource,
            gpsNote: hasGps ? null : describeMissingGps(exif),
            isGeocoding: hasGps,
          };
        })
      );
      setExtracting({ done: Math.min(b + slice.length, files.length), total: files.length });
    }

    setPhotoItems(prev => [...prev, ...newItems]);
    if (!selectedItemId || !photoItems.some(p => p.id === selectedItemId)) setSelectedItemId(newItems[0].id);
    setExtracting({ done: 0, total: 0 });

    const ok = newItems.filter(i => i.hasGps).length;
    const missing = newItems.length - ok;
    if (ok) toast.success(`تمت قراءة الموقع من ${ok} صورة`);
    if (missing) toast.warning(`${missing} صورة بدون موقع — حدّده على الخريطة أو بزر «موقعي الحالي»`, { duration: 7000 });

    for (const item of newItems) {
      if (item.lat != null && item.lng != null) await geocodeItem(item.id, item.lat, item.lng, false);
    }
  };

  const updateItemField = (id: string, field: keyof PhotoItem, value: any) =>
    patchItem(id, p => {
      const patch: Partial<PhotoItem> = { [field]: value };
      if (field === 'municipality') patch.municipalityTouched = true;
      if (field === 'city') patch.cityTouched = true;
      if (field === 'size' && value && isSocietSize(String(value))) patch.level = 'B';
      return patch;
    });

  const updateItemCoords = async (id: string, lat: number, lng: number, source: PhotoItem['gpsSource'] = 'manual') => {
    patchItem(id, { lat, lng, hasGps: true, gpsSource: source, gpsNote: null });
    await geocodeItem(id, lat, lng, true);
  };

  const useDeviceLocation = (id: string) => {
    if (!navigator.geolocation) {
      toast.error('المتصفح لا يدعم تحديد الموقع');
      return;
    }
    setLocatingDevice(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setLocatingDevice(false);
        updateItemCoords(id, Number(pos.coords.latitude.toFixed(6)), Number(pos.coords.longitude.toFixed(6)), 'device');
        toast.success(`تم تعيين موقعك الحالي (دقة ±${Math.round(pos.coords.accuracy)} م) — راجع الدبوس على الخريطة`);
      },
      err => {
        setLocatingDevice(false);
        toast.error(err.code === err.PERMISSION_DENIED ? 'رُفض إذن الموقع في المتصفح' : 'تعذّر تحديد الموقع الحالي');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const pickLandmark = (item: PhotoItem, place: string) => {
    updateItemField(item.id, 'nearestLandmark', asLandmark(place));
    if (item.lat != null && item.lng != null) saveLandmarkToMemory(item.lat, item.lng, place);
  };

  const addCustomLandmark = (item: PhotoItem, name: string) => {
    if (item.lat != null && item.lng != null) saveLandmarkToMemory(item.lat, item.lng, name);
    patchItem(item.id, p => ({
      nearestLandmark: asLandmark(name),
      nearbyLandmarks: [name, ...(p.nearbyLandmarks || []).filter(x => x !== name)],
    }));
    toast.success('تم حفظ المعلم وتعيينه كأقرب نقطة دالة');
  };

  const applyToAll = (field: keyof PhotoItem, value: string) => {
    setPhotoItems(prev =>
      prev.map(p => {
        const u: PhotoItem = { ...p, [field]: value };
        if (field === 'municipality') u.municipalityTouched = true;
        if (field === 'size' && isSocietSize(value)) u.level = 'B';
        return u;
      })
    );
    toast.info(`تم تطبيق «${value}» على كل الصور`);
  };

  const autoFillAll = async () => {
    const targets = photoItems.filter(p => p.lat != null && p.lng != null);
    if (!targets.length) {
      toast.error('لا توجد صور بموقع محدد');
      return;
    }
    for (const p of targets) await geocodeItem(p.id, p.lat!, p.lng!, true);
    toast.success(`تمت تعبئة بيانات ${targets.length} صورة من مواقعها`);
  };

  const removePhotoItem = (id: string) => {
    const removed = photoItems.find(i => i.id === id);
    if (removed) URL.revokeObjectURL(removed.previewUrl);
    const remaining = photoItems.filter(i => i.id !== id);
    setPhotoItems(remaining);
    if (selectedItemId === id || !selectedItemId) setSelectedItemId(remaining[0]?.id ?? null);
  };

  const resetAll = () => {
    photoItems.forEach(p => URL.revokeObjectURL(p.previewUrl));
    setPhotoItems([]);
    setSelectedItemId(null);
  };

  // ── Save ──
  const handleExecuteImport = async () => {
    if (!photoItems.length) return;
    if (noGpsCount > 0 && !window.confirm(`${noGpsCount} صورة بدون موقع، وستُضاف لوحاتها بدون إحداثيات على الخريطة. هل تريد المتابعة؟`)) {
      return;
    }

    setImporting(true);
    setProgressPct(3);
    setProgressMsg('جارٍ تجهيز أرقام اللوحات…');

    try {
      const { data: maxIdData } = await supabase.from('billboards').select('ID').order('ID', { ascending: false }).limit(1);
      let currentMaxId = maxIdData?.length ? Number(maxIdData[0].ID) || 1000 : 1000;
      let successCount = 0;

      for (let i = 0; i < photoItems.length; i++) {
        const item = photoItems[i];
        setProgressPct(Math.round(((i + 1) / photoItems.length) * 95));
        setProgressMsg(`رفع الصورة ${i + 1} من ${photoItems.length}`);

        let processedFile: File = item.file;
        try {
          processedFile = await imageCompression(item.file, { maxSizeMB: 1.5, maxWidthOrHeight: 2048, useWebWorker: true });
        } catch (e) {
          console.warn('[compress] skipped, using original:', e);
        }

        const fileExt = item.fileName.split('.').pop() || 'jpg';
        const cleanBaseName = item.fileName.replace(/[^\w.-]/g, '_').slice(0, 30);
        const fileName = `billboard-photo-${Date.now()}-${i + 1}-${cleanBaseName}.${fileExt}`;
        const filePath = `billboard-photos/${fileName}`;

        let publicUrl = '';
        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('billboard-photos')
          .upload(filePath, processedFile, { upsert: true });
        if (uploadError) console.error('[storage] Upload error:', uploadError.message);
        else if (uploadData) publicUrl = supabase.storage.from('billboard-photos').getPublicUrl(filePath).data.publicUrl;

        currentMaxId += 1;
        const payload: any = {
          ID: currentMaxId,
          Billboard_Name: `${item.district || 'لوحة جديدة'} #${currentMaxId}`,
          City: item.city || 'طرابلس',
          Municipality: item.municipality || 'طرابلس المركز',
          District: item.district,
          Nearest_Landmark: item.nearestLandmark,
          GPS_Coordinates: item.lat != null && item.lng != null ? `${item.lat},${item.lng}` : null,
          Faces_Count: parseInt(item.facesCount) || 2,
          Size: item.size,
          Level: item.size && isSocietSize(item.size) ? 'B' : item.level || 'A',
          Image_URL: publicUrl || undefined,
          image_name: fileName,
          billboard_type: item.billboardType || 'مضيئة',
          Status: item.status || 'متاح',
          is_partnership: false,
        };

        const { error: insertError } = await supabase.from('billboards').insert(payload);
        if (insertError) {
          console.error('[insert] DB insert error:', insertError.message);
          toast.error(`تعذّرت إضافة لوحة الصورة ${item.fileName}: ${insertError.message}`);
        } else {
          successCount++;
        }
      }

      setProgressPct(100);
      toast.success(`تمت إضافة ${successCount} لوحة`);
      await onSuccess();
      onOpenChange(false);
      resetAll();
    } catch (e: any) {
      console.error('[import] Fatal error:', e);
      toast.error(e?.message || 'حدث خطأ أثناء إضافة اللوحات');
    } finally {
      setImporting(false);
      setProgressPct(0);
      setProgressMsg('');
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (importing) return;
    addFiles(Array.from(e.dataTransfer.files || []));
  };

  const selectedIndex = selectedItem ? photoItems.findIndex(i => i.id === selectedItem.id) : -1;

  return (
    <Dialog open={open} onOpenChange={o => !importing && onOpenChange(o)}>
      <DialogContent
        hideCloseButton
        dir="rtl"
        className="flex h-[94vh] w-[98vw] max-w-[1400px] flex-col gap-0 overflow-hidden rounded-2xl p-0"
        onDragOver={e => {
          e.preventDefault();
          if (!importing) setDragOver(true);
        }}
        onDragLeave={e => {
          if (e.currentTarget === e.target) setDragOver(false);
        }}
        onDrop={onDrop}
        onEscapeKeyDown={e => {
          if (expanded) {
            e.preventDefault();
            setExpanded(false);
          } else if (importing) {
            e.preventDefault();
          }
        }}
      >
        {/* Header */}
        <header className="flex shrink-0 items-center gap-3 border-b border-border px-5 py-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary-text">
            <Camera className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-base font-bold">إضافة لوحات من صور ميدانية</DialogTitle>
            <DialogDescription className="text-xs">
              يُقرأ موقع كل لوحة من بيانات الصورة، ثم تراجعه على الخريطة وتكمل بياناتها.
            </DialogDescription>
          </div>
          {photoItems.length > 0 && (
            <div className="hidden items-center gap-2 text-xs font-semibold sm:flex">
              <span className="rounded-full bg-muted px-2.5 py-1">{photoItems.length} صورة</span>
              <span className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-emerald-700 dark:text-emerald-400">
                <MapPin className="h-3.5 w-3.5" /> {withGpsCount} بموقع
              </span>
              {noGpsCount > 0 && (
                <span className="flex items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-1 text-destructive">
                  <MapPinOff className="h-3.5 w-3.5" /> {noGpsCount} بدون موقع
                </span>
              )}
            </div>
          )}
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="إغلاق"
            disabled={importing}
            onClick={() => onOpenChange(false)}
            className="h-9 w-9 shrink-0 rounded-full"
          >
            <X className="h-5 w-5" />
          </Button>
        </header>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,.heic,.heif"
          className="hidden"
          onChange={e => {
            const files = Array.from(e.target.files || []);
            e.target.value = '';
            addFiles(files);
          }}
        />

        {/* Body */}
        <div className="relative min-h-0 flex-1 overflow-hidden">
          {importing ? (
            <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
              <Loader2 className="h-10 w-10 animate-spin text-primary" />
              <div className="space-y-1">
                <p className="text-sm font-bold">{progressMsg}</p>
                <p className="text-xs text-muted-foreground">لا تغلق النافذة حتى يكتمل الحفظ.</p>
              </div>
              <div className="w-full max-w-md space-y-1.5">
                <Progress value={progressPct} className="h-2" />
                <p className="font-mono text-xs text-muted-foreground">{progressPct}%</p>
              </div>
            </div>
          ) : photoItems.length === 0 ? (
            /* Empty state */
            <div className="flex h-full items-center justify-center p-6">
              <div className="w-full max-w-2xl space-y-5">
                <button
                  type="button"
                  disabled={isExtracting}
                  onClick={() => fileInputRef.current?.click()}
                  className={cn(
                    'flex w-full flex-col items-center gap-3 rounded-2xl border-2 border-dashed p-10 text-center transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    dragOver ? 'border-primary bg-primary/10' : 'border-border hover:border-primary hover:bg-muted/50'
                  )}
                >
                  {isExtracting ? (
                    <Loader2 className="h-10 w-10 animate-spin text-primary" />
                  ) : (
                    <ImagePlus className="h-10 w-10 text-primary-text" />
                  )}
                  <span className="text-base font-bold">
                    {isExtracting ? `جارٍ قراءة الصور… ${extracting.done} / ${extracting.total}` : 'اختر صور اللوحات أو اسحبها إلى هنا'}
                  </span>
                  <span className="text-xs text-muted-foreground">JPG · HEIC · PNG — يمكن اختيار عدة صور معاً</span>
                </button>

                <ul className="grid gap-3 text-xs sm:grid-cols-3">
                  {[
                    { t: 'ارفع الصورة الأصلية', d: 'من معرض الجوال أو بالكابل، لا من واتساب أو تلغرام لأنهما يحذفان الموقع.' },
                    { t: 'شغّل الموقع في الكاميرا', d: 'من إعدادات الكاميرا فعّل «علامات الموقع» قبل التصوير.' },
                    { t: 'صورة بلا موقع؟', d: 'انقر مكان اللوحة على الخريطة، أو استخدم «موقعي الحالي» وأنت بجانبها.' },
                  ].map(tip => (
                    <li key={tip.t} className="rounded-xl border border-border bg-muted/30 p-3">
                      <p className="mb-1 font-bold text-foreground">{tip.t}</p>
                      <p className="leading-5 text-muted-foreground">{tip.d}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            /* Workspace */
            <div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-[250px_minmax(0,1fr)]">
              <aside className="flex min-h-0 flex-col gap-3 border-b border-border p-3 lg:border-b-0 lg:border-e">
                <PhotoRail
                  items={photoItems}
                  selectedId={selectedItem?.id ?? null}
                  onSelect={setSelectedItemId}
                  onRemove={removePhotoItem}
                  onAdd={() => fileInputRef.current?.click()}
                />
                {isExtracting && (
                  <p className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    قراءة الصور… {extracting.done} / {extracting.total}
                  </p>
                )}
              </aside>

              {selectedItem && (
                <main className="min-h-0 space-y-4 overflow-y-auto p-4">
                  {/* Apply-to-all toolbar */}
                  {photoItems.length > 1 && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2">
                      <span className="text-xs font-semibold text-muted-foreground">تطبيق على كل الصور:</span>
                      <Select value="" onValueChange={v => applyToAll('size', v)}>
                        <SelectTrigger className="h-8 w-32 text-xs" aria-label="المقاس لكل الصور"><SelectValue placeholder="المقاس" /></SelectTrigger>
                        <SelectContent className="max-h-60">
                          {options.sizes.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Select value="" onValueChange={v => applyToAll('billboardType', v)}>
                        <SelectTrigger className="h-8 w-32 text-xs" aria-label="النوع لكل الصور"><SelectValue placeholder="النوع" /></SelectTrigger>
                        <SelectContent className="max-h-60">
                          {options.types.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Select value="" onValueChange={v => applyToAll('municipality', v)}>
                        <SelectTrigger className="h-8 w-36 text-xs" aria-label="البلدية لكل الصور"><SelectValue placeholder="البلدية" /></SelectTrigger>
                        <SelectContent className="max-h-60">
                          {options.municipalities.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Button type="button" size="sm" variant="outline" onClick={autoFillAll} className="h-8 gap-1.5 text-xs ms-auto">
                        <Wand2 className="h-3.5 w-3.5" />
                        تعبئة الكل من المواقع
                      </Button>
                    </div>
                  )}

                  {/* Missing-location notice */}
                  {!selectedItem.hasGps && (
                    <div role="alert" className="flex flex-wrap items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3">
                      <MapPinOff className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="font-bold text-foreground">هذه الصورة لا تحتوي على موقع</p>
                        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                          {selectedItem.gpsNote} انقر على الخريطة في مكان اللوحة لتحديده.
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={locatingDevice}
                        onClick={() => useDeviceLocation(selectedItem.id)}
                        className="h-8 shrink-0 gap-1.5 text-xs"
                      >
                        {locatingDevice ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Crosshair className="h-3.5 w-3.5" />}
                        موقعي الحالي
                      </Button>
                    </div>
                  )}

                  {/* Photo + map */}
                  <div className="grid gap-4 xl:grid-cols-2">
                    <section className="flex h-[420px] flex-col gap-2" aria-label="الصورة">
                      <div className="flex items-center justify-between text-sm">
                        <h3 className="font-bold">الصورة {selectedIndex + 1} من {photoItems.length}</h3>
                        <span className="max-w-[60%] truncate text-xs text-muted-foreground" title={selectedItem.fileName} dir="ltr">
                          {selectedItem.fileName}
                        </span>
                      </div>
                      <PhotoViewer item={selectedItem} onExpand={() => setExpanded(true)} />
                    </section>

                    <section className="flex h-[420px] flex-col gap-2" aria-label="الموقع على الخريطة">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <h3 className="font-bold">الموقع على الخريطة</h3>
                        <div className="flex items-center gap-2">
                          {selectedItem.hasGps && selectedItem.gpsSource && (
                            <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              <MapPin className="h-3.5 w-3.5" />
                              {GPS_SOURCE_LABEL[selectedItem.gpsSource]}
                            </span>
                          )}
                          {selectedItem.hasGps && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={locatingDevice}
                              onClick={() => useDeviceLocation(selectedItem.id)}
                              className="h-7 gap-1 px-2 text-xs"
                              title="استبدال الموقع بموقع جهازك الحالي"
                            >
                              {locatingDevice ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Crosshair className="h-3.5 w-3.5" />}
                              موقعي الحالي
                            </Button>
                          )}
                        </div>
                      </div>
                      <div className="min-h-0 flex-1">
                        <LocationMap
                          lat={selectedItem.lat}
                          lng={selectedItem.lng}
                          sizeStr={selectedItem.size}
                          onPick={(lat, lng) => updateItemCoords(selectedItem.id, lat, lng)}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">اسحب الدبوس أو انقر على الخريطة لتصحيح الموقع.</p>
                    </section>
                  </div>

                  {/* Details */}
                  <section className="rounded-xl border border-border bg-card p-4" aria-label="بيانات اللوحة">
                    <BillboardDetailsForm
                      item={selectedItem}
                      options={options}
                      onChange={(field, value) => updateItemField(selectedItem.id, field, value)}
                      onAutoFill={() =>
                        selectedItem.lat != null && selectedItem.lng != null &&
                        geocodeItem(selectedItem.id, selectedItem.lat, selectedItem.lng, true)
                      }
                      onPickLandmark={place => pickLandmark(selectedItem, place)}
                      onAddLandmark={name => addCustomLandmark(selectedItem, name)}
                    />
                  </section>
                </main>
              )}
            </div>
          )}

          {/* Drop overlay over the workspace */}
          {dragOver && photoItems.length > 0 && !importing && (
            <div className="pointer-events-none absolute inset-3 z-20 flex items-center justify-center rounded-2xl border-2 border-dashed border-primary bg-background/85">
              <p className="flex items-center gap-2 text-base font-bold">
                <Upload className="h-5 w-5 text-primary-text" /> أفلت الصور لإضافتها
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-border px-5 py-3">
          <p className="flex-1 text-xs text-muted-foreground">
            {photoItems.length === 0
              ? 'لم تُختر صور بعد.'
              : noGpsCount > 0
                ? `ستُضاف ${photoItems.length} لوحة، منها ${noGpsCount} بدون موقع.`
                : `ستُضاف ${photoItems.length} لوحة بمواقعها.`}
          </p>
          {photoItems.length > 0 && !importing && (
            <Button type="button" variant="ghost" onClick={resetAll} className="h-10 text-sm">
              إزالة كل الصور
            </Button>
          )}
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={importing} className="h-10">
            إلغاء
          </Button>
          <Button
            type="button"
            onClick={handleExecuteImport}
            disabled={importing || isExtracting || photoItems.length === 0}
            className="h-10 gap-2 px-5 font-bold"
          >
            {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {importing ? `جارٍ الحفظ ${progressPct}%` : `حفظ ${photoItems.length || ''} لوحة`}
          </Button>
        </footer>

        {/* Full-screen photo (inside the dialog so focus and clicks stay within it) */}
        {expanded && selectedItem && (
          <div
            role="dialog"
            aria-label="الصورة بملء الشاشة"
            tabIndex={-1}
            ref={el => el?.focus()}
            onClick={() => setExpanded(false)}
            className="absolute inset-0 z-50 flex items-center justify-center bg-black/95 p-4 outline-none"
          >
            <img src={selectedItem.previewUrl} alt={selectedItem.fileName} className="max-h-full max-w-full object-contain" />
            <Button
              type="button"
              size="icon"
              variant="secondary"
              aria-label="إغلاق العرض"
              onClick={() => setExpanded(false)}
              className="absolute end-4 top-4 h-10 w-10 rounded-full"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default BatchPhotoAddBillboardsDialog;
