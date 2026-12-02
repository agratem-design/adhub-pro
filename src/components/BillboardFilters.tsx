import React, { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { SearchInputWithHistory } from '@/components/ui/SearchInputWithHistory';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList, CommandEmpty } from '@/components/ui/command';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import MultiSelect from '@/components/ui/multi-select';
import { 
  Filter, Search, LayoutGrid, MapPin, Maximize2, Building2, Megaphone, Users, FileText, X, 
  ChevronDown, ChevronUp, Sparkles, SlidersHorizontal, Check, RotateCcw,
  CircleCheck, Clock, Ban, Wrench, Eye, EyeOff, Handshake, AlertTriangle, CalendarPlus
} from 'lucide-react';
import { cn } from '@/lib/utils';

export interface OwnerCompanyOption {
  id: string;
  name: string;
  brand_color?: string | null;
  logo_url?: string | null;
}

interface BillboardFiltersProps {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  selectedStatuses: string[];
  setSelectedStatuses: (statuses: string[]) => void;
  selectedCities: string[];
  setSelectedCities: (cities: string[]) => void;
  selectedSizes: string[];
  setSelectedSizes: (sizes: string[]) => void;
  selectedMunicipalities: string[];
  setSelectedMunicipalities: (municipalities: string[]) => void;
  selectedDistricts: string[];
  setSelectedDistricts: (districts: string[]) => void;
  selectedAdTypes: string[];
  setSelectedAdTypes: (adTypes: string[]) => void;
  selectedCustomers: string[];
  setSelectedCustomers: (customers: string[]) => void;
  selectedContractNumbers: string[];
  setSelectedContractNumbers: (contractNumbers: string[]) => void;
  selectedOwnerCompanies?: string[];
  setSelectedOwnerCompanies?: (companies: string[]) => void;
  ownerCompanies?: OwnerCompanyOption[];
  showHidden?: boolean;
  setShowHidden?: (show: boolean) => void;
  /** فلتر آخر اللوحات المضافة: '' | '7' | '30' | '90' (أيام) | 'last50' */
  recentAdded?: string;
  setRecentAdded?: (value: string) => void;
  cities: string[];
  billboardSizes: string[];
  billboardMunicipalities: string[];
  billboardDistricts?: string[];
  uniqueAdTypes: string[];
  uniqueCustomers: string[];
  uniqueContractNumbers: string[];
  billboards?: any[];
  isMapOpen?: boolean;
}

// ✅ مكون فلتر مخصص مع تصميم محسن
interface FilterChipProps {
  label: string;
  icon: React.ReactNode;
  isActive: boolean;
  count?: number;
  onClick: () => void;
  color?: 'default' | 'success' | 'warning' | 'danger' | 'info';
}

const FilterChip: React.FC<FilterChipProps> = ({ label, icon, isActive, count, onClick, color = 'default' }) => {
  const colorClasses = {
    default: isActive ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/25' : 'bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground',
    success: isActive ? 'bg-green-500 text-white shadow-lg shadow-green-500/25' : 'bg-green-500/10 hover:bg-green-500/20 text-green-600',
    warning: isActive ? 'bg-orange-500 text-white shadow-lg shadow-orange-500/25' : 'bg-orange-500/10 hover:bg-orange-500/20 text-orange-600',
    danger: isActive ? 'bg-red-500 text-white shadow-lg shadow-red-500/25' : 'bg-red-500/10 hover:bg-red-500/20 text-red-600',
    info: isActive ? 'bg-blue-500 text-white shadow-lg shadow-blue-500/25' : 'bg-blue-500/10 hover:bg-blue-500/20 text-blue-600',
  };

  return (
    <button
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-300",
        "border border-transparent hover:scale-[1.02] active:scale-[0.98]",
        colorClasses[color]
      )}
    >
      <span className="flex-shrink-0">{icon}</span>
      <span>{label}</span>
      {count !== undefined && count > 0 && (
        <Badge variant="secondary" className={cn(
          "h-5 min-w-5 px-1.5 text-xs rounded-full",
          isActive ? "bg-white/20 text-inherit" : "bg-foreground/10"
        )}>
          {count}
        </Badge>
      )}
    </button>
  );
};

// ✅ مكون حالة سريعة
interface QuickStatusProps {
  label: string;
  value: string;
  icon: React.ReactNode;
  isActive: boolean;
  onClick: () => void;
  variant: 'success' | 'warning' | 'danger' | 'info' | 'muted';
}

const QuickStatus: React.FC<QuickStatusProps> = ({ label, icon, isActive, onClick, variant }) => {
  // لون الأيقونة فقط يدل على الحالة؛ الخلفية محايدة، والمفعّل باللون الأساسي
  const iconTone = {
    success: 'text-emerald-500',
    warning: 'text-amber-500',
    danger: 'text-rose-500',
    info: 'text-slate-400',
    muted: 'text-muted-foreground',
  };
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isActive}
      className={cn(
        "inline-flex h-8 cursor-pointer select-none items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors",
        isActive
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-card text-foreground/85 hover:bg-muted"
      )}
    >
      <span className={cn('[&_svg]:h-3.5 [&_svg]:w-3.5', isActive ? 'text-primary-foreground' : iconTone[variant])}>{icon}</span>
      <span>{label}</span>
      {isActive && <Check className="h-3.5 w-3.5" />}
    </button>
  );
};

