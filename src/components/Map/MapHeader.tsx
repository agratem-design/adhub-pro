import { memo } from 'react';
import { MapPin } from 'lucide-react';

interface MapHeaderProps {
  billboardCount: number;
  className?: string;
  compact?: boolean;
}

const MapHeader = memo(function MapHeader({ billboardCount, className = '', compact = false }: MapHeaderProps) {
  if (compact) {
    return (
      <div
        className={`inline-flex h-10 sm:h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-card/95 px-2.5 text-xs font-semibold text-card-foreground shadow-md backdrop-blur-sm font-tajawal ${className}`}
        role="status"
        aria-label={`${billboardCount} لوحة معروضة`}
      >
        <MapPin className="h-4 w-4 text-primary-text" />
        <span className="font-manrope text-sm font-bold text-foreground">{billboardCount}</span>
        <span className="text-muted-foreground">لوحة</span>
      </div>
    );
  }

  return (
    <div className={`flex items-center justify-end gap-3 font-tajawal ${className}`}>
      <div className="text-right">
        <h1 className="text-lg md:text-xl font-bold text-foreground">خريطة المواقع الإعلانية</h1>
        <p className="text-xs text-muted-foreground">
          عرض <span className="font-manrope font-bold text-primary-text">{billboardCount}</span> موقع إعلاني
        </p>
      </div>
      <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card">
        <MapPin className="h-5 w-5 text-primary-text" />
      </div>
    </div>
  );
});

export default MapHeader;
