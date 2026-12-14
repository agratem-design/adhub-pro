import React, { useRef, useState } from 'react';
import { ClipboardPaste, ImagePlus, Link as LinkIcon, Loader2, Maximize2, RefreshCw, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { uploadImageWithFallback } from '@/services/imageUploadService';
import { cn } from '@/lib/utils';

interface ItemImageCellProps {
  value?: string | null;
  onChange: (url: string | null) => void;
  onView?: (url: string) => void;
  imageName: string;
  folder?: string;
  /** table: 112×56 tile; thumb: 56×40 tile for compact lists */
  size?: 'table' | 'thumb' | 'fill';
  label?: string;
}

/**
 * Billboard image tile. A click opens a small menu to view, replace, paste,
 * set a link or remove the image; a file can also be dropped straight on the tile.
 */
export const ItemImageCell: React.FC<ItemImageCellProps> = ({
  value, onChange, onView, imageName, folder, size = 'table', label = 'صورة اللوحة',
}) => {
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [showUrl, setShowUrl] = useState(false);
  const [url, setUrl] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const upload = async (file: File | null | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error('اختر ملف صورة'); return; }
    if (file.size > 25 * 1024 * 1024) { toast.error('حجم الصورة أكبر من 25MB'); return; }
    setOpen(false);
    setUploading(true);
    try {
      const name = imageName.toLowerCase().endsWith('.jpg') ? imageName : `${imageName}.jpg`;
      const uploaded = await uploadImageWithFallback(file, name, folder);
      onChange(uploaded);
      toast.success(value ? 'تم استبدال الصورة' : 'تمت إضافة الصورة');
    } catch (e: any) {
      toast.error(e?.message || 'تعذر رفع الصورة، حاول مجدداً');
    } finally {
      setUploading(false);
    }
  };

  const pasteFromClipboard = async () => {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find(t => t.startsWith('image/'));
        if (type) {
          const blob = await item.getType(type);
          await upload(new File([blob], `${imageName}.png`, { type }));
          return;
        }
      }
      toast.info('لا توجد صورة في الحافظة — انسخ صورة ثم حاول، أو اضغط Ctrl+V هنا');
    } catch {
      toast.info('اضغط Ctrl+V داخل هذه النافذة للصق الصورة');
    }
  };

  const applyUrl = () => {
    const v = url.trim();
    if (!/^https?:\/\//i.test(v)) { toast.error('أدخل رابطاً يبدأ بـ http'); return; }
    onChange(v);
    setUrl(''); setShowUrl(false); setOpen(false);
    toast.success('تم حفظ رابط الصورة');
  };

  const tile = size === 'table' ? 'h-14 w-28' : size === 'fill' ? 'h-full w-full rounded-none border-0' : 'h-10 w-14';

  return (
    <Popover open={open} onOpenChange={o => { setOpen(o); if (!o) setShowUrl(false); }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={e => e.stopPropagation()}
          onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragOver(true); } }}
          onDragLeave={() => setDragOver(false)}
          onDrop={e => {
            if (!e.dataTransfer.files?.length) return;
            e.preventDefault(); e.stopPropagation(); setDragOver(false);
            upload(e.dataTransfer.files[0]);
          }}
          disabled={uploading}
          aria-label={value ? `${label}: عرض أو استبدال` : `إضافة ${label}`}
          title={value ? 'انقر للعرض أو الاستبدال — أو اسحب صورة هنا' : 'انقر لإضافة صورة — أو اسحب صورة هنا'}
          className={cn(
            'group/img relative shrink-0 overflow-hidden rounded-lg outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-primary',
            tile,
            value ? 'border border-border' : 'border border-dashed border-border bg-muted/40 hover:border-primary hover:bg-primary/5',
            dragOver && 'ring-2 ring-primary'
          )}
        >
          {value ? (
            <>
              <img src={value} alt="" loading="lazy" className="h-full w-full object-cover"
                onError={e => { (e.target as HTMLImageElement).src = '/placeholder.svg'; }} />
              <span className="absolute inset-0 flex items-center justify-center gap-1 bg-black/50 text-[11px] font-semibold text-white opacity-0 transition-opacity group-hover/img:opacity-100 group-focus-visible/img:opacity-100">
                <RefreshCw className="h-3.5 w-3.5" />{size !== 'thumb' && 'تغيير'}
              </span>
            </>
          ) : (
            <span className="flex h-full w-full items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground group-hover/img:text-primary-text">
              <ImagePlus className="h-4 w-4" />{size !== 'thumb' && (size === 'fill' ? 'إضافة صورة' : 'إضافة')}
            </span>
          )}
          {uploading && (
            <span className="absolute inset-0 flex items-center justify-center bg-background/80">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
            </span>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="center"
        className="w-64 space-y-2 p-2.5"
        dir="rtl"
        onClick={e => e.stopPropagation()}
        onPaste={e => {
          const f = Array.from(e.clipboardData?.items || []).find(i => i.type.startsWith('image/'))?.getAsFile();
          if (f) { e.preventDefault(); upload(f); }
        }}
      >
        {value ? (
          <button type="button" onClick={() => { setOpen(false); onView?.(value); }}
            className="group/pv relative block h-32 w-full overflow-hidden rounded-md border border-border">
            <img src={value} alt={label} className="h-full w-full object-cover" />
            <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-white">
              <Maximize2 className="h-3 w-3" />عرض كامل
            </span>
          </button>
        ) : (
          <button type="button" onClick={() => fileRef.current?.click()}
            className="flex h-24 w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-xs text-muted-foreground hover:border-primary hover:text-primary-text">
            <Upload className="h-5 w-5" />
            اختر صورة أو اسحبها هنا
            <span className="text-[11px]">أو اضغط Ctrl+V للصق</span>
          </button>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => fileRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" />{value ? 'استبدال' : 'رفع صورة'}
          </Button>
          <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={pasteFromClipboard}>
            <ClipboardPaste className="h-3.5 w-3.5" />لصق
          </Button>
          <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => setShowUrl(s => !s)}>
            <LinkIcon className="h-3.5 w-3.5" />رابط
          </Button>
          {value ? (
            <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => { onChange(null); setOpen(false); toast.success('تمت إزالة الصورة'); }}>
              <Trash2 className="h-3.5 w-3.5" />إزالة
            </Button>
          ) : <span />}
        </div>

        {showUrl && (
          <div className="flex gap-1.5">
            <Input autoFocus dir="ltr" value={url} onChange={e => setUrl(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') applyUrl(); }}
              placeholder="https://…" aria-label="رابط الصورة" className="h-8 text-xs" />
            <Button size="sm" className="h-8 text-xs" onClick={applyUrl}>حفظ</Button>
          </div>
        )}

        <input ref={fileRef} type="file" accept="image/*" className="hidden" data-paste-self
          onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} />
      </PopoverContent>
    </Popover>
  );
};

export default ItemImageCell;
