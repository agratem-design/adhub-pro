import { memo, useEffect, useRef, useState } from 'react';
import { Building2, ChevronDown, ListFilter } from 'lucide-react';
import type { Billboard } from '@/types';
import { STATUS_PALETTE } from '@/lib/billboardStatusPalette';
import { MAP_SURFACE, useMapDismiss } from './mapUi';

interface MapLegendProps {
  billboards: Billboard[];
  className?: string;
  collapsed?: boolean;
  activeStatuses?: string[];
  onToggleStatus?: (statusKey: string) => void;
}

const STATUS_ITEMS = (['available', 'rented', 'reserved', 'maintenance'] as const).map(key => ({
  key,
  label: STATUS_PALETTE[key].label,
  color: STATUS_PALETTE[key].hex,
}));

/** دليل الخريطة: زر صغير يفتح لوحة تصفية بالحالة؛ يُغلق بـ Escape أو بالنقر خارجه */
const MapLegend = memo(function MapLegend({
  billboards,
  className = '',
  collapsed: initialCollapsed = true,
  activeStatuses,
  onToggleStatus,
}: MapLegendProps) {
  const [isCollapsed, setIsCollapsed] = useState(initialCollapsed);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setIsCollapsed(initialCollapsed);
  }, [initialCollapsed]);

  useMapDismiss(panelRef, () => setIsCollapsed(true), !isCollapsed, 'legend');

  const hasComparison = billboards.some(b => (b as any).isComparison || (b as any).isFaded);
  const isFiltered = Boolean(activeStatuses && activeStatuses.length > 0);

  if (isCollapsed) {
    return (
      <button
        type="button"
        onClick={() => setIsCollapsed(false)}
        data-dismiss-ignore="legend"
        aria-expanded={false}
        aria-label="عرض دليل الخريطة"
        className={`${MAP_SURFACE} inline-flex h-10 sm:h-9 items-center gap-2 rounded-lg px-2.5 text-xs font-semibold font-tajawal transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${className}`}
      >
        <ListFilter className="h-4 w-4 text-primary-text" />
        <span>دليل الخريطة</span>
        <span className="flex gap-0.5" aria-hidden>
          {STATUS_ITEMS.map(item => (
            <span key={item.key} className="h-1.5 w-1.5 rounded-full" style={{ background: item.color }} />
          ))}
        </span>
        {isFiltered && <span className="rounded bg-primary px-1 font-manrope text-[10px] text-primary-foreground">{activeStatuses!.length}</span>}
      </button>
    );
  }

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="دليل الخريطة"
      dir="rtl"
      className={`${MAP_SURFACE} w-44 rounded-lg p-1.5 font-tajawal animate-in fade-in-0 zoom-in-95 duration-150 motion-reduce:animate-none ${className}`}
    >
      <div className="mb-1 flex items-center justify-between border-b border-border px-1.5 pb-1.5">
        <span className="text-xs font-bold">دليل الخريطة</span>
        <button
          type="button"
          onClick={() => setIsCollapsed(true)}
          aria-label="طي الدليل"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-0.5">
        {STATUS_ITEMS.map(item => {
          const isActive = isFiltered ? activeStatuses!.includes(item.key) : false;
          const dim = isFiltered && !isActive;
          return (
            <button
              type="button"
              key={item.key}
              onClick={() => onToggleStatus?.(item.key)}
              aria-pressed={isActive}
              className={`flex h-8 w-full items-center gap-2 rounded-md px-2 text-right text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isActive ? 'bg-primary/15 font-bold text-primary-text' : 'hover:bg-muted'
              } ${dim ? 'opacity-50' : ''}`}
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: item.color }} />
              <span className="flex-1">{item.label}</span>
            </button>
          );
        })}
        {hasComparison && (
          <div className="flex h-8 items-center gap-2 px-2 text-xs text-muted-foreground">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-muted-foreground/60 bg-muted-foreground/30" />
            <span>لوحة مقارنة</span>
          </div>
        )}
      </div>

      <div className="mt-1 flex items-center gap-2 border-t border-border px-2 pt-1.5 text-xs text-muted-foreground">
        <Building2 className="h-3.5 w-3.5 text-primary-text" />
        <span>مقر الشركة</span>
      </div>
      <p className="px-2 pt-1 text-[10px] text-muted-foreground">اضغط على حالة لتصفية الدبابيس</p>
    </div>
  );
});

export default MapLegend;
