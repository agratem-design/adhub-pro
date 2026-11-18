import React, { useMemo, useState, useEffect } from 'react';
import type { Billboard } from '@/types';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { List, Map as MapIcon } from 'lucide-react';
import { BillboardFilters } from './BillboardFilters';
import { AvailableBillboardsGrid } from './AvailableBillboardsGrid';
import SelectableGoogleHomeMap from '@/components/Map/SelectableGoogleHomeMap';
import { isBillboardAvailable, getDaysUntilExpiry, getCurrentContractNumber, isContractExpired } from '@/utils/contractUtils';
import { matchesSearchQuery } from '@/lib/arabicSearch';
import { sortBillboardsStandardSync } from '@/lib/billboardSorter';
import { isSameCanonicalSize, isDimensionTextSimilar } from './InstantBillboardSwapDialog';

export interface ReplacementBillboardCatalogSelectorProps {
  billboards: Billboard[];
  loading: boolean;
  selectedBillboardId: string | null;
  onSelectBillboard: (billboard: Billboard | null) => void;
  originalBillboard?: any;
  defaultSizeFilter?: string;
  enforceSameSize?: boolean;
  occupiedBillboardIds?: Map<number, string | null>;
  headerTitle: React.ReactNode;
  headerSubtitle?: React.ReactNode;
  headerActions?: React.ReactNode;
  bannerContent?: React.ReactNode;
  pricingCategory?: string;
}

