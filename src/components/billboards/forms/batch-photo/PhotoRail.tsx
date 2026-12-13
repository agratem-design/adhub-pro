import React from 'react';
import { Loader2, MapPin, MapPinOff, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PhotoItem } from './types';

interface PhotoRailProps {
  items: PhotoItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onAdd: () => void;
  disabled?: boolean;
}

/** List of picked photos with a clear location status for each one. */
export const PhotoRail: React.FC<PhotoRailProps> = ({ items, selectedId, onSelect, onRemove, onAdd, disabled }) => (
  <div className="flex min-h-0 flex-col gap-2">
    <div className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-y-auto lg:overflow-x-visible lg:pb-0 lg:pe-1">
      {items.map((item, idx) => {
        const active = item.id === selectedId;
        return (
          <div
            key={item.id}
            role="button"
            tabIndex={0}
            onClick={() => onSelect(item.id)}
            onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && onSelect(item.id)}
            className={cn(
              'group relative flex w-56 shrink-0 cursor-pointer items-center gap-2.5 rounded-xl border p-2 text-start transition-colors lg:w-full',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              active ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-muted/60'
            )}
          >
            <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-muted">
              <img src={item.previewUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
              <span className="absolute bottom-0.5 start-0.5 rounded bg-background/90 px-1 font-mono text-[10px] font-bold">
                {idx + 1}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-foreground" title={item.district}>
                {item.district}
              </p>
              <p
                className={cn(
                  'mt-0.5 flex items-center gap-1 text-[11px] font-medium',
                  item.hasGps ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'
                )}
              >
                {item.isGeocoding ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : item.hasGps ? (
                  <MapPin className="h-3 w-3" />
                ) : (
                  <MapPinOff className="h-3 w-3" />
                )}
                {item.hasGps ? 'الموقع محدد' : 'بدون موقع'}
              </p>
            </div>
            {!disabled && (
              <button
                type="button"
                aria-label={`إزالة الصورة ${idx + 1}`}
                onClick={e => {
                  e.stopPropagation();
                  onRemove(item.id);
                }}
                className="rounded-md p-1 text-muted-foreground opacity-60 transition hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        );
      })}
      {!disabled && (
        <button
          type="button"
          onClick={onAdd}
          className="flex w-40 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-dashed border-border p-3 text-xs font-semibold text-muted-foreground transition-colors hover:border-primary hover:text-primary lg:w-full"
        >
          <Plus className="h-4 w-4" />
          إضافة صور
        </button>
      )}
    </div>
  </div>
);

export default PhotoRail;
