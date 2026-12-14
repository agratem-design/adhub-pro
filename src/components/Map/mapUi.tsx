import { createContext, forwardRef, useContext, useEffect, useRef, type ReactNode } from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * أدوات واجهة موحدة لكل خرائط النظام:
 * أزرار أيقونية مربعة بحجم ثابت، مجموعات أزرار، ولوحات منبثقة تُغلق بـ Escape أو بالنقر خارجها.
 * الألوان من رموز الثيم فقط لتعمل في الوضعين الفاتح والداكن.
 */

/** العنصر الذي تُعرض فيه التلميحات (حاوية الخريطة)، كي تظهر أيضاً في وضع ملء الشاشة */
export const MapPortalContext = createContext<HTMLElement | null>(null);

/** سطح عائم موحد فوق الخريطة */
export const MAP_SURFACE = 'bg-card/95 text-card-foreground border border-border shadow-md backdrop-blur-sm';

/** حجم زر أيقوني موحد: 40px على اللمس، 36px على الحاسوب */
export const MAP_BTN_SIZE = 'h-10 w-10 sm:h-9 sm:w-9';

type Side = 'top' | 'bottom' | 'left' | 'right';

interface MapTooltipProps {
  label: ReactNode;
  side?: Side;
  children: ReactNode;
}

export function MapTooltip({ label, side = 'left', children }: MapTooltipProps) {
  const container = useContext(MapPortalContext);
  return (
    <TooltipPrimitive.Root delayDuration={250}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal container={container || undefined}>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={6}
          collisionPadding={8}
          className="pointer-events-none z-[10060] max-w-[16rem] rounded-md border border-border bg-popover px-2.5 py-1.5 text-right font-tajawal text-xs font-semibold text-popover-foreground shadow-md animate-in fade-in-0 zoom-in-95 motion-reduce:animate-none"
        >
          {label}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

export function MapTooltipProvider({ children }: { children: ReactNode }) {
  return <TooltipPrimitive.Provider delayDuration={250} skipDelayDuration={100}>{children}</TooltipPrimitive.Provider>;
}

interface MapIconButtonProps {
  label: string;
  icon: ReactNode;
  onClick?: () => void;
  /** حالة تشغيل لزر تبديل (يضيف aria-pressed) */
  active?: boolean;
  /** زر خطر (حذف...) */
  tone?: 'default' | 'danger';
  side?: Side;
  disabled?: boolean;
  className?: string;
  /** معرف يتجاهله الإغلاق بالنقر الخارجي للوحة المرتبطة بهذا الزر */
  dismissIgnore?: string;
  /** يُعرض في التلميح بجانب الاسم، مثل اختصار لوحة المفاتيح */
  hint?: string;
}

export const MapIconButton = forwardRef<HTMLButtonElement, MapIconButtonProps>(function MapIconButton(
  { label, icon, onClick, active, tone = 'default', side = 'left', disabled, className, dismissIgnore, hint },
  ref,
) {
  return (
    <MapTooltip label={hint ? <span className="flex items-center gap-2">{label}<kbd className="rounded border border-border bg-muted px-1 font-manrope text-[10px] text-muted-foreground">{hint}</kbd></span> : label} side={side}>
      <button
        ref={ref}
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-pressed={active === undefined ? undefined : active}
        data-dismiss-ignore={dismissIgnore}
        className={cn(
          MAP_BTN_SIZE,
          'inline-flex shrink-0 items-center justify-center rounded-md transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-card',
          'disabled:pointer-events-none disabled:opacity-40 [&_svg]:h-[18px] [&_svg]:w-[18px]',
          active
            ? 'bg-primary text-primary-foreground hover:bg-primary/90'
            : tone === 'danger'
              ? 'text-destructive hover:bg-destructive/10'
              : 'text-foreground/80 hover:bg-muted hover:text-foreground',
          className,
        )}
      >
        {icon}
      </button>
    </MapTooltip>
  );
});

/** مجموعة أزرار متجاورة داخل سطح واحد */
export function MapControlGroup({ children, orientation = 'vertical', className }: { children: ReactNode; orientation?: 'vertical' | 'horizontal'; className?: string }) {
  return (
    <div
      role="group"
      className={cn(
        MAP_SURFACE,
        'flex rounded-lg p-0.5 gap-0.5',
        orientation === 'vertical' ? 'flex-col' : 'flex-row items-center',
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * إغلاق عند Escape أو عند الضغط خارج العنصر.
 * العناصر التي تحمل data-dismiss-ignore=<ignoreKey> (مثل زر الفتح) لا تُغلق اللوحة.
 */
export function useMapDismiss(ref: React.RefObject<HTMLElement | null>, onClose: () => void, enabled: boolean, ignoreKey?: string, closeOnOutside = true) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); }
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target || !ref.current) return;
      if (ref.current.contains(target)) return;
      if (ignoreKey && target.closest?.(`[data-dismiss-ignore="${ignoreKey}"]`)) return;
      // عناصر منبثقة من مكتبات أخرى (قوائم، تلميحات) لا تُعد نقراً خارجياً
      if (target.closest?.('[data-radix-popper-content-wrapper]')) return;
      closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    if (closeOnOutside) document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [enabled, ref, ignoreKey, closeOnOutside]);
}

interface MapPanelProps {
  title: ReactNode;
  icon?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  /** مفتاح زر الفتح الذي لا يُعد نقراً خارجياً */
  ignoreKey?: string;
  id?: string;
}

/** لوحة عائمة موحدة: رأس بعنوان وزر إغلاق، ومحتوى قابل للتمرير */
export function MapPanel({ title, icon, onClose, children, className, ignoreKey, id }: MapPanelProps) {
  const ref = useRef<HTMLDivElement>(null);
  useMapDismiss(ref, onClose, true, ignoreKey);
  return (
    <div
      ref={ref}
      id={id}
      role="dialog"
      aria-label={typeof title === 'string' ? title : undefined}
      dir="rtl"
      className={cn(MAP_SURFACE, 'pointer-events-auto flex flex-col overflow-hidden rounded-lg font-tajawal animate-in fade-in-0 zoom-in-95 duration-150 motion-reduce:animate-none', className)}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h4 className="flex min-w-0 items-center gap-1.5 truncate text-xs font-bold text-foreground">
          {icon && <span className="text-primary-text [&_svg]:h-4 [&_svg]:w-4">{icon}</span>}
          {title}
        </h4>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">{children}</div>
    </div>
  );
}

/** عنصر اختيار داخل اللوحات (طبقة، مزود...) */
export function MapOption({ label, selected, onClick, icon, trailing }: { label: ReactNode; selected?: boolean; onClick: () => void; icon?: ReactNode; trailing?: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        'flex h-9 w-full items-center gap-2 rounded-md px-2.5 text-right text-xs font-semibold transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        selected ? 'bg-primary/15 text-primary-text' : 'text-foreground/85 hover:bg-muted',
      )}
    >
      {icon && <span className="shrink-0 [&_svg]:h-4 [&_svg]:w-4">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {trailing}
    </button>
  );
}