export function ReplacementBillboardCatalogSelector({
  billboards,
  loading,
  selectedBillboardId,
  onSelectBillboard,
  originalBillboard,
  defaultSizeFilter,
  enforceSameSize = false,
  occupiedBillboardIds = new Map(),
  headerTitle,
  headerSubtitle,
  headerActions,
  bannerContent,
  pricingCategory: initialPricingCategory = 'عادي',
}: ReplacementBillboardCatalogSelectorProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [cityFilter, setCityFilter] = useState('all');
  const [cityFilters, setCityFilters] = useState<string[]>([]);
  const [municipalityFilter, setMunicipalityFilter] = useState('all');
  const [municipalityFilters, setMunicipalityFilters] = useState<string[]>([]);
  const [sizeFilter, setSizeFilter] = useState('all');
  const [sizeFilters, setSizeFilters] = useState<string[]>(
    defaultSizeFilter ? [defaultSizeFilter] : [],
  );
  const [statusFilter, setStatusFilter] = useState('available');
  const [pricingCategory, setPricingCategory] = useState(initialPricingCategory);

  useEffect(() => {
    if (defaultSizeFilter) {
      setSizeFilters([defaultSizeFilter]);
    } else {
      setSizeFilters([]);
    }
  }, [defaultSizeFilter]);

  const cities = useMemo(() => {
    return Array.from(
      new Set(
        billboards
          .map((b: any) => String(b.City || b.city || '').trim())
          .filter(Boolean),
      ),
    ).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [billboards]);

  const municipalities = useMemo(() => {
    return Array.from(
      new Set(
        billboards
          .map((b: any) => String(b.Municipality || b.municipality || '').trim())
          .filter(Boolean),
      ),
    ).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [billboards]);

  const sizes = useMemo(() => {
    return Array.from(
      new Set(
        billboards
          .map((b: any) => String(b.Size || b.size || '').trim())
          .filter(Boolean),
      ),
    );
  }, [billboards]);

  const pricingCategories = useMemo(() => ['عادي', 'شركات', 'مسوقين', 'المدينة'], []);

  const filtered = useMemo(() => {
    const searched = searchQuery.trim()
      ? billboards.filter((billboard: any) => {
          const bId = String(billboard.ID ?? billboard.id ?? '');
          const code = billboard.Code || billboard.code || `TR-${bId.padStart(4, '0')}`;
          const contractNo = getCurrentContractNumber(billboard);
          return matchesSearchQuery(
            [
              billboard.Billboard_Name,
              billboard.name,
              code,
              billboard.Nearest_Landmark,
              billboard.location,
              billboard.Municipality,
              billboard.municipality,
              billboard.District,
              billboard.area,
              billboard.City,
              billboard.city,
              billboard.Customer_Name,
              billboard.clientName,
              billboard.Size,
              billboard.size,
              billboard.Level,
              billboard.level,
              billboard.Ad_Type,
              billboard.adType,
              contractNo,
              billboard.Contract_Number,
              bId,
            ],
            searchQuery,
          );
        })
      : billboards;

    const matching = searched.filter((billboard: any) => {
      const statusValue = String(billboard.Status ?? billboard.status ?? '').trim();
      const statusLower = statusValue.toLowerCase();
      const maintenanceStatus = String(billboard.maintenance_status ?? '').trim();

      const isRemoved =
        statusValue === 'إزالة' ||
        statusLower === 'ازالة' ||
        maintenanceStatus === 'تحتاج ازالة لغرض التطوير' ||
        maintenanceStatus === 'لم يتم التركيب';
      if (isRemoved) return false;

      if (enforceSameSize && originalBillboard) {
        const sameCanonical = isSameCanonicalSize(originalBillboard, billboard);
        const sameText = isDimensionTextSimilar(originalBillboard, billboard);
        if (!sameCanonical && !sameText) return false;
      }

      const contractNum = getCurrentContractNumber(billboard);
      const hasContract = !!(contractNum && contractNum !== '0');
      const endDate = billboard.Rent_End_Date ?? billboard.rent_end_date ?? null;
      const contractExpired = isContractExpired(endDate);

      const billboardId = Number(billboard.ID ?? billboard.id);
      const isOccupiedByActiveContract = occupiedBillboardIds.has(billboardId);
      const isAvailable = isBillboardAvailable(billboard, true) && !isOccupiedByActiveContract;
      const isBooked = (hasContract && !contractExpired) || isOccupiedByActiveContract;
      const isHidden = billboard.is_visible_in_available === false;

      const effectiveEndDate =
        endDate || (isOccupiedByActiveContract ? occupiedBillboardIds.get(billboardId) : null) || null;
      const daysUntilExpiry = getDaysUntilExpiry(effectiveEndDate);
      const isNearExpiry =
        typeof daysUntilExpiry === 'number' && daysUntilExpiry > 0 && daysUntilExpiry <= 30;

      const municipality = String(billboard.Municipality || billboard.municipality || '');
      const city = String(billboard.City || billboard.city || '');
      const size = String(billboard.Size || billboard.size || '');

      const matchesMunicipality =
        municipalityFilters.length > 0
          ? municipalityFilters.includes(municipality)
          : municipalityFilter === 'all' || municipality === municipalityFilter;
      const matchesCity =
        cityFilters.length > 0
          ? cityFilters.includes(city)
          : cityFilter === 'all' || city === cityFilter;
      const matchesSize =
        sizeFilters.length > 0
          ? sizeFilters.some(
              (sf) =>
                sf === size ||
                (originalBillboard &&
                  sf === String(originalBillboard.Size || originalBillboard.size || '') &&
                  (isSameCanonicalSize(originalBillboard, billboard) ||
                    isDimensionTextSimilar(originalBillboard, billboard))),
            )
          : sizeFilter === 'all' || size === sizeFilter;

      const isUnderMaintenance =
        statusValue === 'صيانة' ||
        statusLower === 'maintenance' ||
        maintenanceStatus === 'maintenance' ||
        maintenanceStatus === 'repair_needed' ||
        maintenanceStatus === 'out_of_service' ||
        maintenanceStatus === 'قيد الصيانة' ||
        maintenanceStatus === 'متضررة اللوحة';

      const isSelected =
        selectedBillboardId != null &&
        String(billboard.ID ?? billboard.id) === String(selectedBillboardId);

      let matchesStatus = false;
      if (statusFilter === 'all') {
        matchesStatus = true;
      } else if (statusFilter === 'available') {
        matchesStatus = (isAvailable || isSelected) && !isHidden && !isUnderMaintenance;
      } else if (statusFilter === 'nearExpiry') {
        matchesStatus = isNearExpiry && !isSelected;
      } else if (statusFilter === 'rented') {
        matchesStatus = isBooked && !isSelected;
      } else if (statusFilter === 'maintenance') {
        matchesStatus = isUnderMaintenance;
      } else if (statusFilter === 'hidden') {
        matchesStatus = isHidden;
      }

      return matchesMunicipality && matchesCity && matchesSize && matchesStatus;
    });

    return sortBillboardsStandardSync(matching);
  }, [
    billboards,
    searchQuery,
    cityFilter,
    cityFilters,
    municipalityFilter,
    municipalityFilters,
    sizeFilter,
    sizeFilters,
    statusFilter,
    selectedBillboardId,
    occupiedBillboardIds,
    enforceSameSize,
    originalBillboard,
  ]);

  const selectedArray = useMemo(
    () => (selectedBillboardId ? [String(selectedBillboardId)] : []),
    [selectedBillboardId],
  );
  const selectedSet = useMemo(
    () => new Set(selectedArray),
    [selectedArray],
  );
  const occupiedIdsSet = useMemo(
    () => new Set(occupiedBillboardIds.keys()),
    [occupiedBillboardIds],
  );

  const handleToggleSelect = (b: Billboard) => {
    const id = String((b as any).ID ?? (b as any).id);
    if (selectedBillboardId && String(selectedBillboardId) === id) {
      onSelectBillboard(null);
    } else {
      onSelectBillboard(b);
    }
  };

  return (
    <Tabs defaultValue="list" className="flex w-full flex-col" dir="rtl">
      <div className="sticky top-0 z-20 -mx-3 -mt-3 space-y-3 border-b border-border bg-background/95 px-3 py-3 backdrop-blur md:-mx-6 md:-mt-6 md:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold">{headerTitle}</h2>
            <p className="text-xs text-muted-foreground">
              {headerSubtitle ||
                `مرتبة حسب المقاس ثم المستوى ثم البلدية · ${filtered.length} لوحة معروضة · ${selectedArray.length} محددة كبديلة`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <TabsList className="h-9 bg-muted/50 p-1">
              <TabsTrigger
                value="list"
                className="h-7 cursor-pointer gap-1.5 px-3 text-xs data-[state=active]:bg-card data-[state=active]:shadow-sm"
              >
                <List className="h-3.5 w-3.5" />
                قائمة
              </TabsTrigger>
              <TabsTrigger
                value="map"
                className="h-7 cursor-pointer gap-1.5 px-3 text-xs data-[state=active]:bg-card data-[state=active]:shadow-sm"
              >
                <MapIcon className="h-3.5 w-3.5" />
                خريطة
              </TabsTrigger>
            </TabsList>
            {headerActions}
          </div>
        </div>

        {bannerContent}

        <BillboardFilters
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          cityFilter={cityFilter}
          setCityFilter={setCityFilter}
          cityFilters={cityFilters}
          setCityFilters={setCityFilters}
          sizeFilter={sizeFilter}
          setSizeFilter={setSizeFilter}
          sizeFilters={sizeFilters}
          setSizeFilters={setSizeFilters}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          pricingCategory={pricingCategory}
          setPricingCategory={setPricingCategory}
          cities={cities}
          sizes={sizes}
          pricingCategories={pricingCategories}
          municipalities={municipalities}
          municipalityFilter={municipalityFilter}
          setMunicipalityFilter={setMunicipalityFilter}
          municipalityFilters={municipalityFilters}
          setMunicipalityFilters={setMunicipalityFilters}
          totalCount={filtered.length}
          selectedCount={selectedArray.length}
          onClearSelection={selectedArray.length > 0 ? () => onSelectBillboard(null) : undefined}
        />
      </div>

      <TabsContent value="list" className="m-0 pt-2">
        <AvailableBillboardsGrid
          billboards={filtered}
          selected={selectedArray}
          onToggleSelect={handleToggleSelect}
          loading={loading}
          occupiedBillboardIds={occupiedIdsSet}
          pricingCategory={pricingCategory}
          selectLabel="اختيار كبديلة"
          selectedLabel="البديلة المختارة — إلغاء"
          onSelectCityFilter={(c) => {
            setCityFilter(c);
            setCityFilters([c]);
          }}
          onSelectMunicipalityFilter={(m) => {
            setMunicipalityFilter(m);
            setMunicipalityFilters([m]);
          }}
          onSelectSizeFilter={(s) => {
            setSizeFilter(s);
            setSizeFilters([s]);
          }}
        />
      </TabsContent>

      <TabsContent
        value="map"
        className="relative m-0 mt-2 h-[calc(100vh-280px)] min-h-[520px] overflow-hidden rounded-xl border border-border p-0"
      >
        <SelectableGoogleHomeMap
          className="w-full h-full min-h-[550px]"
          hideInternalFilters
          billboards={filtered.map((b) => {
            const endDate = (b as any).Rent_End_Date ?? (b as any).rent_end_date ?? null;
            const billboardId = Number((b as any).ID ?? (b as any).id);
            const isOccupiedByActiveContract = occupiedBillboardIds.has(billboardId);
            const effectiveEndDate =
              endDate ||
              (isOccupiedByActiveContract ? occupiedBillboardIds.get(billboardId) : null) ||
              null;
            const daysUntilExpiry = getDaysUntilExpiry(effectiveEndDate);
            const isNearExpiry =
              typeof daysUntilExpiry === 'number' && daysUntilExpiry > 0 && daysUntilExpiry <= 30;
            const isAvailable = isBillboardAvailable(b, true) && !isOccupiedByActiveContract;
            const statusLabel = isAvailable ? 'متاح' : isNearExpiry ? 'قريباً' : 'محجوز';

            return {
              ...b,
              ID: (b as any).ID || 0,
              Billboard_Name: (b as any).Billboard_Name || '',
              City: (b as any).City || '',
              District: (b as any).District || '',
              Size: (b as any).Size || '',
              Status: statusLabel,
              Price: (b as any).Price || '0',
              Level: (b as any).Level || '',
              Image_URL: (b as any).Image_URL || '',
              GPS_Coordinates: (b as any).GPS_Coordinates || '',
              GPS_Link: (b as any).GPS_Link || '',
              Nearest_Landmark: (b as any).Nearest_Landmark || '',
              Faces_Count: (b as any).Faces_Count || '1',
              Municipality: (b as any).Municipality || '',
              Rent_End_Date: endDate,
              Customer_Name: (b as any).Customer_Name || '',
              Ad_Type: (b as any).Ad_Type || '',
              is_visible_in_available: (b as any).is_visible_in_available,
              id: String((b as any).ID || ''),
              name: (b as any).Billboard_Name || '',
              location: (b as any).Nearest_Landmark || '',
              size: (b as any).Size || '',
              status: (isAvailable ? 'available' : 'rented') as 'available' | 'rented',
              coordinates: (b as any).GPS_Coordinates || '',
              imageUrl: (b as any).Image_URL || '',
              expiryDate: endDate,
              area: (b as any).District || '',
              municipality: (b as any).Municipality || '',
              size_id: (b as any).size_id || null,
            };
          }) as Billboard[]}
          selectedBillboards={selectedSet}
          onToggleSelection={(billboardId) => {
            const billboard = billboards.find((b) => String((b as any).ID) === String(billboardId));
            if (billboard) {
              handleToggleSelect(billboard);
            }
          }}
          pricingCategory={pricingCategory}
        />
      </TabsContent>
    </Tabs>
  );
}
