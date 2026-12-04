import { RentalCompensationAlert, withCompensation, type CompensationChoices } from '@/components/contracts/RentalCompensationAlert';
import { usePricingDurations } from '@/hooks/usePricingDurations';
import { durationName } from '@/utils/pricingDuration';
// @ts-nocheck
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { createContract } from '@/services/contractService';
import { getBillboardDimensions } from '@/lib/billboardDimensions';
import type { Billboard } from '@/types';
import { getPriceFor, getDailyPriceFor, CustomerType } from '@/data/pricing';
import { isBillboardAvailable, checkBillboardConflicts, type BillboardConflict } from '@/utils/contractUtils';
import { BillboardConflictDialog } from '@/components/contracts/BillboardConflictDialog';
import { MissingContractNumbersDialog } from '@/components/contracts/MissingContractNumbersDialog';
import { useContractForm } from '@/hooks/useContractForm';
import { useContractCalculations } from '@/hooks/useContractCalculations';
import { useContractInstallments } from '@/hooks/useContractInstallments';
import { useContractPricing } from '@/hooks/useContractPricing';
import { FriendBillboardsBulkRental } from '@/components/contracts/edit/FriendBillboardsBulkRental';
import { ContractExpensesManager } from '@/components/contracts/ContractExpensesManager';
import { BillboardFilters } from '@/components/contracts/edit/BillboardFilters';
import { EditWorkspaceShell, EditSummaryPanel, EditMobileSummary } from '@/components/contracts/edit/EditWorkspaceShell';
import { EditGroup, EditGroupNav, Field } from '@/components/contracts/edit/ui';
import { CustomerInfoForm } from '@/components/contracts/edit/CustomerInfoForm';
import { ContractDatesForm } from '@/components/contracts/edit/ContractDatesForm';
import { SelectedBillboardsCard } from '@/components/contracts/edit/SelectedBillboardsCard';
import { ContractBoardsImportDialog } from '@/components/contracts/ContractBoardsImportDialog';
import { AvailableBillboardsGrid } from '@/components/contracts/edit/AvailableBillboardsGrid';
import { PricingSettingsCard } from '@/components/contracts/edit/PricingSettingsCard';
import { ServiceCostCard } from '@/components/contracts/edit/ServiceCostCard';
import { OperatingFeesCard } from '@/components/contracts/edit/OperatingFeesCard';
import { CostSummaryCard } from '@/components/contracts/edit/CostSummaryCard';
import { InstallmentsManager } from '@/components/contracts/edit/InstallmentsManager';
import { Input } from '@/components/ui/input';
import { createPortal } from 'react-dom';
import SelectableGoogleHomeMap from '@/components/Map/SelectableGoogleHomeMap';
import { DesignManager, type BillboardDesign } from '@/components/contracts/DesignManager';
import { List, Map as MapIcon, Hash, Sparkles, RotateCcw, Info, LayoutGrid, PlusCircle, Calculator, Wallet, Building2, Palette, Wrench, FileText, Plus } from 'lucide-react';

// ✅ NEW: Currency options
const CURRENCIES = [
  { code: 'LYD', name: 'دينار ليبي', symbol: 'د.ل' },
  { code: 'USD', name: 'دولار أمريكي', symbol: '$' },
  { code: 'EUR', name: 'يورو', symbol: '€' },
  { code: 'GBP', name: 'جنيه إسترليني', symbol: '£' },
  { code: 'SAR', name: 'ريال سعودي', symbol: 'ر.س' },
  { code: 'AED', name: 'درهم إماراتي', symbol: 'د.إ' },
];

