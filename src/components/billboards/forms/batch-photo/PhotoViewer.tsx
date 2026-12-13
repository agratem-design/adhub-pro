import React, { useEffect, useState } from 'react';
import { Clock, Compass, Maximize2, Minus, Plus, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { PhotoItem } from './types';

interface PhotoViewerProps {
  item: PhotoItem;
  onExpand: () => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Field photo with zoom, full-screen view and the metadata read from the file. */
export const PhotoViewer: React.FC<PhotoViewerProps> = ({ item, onExpand }) => {
  const [zoom, setZoom] = useState(1);
  const [origin, setOrigin] = useState('50% 50%');

  useEffect(() => {
    setZoom(1);
    setOrigin('50% 50%');
  }, [item.id]);

  const clamp = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 10) / 10));
  const date = item.capturedAt ? formatDate(item.capturedAt) : null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div
        className="group relative min-h-[280px] flex-1 overflow-hidden rounded-xl border border-border bg-muted"
        onWheel={e => setZoom(z => clamp(z + (e.deltaY < 0 ? 0.25 : -0.25)))}
        onMouseMove={e => {
          if (zoom === 1) return;
          const r = e.currentTarget.getBoundingClientRect();
          setOrigin(`${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`);
        }}
      >
        <img
          src={item.previewUrl}
          alt={item.fileName}
          style={{ transform: `scale(${zoom})`, transformOrigin: origin }}
          className="absolute inset-0 h-full w-full object-contain transition-transform duration-150"
          draggable={false}
        />
        <div className="absolute bottom-2 start-2 flex items-center gap-1 rounded-lg border border-border bg-background/95 p-1 shadow">
          <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label="تكبير"
            onClick={() => setZoom(z => clamp(z + 0.5))}>
            <Plus className="h-4 w-4" />
          </Button>
          <button type="button" onClick={() => setZoom(1)} className="min-w-[3rem] text-center font-mono text-xs font-semibold" title="إعادة الحجم">
            {Math.round(zoom * 100)}%
          </button>
          <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label="تصغير"
            onClick={() => setZoom(z => clamp(z - 0.5))}>
            <Minus className="h-4 w-4" />
          </Button>
          <span className="mx-0.5 h-5 w-px bg-border" />
          <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label="عرض بملء الشاشة"
            onClick={onExpand}>
            <Maximize2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Metadata read from the file */}
      <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5" />
          <dt className="sr-only">وقت التصوير</dt>
          <dd dir="ltr" className="font-medium text-foreground">{date ?? '—'}</dd>
        </div>
        <div className="flex items-center gap-1.5">
          <Smartphone className="h-3.5 w-3.5" />
          <dt className="sr-only">الجهاز</dt>
          <dd dir="ltr" className="font-medium text-foreground">{item.deviceModel ?? '—'}</dd>
        </div>
        {item.direction != null && (
          <div className="flex items-center gap-1.5">
            <Compass className="h-3.5 w-3.5" />
            <dt>الاتجاه</dt>
            <dd className="font-medium text-foreground">{item.direction}°</dd>
          </div>
        )}
        <div className="ms-auto truncate font-mono" title={item.fileName}>
          {item.fileSizeMB}
        </div>
      </dl>

    </div>
  );
};

export default PhotoViewer;
