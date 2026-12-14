import React, { useEffect, useRef } from 'react';
import { GripVertical, ImageIcon, MapPin, MapPinOff, Pencil, Tag, Trash2 } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';

export interface OrganizerListItem {
  sequence_number: number;
  billboard_name?: string;
  location_text: string;
  nearest_landmark: string;
  latitude: number | null;
  longitude: number | null;
  size: string;
  faces_count?: string;
  status?: string;
  image_url?: string | null;
  municipality?: string;
}

interface OrganizerItemListProps {
  items: OrganizerListItem[];
  activeSeq: number | null;
  selected: Set<number>;
  onActivate: (item: OrganizerListItem) => void;
  onToggleSelect: (seq: number, checked: boolean) => void;
  onEdit: (item: OrganizerListItem) => void;
  onQuickName: (seq: number) => void;
  onRemove: (seq: number) => void;
  drag: {
    onDragStart: (e: React.DragEvent, seq: number) => void;
    onDragEnter: (seq: number) => void;
    onDragEnd: () => void;
    onDrop: (e: React.DragEvent, seq: number) => void;
    isDragging: () => boolean;
  };
  municipalityColor?: (name: string) => string;
  /** custom image tile (e.g. click to add/replace) */
  renderImage?: (item: OrganizerListItem) => React.ReactNode;
}

/**
 * Compact one-line-per-billboard list used next to the map.
 * Click a row to show it on the map; edit, name or remove from the row actions.
 */
export const OrganizerItemList: React.FC<OrganizerItemListProps> = ({
  items, activeSeq, selected, onActivate, onToggleSelect, onEdit, onQuickName, onRemove, drag, municipalityColor, renderImage,
}) => {
  const activeRef = useRef<HTMLLIElement>(null);

  // keep the active row visible when it is chosen from the map
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activeSeq]);

  return (
    <ul className="divide-y divide-border" role="listbox" aria-label="لوحات المجموعة">
      {items.map(item => {
        const name = item.location_text || item.billboard_name || '';
        const hasCoords = item.latitude != null && item.longitude != null;
        const active = item.sequence_number === activeSeq;
        const isSelected = selected.has(item.sequence_number);
        const missing = !name.trim() || !item.nearest_landmark?.trim();
        return (
          <li
            key={item.sequence_number}
            ref={active ? activeRef : undefined}
            role="option"
            aria-selected={active}
            tabIndex={0}
            onClick={() => onActivate(item)}
            onKeyDown={e => {
              if (e.key === 'Enter') onActivate(item);
              if (e.key === 'F2') onQuickName(item.sequence_number);
            }}
            onDragEnter={() => drag.onDragEnter(item.sequence_number)}
            onDragOver={e => { if (drag.isDragging()) e.preventDefault(); }}
            onDrop={e => drag.onDrop(e, item.sequence_number)}
            className={cn(
              'group flex cursor-pointer items-center gap-2.5 px-3 py-2 outline-none transition-colors',
              'focus-visible:bg-muted/60',
              active ? 'bg-primary/10 shadow-[inset_-3px_0_0_hsl(var(--primary))]' : isSelected ? 'bg-primary/5' : 'hover:bg-muted/40'
            )}
          >
            <button
              type="button"
              draggable
              onDragStart={e => drag.onDragStart(e, item.sequence_number)}
              onDragEnd={drag.onDragEnd}
              onClick={e => e.stopPropagation()}
              aria-label={`اسحب لتغيير ترتيب اللوحة ${item.sequence_number}`}
              className="hidden cursor-grab rounded p-0.5 text-muted-foreground hover:text-foreground active:cursor-grabbing sm:block"
            >
              <GripVertical className="h-4 w-4" />
            </button>
            <span onClick={e => e.stopPropagation()} className="flex">
              <Checkbox
                checked={isSelected}
                onCheckedChange={v => onToggleSelect(item.sequence_number, v === true)}
                aria-label={`تحديد اللوحة ${item.sequence_number}`}
              />
            </span>

            <span
              className="flex h-7 min-w-[2rem] shrink-0 items-center justify-center rounded-md px-1 font-mono text-xs font-bold text-white"
              style={{ backgroundColor: municipalityColor && item.municipality ? municipalityColor(item.municipality) : 'hsl(var(--muted-foreground))' }}
            >
              {item.sequence_number}
            </span>

            {renderImage ? <span onClick={e => e.stopPropagation()} className="flex">{renderImage(item)}</span> : <div className="h-10 w-14 shrink-0 overflow-hidden rounded-md bg-muted">
              {item.image_url ? (
                <img src={item.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-muted-foreground/50">
                  <ImageIcon className="h-4 w-4" />
                </div>
              )}
            </div>}

            <div className="min-w-0 flex-1">
              <p className={cn('truncate text-sm font-semibold', !name && 'italic text-muted-foreground')} title={name}>
                {name || 'بدون اسم'}
              </p>
              <p className={cn('truncate text-xs', item.nearest_landmark ? 'text-muted-foreground' : 'italic text-amber-600 dark:text-amber-400')} title={item.nearest_landmark}>
                {item.nearest_landmark || 'بدون نقطة دالة'}
              </p>
              {(item.municipality || (item.billboard_name && item.billboard_name !== name)) && (
                <p className="truncate text-[11px] text-muted-foreground/80">
                  {[item.billboard_name && item.billboard_name !== name ? item.billboard_name : '', item.municipality].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>

            <div className="hidden shrink-0 flex-col items-end gap-0.5 md:flex">
              <span className="flex items-center gap-1">
                <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold">{item.size || '—'}</span>
                {item.faces_count && <span className="text-[11px] text-muted-foreground">{item.faces_count === 'وجه' ? 'وجه' : 'وجهين'}</span>}
              </span>
              {item.status && <span className="max-w-[6rem] truncate text-[11px] text-muted-foreground">{item.status}</span>}
            </div>

            <span title={hasCoords ? 'له إحداثيات' : 'بدون إحداثيات'} className="shrink-0">
              {hasCoords ? <MapPin className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> : <MapPinOff className="h-4 w-4 text-destructive" />}
            </span>

            <div className="flex shrink-0 items-center opacity-70 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
              <button type="button" onClick={e => { e.stopPropagation(); onQuickName(item.sequence_number); }}
                title="تسمية من الخريطة (F2)" aria-label={`تسمية اللوحة ${item.sequence_number}`}
                className={cn('rounded-md p-1.5 hover:bg-muted', missing ? 'text-primary-text' : 'text-muted-foreground hover:text-foreground')}>
                <Tag className="h-4 w-4" />
              </button>
              <button type="button" onClick={e => { e.stopPropagation(); onEdit(item); }}
                title="تعديل البيانات" aria-label={`تعديل اللوحة ${item.sequence_number}`}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">
                <Pencil className="h-4 w-4" />
              </button>
              <button type="button" onClick={e => { e.stopPropagation(); onRemove(item.sequence_number); }}
                title="حذف من المجموعة" aria-label={`حذف اللوحة ${item.sequence_number}`}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
};

export default OrganizerItemList;