export const RECENT_ADDED_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '7', label: 'آخر 7 أيام' },
  { value: '30', label: 'آخر 30 يوم' },
  { value: '90', label: 'آخر 90 يوم' },
  { value: 'last50', label: 'آخر 50 لوحة' },
];

export const BillboardFilters: React.FC<BillboardFiltersProps> = ({
  searchQuery,
  setSearchQuery,
  selectedStatuses,
  setSelectedStatuses,
  selectedCities,
  setSelectedCities,
  selectedSizes,
  setSelectedSizes,
  selectedMunicipalities,
  setSelectedMunicipalities,
  selectedDistricts,
  setSelectedDistricts,
  selectedAdTypes,
  setSelectedAdTypes,
  selectedCustomers,
  setSelectedCustomers,
  selectedContractNumbers,
  setSelectedContractNumbers,
  selectedOwnerCompanies = [],
  setSelectedOwnerCompanies,
  ownerCompanies = [],
  showHidden = false,
  setShowHidden,
  recentAdded = '',
  setRecentAdded,
  cities = [],
  billboardSizes = [],
  billboardMunicipalities = [],
  billboardDistricts = [],
  uniqueAdTypes = [],
  uniqueCustomers = [],
  uniqueContractNumbers = [],
  billboards = [],
  isMapOpen = false,
}) => {
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [recentOpen, setRecentOpen] = useState(false);
  const recentLabel = RECENT_ADDED_OPTIONS.find(o => o.value === recentAdded)?.label;

  // ✅ حساب عدد لوحات كل شركة مالكة واللوحات غير المعينة
  const { companyCounts, unassignedCount } = React.useMemo(() => {
    const counts: Record<string, number> = {};
    let unassigned = 0;
    (billboards || []).forEach((b: any) => {
      const ownId = String(b.own_company_id || b.own_company?.id || '').trim();
      if (ownId) {
        counts[ownId] = (counts[ownId] || 0) + 1;
      } else {
        unassigned++;
      }
    });
    return { companyCounts: counts, unassignedCount: unassigned };
  }, [billboards]);

  // ✅ خيارات الشركات للقائمة المنسدلة المتقدمة مع أعداد اللوحات
  const ownerCompanyOptions = React.useMemo(() => {
    const opts: Array<{ label: string; value: string }> = [];
    if (unassignedCount > 0 || ownerCompanies.length > 0) {
      opts.push({ label: `بدون شركة مالكة (${unassignedCount})`, value: 'none' });
    }
    ownerCompanies.forEach(c => {
      const count = companyCounts[c.id] || 0;
      opts.push({
        label: `${c.name}${count > 0 ? ` (${count})` : ''}`,
        value: c.id
      });
    });
    return opts;
  }, [ownerCompanies, unassignedCount, companyCounts]);

  // ✅ طي الفلاتر تلقائياً عند فتح الخريطة لتوفير مساحة كاملة للخريطة
  React.useEffect(() => {
    if (isMapOpen) {
      setIsAdvancedOpen(false);
    }
  }, [isMapOpen]);

  // ✅ فرز أرقام العقود تنازلياً مع إزالة القيم الفارغة
  const sortedContractNumbers = React.useMemo(() => {
    return [...(uniqueContractNumbers || [])]
      .filter(c => c && String(c).trim())
      .sort((a, b) => {
        const numA = parseInt(String(a), 10);
        const numB = parseInt(String(b), 10);
        if (!isNaN(numA) && !isNaN(numB)) {
          return numB - numA;
        }
        return String(a).localeCompare(String(b), 'ar', { numeric: true });
      });
  }, [uniqueContractNumbers]);

  const hiddenCount = React.useMemo(() => {
    return (billboards || []).filter((b: any) => b.is_visible_in_available === false).length;
  }, [billboards]);

  // حساب عدد الفلاتر النشطة
  const activeFiltersCount = [
    selectedStatuses.length > 0,
    selectedCities.length > 0,
    selectedSizes.length > 0,
    selectedMunicipalities.length > 0,
    selectedDistricts.length > 0,
    selectedAdTypes.length > 0,
    selectedCustomers.length > 0,
    selectedContractNumbers.length > 0,
    (selectedOwnerCompanies || []).length > 0,
    !!showHidden,
    !!recentAdded
  ].filter(Boolean).length;

  // دالة إعادة تعيين جميع الفلاتر
  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedStatuses([]);
    setSelectedCities([]);
    setSelectedSizes([]);
    setSelectedMunicipalities([]);
    setSelectedDistricts([]);
    setSelectedAdTypes([]);
    setSelectedCustomers([]);
    setSelectedContractNumbers([]);
    if (setSelectedOwnerCompanies) setSelectedOwnerCompanies([]);
    if (setShowHidden) setShowHidden(false);
    if (setRecentAdded) setRecentAdded('');
  };

  // ✅ التحقق من حالة فلتر سريع
  const isQuickStatusActive = (status: string) => selectedStatuses.includes(status);
  
  const toggleQuickStatus = (status: string) => {
    if (selectedStatuses.includes(status)) {
      setSelectedStatuses(selectedStatuses.filter(s => s !== status));
    } else {
      setSelectedStatuses([...selectedStatuses.filter(s => s !== 'all'), status]);
    }
  };

  // ✅ الحالات السريعة
  const quickStatuses = [
    { label: 'متاحة', value: 'متاحة', icon: <CircleCheck className="h-4 w-4" />, variant: 'success' as const },
    { label: 'قريبة الانتهاء', value: 'قريبة الانتهاء', icon: <Clock className="h-4 w-4" />, variant: 'warning' as const },
    { label: 'محجوز', value: 'محجوز', icon: <Ban className="h-4 w-4" />, variant: 'danger' as const },
    { label: 'منتهي', value: 'منتهي', icon: <Clock className="h-4 w-4" />, variant: 'muted' as const },
    { label: 'إزالة', value: 'إزالة', icon: <Ban className="h-4 w-4" />, variant: 'muted' as const },
    { label: 'قيد الصيانة', value: 'قيد الصيانة', icon: <Wrench className="h-4 w-4" />, variant: 'info' as const },
    { label: 'مخفية', value: 'مخفية من المتاح', icon: <EyeOff className="h-4 w-4" />, variant: 'muted' as const },
    { label: 'لوحات صديقة', value: 'لوحات صديقة', icon: <Handshake className="h-4 w-4" />, variant: 'info' as const },
    { label: 'ممزقة', value: 'ممزقة', icon: <AlertTriangle className="h-4 w-4" />, variant: 'danger' as const },
  ];

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* شريط البحث الرئيسي - تصميم عصري */}
      <Card className="relative overflow-hidden border border-border/40 shadow-md sm:shadow-xl bg-gradient-to-br from-primary/5 via-card/90 to-primary/5 rounded-xl sm:rounded-[2rem] hover:shadow-primary/5 hover:border-primary/20 transition-all duration-500">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-primary/10 via-transparent to-transparent pointer-events-none" />
        
        <CardContent className="relative p-2.5 sm:p-4">
          <div className="flex items-center gap-2 sm:gap-4">
            {/* أيقونة البحث */}
            <div className="relative hidden xs:block">
              <div className="absolute inset-0 bg-primary/20 rounded-xl sm:rounded-2xl blur-xl animate-pulse" />
              <div className="relative p-2 sm:p-3.5 rounded-xl sm:rounded-2xl bg-gradient-to-br from-primary to-amber-600 shadow-md shadow-primary/30">
                <Search className="h-4 w-4 sm:h-6 sm:w-6 text-primary-foreground" />
              </div>
            </div>
            
            <div className="flex-1 relative">
              <SearchInputWithHistory
                historyKey="billboards"
                placeholder="ابحث باسم اللوحة، الموقع، العميل، رقم العقد..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={cn(
                  "h-10 sm:h-14 pr-3 sm:pr-5 pl-9 sm:pl-14 text-xs sm:text-base bg-background/50 backdrop-blur-md",
                  "border border-border/50 focus:border-primary/50 focus:ring-2 sm:focus:ring-4 focus:ring-primary/20",
                  "rounded-lg sm:rounded-2xl shadow-inner text-right font-medium",
                  "placeholder:text-muted-foreground/40 transition-all duration-300",
                  "focus:shadow-md focus:shadow-primary/10 focus:bg-background"
                )}
                dir="rtl"
              />
              {searchQuery && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setSearchQuery('')}
                  className="absolute left-2 top-1/2 -translate-y-1/2 h-7 w-7 sm:h-10 sm:w-10 rounded-lg sm:rounded-xl bg-destructive/10 hover:bg-destructive/20 text-destructive"
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>

            {/* زر الفلاتر المتقدمة */}
            <Button
              variant={isAdvancedOpen ? "default" : "outline"}
              size="sm"
              onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
              className={cn(
                "h-10 sm:h-14 px-3 sm:px-5 rounded-lg sm:rounded-2xl gap-1.5 sm:gap-2 text-xs sm:text-sm font-semibold transition-all duration-300",
                "hover:scale-[1.02] active:scale-[0.98]",
                isAdvancedOpen && "shadow-md sm:shadow-lg shadow-primary/25"
              )}
            >
              <SlidersHorizontal className="h-4 w-4 sm:h-5 sm:w-5" />
              <span>فلاتر</span>
              {activeFiltersCount > 0 && (
                <Badge className="bg-destructive text-destructive-foreground border-0 text-[10px] sm:text-xs px-1.5 py-0">
                  {activeFiltersCount}
                </Badge>
              )}
              {isAdvancedOpen ? <ChevronUp className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <ChevronDown className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
            </Button>
          </div>
        </CardContent>
      </Card>


 {/* الفلاتر السريعة للحالة */}
      <div className="flex items-center gap-2 sm:gap-3 flex-wrap p-2 sm:p-3 rounded-xl sm:rounded-[1.5rem] bg-card/60 backdrop-blur-md border border-border/60 shadow-sm">
        <span className="text-xs sm:text-sm font-bold text-muted-foreground flex items-center gap-1.5 ml-2 mr-1">
          <Sparkles className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary animate-pulse" />
          تصفية سريعة:
        </span>
        <div className="flex flex-wrap gap-1.5 sm:gap-2 items-center flex-1">
          {quickStatuses.map((status) => (
            <QuickStatus
              key={status.value}
              label={status.label}
              value={status.value}
              icon={status.icon}
              variant={status.variant}
              isActive={isQuickStatusActive(status.value)}
              onClick={() => toggleQuickStatus(status.value)}
            />
          ))}

          {setShowHidden && (
            <>
              <div className="h-5 w-px bg-border/70 mx-0.5 hidden sm:block" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setShowHidden(!showHidden)}
                aria-pressed={!!showHidden}
                title={showHidden ? 'إخفاء اللوحات المخفية من المتاح' : 'إظهار اللوحات المخفية من المتاح ضمن البحث والفلتر'}
                className={cn(
                  "inline-flex h-8 cursor-pointer select-none items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-all duration-200",
                  showHidden
                    ? "border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300 shadow-sm"
                    : "border-dashed border-border bg-background/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {showHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                <span>إظهار المخفية</span>
                {hiddenCount > 0 && (
                  <Badge
                    variant="secondary"
                    className={cn(
                      "h-4 min-w-4 px-1 text-[10px] rounded-full font-manrope font-bold",
                      showHidden ? "bg-amber-500/20 text-amber-700 dark:text-amber-300" : "bg-foreground/10"
                    )}
                  >
                    {hiddenCount}
                  </Badge>
                )}
                {showHidden && <Check className="h-3.5 w-3.5" />}
              </button>
            </>
          )}

          {setRecentAdded && (
            <Popover open={recentOpen} onOpenChange={setRecentOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-pressed={!!recentAdded}
                  title="عرض آخر اللوحات المضافة (الأحدث أولاً)"
                  className={cn(
                    "inline-flex h-8 cursor-pointer select-none items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-all duration-200",
                    recentAdded
                      ? "border-primary/60 bg-primary/15 text-primary shadow-sm"
                      : "border-dashed border-border bg-background/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  <span>{recentLabel ? `المضافة: ${recentLabel}` : 'آخر المضافة'}</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-48 p-1" dir="rtl">
                {RECENT_ADDED_OPTIONS.map(opt => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => { setRecentAdded(recentAdded === opt.value ? '' : opt.value); setRecentOpen(false); }}
                    className={cn(
                      "flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-sm hover:bg-muted",
                      recentAdded === opt.value && "bg-primary/10 text-primary font-semibold"
                    )}
                  >
                    <span>{opt.label}</span>
                    {recentAdded === opt.value && <Check className="h-3.5 w-3.5" />}
                  </button>
                ))}
                {recentAdded && (
                  <button
                    type="button"
                    onClick={() => { setRecentAdded(''); setRecentOpen(false); }}
                    className="mt-1 flex w-full items-center gap-1.5 rounded-md border-t px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-muted"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>إلغاء الفلتر</span>
                  </button>
                )}
              </PopoverContent>
            </Popover>
          )}
        </div>
        
        {/* زر مسح الكل */}
        {(searchQuery || activeFiltersCount > 0) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleResetFilters}
            className="gap-1.5 h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg sm:rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive mr-auto text-xs sm:text-sm font-bold transition-all duration-300 active:scale-95"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            مسح الفلاتر
          </Button>
        )}
      </div>

      {/* الفلاتر السريعة للشركات المالكة */}
      {setSelectedOwnerCompanies && (ownerCompanies.length > 0 || unassignedCount > 0) && (
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap p-2 sm:p-3 rounded-xl sm:rounded-[1.5rem] bg-card/60 backdrop-blur-md border border-border/60 shadow-sm">
          <span className="text-xs sm:text-sm font-bold text-muted-foreground flex items-center gap-1.5 ml-2 mr-1 shrink-0">
            <Building2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary" />
            الشركات المالكة:
          </span>
          <div className="flex flex-wrap gap-1.5 sm:gap-2 items-center flex-1">
            {/* زر الكل */}
            <button
              onClick={() => setSelectedOwnerCompanies([])}
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium transition-all duration-200 cursor-pointer",
                "border hover:scale-[1.02] active:scale-[0.98]",
                selectedOwnerCompanies.length === 0
                  ? "bg-primary text-primary-foreground border-primary shadow-sm shadow-primary/25 font-bold"
                  : "bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground border-border/40"
              )}
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>الكل</span>
              {billboards.length > 0 && (
                <Badge
                  variant="secondary"
                  className={cn(
                    "h-4 min-w-4 px-1 text-[10px] rounded-full font-manrope font-bold",
                    selectedOwnerCompanies.length === 0 ? "bg-white/20 text-inherit" : "bg-foreground/10"
                  )}
                >
                  {billboards.length}
                </Badge>
              )}
            </button>

            {/* أزرار الشركات المالكة */}
            {ownerCompanies.map((company) => {
              const isSelected = selectedOwnerCompanies.includes(company.id);
              const count = companyCounts[company.id] || 0;
              const brandColor = company.brand_color || '#d6ac40';

              return (
                <button
                  key={company.id}
                  onClick={() => {
                    if (isSelected) {
                      setSelectedOwnerCompanies(selectedOwnerCompanies.filter(id => id !== company.id));
                    } else {
                      setSelectedOwnerCompanies([...selectedOwnerCompanies.filter(id => id !== 'all'), company.id]);
                    }
                  }}
                  className={cn(
                    "inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium transition-all duration-200 cursor-pointer",
                    "border hover:scale-[1.02] active:scale-[0.98]",
                    isSelected
                      ? "bg-primary/15 text-primary border-primary ring-1 ring-primary/30 font-bold shadow-sm"
                      : "bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground border-border/40"
                  )}
                >
                  {company.logo_url ? (
                    <img src={company.logo_url} alt={company.name} className="w-4 h-4 rounded object-contain shrink-0" />
                  ) : (
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
                      style={{ backgroundColor: brandColor }}
                    />
                  )}
                  <span>{company.name}</span>
                  {count > 0 && (
                    <Badge
                      variant="secondary"
                      className={cn(
                        "h-4 min-w-4 px-1 text-[10px] rounded-full font-manrope font-bold",
                        isSelected ? "bg-primary/20 text-primary" : "bg-foreground/10"
                      )}
                    >
                      {count}
                    </Badge>
                  )}
                  {isSelected && <Check className="h-3 w-3 text-primary stroke-[2.5]" />}
                </button>
              );
            })}

            {/* زر بدون شركة مالكة */}
            {unassignedCount > 0 && (
              <button
                onClick={() => {
                  const isSelected = selectedOwnerCompanies.includes('none');
                  if (isSelected) {
                    setSelectedOwnerCompanies(selectedOwnerCompanies.filter(id => id !== 'none'));
                  } else {
                    setSelectedOwnerCompanies([...selectedOwnerCompanies.filter(id => id !== 'all'), 'none']);
                  }
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium transition-all duration-200 cursor-pointer",
                  "border hover:scale-[1.02] active:scale-[0.98]",
                  selectedOwnerCompanies.includes('none')
                    ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/50 ring-1 ring-amber-500/30 font-bold shadow-sm"
                    : "bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground border-border/40"
                )}
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span>بدون شركة مالكة</span>
                <Badge
                  variant="secondary"
                  className={cn(
                    "h-4 min-w-4 px-1 text-[10px] rounded-full font-manrope font-bold",
                    selectedOwnerCompanies.includes('none') ? "bg-amber-500/20 text-amber-600 dark:text-amber-400" : "bg-foreground/10"
                  )}
                >
                  {unassignedCount}
                </Badge>
                {selectedOwnerCompanies.includes('none') && <Check className="h-3 w-3 stroke-[2.5]" />}
              </button>
            )}
          </div>

          {/* زر تفريغ فلتر الشركات عند تحديد أي منها */}
          {selectedOwnerCompanies.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedOwnerCompanies([])}
              className="gap-1 h-7 sm:h-8 px-2 rounded-lg text-muted-foreground hover:text-foreground mr-auto text-xs font-medium cursor-pointer"
            >
              <X className="h-3 w-3" />
              إلغاء التحديد
            </Button>
          )}
        </div>
      )}

 {/* الفلاتر المتقدمة - قابلة للطي */}
      <Collapsible open={isAdvancedOpen} onOpenChange={setIsAdvancedOpen}>
        <CollapsibleContent className="transition-all duration-300">
          <Card className="border border-border/50 shadow-lg bg-card/80 backdrop-blur-sm">
            <CardContent className="p-5">
              {/* رأس الفلاتر */}
              <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-gradient-to-br from-primary/20 to-accent/20">
                    <Filter className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-foreground">فلاتر متقدمة</h3>
                    <p className="text-xs text-muted-foreground">تصفية دقيقة حسب المدينة، الحجم، البلدية...</p>
                  </div>
                </div>
              </div>

              {/* شبكة الفلاتر - تصميم محسن */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* فلتر الحالة */}
                <FilterField
                  label="الحالة"
                  icon={<LayoutGrid className="h-4 w-4" />}
                >
                  <MultiSelect
                    options={[
                      { label: 'جميع الحالات', value: 'all' },
                      { label: 'متاحة', value: 'متاحة' },
                      { label: 'قريبة الانتهاء', value: 'قريبة الانتهاء' },
                      { label: 'محجوز', value: 'محجوز' },
                      { label: 'منتهي', value: 'منتهي' },
                      { label: 'إزالة', value: 'إزالة' },
                      { label: 'لم يتم التركيب', value: 'لم يتم التركيب' },
                      { label: 'تحتاج ازالة لغرض التطوير', value: 'تحتاج ازالة لغرض التطوير' },
                      { label: 'قيد الصيانة', value: 'قيد الصيانة' },
                      { label: 'متضررة اللوحة', value: 'متضررة اللوحة' },
                      { label: 'مخفية من المتاح', value: 'مخفية من المتاح' },
                      { label: 'لوحات صديقة', value: 'لوحات صديقة' },
                    ]}
                    value={selectedStatuses}
                    onChange={(values) => {
                      if (values.includes('all') && !selectedStatuses.includes('all')) {
                        setSelectedStatuses(['all']);
                      } else if (values.includes('all') && values.length > 1) {
                        setSelectedStatuses(values.filter(v => v !== 'all'));
                      } else {
                        setSelectedStatuses(values);
                      }
                    }}
                    placeholder="جميع الحالات"
                    className="rounded-xl"
                  />
                </FilterField>

                {/* فلتر المدن */}
                <FilterField
                  label="المدينة"
                  icon={<MapPin className="h-4 w-4" />}
                >
                  <MultiSelect
                    options={cities.map(c => ({ label: c, value: c }))}
                    value={selectedCities}
                    onChange={setSelectedCities}
                    placeholder="جميع المدن"
                    className="rounded-xl"
                  />
                </FilterField>

                {/* فلتر الحجم */}
                <FilterField
                  label="الحجم"
                  icon={<Maximize2 className="h-4 w-4" />}
                >
                  <MultiSelect
                    options={billboardSizes.filter(s => s && String(s).trim()).map(s => ({ label: String(s), value: String(s) }))}
                    value={selectedSizes}
                    onChange={setSelectedSizes}
                    placeholder="جميع الأحجام"
                    className="rounded-xl"
                  />
                </FilterField>

                {/* فلتر البلدية */}
                <FilterField
                  label="البلدية"
                  icon={<Building2 className="h-4 w-4" />}
                >
                  <MultiSelect
                    options={billboardMunicipalities.filter(m => m && String(m).trim()).map(m => ({ label: String(m), value: String(m) }))}
                    value={selectedMunicipalities}
                    onChange={setSelectedMunicipalities}
                    placeholder="جميع البلديات"
                    className="rounded-xl"
                  />
                </FilterField>

                {/* فلتر المنطقة */}
                {billboardDistricts.length > 0 && (
                  <FilterField
                    label="المنطقة"
                    icon={<MapPin className="h-4 w-4" />}
                  >
                    <MultiSelect
                      options={billboardDistricts.filter(d => d && String(d).trim()).map(d => ({ label: String(d), value: String(d) }))}
                      value={selectedDistricts}
                      onChange={setSelectedDistricts}
                      placeholder="جميع المناطق"
                      className="rounded-xl"
                    />
                  </FilterField>
                )}

                {/* فلتر نوع الإعلان */}
                <FilterField
                  label="نوع الإعلان"
                  icon={<Megaphone className="h-4 w-4" />}
                >
                  <MultiSelect
                    options={uniqueAdTypes.filter(a => a && String(a).trim()).map(a => ({ label: String(a), value: String(a) }))}
                    value={selectedAdTypes}
                    onChange={setSelectedAdTypes}
                    placeholder="جميع الأنواع"
                    className="rounded-xl"
                  />
                </FilterField>

                {/* فلتر العملاء */}
                <FilterField
                  label="العميل"
                  icon={<Users className="h-4 w-4" />}
                >
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button 
                        variant="outline" 
                        className={cn(
                          "w-full h-10 justify-between rounded-xl border-2 font-normal",
                          "bg-background/60 hover:bg-background/80 transition-all",
                          selectedCustomers.length > 0 && "border-primary/50 bg-primary/5"
                        )}
                      >
                        <span className={selectedCustomers.length > 0 ? "text-foreground font-medium" : "text-muted-foreground"}>
                          {selectedCustomers.length === 0 
                            ? 'جميع العملاء' 
                            : `${selectedCustomers.length} عميل`}
                        </span>
                        <ChevronDown className="h-4 w-4 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-80 p-0 rounded-xl shadow-2xl" align="start">
                      <Command className="rounded-xl">
                        <CommandInput placeholder="ابحث عن عميل..." className="text-right h-12" dir="rtl" />
                        <CommandList className="max-h-64">
                          <CommandEmpty className="py-6 text-center text-muted-foreground">لا توجد نتائج</CommandEmpty>
                          <CommandGroup>
                            <CommandItem 
                              onSelect={() => setSelectedCustomers([])} 
                              className="justify-end rounded-lg mx-1 my-0.5"
                            >
                              جميع العملاء
                            </CommandItem>
                            {uniqueCustomers.filter(c => c && String(c).trim()).map((customer) => (
                              <CommandItem
                                key={String(customer)}
                                value={String(customer)}
                                onSelect={() => {
                                  const val = String(customer);
                                  if (selectedCustomers.includes(val)) {
                                    setSelectedCustomers(selectedCustomers.filter(c => c !== val));
                                  } else {
                                    setSelectedCustomers([...selectedCustomers, val]);
                                  }
                                }}
                                className="justify-between rounded-lg mx-1 my-0.5"
                              >
                                <span className={selectedCustomers.includes(String(customer)) ? 'font-bold text-primary' : ''}>
                                  {String(customer)}
                                </span>
                                {selectedCustomers.includes(String(customer)) && (
                                  <Check className="h-4 w-4 text-primary" />
                                )}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </FilterField>

                {/* فلتر أرقام العقود */}
                <FilterField
                  label="رقم العقد"
                  icon={<FileText className="h-4 w-4" />}
                  className="sm:col-span-2 lg:col-span-1"
                >
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button 
                        variant="outline" 
                        className={cn(
                          "w-full h-10 justify-between rounded-xl border-2 font-normal",
                          "bg-background/60 hover:bg-background/80 transition-all",
                          selectedContractNumbers.length > 0 && "border-primary/50 bg-primary/5"
                        )}
                      >
                        <span className={selectedContractNumbers.length > 0 ? "text-foreground font-medium" : "text-muted-foreground"}>
                          {selectedContractNumbers.length === 0 
                            ? 'جميع العقود' 
                            : `${selectedContractNumbers.length} عقد`}
                        </span>
                        <ChevronDown className="h-4 w-4 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-72 p-0 rounded-xl shadow-2xl" align="start">
                      <Command className="rounded-xl">
                        <CommandInput placeholder="ابحث عن رقم العقد..." className="text-right h-12" dir="rtl" />
                        <CommandList className="max-h-64">
                          <CommandEmpty className="py-6 text-center text-muted-foreground">لا توجد نتائج</CommandEmpty>
                          <CommandGroup>
                            <CommandItem 
                              onSelect={() => setSelectedContractNumbers([])} 
                              className="justify-end rounded-lg mx-1 my-0.5"
                            >
                              جميع العقود
                            </CommandItem>
                            {sortedContractNumbers.map((contractNum) => (
                              <CommandItem
                                key={String(contractNum)}
                                value={String(contractNum)}
                                onSelect={() => {
                                  const val = String(contractNum);
                                  if (selectedContractNumbers.includes(val)) {
                                    setSelectedContractNumbers(selectedContractNumbers.filter(c => c !== val));
                                  } else {
                                    setSelectedContractNumbers([...selectedContractNumbers, val]);
                                  }
                                }}
                                className="justify-between rounded-lg mx-1 my-0.5"
                              >
                                <span className={selectedContractNumbers.includes(String(contractNum)) ? 'font-bold text-primary' : ''}>
                                  عقد #{String(contractNum)}
                                </span>
                                {selectedContractNumbers.includes(String(contractNum)) && (
                                  <Check className="h-4 w-4 text-primary" />
                                )}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </FilterField>

                {/* فلتر الشركة المالكة */}
                {setSelectedOwnerCompanies && (
                  <FilterField
                    label="الشركة المالكة"
                    icon={<Building2 className="h-4 w-4" />}
                  >
                    <MultiSelect
                      options={ownerCompanyOptions}
                      value={selectedOwnerCompanies}
                      onChange={setSelectedOwnerCompanies}
                      placeholder={ownerCompanies.length === 0 && unassignedCount === 0 ? "لا توجد شركات مالكة مسجلة" : "جميع الشركات"}
                      className="rounded-xl"
                    />
                  </FilterField>
                )}
              </div>
            </CardContent>
          </Card>
        </CollapsibleContent>
      </Collapsible>

 {/* شريط الفلاتر النشطة - تصميم محسن */}
      {(searchQuery || activeFiltersCount > 0) && (
        <div className="flex items-center gap-2 flex-wrap p-3 rounded-xl bg-muted/30 border border-border/30">
          <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5" />
            نشط:
          </span>
          
          {searchQuery && (
            <ActiveFilterBadge
              label={`البحث: ${searchQuery}`}
              onRemove={() => setSearchQuery('')}
              variant="primary"
            />
          )}
          
          {showHidden && setShowHidden && (
            <ActiveFilterBadge
              label="إظهار المخفية من المتاح"
              onRemove={() => setShowHidden(false)}
              variant="warning"
            />
          )}

          {recentAdded && recentLabel && setRecentAdded && (
            <ActiveFilterBadge
              label={`المضافة: ${recentLabel}`}
              onRemove={() => setRecentAdded('')}
              variant="primary"
            />
          )}

          {selectedStatuses.filter(s => s !== 'all').map(status => (
            <ActiveFilterBadge
              key={status}
              label={status}
              onRemove={() => setSelectedStatuses(selectedStatuses.filter(s => s !== status))}
              variant="info"
            />
          ))}
          
          {selectedCities.map(city => (
            <ActiveFilterBadge
              key={city}
              label={city}
              onRemove={() => setSelectedCities(selectedCities.filter(c => c !== city))}
              variant="success"
            />
          ))}
          
          {selectedSizes.map(size => (
            <ActiveFilterBadge
              key={size}
              label={size}
              onRemove={() => setSelectedSizes(selectedSizes.filter(s => s !== size))}
              variant="warning"
            />
          ))}
          
          {selectedMunicipalities.map(municipality => (
            <ActiveFilterBadge
              key={municipality}
              label={municipality}
              onRemove={() => setSelectedMunicipalities(selectedMunicipalities.filter(m => m !== municipality))}
              variant="default"
            />
          ))}
          
          {selectedDistricts.map(district => (
            <ActiveFilterBadge
              key={district}
              label={district}
              onRemove={() => setSelectedDistricts(selectedDistricts.filter(d => d !== district))}
              variant="default"
            />
          ))}
          
          {selectedAdTypes.map(adType => (
            <ActiveFilterBadge
              key={adType}
              label={adType}
              onRemove={() => setSelectedAdTypes(selectedAdTypes.filter(a => a !== adType))}
              variant="default"
            />
          ))}
          
          {selectedCustomers.map(customer => (
            <ActiveFilterBadge
              key={customer}
              label={customer}
              onRemove={() => setSelectedCustomers(selectedCustomers.filter(c => c !== customer))}
              variant="default"
            />
          ))}
          
          {selectedContractNumbers.map(contractNum => (
            <ActiveFilterBadge
              key={contractNum}
              label={`عقد #${contractNum}`}
              onRemove={() => setSelectedContractNumbers(selectedContractNumbers.filter(c => c !== contractNum))}
              variant="default"
            />
          ))}
          
          {selectedOwnerCompanies.map(companyId => {
            if (companyId === 'none') {
              return (
                <ActiveFilterBadge
                  key="none"
                  label="بدون شركة مالكة"
                  onRemove={() => setSelectedOwnerCompanies?.(selectedOwnerCompanies.filter(c => c !== 'none'))}
                  variant="warning"
                />
              );
            }
            const company = ownerCompanies.find(c => c.id === companyId);
            return company ? (
              <ActiveFilterBadge
                key={companyId}
                label={`الشركة: ${company.name}`}
                onRemove={() => setSelectedOwnerCompanies?.(selectedOwnerCompanies.filter(c => c !== companyId))}
                variant="info"
              />
            ) : null;
          })}
        </div>
      )}
    </div>
  );
};

// ✅ مكون حقل الفلتر
interface FilterFieldProps {
  label: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

const FilterField: React.FC<FilterFieldProps> = ({ label, icon, children, className }) => (
  <div className={cn("space-y-2", className)}>
    <label className="text-xs font-semibold text-muted-foreground flex items-center gap-2 pr-1">
      <span className="text-primary">{icon}</span>
      {label}
    </label>
    {children}
  </div>
);

// ✅ مكون شارة الفلتر النشط
interface ActiveFilterBadgeProps {
  label: string;
  onRemove: () => void;
  variant?: 'default' | 'primary' | 'success' | 'warning' | 'info';
}

const ActiveFilterBadge: React.FC<ActiveFilterBadgeProps> = ({ label, onRemove, variant = 'default' }) => {
  const variants = {
    default: 'bg-muted text-muted-foreground hover:bg-muted/80',
    primary: 'bg-primary/15 text-primary border-primary/30',
    success: 'bg-green-500/15 text-green-600 border-green-500/30',
    warning: 'bg-orange-500/15 text-orange-600 border-orange-500/30',
    info: 'bg-blue-500/15 text-blue-600 border-blue-500/30',
  };

  return (
    <Badge 
      variant="outline" 
      className={cn(
        "gap-1.5 pl-1.5 pr-2.5 py-1 text-xs font-medium rounded-full transition-all hover:scale-105",
        variants[variant]
      )}
    >
      {label}
      <button 
        onClick={onRemove} 
        className="hover:bg-destructive/20 hover:text-destructive rounded-full p-0.5 transition-colors"
      >
        <X className="h-3 w-3" />
      </button>
    </Badge>
  );
};

export default BillboardFilters;
