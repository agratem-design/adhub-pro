import * as React from 'react';
import { ChevronDown, Check, X, Building2, User, Sparkles, Clock, Users } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { normalizeArabicKey, SuggestionOption } from '@/services/billingSuggestionsService';

export interface SuggestiveComboboxProps {
  value: string;
  onChange: (value: string) => void;
  options: SuggestionOption[];
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  type?: 'bank' | 'receiver' | 'general';
  disabled?: boolean;
  required?: boolean;
  emptyText?: string;
  title?: string;
  autoFocus?: boolean;
  allowCustom?: boolean;
}

export const SuggestiveCombobox = React.forwardRef<HTMLInputElement, SuggestiveComboboxProps>(
  (
    {
      value,
      onChange,
      options,
      placeholder = 'اختر أو اكتب...',
      className,
      inputClassName,
      type = 'general',
      disabled = false,
      required = false,
      emptyText = 'لا توجد خيارات مطابقة',
      title,
      autoFocus = false,
      allowCustom = true,
    },
    ref
  ) => {
    const [open, setOpen] = React.useState(false);
    const [searchQuery, setSearchQuery] = React.useState('');
    const inputRef = React.useRef<HTMLInputElement | null>(null);

    React.useImperativeHandle(ref, () => inputRef.current!);

    // تحديث نص البحث الموازي عند تغير القيمة الخارجية
    React.useEffect(() => {
      setSearchQuery(value || '');
    }, [value]);

    // تصفية الخيارات وفق نص البحث
    const filteredOptions = React.useMemo(() => {
      const q = normalizeArabicKey(searchQuery);
      if (!q) return options;
      return options.filter((opt) => normalizeArabicKey(opt.label).includes(q));
    }, [options, searchQuery]);

    // تجميع الخيارات لتنظيم العرض بوضوح
    const grouped = React.useMemo(() => {
      const frequent: SuggestionOption[] = [];
      const employees: SuggestionOption[] = [];
      const standard: SuggestionOption[] = [];
      const others: SuggestionOption[] = [];

      filteredOptions.forEach((opt) => {
        if (opt.group === 'frequent') frequent.push(opt);
        else if (opt.group === 'employees') employees.push(opt);
        else if (opt.group === 'standard') standard.push(opt);
        else others.push(opt);
      });

      return { frequent, employees, standard, others };
    }, [filteredOptions]);

    const handleSelect = (val: string) => {
      onChange(val);
      setSearchQuery(val);
      setOpen(false);
    };

    const handleClear = (e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
      onChange('');
      setSearchQuery('');
      if (inputRef.current) inputRef.current.focus();
    };

    const hasExactMatch = React.useMemo(() => {
      const q = normalizeArabicKey(searchQuery);
      return options.some((opt) => normalizeArabicKey(opt.value) === q);
    }, [options, searchQuery]);

    const defaultIcon = React.useMemo(() => {
      if (type === 'bank') return <Building2 className="h-4 w-4 text-primary shrink-0" />;
      if (type === 'receiver') return <User className="h-4 w-4 text-primary shrink-0" />;
      return null;
    }, [type]);

    return (
      <div className={cn('relative w-full text-right', className)} dir="rtl">
        <Popover
          open={open}
          onOpenChange={(nextOpen) => {
            setOpen(nextOpen);
            if (!nextOpen && !allowCustom) {
              setSearchQuery(value || '');
            }
          }}
        >
          <div className="relative flex items-center w-full">
            {defaultIcon && (
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none z-10 opacity-70">
                {defaultIcon}
              </span>
            )}

            <Input
              ref={inputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                setSearchQuery(val);
                if (allowCustom) {
                  onChange(val);
                } else if (!val.trim()) {
                  onChange('');
                } else {
                  const matched = options.find(
                    (opt) => normalizeArabicKey(opt.value) === normalizeArabicKey(val)
                  );
                  if (matched) onChange(matched.value);
                }
                if (!open) setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onClick={() => setOpen(true)}
              placeholder={placeholder}
              disabled={disabled}
              required={required}
              title={title}
              autoFocus={autoFocus}
              className={cn(
                'w-full bg-background/80 transition-all text-xs sm:text-sm pl-16',
                defaultIcon ? 'pr-8' : 'pr-3',
                inputClassName
              )}
            />

            <div className="absolute left-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5 z-10">
              {searchQuery && !disabled && (
                <button
                  type="button"
                  onClick={handleClear}
                  tabIndex={-1}
                  className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
                  title="مسح"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}

              <PopoverTrigger asChild>
                <button
                  type="button"
                  disabled={disabled}
                  tabIndex={-1}
                  className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
                  title="عرض الخيارات المتاحة"
                >
                  <ChevronDown
                    className={cn('h-4 w-4 transition-transform duration-200', open && 'rotate-180 text-primary')}
                  />
                </button>
              </PopoverTrigger>
            </div>
          </div>

          <PopoverContent
            align="start"
            sideOffset={4}
            className="w-[280px] sm:w-[320px] max-w-[90vw] p-1.5 z-[99999] rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl backdrop-blur-md"
            onOpenAutoFocus={(e) => e.preventDefault()}
          >
            {/* رأس القائمة */}
            <div className="px-2.5 py-1.5 mb-1 flex items-center justify-between border-b border-border/50 text-[11px] font-bold text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                {title || (type === 'bank' ? 'المصارف المعتمدة والسابقة' : type === 'receiver' ? 'المستلمون والموظفون' : 'خيارات سريعة')}
              </span>
              <span className="text-[10px] bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                {filteredOptions.length} خيار
              </span>
            </div>

            {/* إمكانية استخدام المدخل المخصص إذا كان جديداً */}
            {allowCustom && searchQuery.trim() && !hasExactMatch && (
              <div
                onClick={() => handleSelect(searchQuery.trim())}
                className="mb-1.5 flex items-center justify-between px-2.5 py-2 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary cursor-pointer text-xs font-semibold transition-colors"
              >
                <div className="flex items-center gap-2 truncate">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">استخدام كإدخال جديد: "{searchQuery.trim()}"</span>
                </div>
                <span className="text-[10px] bg-primary/20 px-1.5 py-0.5 rounded shrink-0">جديد</span>
              </div>
            )}

            <div className="max-h-56 overflow-y-auto space-y-2 py-0.5 text-xs">
              {/* قسم الأكثر استخداماً */}
              {grouped.frequent.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-bold text-muted-foreground flex items-center gap-1">
                    <Clock className="h-3 w-3 text-amber-500" />
                    الأكثر استخداماً
                  </div>
                  <div className="space-y-0.5">
                    {grouped.frequent.map((opt) => (
                      <OptionItem
                        key={opt.value}
                        option={opt}
                        isSelected={normalizeArabicKey(value) === normalizeArabicKey(opt.value)}
                        onSelect={handleSelect}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* قسم الموظفين */}
              {grouped.employees.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-bold text-muted-foreground flex items-center gap-1">
                    <Users className="h-3 w-3 text-emerald-500" />
                    فريق العمل / الموظفون
                  </div>
                  <div className="space-y-0.5">
                    {grouped.employees.map((opt) => (
                      <OptionItem
                        key={opt.value}
                        option={opt}
                        isSelected={normalizeArabicKey(value) === normalizeArabicKey(opt.value)}
                        onSelect={handleSelect}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* قسم المصارف المعتمدة */}
              {grouped.standard.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-bold text-muted-foreground flex items-center gap-1">
                    <Building2 className="h-3 w-3 text-blue-500" />
                    المصارف المعتمدة
                  </div>
                  <div className="space-y-0.5">
                    {grouped.standard.map((opt) => (
                      <OptionItem
                        key={opt.value}
                        option={opt}
                        isSelected={normalizeArabicKey(value) === normalizeArabicKey(opt.value)}
                        onSelect={handleSelect}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* خيارات أخرى */}
              {grouped.others.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-bold text-muted-foreground">خيارات سابقة</div>
                  <div className="space-y-0.5">
                    {grouped.others.map((opt) => (
                      <OptionItem
                        key={opt.value}
                        option={opt}
                        isSelected={normalizeArabicKey(value) === normalizeArabicKey(opt.value)}
                        onSelect={handleSelect}
                      />
                    ))}
                  </div>
                </div>
              )}

              {filteredOptions.length === 0 && !searchQuery.trim() && (
                <div className="py-4 text-center text-muted-foreground text-xs">{emptyText}</div>
              )}
            </div>
          </PopoverContent>
        </Popover>
      </div>
    );
  }
);

SuggestiveCombobox.displayName = 'SuggestiveCombobox';

function OptionItem({
  option,
  isSelected,
  onSelect,
}: {
  option: SuggestionOption;
  isSelected: boolean;
  onSelect: (val: string) => void;
}) {
  return (
    <div
      onClick={() => onSelect(option.value)}
      className={cn(
        'flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer select-none transition-colors',
        isSelected
          ? 'bg-primary/15 text-primary font-bold'
          : 'hover:bg-accent hover:text-accent-foreground text-foreground'
      )}
    >
      <div className="flex items-center gap-2 truncate">
        {isSelected ? (
          <Check className="h-3.5 w-3.5 text-primary shrink-0" />
        ) : (
          <span className="w-3.5 h-3.5 shrink-0 rounded-full border border-border/80 opacity-40" />
        )}
        <span className="truncate">{option.label}</span>
      </div>

      {option.badge && (
        <span
          className={cn(
            'text-[10px] px-1.5 py-0.2 rounded font-medium shrink-0',
            option.group === 'employees'
              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
              : option.group === 'frequent'
              ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
              : 'bg-muted text-muted-foreground'
          )}
        >
          {option.badge}
        </span>
      )}
    </div>
  );
}