export default function ContractCreate() {
  const [compensationChoices, setCompensationChoices] = useState<CompensationChoices>({});
  const { data: durations } = usePricingDurations();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // نفس هيكل صفحة التعديل: أقسام بتنقل بالتمرير، واختيار اللوحات طبقة كاملة
  const [workspaceSection, setWorkspaceSection] = useState<'basics' | 'boards' | 'catalog' | 'pricing' | 'payments' | 'friends' | 'designs'>('basics');
  const [sectionNavTick, setSectionNavTick] = useState(0);
  const sectionNavMounted = useRef(false);
  useEffect(() => {
    if (!sectionNavMounted.current) { sectionNavMounted.current = true; return; }
    if (workspaceSection === 'catalog') return;
    const anchors: Record<string, string> = {
      basics: 'contract-basics-head', boards: 'contract-boards-list', pricing: 'contract-pricing', payments: 'contract-payments',
      friends: 'contract-friends', designs: 'contract-designs',
    };
    document.getElementById(anchors[workspaceSection])?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [workspaceSection, sectionNavTick]);
  const [customers, setCustomers] = useState<Array<{ id: string; name: string; company?: string; phone?: string }>>([]);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');
  const [billboards, setBillboards] = useState<Billboard[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [nextContractNumber, setNextContractNumber] = useState<string>('');
  const [autoContractNumber, setAutoContractNumber] = useState<string>('');
  const [customContractNumber, setCustomContractNumber] = useState<number | null>(null);
  const [selectedGapYear, setSelectedGapYear] = useState<number | string | null>(null);
  const [missingNumbersDialogOpen, setMissingNumbersDialogOpen] = useState<boolean>(false);
  const [pricingCategories, setPricingCategories] = useState<string[]>([]);

  // ✅ NEW: Print pricing state with enable/disable toggle
  const [printCostEnabled, setPrintCostEnabled] = useState<boolean>(false);
  const [printPricePerMeter, setPrintPricePerMeter] = useState<number>(0);

  // ✅ NEW: Installation enable/disable toggle
  const [installationEnabled, setInstallationEnabled] = useState<boolean>(true);

  // ✅ NEW: Design management state
  const [designs, setDesigns] = useState<Array<{
    billboardId: string;
    billboardName: string;
    designFaceA: string;
    designFaceB: string;
    notes?: string;
  }>>([]);

  // ✅ NEW: Currency conversion state
  const [contractCurrency, setContractCurrency] = useState<string>('LYD');
  const [exchangeRate, setExchangeRate] = useState<number>(1);

  // ✅ NEW: Operating fee rate state
  const [operatingFeeRate, setOperatingFeeRate] = useState<number>(3);

  // ✅ NEW: Friend rentals states
  const [friendBillboardCosts, setFriendBillboardCosts] = useState<Array<{
    billboardId: string;
    friendCompanyId: string;
    friendCompanyName: string;
    friendRentalCost: number;
  }>>([]);
  const [friendRentalIncludesInstallation, setFriendRentalIncludesInstallation] = useState<boolean>(true);
  const [friendRentalOperatingFeeEnabled, setFriendRentalOperatingFeeEnabled] = useState<boolean>(true); // نسبة تشغيل لوحات الصديق مفعلة افتراضياً ويمكن إلغاؤها
  const [friendRentalOperatingFeeRate, setFriendRentalOperatingFeeRate] = useState<number>(3);
  const [customerLinkedFriendCompanyId, setCustomerLinkedFriendCompanyId] = useState<string | null>(null);

  // ─── Conflict detection state ───
  const [conflictDialogOpen, setConflictDialogOpen] = useState(false);
  const [conflictList, setConflictList] = useState<BillboardConflict[]>([]);
  const [pendingConflictBillboard, setPendingConflictBillboard] = useState<Billboard | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [sizeFilter, setSizeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('available');
  const [municipalityFilter, setMunicipalityFilter] = useState<string>('all');
  const [sizeFilters, setSizeFilters] = useState<string[]>([]);
  const [cityFilters, setCityFilters] = useState<string[]>([]);
  const [municipalityFilters, setMunicipalityFilters] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');

  const cities = useMemo(
    () => Array.from(new Set(billboards.map((b) => b.City || b.city))).filter(Boolean) as string[],
    [billboards]
  );

  const sizes = useMemo(() => {
    const sizeSet = new Set<string>();
    billboards.forEach(b => {
      const size = b.Size || b.size;
      if (size) sizeSet.add(size);
    });
    return Array.from(sizeSet).filter(Boolean) as string[];
  }, [billboards]);

  const municipalities = useMemo(() => {
    const base = Array.from(new Set(billboards.map(b => b.Municipality || (b as any).municipality))).filter(Boolean).sort() as string[];
    if (cityFilter !== 'all') {
      const cityBillboards = billboards.filter(b => (b.City || b.city) === cityFilter);
      return Array.from(new Set(cityBillboards.map(b => b.Municipality || (b as any).municipality))).filter(Boolean).sort() as string[];
    }
    return base;
  }, [billboards, cityFilter]);

  const filteredBillboards = useMemo(() => {
    return billboards.filter((b: any) => {
      const name = b.Billboard_Name || b.name || '';
      const location = b.Nearest_Landmark || b.location || '';
      const city = b.City || b.city || '';
      const size = b.Size || b.size || '';
      const status = b.Status || b.status || '';
      const mun = b.Municipality || b.municipality || '';

      const matchesQ = !searchQuery || 
        name.toLowerCase().includes(searchQuery.toLowerCase()) || 
        location.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesCity = cityFilters.length > 0 
        ? cityFilters.includes(city)
        : (cityFilter === 'all' || city === cityFilter);

      const matchesSize = sizeFilters.length > 0
        ? sizeFilters.includes(size)
        : (sizeFilter === 'all' || size === sizeFilter);

      const matchesMuni = municipalityFilters.length > 0
        ? municipalityFilters.includes(mun)
        : (municipalityFilter === 'all' || mun === municipalityFilter);

      const isHidden = b.is_visible_in_available === false;
      const isAvail = isBillboardAvailable(b, true);
      const matchesStatus =
        (statusFilter === 'all' && !isHidden) ||
        (statusFilter === 'available' && isAvail && !isHidden) ||
        (statusFilter === 'rented' && !isAvail && !isHidden) ||
        (statusFilter === 'hidden' && isHidden);

      return matchesQ && matchesCity && matchesSize && matchesMuni && matchesStatus;
    });
  }, [billboards, searchQuery, cityFilter, cityFilters, sizeFilter, sizeFilters, statusFilter, municipalityFilter, municipalityFilters]);

  // ✅ NEW: Use unified pricing hook
  const pricing = useContractPricing();

  // Contract form hook
  const {
    formData,
    updateFormData,
    selected,
    setSelected,
    installments,
    setInstallments,
    updateInstallment,
    userEditedRentCost,
    setUserEditedRentCost,
    installationCost,
    installationDetails,
    calculateDueDate,
    use30DayMonth,
    setUse30DayMonth,
    pricingCategorySource
  } = useContractForm();

  // الزبائن (نفس مكوّن صفحة التعديل)
  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.from('customers').select('id,name,company,phone').order('name', { ascending: true });
      if (!error && Array.isArray(data)) setCustomers(data as any);
    })();
  }, []);
  const selectedCustomer = customers.find((c) => c.id === formData.customerId) || null;
  const handleSelectCustomer = (customer: { id: string; name: string }) => {
    // الفئة السعرية تُجلب تلقائياً في useContractForm من آخر عقد للزبون
    updateFormData({ customerName: customer.name, customerId: customer.id });
    setCustomerOpen(false);
    setCustomerQuery('');
  };
  const handleAddCustomer = async (name: string) => {
    if (!name) return;
    try {
      const { data: newC, error } = await supabase.from('customers').insert({ name, is_customer: true, is_supplier: false }).select().single();
      if (!error && newC) {
        updateFormData({ customerName: name, customerId: newC.id });
        setCustomers((prev) => [{ id: newC.id, name }, ...prev]);
        toast.success('تمت إضافة الزبون');
      } else {
        toast.error('فشل في إضافة الزبون');
      }
    } catch (e) {
      console.warn(e);
      toast.error('حدث خطأ أثناء إضافة الزبون');
    }
    setCustomerOpen(false);
    setCustomerQuery('');
  };

  // ✅ NEW: Get current currency info
  const getCurrentCurrency = () => {
    return CURRENCIES.find(c => c.code === contractCurrency) || CURRENCIES[0];
  };

  // ✅ NEW: Apply currency conversion to price
  const convertPrice = (priceInLYD: number): number => {
    return Math.round((priceInLYD * exchangeRate) * 100) / 100;
  };

  // Helper functions for friend costs
  const updateFriendBillboardCost = (billboardId: string, friendCompanyId: string, friendCompanyName: string, cost: number) => {
    setFriendBillboardCosts(prev => {
      const existing = prev.find(f => f.billboardId === billboardId);
      if (existing) {
        return prev.map(f => 
          f.billboardId === billboardId 
            ? { ...f, friendCompanyId, friendCompanyName, friendRentalCost: cost }
            : f
        );
      } else {
        return [...prev, { billboardId, friendCompanyId, friendCompanyName, friendRentalCost: cost }];
      }
    });
  };

  // Load customer linked_friend_company_id
  useEffect(() => {
    if (!formData.customerId) {
      setCustomerLinkedFriendCompanyId(null);
      return;
    }
    (async () => {
      try {
        const { data } = await supabase
          .from('customers')
          .select('linked_friend_company_id')
          .eq('id', formData.customerId)
          .maybeSingle();
        if (data) {
          setCustomerLinkedFriendCompanyId(data.linked_friend_company_id);
        } else {
          setCustomerLinkedFriendCompanyId(null);
        }
      } catch (err) {
        console.warn('Failed to load customer linked friend company ID:', err);
      }
    })();
  }, [formData.customerId]);

  // Auto-initialize friend billboard costs when selected billboards or customer/dates change
  useEffect(() => {
    if (selected.length === 0) {
      setFriendBillboardCosts([]);
      return;
    }

    setFriendBillboardCosts(prev => {
      // Keep only selected friend billboards
      const updated = prev.filter(item => selected.includes(item.billboardId));
      
      // Add missing ones
      selected.forEach(id => {
        const billboard = billboards.find(b => String((b as any).ID) === id);
        if (billboard && (billboard as any).friend_company_id) {
          const isCustomerFriend = !customerLinkedFriendCompanyId || (billboard as any).friend_company_id === customerLinkedFriendCompanyId;
          
          if (isCustomerFriend) {
            const exists = updated.some(item => item.billboardId === id);
            if (!exists) {
              const price = pricing.calculateBillboardPrice(
                billboard,
                formData.pricingMode,
                formData.durationMonths,
                formData.durationDays,
                formData.pricingCategory,
                convertPrice
              );
              
              updated.push({
                billboardId: id,
                friendCompanyId: (billboard as any).friend_company_id,
                friendCompanyName: (billboard as any).friend_companies?.name || 'شركة صديقة',
                friendRentalCost: price
              });
            }
          }
        }
      });
      return updated;
    });
  }, [selected, billboards, formData.pricingMode, formData.durationMonths, formData.durationDays, formData.pricingCategory, customerLinkedFriendCompanyId, convertPrice]);

  // Recalculate/apply pricing when customer category or duration changes
  useEffect(() => {
    setFriendBillboardCosts(prev => {
      return prev.map(item => {
        const billboard = billboards.find(b => String((b as any).ID) === item.billboardId);
        if (billboard) {
          const price = pricing.calculateBillboardPrice(
            billboard,
            formData.pricingMode,
            formData.durationMonths,
            formData.durationDays,
            formData.pricingCategory,
            convertPrice
          );
          return { ...item, friendRentalCost: price };
        }
        return item;
      });
    });
  }, [formData.pricingMode, formData.durationMonths, formData.durationDays, formData.pricingCategory, convertPrice]);

  // ✅ REMOVED: Now using unified pricing hook - pricing.getPriceFromDatabase & pricing.getDailyPriceFromDatabase

  // ✅ UPDATED: Calculate print cost only if enabled
  const calculatePrintCost = (billboard: Billboard): number => {
    if (!printCostEnabled || !printPricePerMeter || printPricePerMeter <= 0) return 0;
    const dims = getBillboardDimensions(billboard);
    if (dims.area <= 0) return 0;
    const faces = Number(billboard.Faces_Count || 1);
    const costInLYD = dims.area * faces * printPricePerMeter;
    return convertPrice(costInLYD);
  };

  const selectedBillboardsSet = useMemo(() => new Set(selected), [selected]);

  // ✅ NEW: Calculate print cost total
  const printCostTotal = React.useMemo(() => {
    if (!printCostEnabled) return 0;
    return billboards
      .filter((b) => selected.includes(String(b.ID)))
      .reduce((sum, b) => sum + calculatePrintCost(b), 0);
  }, [billboards, selected, printCostEnabled, printPricePerMeter, contractCurrency, exchangeRate]);

  // ✅ UNIFIED: Contract calculations using unified pricing hook
  const estimatedTotalWithPrint = React.useMemo(() => {
    const sel = billboards.filter((b) => selected.includes(String(b.ID)));
    return sel.reduce((acc, b) => {
      const basePrice = pricing.calculateBillboardPrice(
        b,
        formData.pricingMode,
        formData.durationMonths,
        formData.durationDays,
        formData.pricingCategory,
        convertPrice
      );
      const printCost = calculatePrintCost(b);
      return acc + basePrice + printCost;
    }, 0);
  }, [billboards, selected, formData.durationMonths, formData.durationDays, formData.pricingMode, formData.pricingCategory, pricing.pricingData, printCostEnabled, printPricePerMeter, contractCurrency, exchangeRate]);

  const calculations = useContractCalculations({
    formData,
    selected,
    billboards,
    userEditedRentCost,
    installationCost,
    installationEnabled,
    pricingData: pricing.pricingData,
    getPriceFromDatabase: pricing.getPriceFromDatabase,
    getDailyPriceFromDatabase: pricing.getDailyPriceFromDatabase,
    onRentCostChange: (cost) => updateFormData({ rentCost: cost }),
    customEstimatedTotal: estimatedTotalWithPrint,
    convertPrice
  });

  // ✅ NEW: Calculate rental cost only
  const rentalCostOnly = React.useMemo(() => {
    const actualInstallationCost = installationEnabled ? convertPrice(installationCost) : 0;
    return Math.max(0, calculations.finalTotal - actualInstallationCost - printCostTotal);
  }, [calculations.finalTotal, installationCost, installationEnabled, printCostTotal, exchangeRate]);

  // ✅ NEW: Friend costs and operating fee calculations
  const totalFriendCosts = React.useMemo(() => {
    return friendBillboardCosts
      .filter(f => selected.includes(f.billboardId))
      .reduce((sum, f) => sum + f.friendRentalCost, 0);
  }, [friendBillboardCosts, selected]);

  const friendOperatingFeeAmount = React.useMemo(() => {
    if (!friendRentalOperatingFeeEnabled || friendBillboardCosts.length === 0) return 0;
    return Math.round(totalFriendCosts * (friendRentalOperatingFeeRate / 100));
  }, [friendRentalOperatingFeeEnabled, totalFriendCosts, friendRentalOperatingFeeRate]);

  // ✅ FIXED: Calculate operating fee based on installationEnabled and include friend operating fee
  const operatingFee = React.useMemo(() => {
    // When installation is disabled, calculate from finalTotal - printCost
    // When installation is enabled, calculate from rentalCostOnly
    const baseForFee = !installationEnabled ? calculations.finalTotal - printCostTotal : rentalCostOnly;
    // ✅ طرح تكاليف اللوحات الصديقة من وعاء النسبة العادية لمنع التكرار
    const regularRentalBase = Math.max(0, baseForFee - totalFriendCosts);
    const baseFee = Math.round(regularRentalBase * (operatingFeeRate / 100) * 100) / 100;
    return baseFee + friendOperatingFeeAmount;
  }, [installationEnabled, calculations.finalTotal, printCostTotal, rentalCostOnly, operatingFeeRate, friendOperatingFeeAmount, totalFriendCosts]);

  // Installments management hook
  const installmentManager = useContractInstallments({
    installments,
    setInstallments,
    finalTotal: calculations.finalTotal,
    calculateDueDate,
    startDate: formData.startDate,
    endDate: formData.endDate
  });

  // ✅ Installment distribution settings
  const [installmentDistributionType, setInstallmentDistributionType] = useState<'single' | 'multiple' | 'periods'>('multiple');
  const [installmentFirstPaymentAmount, setInstallmentFirstPaymentAmount] = useState<number>(0);
  const [installmentFirstPaymentType, setInstallmentFirstPaymentType] = useState<'amount' | 'percent'>('amount');
  const [installmentInterval, setInstallmentInterval] = useState<'month' | '2months' | '3months' | '4months' | '5months' | '6months' | '7months'>('month');
  const [installmentCount, setInstallmentCount] = useState<number>(2);
  const [installmentFirstAtSigning, setInstallmentFirstAtSigning] = useState<boolean>(true);
  const [hasDifferentFirstPayment, setHasDifferentFirstPayment] = useState<boolean>(false);

  // Helper to round installment values down to clean/closed numbers (nearest 500 for >=10k, nearest 100 for >=1k, etc.) to ensure the first payment is always the largest.
  const roundToCleanValue = (value: number): number => {
    if (value <= 0) return 0;
    if (value < 100) {
      return Math.floor(value);
    }
    if (value < 1000) {
      return Math.floor(value / 10) * 10;
    }
    if (value < 10000) {
      return Math.floor(value / 100) * 100;
    }
    return Math.floor(value / 500) * 500;
  };

  // ✅ Default installments initialization for creation (signature + 20% contract duration)
  useEffect(() => {
    if (calculations.finalTotal <= 0) return;
    
    if (installments.length === 0) {
      const cleanAmount = roundToCleanValue(calculations.finalTotal / 2);
      const firstAmount = Math.round((calculations.finalTotal - cleanAmount) * 100) / 100;
      
      let finalFirst = firstAmount;
      let finalSecond = cleanAmount;
      
      if (roundToCleanValue(firstAmount) !== firstAmount) {
        let cleanFirst = roundToCleanValue(firstAmount);
        const payment2 = Math.round((calculations.finalTotal - cleanFirst) * 100) / 100;
        
        if (cleanFirst < payment2) {
          let step = 500;
          if (cleanFirst < 100) step = 1;
          else if (cleanFirst < 1000) step = 10;
          else if (cleanFirst < 10000) step = 100;
          
          cleanFirst += step;
        }
        finalFirst = cleanFirst;
        finalSecond = Math.round((calculations.finalTotal - cleanFirst) * 100) / 100;
      }
      
      setInstallments([
        { 
          amount: finalFirst, 
          paymentType: 'عند التوقيع', 
          description: 'الدفعة الأولى',
          dueDate: calculateDueDate('عند التوقيع', 0)
        },
        { 
          amount: finalSecond, 
          paymentType: 'بعد 20% من العقد', 
          description: 'الدفعة الثانية',
          dueDate: calculateDueDate('بعد 20% من العقد', 1)
        },
      ]);
      console.log('✅ Created default installments for new contract:', finalFirst, finalSecond);
    }
  }, [calculations.finalTotal, installments.length]);

  // Read initial contract_number from URL query params (if navigated from Gaps detector)
  useEffect(() => {
    const paramNum = searchParams.get('contract_number');
    const paramYear = searchParams.get('year');
    if (paramNum) {
      const parsed = parseInt(paramNum, 10);
      if (parsed > 0) {
        setCustomContractNumber(parsed);
        setNextContractNumber(String(parsed));
        if (paramYear) {
          setSelectedGapYear(paramYear);
          updateFormData({ startDate: `${paramYear}-01-01` });
        }
      }
    }
  }, [searchParams]);

  // Get next auto contract number
  useEffect(() => {
    (async () => {
      try {
        const { data, error } = await supabase
          .from('Contract')
          .select('Contract_Number')
          .order('Contract_Number', { ascending: false })
          .limit(1);

        if (!error && data && data.length > 0) {
          const lastNumber = parseInt(data[0].Contract_Number) || 0;
          const autoNum = String(lastNumber + 1);
          setAutoContractNumber(autoNum);
          if (!customContractNumber && !searchParams.get('contract_number')) {
            setNextContractNumber(autoNum);
          }
        } else {
          setAutoContractNumber('1');
          if (!customContractNumber && !searchParams.get('contract_number')) {
            setNextContractNumber('1');
          }
        }
      } catch (e) {
        console.warn('Failed to get next contract number, using 1');
        setAutoContractNumber('1');
        if (!customContractNumber && !searchParams.get('contract_number')) {
          setNextContractNumber('1');
        }
      }
    })();
  }, [customContractNumber]);

  const resetToAutoContractNumber = () => {
    setCustomContractNumber(null);
    setSelectedGapYear(null);
    setNextContractNumber(autoContractNumber || '1');
    toast.info(`تم استعادة الترقيم التسلسلي التلقائي (#${autoContractNumber || '1'})`);
  };

  // ✅ Load billboards with availability filter — cross-check active contracts
  useEffect(() => {
    (async () => {
      try {
        const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD

        // 1) Load billboards that look available based on their own fields
        const { data, error } = await supabase
          .from("billboards")
          .select(`
            "ID",
            "Billboard_Name",
            "Status",
            "Rent_End_Date",
            "Size",
            "Level",
            "Price",
            "Nearest_Landmark",
            "City",
            "Image_URL",
            "Faces_Count",
            "GPS_Coordinates",
            "Municipality",
            "District",
            "size_id"
          `)
          .or(`"Rent_End_Date".is.null,"Rent_End_Date".lt.${today}`)
          .eq("Status", "متاح");

        if (error) {
          console.error("Supabase error:", error);
          toast.error('فشل تحميل اللوحات: ' + (error.message || 'تحقق من الشبكة'));
          setBillboards([]);
          setLoading(false);
          return;
        }

        // 2) Load active contracts to cross-check billboard_ids
        const { data: activeContracts } = await supabase
          .from('Contract')
          .select('Contract_Number, billboard_ids, "End Date"')
          .gte('End Date', today);

        // Build a set of billboard IDs that are in active contracts
        const occupiedIds = new Set<number>();
        if (activeContracts) {
          for (const contract of activeContracts) {
            const ids = contract.billboard_ids;
            if (ids && typeof ids === 'string') {
              ids.split(',').forEach((id: string) => {
                const num = parseInt(id.trim(), 10);
                if (!isNaN(num)) occupiedIds.add(num);
              });
            }
          }
        }

        // 3) Filter out billboards that are actually in active contracts
        const availableBillboards = (data || []).filter(
          (b: any) => !occupiedIds.has(b.ID)
        );

        console.log('✅ تم تحميل', data?.length || 0, 'لوحة، منها', availableBillboards.length, 'متاحة فعلياً بعد التحقق من العقود النشطة');
        setBillboards(availableBillboards);
      } catch (e: any) {
        console.error("Unexpected error:", e);
        toast.error(e?.message || 'فشل تحميل اللوحات');
        setBillboards([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // ✅ Load pricing categories ONLY from DB
  useEffect(() => {
    (async () => {
      try {
        const { data, error } = await supabase
          .from('pricing_categories')
          .select('name')
          .order('name', { ascending: true });

        if (!error && Array.isArray(data)) {
          const categories = data.map((item: any) => item.name);
          setPricingCategories(categories);
        } else {
          setPricingCategories([]);
          toast.error('لم يتم العثور على فئات سعرية');
        }
      } catch (e) {
        console.error('Failed to load pricing categories:', e);
        setPricingCategories([]);
        toast.error('فشل تحميل فئات الأسعار');
      }
    })();
  }, []);

  // ✅ UNIFIED: Calculate billboard price using unified pricing hook
  const calculateBillboardPrice = (billboard: Billboard): number => {
    const basePrice = pricing.calculateBillboardPrice(
      billboard,
      formData.pricingMode,
      formData.durationMonths,
      formData.durationDays,
      formData.pricingCategory,
      convertPrice
    );
    const printCost = calculatePrintCost(billboard);
    return basePrice + printCost;
  };

  // Toggle billboard selection — مع كشف التعارض
  const toggleSelect = async (billboard: Billboard) => {
    const id = String(billboard.ID);

    // إذا كانت اللوحة محددة بالفعل → أزلها مباشرة بدون تحقق
    if (selected.includes(id)) {
      setSelected((prev) => prev.filter((x) => x !== id));
      return;
    }

    // التحقق من التعارض عند التواريخ المدخلة
    if (formData.startDate && formData.endDate) {
      const namesMap: Record<string, string> = { [id]: (billboard as any).Billboard_Name || (billboard as any).name || id };
      const conflicts = await checkBillboardConflicts(
        [id],
        formData.startDate,
        formData.endDate,
        undefined,
        namesMap
      );

      if (conflicts.length > 0) {
        setPendingConflictBillboard(billboard);
        setConflictList(conflicts);
        setConflictDialogOpen(true);
        return; // انتظر تأكيد المستخدم
      }
    }

    // لا تعارض → أضف مباشرة
    setSelected((prev) => [...prev, id]);
  };

  // Remove selected billboard
  const removeSelected = (id: string) => setSelected((prev) => prev.filter((x) => x !== id));

  // جلب لوحات من عدة عقود: المؤجرة لنفس الزبون ليست في كتالوج المتاح، فنضيف بياناتها لتُسعَّر وتُعرض
  const [importBoardsOpen, setImportBoardsOpen] = useState(false);
  const addImportedBoards = (rows: any[]) => {
    const knownIds = new Set(billboards.map(b => String(b.ID)));
    const missing = rows.filter(b => !knownIds.has(String(b.ID)));
    if (missing.length) setBillboards(prev => [...prev, ...missing]);
    const ids = rows.map(b => String(b.ID));
    setSelected(prev => Array.from(new Set([...prev, ...ids])));
    toast.success(`أُضيفت ${ids.length} لوحة من العقود المختارة`);
  };

  // ✅ UNIFIED: Submit contract with better error handling
  const submit = async () => {
    try {
      console.log('🚀 Starting contract submission...');
      
      if (!formData.customerName || !formData.startDate || !formData.endDate || selected.length === 0) {
        toast.error('يرجى تعبئة بيانات الزبون والتواريخ واختيار لوحات');
        return;
      }

      const validation = installmentManager.validateInstallments();
      if (!validation.isValid) {
        toast.error(validation.message);
        return;
      }

      setSaving(true);
      console.log('✅ Validation passed, preparing payload...');

      const selectedBillboardsData = billboards
        .filter((b) => selected.includes(String(b.ID)))
        .map((b) => ({
          id: String(b.ID),
          name: b.Billboard_Name || '',
          location: b.Nearest_Landmark || '',
          city: b.City || '',
          size: b.Size || '',
          level: b.Level || '',
          price: Number(b.Price) || 0,
          image: b.Image_URL || '',
          contractPrice: calculateBillboardPrice(b),
          printCost: calculatePrintCost(b),
          pricingCategory: formData.pricingCategory,
          pricingMode: formData.pricingMode,
          duration: formData.pricingMode === 'months' ? formData.durationMonths : formData.durationDays
        }));

      const payload: any = {
        customer_name: formData.customerName,
        start_date: formData.startDate,
        end_date: formData.endDate,
        'Customer Name': formData.customerName,
        'Ad Type': formData.adType,
        'Contract Date': formData.startDate,
        'End Date': formData.endDate,
        'Duration': formData.pricingMode === 'months'
          ? durationName(formData.durationMonths, durations)
          : `${formData.durationDays} يوم`,
        'Total': calculations.finalTotal,
        'Total Rent': rentalCostOnly,
        'Discount': calculations.discountAmount,
        ad_type: formData.adType,
        billboard_ids: selected,
        customer_category: formData.pricingCategory,
        billboards_data: JSON.stringify(selectedBillboardsData),
        billboards_count: selectedBillboardsData.length,
        // ✅ Store billboard prices with discount details for history
        billboard_prices: JSON.stringify(withCompensation(selectedBillboardsData.map(b => {
          const billboardPrice = b.contractPrice; // السعر قبل الخصم
          const discountPerBillboard = selected.length > 0 
            ? calculations.discountAmount * (billboardPrice / estimatedTotalWithPrint)
            : 0;
          
          return {
            billboardId: b.id,
            priceBeforeDiscount: billboardPrice,
            discountPerBillboard: discountPerBillboard,
            priceAfterDiscount: billboardPrice - discountPerBillboard,
            contractPrice: billboardPrice - discountPerBillboard,
            printCost: b.printCost,
            pricingCategory: b.pricingCategory,
            pricingMode: b.pricingMode,
            duration: b.duration
          };
        }), compensationChoices)),
        installments_data: installments,
        installation_cost: installationEnabled ? convertPrice(installationCost) : 0,
        installation_enabled: installationEnabled,
        print_cost: printCostTotal,
        print_cost_enabled: printCostEnabled,
        print_price_per_meter: printPricePerMeter,
        contract_currency: contractCurrency,
        exchange_rate: exchangeRate,
        fee: String(operatingFee),
        operating_fee_rate: operatingFeeRate,
        'Total Paid': 0,
        'Remaining': calculations.finalTotal,
        rent_cost: calculations.finalTotal,
        discount: calculations.discountAmount,
        billboard_designs: JSON.stringify(designs),
        pricing_mode: formData.pricingMode,
        duration_months: formData.pricingMode === 'months' ? formData.durationMonths : null,
        duration_days: formData.pricingMode === 'days' ? formData.durationDays : null,
        use_30_day_month: use30DayMonth,
        installment_distribution_type: installmentDistributionType,
        installment_first_payment_amount: installmentFirstPaymentAmount,
        installment_first_payment_type: installmentFirstPaymentType,
        installment_interval: installmentInterval,
        installment_count: installmentCount,
        installment_first_at_signing: installmentFirstAtSigning,
        friend_rental_data: friendBillboardCosts.length > 0 ? JSON.stringify(friendBillboardCosts) : null,
        friend_rental_includes_installation: friendRentalIncludesInstallation,
        friend_rental_operating_fee_enabled: friendRentalOperatingFeeEnabled,
        friend_rental_operating_fee_rate: friendRentalOperatingFeeRate,
        contract_number: customContractNumber || (nextContractNumber ? Number(nextContractNumber) : undefined),
        Contract_Number: customContractNumber || (nextContractNumber ? Number(nextContractNumber) : undefined),
      };
      
      if (formData.customerId) payload.customer_id = formData.customerId;
      
      console.log('📦 Payload prepared:', {
        customer: payload.customer_name,
        billboards: payload.billboard_ids?.length || 0,
        total: payload.Total,
        installments: payload.installments_data?.length || 0
      });
      
      console.log('💾 Calling createContract...');
      const result = await createContract(payload);
      console.log('✅ Contract created successfully:', result?.Contract_Number);
      
      toast.success(`تم إنشاء العقد بعملة ${getCurrentCurrency().name} بنجاح`);
      navigate('/admin/contracts');
    } catch (e: any) {
      console.error('❌ Contract creation error:', e);
      console.error('Error details:', {
        message: e?.message,
        details: e?.details,
        hint: e?.hint,
        code: e?.code
      });
      toast.error(e?.message || 'فشل إنشاء العقد');
    } finally {
      setSaving(false);
      console.log('🏁 Contract submission finished');
    }
  };

  const currentCurrency = getCurrentCurrency();
  const fmtMoney = (n: number) => Number(n || 0).toLocaleString('ar-LY', { maximumFractionDigits: 2 });
  const selectedBoards = billboards.filter((b) => selected.includes(String(b.ID)));
  const friendBoards = selectedBoards.filter((b) => (b as any).friend_company_id);
  const installmentsSum = installments.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const installmentsGap = Math.round((installmentsSum - calculations.finalTotal) * 100) / 100;
  const durationLabel = formData.pricingMode === 'days' ? `${formData.durationDays} يوم` : durationName(formData.durationMonths, durations);
  const regularFeeBase = Math.max(0, (!installationEnabled ? calculations.finalTotal - printCostTotal : rentalCostOnly) - totalFriendCosts);

  // تجميع التركيب والطباعة حسب المقاس (نفس عرض صفحة التعديل)
  const installationRows = Array.from(
    installationDetails.reduce((map, d) => {
      const row = map.get(d.size) || { label: d.size, count: 0, value: 0 };
      row.count += 1; row.value += Number(d.installationPrice || 0);
      return map.set(d.size, row);
    }, new Map<string, { label: string; count: number; value: number }>()).values()
  ).map((r) => ({ label: r.label, sub: `${r.count} لوحة`, value: convertPrice(r.value) }));
  const printRows = Array.from(
    selectedBoards.reduce((map, b) => {
      const size = String(b.Size || (b as any).size || 'غير محدد');
      const row = map.get(size) || { label: size, count: 0, faces: Number(b.Faces_Count || 1), value: 0 };
      row.count += 1; row.value += calculatePrintCost(b);
      return map.set(size, row);
    }, new Map<string, { label: string; count: number; faces: number; value: number }>()).values()
  ).map((r) => ({ label: r.label, sub: `${r.count} لوحة × ${r.faces} وجه`, value: r.value }));

  const sections = [
    { key: 'basics', label: 'بيانات العقد', hint: 'الزبون والتواريخ', icon: Info },
    { key: 'boards', label: 'لوحات العقد', hint: `${selected.length} لوحة`, icon: LayoutGrid },
    { key: 'catalog', label: 'إضافة لوحات', hint: 'بحث وخريطة', icon: PlusCircle },
    { key: 'pricing', label: 'الأسعار والخصومات', hint: `${fmtMoney(calculations.finalTotal)} ${currentCurrency.symbol}`, icon: Calculator },
    { key: 'payments', label: 'توزيع الدفعات', hint: `${installments.length} دفعات`, icon: Wallet },
    { key: 'friends', label: 'إيجارات الشركات', hint: 'لوحات صديقة', icon: Building2 },
    { key: 'designs', label: 'التصاميم', hint: 'تصاميم اللوحات', icon: Palette },
  ] as const;

  return (
    <>
    <EditWorkspaceShell
      title={`عقد جديد${nextContractNumber ? ` #${nextContractNumber}` : ''}`}
      subtitle={`${formData.customerName || 'اختر الزبون'}${formData.adType ? ` · ${formData.adType}` : ''}${formData.startDate ? ` · ${formData.startDate} ← ${formData.endDate || '—'}` : ''}`}
      status={{ label: 'مسودة — لم يُحفظ بعد', tone: 'info' }}
      badges={customContractNumber ? (
        <Badge className="gap-1 bg-amber-500 text-xs font-bold text-black"><Sparkles className="h-3 w-3" />رقم ناقص (#{customContractNumber})</Badge>
      ) : undefined}
      onBack={() => navigate('/admin/contracts')}
      hidePrint
      onSave={submit}
      saveLabel="إنشاء العقد"
      saving={saving}
      extraActions={
        <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5 border-amber-500/40 text-amber-600 hover:bg-amber-500/10 dark:text-amber-400" onClick={() => setMissingNumbersDialogOpen(true)}>
          <Hash className="h-4 w-4" />عقد لرقم ناقص
        </Button>
      }
      sections={sections}
      active={workspaceSection}
      onSectionChange={(k) => { setWorkspaceSection(k as typeof workspaceSection); setSectionNavTick((t) => t + 1); }}
      navLabel="أقسام إنشاء العقد"
      mobileSummary={
        <EditMobileSummary items={[
          { label: 'اللوحات', value: String(selected.length) },
          { label: 'الإجمالي', value: fmtMoney(calculations.finalTotal), tone: 'primary' },
          { label: 'فرق الدفعات', value: Math.abs(installmentsGap) > 0.5 ? fmtMoney(installmentsGap) : 'مطابقة', tone: Math.abs(installmentsGap) > 0.5 ? 'bad' : 'good' },
        ]} />
      }
      summary={
        <EditSummaryPanel
          currency={currentCurrency.symbol}
          totalLabel="إجمالي العقد"
          finalTotal={calculations.finalTotal}
          discount={Number(calculations.discountAmount || 0)}
          installmentsSum={installmentsSum}
          boardsCount={selected.length}
          durationLabel={durationLabel}
          startDate={formData.startDate}
          endDate={formData.endDate}
          includeInstallation={installationEnabled}
          includePrint={printCostEnabled}
          onReviewPayments={() => { setWorkspaceSection('payments'); setSectionNavTick((t) => t + 1); }}
          quickActions={[
            { label: 'إضافة لوحات', icon: PlusCircle, onClick: () => setWorkspaceSection('catalog') },
            { label: 'عقد لرقم ناقص', icon: Hash, onClick: () => setMissingNumbersDialogOpen(true), tone: 'warning' },
          ]}
          note="العقد لا يُحفظ قبل الضغط على «إنشاء العقد». الإيقاف والتبديل والملاحق متاحة بعد الإنشاء من صفحة التعديل."
        />
      }
    >
      <RentalCompensationAlert billboards={selectedBoards} startDate={formData.startDate} endDate={formData.endDate} choices={compensationChoices} onChange={setCompensationChoices} />

      {/* رقم عقد ناقص */}
      {customContractNumber && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-bold">يُنشأ العقد بالرقم المتروك #{nextContractNumber} {selectedGapYear ? `(سنة ${selectedGapYear})` : ''}</p>
            <p className="text-xs text-muted-foreground">تُملأ هذه الفجوة بدلاً من الرقم التسلسلي التالي (#{autoContractNumber}).</p>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={resetToAutoContractNumber} className="h-8 gap-1.5 text-xs">
            <RotateCcw className="h-3.5 w-3.5" />استعادة الرقم التلقائي (#{autoContractNumber})
          </Button>
        </div>
      )}

      <div id="contract-basics-head" className="scroll-mt-28 border-b border-border pb-2"><h2 className="text-base font-bold">بيانات العقد</h2><p className="text-xs text-muted-foreground">الزبون والإعلان والفترة</p></div>
      <section id="contract-basics" className="grid scroll-mt-28 items-start gap-4 lg:grid-cols-2" aria-label="بيانات العقد">
        <CustomerInfoForm
          customerName={formData.customerName}
          setCustomerName={(name) => updateFormData({ customerName: name })}
          adType={formData.adType}
          setAdType={(adType) => updateFormData({ adType })}
          pricingCategory={formData.pricingCategory}
          setPricingCategory={(category) => updateFormData({ pricingCategory: category })}
          pricingCategories={pricingCategories}
          pricingCategorySource={pricingCategorySource}
          customers={customers}
          customerOpen={customerOpen}
          setCustomerOpen={setCustomerOpen}
          customerQuery={customerQuery}
          setCustomerQuery={setCustomerQuery}
          onAddCustomer={handleAddCustomer}
          onSelectCustomer={handleSelectCustomer}
          customerCompany={selectedCustomer?.company}
          customerPhone={selectedCustomer?.phone}
        />
        <ContractDatesForm
          startDate={formData.startDate}
          setStartDate={(startDate) => updateFormData({ startDate })}
          endDate={formData.endDate}
          pricingMode={formData.pricingMode}
          setPricingMode={(pricingMode) => updateFormData({ pricingMode })}
          durationMonths={formData.durationMonths}
          setDurationMonths={(durationMonths) => updateFormData({ durationMonths })}
          durationDays={formData.durationDays}
          setDurationDays={(durationDays) => updateFormData({ durationDays })}
          use30DayMonth={use30DayMonth}
          setUse30DayMonth={setUse30DayMonth}
        />
      </section>

      <div className="flex flex-col gap-8">
        {/* لوحات العقد */}
        <div id="contract-boards-list" className="scroll-mt-28 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold">لوحات العقد</h2>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setImportBoardsOpen(true)} className="min-h-10 cursor-pointer gap-2">
                <FileText className="h-4 w-4" />جلب من عقود
              </Button>
              <Button type="button" variant="outline" onClick={() => setWorkspaceSection('catalog')} className="min-h-10 cursor-pointer gap-2">
                <Plus className="h-4 w-4" />اختيار لوحات
              </Button>
            </div>
          </div>
          <ContractBoardsImportDialog
            open={importBoardsOpen}
            onOpenChange={setImportBoardsOpen}
            customerId={formData.customerId}
            customerName={formData.customerName}
            startDate={formData.startDate}
            selectedIds={selected}
            onAdd={addImportedBoards}
          />
          {selected.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center">
              <LayoutGrid className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
              <p className="font-semibold">لم تُضف لوحات بعد</p>
              <p className="mb-4 text-sm text-muted-foreground">اختر اللوحات من القائمة أو الخريطة؛ الأسعار تُحسب حسب الفئة والمدة.</p>
              <Button type="button" onClick={() => setWorkspaceSection('catalog')} className="gap-1.5"><Plus className="h-4 w-4" />اختيار لوحات</Button>
            </div>
          ) : (
            <SelectedBillboardsCard
              selected={selected}
              billboards={billboards}
              onRemoveSelected={removeSelected}
              onBulkRemove={(ids) => setSelected((prev) => prev.filter((x) => !ids.includes(x)))}
              calculateBillboardPrice={calculateBillboardPrice}
              installationDetails={installationDetails}
              pricingMode={formData.pricingMode}
              durationMonths={formData.durationMonths}
              durationDays={formData.durationDays}
              currencySymbol={currentCurrency.symbol}
              totalDiscount={calculations.discountAmount}
              customerCategory={formData.pricingCategory}
              printCostEnabled={printCostEnabled}
              installationEnabled={installationEnabled}
              startDate={formData.startDate}
              endDate={formData.endDate}
              customerName={formData.customerName}
              adType={formData.adType}
            />
          )}
        </div>

        {/* الأسعار والخصومات */}
        <div id="contract-pricing" className="min-w-0 scroll-mt-28 space-y-6">
          <div className="border-b border-border pb-2"><h2 className="text-base font-bold">الأسعار والخصومات</h2></div>
          <EditGroupNav items={[
            { id: 'pricing-settings', label: 'الإعدادات والخدمات' },
            { id: 'contract-summary', label: 'الخصم والإجمالي' },
            { id: 'contract-payments', label: 'الدفعات' },
          ]} />
          <EditGroup id="pricing-settings" title="الإعدادات والخدمات" description="العملة، ثم تكاليف التركيب والطباعة ورسوم التشغيل">
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <PricingSettingsCard
                currency={contractCurrency}
                setCurrency={setContractCurrency}
                exchangeRate={exchangeRate}
                setExchangeRate={setExchangeRate}
                currencies={CURRENCIES}
                currencySymbol={currentCurrency.symbol}
              />
              <div className="space-y-4">
                <ServiceCostCard
                  icon={Wrench}
                  title="التركيب"
                  description="تكلفة تركيب اللوحات حسب المقاس"
                  enabled={installationEnabled}
                  onToggle={setInstallationEnabled}
                  rows={installationRows}
                  total={convertPrice(installationCost)}
                  currencySymbol={currentCurrency.symbol}
                  emptyText="لا توجد لوحات مختارة"
                  disabledText="العقد بدون تكلفة تركيب؛ رسوم التشغيل تُحسب من الإجمالي"
                />
                <ServiceCostCard
                  icon={FileText}
                  title="الطباعة"
                  description="المساحة × الأوجه × سعر المتر؛ تُضاف إلى سعر كل لوحة"
                  enabled={printCostEnabled}
                  onToggle={setPrintCostEnabled}
                  extra={
                    <Field label={`سعر المتر المربع (${currentCurrency.symbol})`} hint="يُطبّق على مساحة كل الأوجه المطبوعة">
                      <Input type="number" min="0" step="0.01" value={printPricePerMeter}
                        onChange={(e) => setPrintPricePerMeter(Number(e.target.value) || 0)} className="h-10 text-center tabular-nums" />
                    </Field>
                  }
                  rows={printPricePerMeter > 0 ? printRows : []}
                  total={printCostTotal}
                  currencySymbol={currentCurrency.symbol}
                  emptyText={selected.length === 0 ? 'لا توجد لوحات مختارة' : 'أدخل سعر المتر لحساب التكلفة'}
                  disabledText="العقد غير شامل تكاليف الطباعة"
                />
              </div>
            </div>
            <OperatingFeesCard
              showRegular={selected.length > 0}
              regularBase={regularFeeBase}
              regularRate={operatingFeeRate}
              setRegularRate={setOperatingFeeRate}
              regularFee={operatingFee - friendOperatingFeeAmount}
              showPartnership={false}
              partnershipBase={0}
              partnershipRate={0}
              setPartnershipRate={() => {}}
              partnershipFee={0}
              friendFee={friendOperatingFeeAmount}
              friendRate={friendRentalOperatingFeeRate}
              currencySymbol={currentCurrency.symbol}
            />
          </EditGroup>

          <EditGroup id="contract-summary" title="الخصم والإجمالي" description="تعديل الإجمالي، خصم العقد، وصافي الإيجار">
            <CostSummaryCard
              estimatedTotal={estimatedTotalWithPrint}
              rentCost={calculations.baseTotal}
              setRentCost={(cost) => updateFormData({ rentCost: cost })}
              setUserEditedRentCost={setUserEditedRentCost}
              discountType={formData.discountType}
              setDiscountType={(discountType) => updateFormData({ discountType })}
              discountValue={formData.discountValue}
              setDiscountValue={(discountValue) => updateFormData({ discountValue })}
              baseTotal={calculations.baseTotal}
              discountAmount={calculations.discountAmount}
              finalTotal={calculations.finalTotal}
              installationCost={installationEnabled ? convertPrice(installationCost) : 0}
              rentalCostOnly={rentalCostOnly}
              operatingFee={operatingFee}
              operatingFeeRate={operatingFeeRate}
              currentContract={null}
              originalTotal={0}
              onSave={submit}
              onCancel={() => navigate('/admin/contracts')}
              saving={saving}
              totalFriendCosts={totalFriendCosts}
              printCost={printCostTotal}
              printCostEnabled={printCostEnabled}
              installationEnabled={installationEnabled}
              currencySymbol={currentCurrency.symbol}
              friendRentalOperatingFeeEnabled={friendRentalOperatingFeeEnabled}
              setFriendRentalOperatingFeeEnabled={setFriendRentalOperatingFeeEnabled}
              friendRentalOperatingFeeRate={friendRentalOperatingFeeRate}
              setFriendRentalOperatingFeeRate={setFriendRentalOperatingFeeRate}
              friendOperatingFeeAmount={friendOperatingFeeAmount}
            />
          </EditGroup>

          <EditGroup id="contract-payments" title="الدفعات" description="جدول السداد يجب أن يطابق إجمالي العقد">
            <InstallmentsManager
              installments={installments}
              finalTotal={calculations.finalTotal}
              startDate={formData.startDate}
              endDate={formData.endDate}
              onDistributeEvenly={installmentManager.distributeEvenly}
              onDistributeWithInterval={installmentManager.distributeWithInterval}
              onDistributeByDurationPeriods={installmentManager.distributeByDurationPeriods}
              onCreateManualInstallments={installmentManager.createManualInstallments}
              onApplyUnequalDistribution={(payments) => {
                setInstallments(payments.map((p) => ({ amount: p.amount, paymentType: p.paymentType, description: p.description, dueDate: p.dueDate })));
              }}
              onAddInstallment={installmentManager.addInstallment}
              onRemoveInstallment={installmentManager.removeInstallment}
              onUpdateInstallment={updateInstallment}
              onClearAll={installmentManager.clearAllInstallments}
              installmentSummary={installmentManager.getInstallmentSummary()}
              savedDistributionType={installmentDistributionType}
              savedFirstPaymentAmount={installmentFirstPaymentAmount}
              savedFirstPaymentType={installmentFirstPaymentType}
              savedInterval={installmentInterval}
              savedCount={installmentCount}
              savedHasDifferentFirstPayment={hasDifferentFirstPayment}
              savedFirstAtSigning={installmentFirstAtSigning}
              onDistributionTypeChange={setInstallmentDistributionType}
              onFirstPaymentAmountChange={setInstallmentFirstPaymentAmount}
              onFirstPaymentTypeChange={setInstallmentFirstPaymentType}
              onIntervalChange={setInstallmentInterval}
              onCountChange={setInstallmentCount}
              onHasDifferentFirstPaymentChange={setHasDifferentFirstPayment}
              onFirstAtSigningChange={setInstallmentFirstAtSigning}
            />
          </EditGroup>
        </div>

        {/* إيجارات الشركات الصديقة */}
        <div id="contract-friends" className="scroll-mt-28 space-y-3">
          <div className="border-b border-border pb-2"><h2 className="text-base font-bold">إيجارات الشركات الصديقة</h2></div>
          {friendBoards.length === 0 ? (
            <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">لا توجد لوحات مستأجرة من شركات صديقة ضمن هذا العقد.</p>
          ) : (
            <FriendBillboardsBulkRental
              friendBillboards={friendBoards.map((b) => ({
                id: String((b as any).ID),
                size: (b as any).Size || (b as any).size || 'غير محدد',
                friendCompanyId: (b as any).friend_company_id,
                friendCompanyName: (b as any).friend_companies?.name || 'شركة صديقة',
              }))}
              friendBillboardCosts={friendBillboardCosts}
              onUpdateFriendCost={updateFriendBillboardCost}
              includesInstallation={friendRentalIncludesInstallation}
              onIncludesInstallationChange={setFriendRentalIncludesInstallation}
              currencySymbol={currentCurrency.symbol}
              operatingFeeEnabled={friendRentalOperatingFeeEnabled}
              operatingFeeRate={friendRentalOperatingFeeRate}
              onOperatingFeeEnabledChange={setFriendRentalOperatingFeeEnabled}
              onOperatingFeeRateChange={setFriendRentalOperatingFeeRate}
              operatingFeeAmount={friendOperatingFeeAmount}
            />
          )}
        </div>

        {/* التصاميم */}
        <div id="contract-designs" className="scroll-mt-28 space-y-3">
          <div className="border-b border-border pb-2"><h2 className="text-base font-bold">التصاميم</h2></div>
          {selected.length === 0 ? (
            <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">أضف لوحات أولاً لإرفاق تصاميمها.</p>
          ) : (
            <DesignManager
              selectedBillboards={selectedBoards.map((b) => ({
                id: String(b.ID),
                name: b.Billboard_Name || '',
                Image_URL: (b as any).Image_URL,
                image: (b as any).image,
                Nearest_Landmark: (b as any).Nearest_Landmark,
                nearest_landmark: (b as any).nearest_landmark,
              }))}
              designs={designs}
              onChange={setDesigns}
              contractId={nextContractNumber}
            />
          )}
        </div>
      </div>

      {/* اختيار اللوحات: طبقة كاملة فوق الصفحة (نفس صفحة التعديل) */}
      {createPortal(
        <div className={workspaceSection === 'catalog' ? 'fixed inset-0 z-[9990] space-y-3 overflow-y-auto bg-background p-3 md:p-6' : 'hidden'} role="region" aria-label="اختيار لوحات للعقد" dir="rtl">
          <Tabs value={viewMode} onValueChange={(val) => setViewMode(val as 'list' | 'map')} className="flex w-full flex-col">
            <div className="relative z-10 -mx-3 -mt-3 space-y-3 border-b border-border bg-background/95 px-3 py-3 backdrop-blur md:sticky md:top-0 md:-mx-6 md:-mt-6 md:px-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-bold">اختيار لوحات العقد الجديد</h2>
                  <p className="text-xs text-muted-foreground">{filteredBillboards.length} لوحة معروضة · {selected.length} في العقد · الفئة {formData.pricingCategory} · {durationLabel}</p>
                </div>
                <div className="flex items-center gap-2">
                  <TabsList className="h-9 bg-muted/50 p-1">
                    <TabsTrigger value="list" className="h-7 cursor-pointer gap-1.5 px-3 text-xs data-[state=active]:bg-card data-[state=active]:shadow-sm"><List className="h-3.5 w-3.5" />قائمة</TabsTrigger>
                    <TabsTrigger value="map" className="h-7 cursor-pointer gap-1.5 px-3 text-xs data-[state=active]:bg-card data-[state=active]:shadow-sm"><MapIcon className="h-3.5 w-3.5" />خريطة</TabsTrigger>
                  </TabsList>
                  <Button type="button" onClick={() => { setWorkspaceSection('boards'); setSectionNavTick((t) => t + 1); }} className="h-9 gap-1.5">تم — العودة إلى العقد ({selected.length})</Button>
                </div>
              </div>
              <BillboardFilters
                searchQuery={searchQuery}
                setSearchQuery={setSearchQuery}
                cityFilter={cityFilter}
                setCityFilter={setCityFilter}
                sizeFilter={sizeFilter}
                setSizeFilter={setSizeFilter}
                statusFilter={statusFilter}
                setStatusFilter={setStatusFilter}
                pricingCategory={formData.pricingCategory}
                setPricingCategory={(category) => updateFormData({ pricingCategory: category })}
                cities={cities}
                sizes={sizes}
                pricingCategories={pricingCategories}
                municipalities={municipalities}
                municipalityFilter={municipalityFilter}
                setMunicipalityFilter={setMunicipalityFilter}
                sizeFilters={sizeFilters}
                setSizeFilters={setSizeFilters}
                cityFilters={cityFilters}
                setCityFilters={setCityFilters}
                municipalityFilters={municipalityFilters}
                setMunicipalityFilters={setMunicipalityFilters}
                totalCount={filteredBillboards.length}
                selectedCount={selected.length}
              />
            </div>

            <TabsContent value="list" className="m-0">
              <div className="pt-1">
                <AvailableBillboardsGrid
                  billboards={filteredBillboards}
                  selected={selected}
                  onToggleSelect={toggleSelect}
                  loading={loading}
                  calculateBillboardPrice={calculateBillboardPrice}
                  pricingMode={formData.pricingMode}
                  durationMonths={formData.durationMonths}
                  durationDays={formData.durationDays}
                  pricingCategory={formData.pricingCategory}
                  onSelectCityFilter={(c) => setCityFilter(c)}
                  onSelectMunicipalityFilter={(m) => setMunicipalityFilter(m)}
                  onSelectSizeFilter={(s) => setSizeFilter(s)}
                />
              </div>
            </TabsContent>

            <TabsContent value="map" className="relative m-0 mt-1 h-[calc(100vh-220px)] min-h-[520px] overflow-hidden rounded-xl border border-border p-0">
              <SelectableGoogleHomeMap
                className="h-full min-h-[650px] w-full"
                hideInternalFilters
                billboards={filteredBillboards.map(b => ({
                  ...b,
                  id: String(b.ID || ''),
                  name: b.Billboard_Name || '',
                  location: b.Nearest_Landmark || '',
                  size: b.Size || '',
                  status: (b.Status === 'متاح' || b.Status === 'available') ? 'available' : 'rented',
                  coordinates: (b as any).GPS_Coordinates || '',
                  imageUrl: b.Image_URL || '',
                  expiryDate: (b as any).Rent_End_Date || null,
                  area: (b as any).District || '',
                  municipality: b.Municipality || '',
                  Customer_Name: (b as any).Customer_Name || '',
                  Ad_Type: (b as any).Ad_Type || '',
                  size_id: (b as any).size_id || null,
                })) as Billboard[]}
                selectedBillboards={selectedBillboardsSet}
                onToggleSelection={(id) => {
                  const billboard = billboards.find((b: any) => String(b.ID) === id);
                  if (billboard) toggleSelect(billboard);
                }}
                onSelectMultiple={(billboardIds) => {
                  billboardIds.forEach(id => {
                    const billboard = billboards.find((b: any) => String(b.ID) === id);
                    if (billboard && !selected.includes(String(billboard.ID))) toggleSelect(billboard);
                  });
                }}
                onSelectAll={() => {
                  const availableIds = filteredBillboards.map(b => String(b.ID));
                  setSelected(availableIds);
                  toast.success(`تم تحديد ${availableIds.length} لوحة`);
                }}
                onClearAll={() => {
                  setSelected([]);
                  toast.info('تم إلغاء تحديد جميع اللوحات');
                }}
                pricingMode={formData.pricingMode}
                durationMonths={formData.durationMonths}
                durationDays={formData.durationDays}
                pricingCategory={formData.pricingCategory}
                calculateBillboardPrice={calculateBillboardPrice}
              />
            </TabsContent>
          </Tabs>
        </div>,
        document.body,
      )}
    </EditWorkspaceShell>

      {/* ── حوار تحذير التأجير المزدوج ── */}
      <BillboardConflictDialog
        open={conflictDialogOpen}
        conflicts={conflictList}
        singleBillboardName={
          pendingConflictBillboard
            ? ((pendingConflictBillboard as any).Billboard_Name || (pendingConflictBillboard as any).name)
            : undefined
        }
        onConfirm={() => {
          if (pendingConflictBillboard) {
            const id = String((pendingConflictBillboard as any).ID);
            setSelected((prev) => [...prev, id]);
          }
          setConflictDialogOpen(false);
          setPendingConflictBillboard(null);
          setConflictList([]);
        }}
        onCancel={() => {
          setConflictDialogOpen(false);
          setPendingConflictBillboard(null);
          setConflictList([]);
        }}
      />

      {/* Missing Contract Numbers Finder Dialog */}
      <MissingContractNumbersDialog
        open={missingNumbersDialogOpen}
        onOpenChange={setMissingNumbersDialogOpen}
        initialYear={selectedGapYear ? (selectedGapYear === 'all' ? 'all' : Number(selectedGapYear)) : undefined}
        onSelectMissingNumber={(gapNumber, gapYear) => {
          setCustomContractNumber(gapNumber);
          setNextContractNumber(String(gapNumber));
          setSelectedGapYear(gapYear);
          if (gapYear && typeof gapYear === 'number') {
            updateFormData({ startDate: `${gapYear}-01-01` });
          }
        }}
      />
    </>
  );
}
