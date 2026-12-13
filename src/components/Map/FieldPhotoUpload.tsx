import { useState, useRef, useCallback } from 'react';
import { Upload, Camera, X, MapPin, Compass, Clock, Loader2, FolderOpen, Pause, Play, RefreshCw, AlertTriangle, Trash2, SkipForward, CheckCircle2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { extractExifData, isImageFile, type ExifData } from '@/utils/exifExtractor';
import { useInsertFieldPhoto } from '@/hooks/useFieldPhotos';
import { uploadWithAutoFallback } from '@/services/imageUploadService';
import { supabase } from '@/integrations/supabase/client';
import { Progress } from '@/components/ui/progress';
import { compressImage } from '@/utils/imageCompressor';
import LiveCameraCapture, { type LiveCaptureMeta } from './LiveCameraCapture';

const DELAY_BETWEEN_UPLOADS = 2000;
const RETRY_MAX = 3;
const RETRY_BASE_DELAY = 4000;
const SCAN_BATCH_SIZE = 15; // files processed per batch during scanning

type DuplicateMode = 'skip' | 'replace' | 'delete_all';

async function deleteOldPhoto(photoId: string): Promise<void> {
  await (supabase as any).from('field_photos').delete().eq('id', photoId);
}

/** Fetch all existing file_name values from field_photos in one query */
async function fetchExistingFileNames(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  let from = 0;
  const pageSize = 1000;
  while (true) {
    const { data } = await (supabase as any)
      .from('field_photos')
      .select('id, file_name')
      .range(from, from + pageSize - 1);
    if (!data || data.length === 0) break;
    for (const row of data) {
      if (row.file_name) map.set(row.file_name, row.id);
    }
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return map;
}

interface UploadingFile {
  file: File;
  preview: string; // empty string = deferred thumbnail
  status: 'pending' | 'uploading' | 'done' | 'error' | 'duplicate' | 'replacing';
  lat?: number | null;
  lng?: number | null;
  capturedAt?: string | null;
  deviceModel?: string | null;
  direction?: number | null;
  duplicateId?: string | null;
  replaceRequested?: boolean;
  /** EXIF read from the ORIGINAL file before any compression */
  exif?: ExifData;
}

interface FieldPhotoUploadProps {
  onClose: () => void;
  onUploadComplete?: () => void;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Yield to the browser to keep UI responsive */
const yieldToUI = () => new Promise<void>(r => setTimeout(r, 0));

export default function FieldPhotoUpload({ onClose, onUploadComplete }: FieldPhotoUploadProps) {
  const [files, setFiles] = useState<UploadingFile[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [duplicateMode, setDuplicateMode] = useState<DuplicateMode>('skip');
  const [uploadProgress, setUploadProgress] = useState({ done: 0, total: 0 });
  const [showLiveCamera, setShowLiveCamera] = useState(false);

  // Scanning state
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState({ done: 0, total: 0 });

  const pauseRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const insertPhoto = useInsertFieldPhoto();

  // ─── File scanning with batched processing ───
  const handleFilesSelected = async (selectedFiles: FileList) => {
    const imageFiles = Array.from(selectedFiles).filter(isImageFile);
    if (imageFiles.length === 0) return;

    setIsScanning(true);
    setScanProgress({ done: 0, total: imageFiles.length });

    const newFiles: UploadingFile[] = [];
    let skippedNoGps = 0;
    let compressedCount = 0;
    let processed = 0;

    // Process in batches to prevent browser freeze
    for (let i = 0; i < imageFiles.length; i += SCAN_BATCH_SIZE) {
      const batch = imageFiles.slice(i, i + SCAN_BATCH_SIZE);

      const batchResults = await Promise.all(
        batch.map(async (rawFile) => {
          // Read EXIF from the original file FIRST — canvas compression strips GPS
          const exif = await extractExifData(rawFile);

          if (exif.lat === null || exif.lng === null) {
            return { skipped: true, compressed: false } as const;
          }

          let file = rawFile;
          let wasCompressed = false;
          if (rawFile.size > 2 * 1024 * 1024) {
            try {
              file = await compressImage(rawFile);
              wasCompressed = true;
            } catch { /* use original */ }
          }

          return {
            skipped: false,
            compressed: wasCompressed,
            entry: {
              file,
              preview: '', // deferred — no createObjectURL for 1000+ files
              status: 'pending' as const,
              lat: exif.lat,
              lng: exif.lng,
              capturedAt: exif.capturedAt,
              deviceModel: exif.deviceModel ? `${exif.deviceMake || ''} ${exif.deviceModel}`.trim() : null,
              direction: exif.directionDegrees,
              exif,
            } satisfies UploadingFile,
          };
        })
      );

      for (const r of batchResults) {
        if (r.skipped) skippedNoGps++;
        else newFiles.push(r.entry);
        if (r.compressed) compressedCount++;
      }

      processed += batch.length;
      setScanProgress({ done: processed, total: imageFiles.length });

      // Yield to UI between batches
      await yieldToUI();
    }

    setIsScanning(false);

    const warnings: string[] = [];
    if (skippedNoGps > 0) warnings.push(`${skippedNoGps} صورة بدون إحداثيات GPS (بيانات الموقع محذوفة من الملف)`);
    if (compressedCount > 0) warnings.push(`تم ضغط ${compressedCount} صورة`);
    if (warnings.length) toast.info(warnings.join('، '));

    if (newFiles.length > 0) {
      toast.success(`تم قراءة ${newFiles.length} صورة بنجاح`);
    }

    setFiles(prev => [...prev, ...newFiles]);
  };

  // Photo taken with the live camera: GPS and compass come from the capture itself
  const handleLiveCapture = useCallback((file: File, meta: LiveCaptureMeta) => {
    const entry: UploadingFile = {
      file,
      preview: URL.createObjectURL(file),
      status: 'pending',
      lat: meta.lat,
      lng: meta.lng,
      capturedAt: meta.capturedAt,
      deviceModel: null,
      direction: meta.direction,
    };
    setFiles(prev => [...prev, entry]);
  }, []);

  const removeFile = (index: number) => {
    setFiles(prev => {
      if (prev[index].preview) URL.revokeObjectURL(prev[index].preview);
      return prev.filter((_, i) => i !== index);
    });
  };

  const isRateLimitError = (err: any): boolean => {
    const msg = String(err?.message || err || '').toLowerCase();
    return msg.includes('rate limit') || msg.includes('429') || msg.includes('too many');
  };

  const uploadSingleFile = async (
    f: UploadingFile,
    existingNames: Map<string, string>,
    mode: DuplicateMode,
  ): Promise<'done' | 'error' | 'duplicate'> => {
    // Duplicate handling using pre-fetched map
    if (mode !== 'delete_all') {
      const existingId = existingNames.get(f.file.name);
      if (existingId) {
        if (mode === 'skip') return 'duplicate';
        if (mode === 'replace') {
          await deleteOldPhoto(existingId);
          existingNames.delete(f.file.name);
        }
      }
    }

    // Scanned files may already be compressed (no EXIF left) — prefer the stored original EXIF
    const exif = f.exif ?? await extractExifData(f.file);

    let fileToUpload = f.file;
    try {
      fileToUpload = await compressImage(f.file);
    } catch { /* use original */ }

    let publicUrl = '';
    for (let attempt = 0; attempt < RETRY_MAX; attempt++) {
      try {
        publicUrl = await uploadWithAutoFallback(fileToUpload, `field_${Date.now()}.jpg`, 'field-photos');
        break;
      } catch (err) {
        if (isRateLimitError(err) && attempt < RETRY_MAX - 1) {
          await sleep(RETRY_BASE_DELAY * (attempt + 1));
        } else {
          throw err;
        }
      }
    }

    // Live-camera photos have no EXIF, so their GPS/compass values come from the capture
    await insertPhoto.mutateAsync({
      file_name: f.file.name,
      file_path: publicUrl,
      bucket_url: publicUrl,
      lat: f.lat ?? exif.lat,
      lng: f.lng ?? exif.lng,
      captured_at: f.capturedAt ?? exif.capturedAt,
      device_make: exif.deviceMake,
      device_model: exif.deviceModel,
      direction_degrees: f.direction ?? exif.directionDegrees,
      focal_length: exif.focalLength,
      zoom_ratio: exif.zoomRatio,
      orbit_radius_meters: exif.orbitRadiusMeters,
      notes: null,
      linked_billboard_id: null,
      user_id: null,
    });

    // Track as existing so later files with same name are handled
    existingNames.set(f.file.name, 'uploaded');

    return 'done';
  };

  const handleDeleteAllAndUpload = async () => {
    const confirmed = window.confirm('هل تريد حذف جميع الصور الميدانية السابقة واستبدالها بالصور الجديدة؟\n\nهذا الإجراء لا يمكن التراجع عنه.');
    if (!confirmed) return;

    toast.info('جاري حذف الصور السابقة...');
    try {
      await (supabase as any).from('field_photos').delete().gt('created_at', '1970-01-01');
      toast.success('تم حذف جميع الصور السابقة');
      await startUpload('delete_all');
    } catch (err) {
      console.error('Delete all error:', err);
      toast.error('فشل في حذف الصور السابقة');
    }
  };

  const startUpload = async (modeOverride?: DuplicateMode) => {
    const mode = modeOverride || duplicateMode;
    const pendingFiles = files.filter(f => f.status === 'pending');
    if (pendingFiles.length === 0) return;

    setIsUploading(true);
    pauseRef.current = false;
    setIsPaused(false);

    // Batch fetch existing file names once
    let existingNames = new Map<string, string>();
    if (mode !== 'delete_all') {
      try {
        existingNames = await fetchExistingFileNames();
      } catch (err) {
        console.warn('Failed to fetch existing names:', err);
      }
    }

    let successCount = 0;
    let duplicateCount = 0;
    let errorCount = 0;
    const total = pendingFiles.length;
    setUploadProgress({ done: 0, total });

    const updatedFiles = [...files];
    const pendingIndices = updatedFiles
      .map((f, i) => f.status === 'pending' ? i : -1)
      .filter(i => i !== -1);

    for (const idx of pendingIndices) {
      while (pauseRef.current) await sleep(500);

      updatedFiles[idx] = { ...updatedFiles[idx], status: 'uploading' };
      setFiles([...updatedFiles]);

      try {
        const result = await uploadSingleFile(updatedFiles[idx], existingNames, mode);
        updatedFiles[idx] = { ...updatedFiles[idx], status: result };
        if (result === 'done') successCount++;
        else if (result === 'duplicate') duplicateCount++;
      } catch (err) {
        console.error('Upload error:', err);
        updatedFiles[idx] = { ...updatedFiles[idx], status: 'error' };
        errorCount++;
      }

      setUploadProgress({ done: successCount + duplicateCount + errorCount, total });
      setFiles([...updatedFiles]);

      await sleep(DELAY_BETWEEN_UPLOADS);
    }

    setIsUploading(false);
    setIsPaused(false);

    const parts: string[] = [];
    if (successCount > 0) parts.push(`تم رفع ${successCount} صورة`);
    if (duplicateCount > 0) parts.push(`${duplicateCount} مكررة (تم تخطيها)`);
    if (errorCount > 0) parts.push(`${errorCount} خطأ`);
    toast.success(parts.join(' — ') || 'لا توجد صور جديدة للرفع');

    onUploadComplete?.();
  };

  const togglePause = () => {
    pauseRef.current = !pauseRef.current;
    setIsPaused(!isPaused);
  };

  const photosWithGps = files.filter(f => f.lat != null && f.lng != null).length;
  const photosWithDirection = files.filter(f => f.direction !== null && f.direction !== undefined).length;
  const progressPercent = uploadProgress.total > 0 ? Math.round((uploadProgress.done / uploadProgress.total) * 100) : 0;
  const scanPercent = scanProgress.total > 0 ? Math.round((scanProgress.done / scanProgress.total) * 100) : 0;
  const hasPendingFiles = files.some(f => f.status === 'pending');

  const busy = isScanning || isUploading;
  const pendingCount = files.filter(f => f.status === 'pending').length;
  const doneCount = files.filter(f => f.status === 'done').length;
  const errorCount = files.filter(f => f.status === 'error').length;

  const sources = [
    { key: 'camera', icon: Camera, title: 'التقاط مباشر', hint: 'الكاميرا مع الموقع والبوصلة', onClick: () => setShowLiveCamera(true) },
    { key: 'files', icon: Upload, title: 'اختيار صور', hint: 'JPG · HEIC · PNG', onClick: () => fileInputRef.current?.click() },
    { key: 'folder', icon: FolderOpen, title: 'مجلد كامل', hint: 'كل الصور داخل المجلد', onClick: () => folderInputRef.current?.click() },
  ];

  const modes: { value: DuplicateMode; icon: typeof Upload; label: string; hint: string }[] = [
    { value: 'skip', icon: SkipForward, label: 'تخطي المكرر', hint: 'رفع الصور الجديدة فقط' },
    { value: 'replace', icon: RefreshCw, label: 'استبدال المكرر', hint: 'الصورة بنفس الاسم تُستبدل' },
    { value: 'delete_all', icon: Trash2, label: 'حذف الكل ثم الرفع', hint: 'يحذف كل الصور الميدانية السابقة' },
  ];

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" dir="rtl">
      {showLiveCamera && (
        <LiveCameraCapture onCapture={handleLiveCapture} onClose={() => setShowLiveCamera(false)} />
      )}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="fpu-title"
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
      >
        {/* Header */}
        <header className="flex items-center gap-3 border-b border-border px-5 py-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary-text">
            <Camera className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="fpu-title" className="text-base font-bold text-foreground">رفع صور ميدانية</h2>
            <p className="text-xs text-muted-foreground">تُقبل الصور التي تحتوي على موقع فقط، وتُضغط تلقائياً قبل الرفع.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isScanning}
            aria-label="إغلاق"
            className="rounded-full p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        {/* Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Sources */}
          <div className="grid grid-cols-3 gap-3">
            {sources.map(s => (
              <button
                key={s.key}
                type="button"
                disabled={busy}
                onClick={s.onClick}
                className="flex flex-col items-center gap-2 rounded-xl border border-border bg-muted/30 p-4 text-center transition-colors hover:border-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:pointer-events-none disabled:opacity-50"
              >
                <s.icon className="h-6 w-6 text-primary-text" />
                <span className="text-sm font-bold text-foreground">{s.title}</span>
                <span className="text-[11px] text-muted-foreground">{s.hint}</span>
              </button>
            ))}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.heic,.heif"
            multiple
            className="hidden"
            onChange={e => { if (e.target.files) handleFilesSelected(e.target.files); e.target.value = ''; }}
          />
          <input
            ref={folderInputRef}
            type="file"
            accept="image/*,.heic,.heif"
            multiple
            className="hidden"
            {...{ webkitdirectory: '', directory: '' } as any}
            onChange={e => { if (e.target.files) handleFilesSelected(e.target.files); e.target.value = ''; }}
          />

          {/* Scanning progress */}
          {isScanning && (
            <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-4" role="status">
              <div className="flex items-center justify-between text-sm font-semibold">
                <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin text-primary" /> قراءة مواقع الصور…</span>
                <span className="font-mono text-xs text-muted-foreground">{scanProgress.done} / {scanProgress.total}</span>
              </div>
              <Progress value={scanPercent} className="h-2" />
            </div>
          )}

          {files.length === 0 && !isScanning && (
            <p className="rounded-xl bg-muted/30 p-3 text-xs leading-5 text-muted-foreground">
              ارفع الصور الأصلية من معرض الجوال. الصور المرسلة عبر واتساب أو تلغرام تفقد موقعها ولن تُقبل.
            </p>
          )}

          {/* Summary */}
          {files.length > 0 && !isScanning && (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-border p-2.5">
                <p className="font-mono text-lg font-bold">{files.length}</p>
                <p className="text-[11px] text-muted-foreground">صورة جاهزة</p>
              </div>
              <div className="rounded-xl border border-border p-2.5">
                <p className="font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400">{photosWithGps}</p>
                <p className="text-[11px] text-muted-foreground">بموقع</p>
              </div>
              <div className="rounded-xl border border-border p-2.5">
                <p className="font-mono text-lg font-bold">{photosWithDirection}</p>
                <p className="text-[11px] text-muted-foreground">باتجاه بوصلة</p>
              </div>
            </div>
          )}

          {/* Duplicate mode */}
          {files.length > 0 && !busy && (
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-bold text-foreground">عند وجود صورة بنفس الاسم</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {modes.map(m => {
                  const active = duplicateMode === m.value;
                  const danger = m.value === 'delete_all';
                  return (
                    <label
                      key={m.value}
                      className={cn(
                        'flex cursor-pointer items-start gap-2 rounded-xl border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary',
                        active
                          ? danger ? 'border-destructive bg-destructive/10' : 'border-primary bg-primary/10'
                          : 'border-border hover:bg-muted/50'
                      )}
                    >
                      <input
                        type="radio"
                        name="duplicateMode"
                        value={m.value}
                        checked={active}
                        onChange={() => setDuplicateMode(m.value)}
                        className="sr-only"
                      />
                      <m.icon className={cn('mt-0.5 h-4 w-4 shrink-0', danger ? 'text-destructive' : 'text-primary-text')} />
                      <span>
                        <span className="block text-xs font-bold text-foreground">{m.label}</span>
                        <span className="block text-[11px] leading-4 text-muted-foreground">{m.hint}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {duplicateMode === 'delete_all' && (
                <p className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  ستُحذف كل الصور الميدانية السابقة نهائياً قبل الرفع.
                </p>
              )}
            </fieldset>
          )}

          {/* Upload progress */}
          {isUploading && (
            <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-4" role="status">
              <div className="flex items-center justify-between text-sm font-semibold">
                <span>{isPaused ? 'الرفع متوقف مؤقتاً' : 'جارٍ الرفع…'}</span>
                <span className="font-mono text-xs text-muted-foreground">{uploadProgress.done} / {uploadProgress.total} · {progressPercent}%</span>
              </div>
              <Progress value={progressPercent} className="h-2" />
            </div>
          )}

          {/* Files list — first 100 only to keep the DOM light */}
          {files.length > 0 && !isScanning && (
            <div className="space-y-1.5">
              {files.length > 100 && (
                <p className="text-center text-[11px] text-muted-foreground">عرض أول 100 صورة من {files.length}</p>
              )}
              <ul className="max-h-[260px] space-y-1.5 overflow-y-auto pe-1">
                {files.slice(0, 100).map((f, i) => (
                  <li key={i} className="flex items-center gap-3 rounded-xl border border-border p-2">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
                      {f.preview ? (
                        <img src={f.preview} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Camera className="h-4 w-4 text-muted-foreground/60" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold" dir="ltr" style={{ textAlign: 'right' }}>{f.file.name}</p>
                      <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                        {f.lat != null && f.lng != null && (
                          <span className="flex items-center gap-1 font-mono text-emerald-700 dark:text-emerald-400" dir="ltr">
                            <MapPin className="h-3 w-3" /> {f.lat.toFixed(5)}, {f.lng.toFixed(5)}
                          </span>
                        )}
                        {f.capturedAt && (
                          <span className="flex items-center gap-1" dir="ltr">
                            <Clock className="h-3 w-3" /> {new Date(f.capturedAt).toLocaleDateString('en-GB')}
                          </span>
                        )}
                        {f.direction != null && (
                          <span className="flex items-center gap-1">
                            <Compass className="h-3 w-3" /> {Math.round(f.direction)}°
                          </span>
                        )}
                        <span className="font-mono">{(f.file.size / 1024).toFixed(0)} KB</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center">
                      {f.status === 'uploading' && <Loader2 className="h-4 w-4 animate-spin text-primary" aria-label="جارٍ الرفع" />}
                      {f.status === 'done' && <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-label="تم الرفع" />}
                      {f.status === 'error' && <XCircle className="h-4 w-4 text-destructive" aria-label="فشل الرفع" />}
                      {f.status === 'duplicate' && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold">مكررة</span>}
                      {f.status === 'pending' && !isUploading && (
                        <button
                          type="button"
                          onClick={() => removeFile(i)}
                          aria-label={`إزالة ${f.file.name}`}
                          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Footer */}
        {files.length > 0 && !isScanning && (
          <footer className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
            <p className="flex-1 text-xs text-muted-foreground">
              {isUploading || doneCount || errorCount
                ? `تم ${doneCount}${errorCount ? ` · فشل ${errorCount}` : ''} · متبقٍ ${pendingCount}`
                : `${pendingCount} صورة بانتظار الرفع`}
            </p>
            {isUploading ? (
              <Button type="button" variant="outline" size="sm" onClick={togglePause} className="h-9 gap-1.5">
                {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                {isPaused ? 'استئناف' : 'إيقاف مؤقت'}
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9"
                onClick={() => {
                  files.forEach(f => { if (f.preview) URL.revokeObjectURL(f.preview); });
                  setFiles([]);
                  setUploadProgress({ done: 0, total: 0 });
                }}
              >
                مسح القائمة
              </Button>
            )}
            <Button
              type="button"
              onClick={() => (duplicateMode === 'delete_all' ? handleDeleteAllAndUpload() : startUpload())}
              disabled={isUploading || !hasPendingFiles}
              variant={duplicateMode === 'delete_all' ? 'destructive' : 'default'}
              className="h-9 gap-2 px-5 font-bold"
            >
              {isUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {isUploading ? `جارٍ الرفع ${progressPercent}%` : `رفع ${pendingCount} صورة`}
            </Button>
          </footer>
        )}
      </div>
    </div>
  );
}