/** مفتاح تشغيل/إيقاف صغير داخل اللوحات */
export function MapSwitchRow({ label, checked, onChange, icon }: { label: ReactNode; checked: boolean; onChange: () => void; icon?: ReactNode }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      className="flex h-9 w-full items-center gap-2 rounded-md px-2.5 text-right text-xs font-semibold text-foreground/85 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {icon && <span className="shrink-0 text-muted-foreground [&_svg]:h-4 [&_svg]:w-4">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className={cn('relative h-4 w-7 shrink-0 rounded-full transition-colors', checked ? 'bg-primary' : 'bg-muted-foreground/30')}>
        <span className={cn('absolute top-0.5 h-3 w-3 rounded-full bg-background shadow transition-all', checked ? 'left-0.5' : 'left-3.5')} />
      </span>
    </button>
  );
}

export function MapPanelSection({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-0.5 border-b border-border/60 pb-1.5 mb-1.5 last:mb-0 last:border-0 last:pb-0">
      {title && <div className="px-2.5 pb-1 pt-0.5 text-[11px] font-semibold text-muted-foreground">{title}</div>}
      {children}
    </div>
  );
}

/** شريحة تصفية صغيرة */
export function MapChip({ label, active, onClick, dotClass }: { label: ReactNode; active?: boolean; onClick: () => void; dotClass?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2 text-[11px] font-semibold transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        active
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-border bg-card/95 text-foreground/80 backdrop-blur-sm hover:bg-muted',
      )}
    >
      {dotClass && <span className={cn('h-1.5 w-1.5 rounded-full', dotClass)} />}
      {label}
    </button>
  );
}
