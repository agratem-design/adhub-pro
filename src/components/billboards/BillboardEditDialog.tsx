import { BillboardSettingsPanels } from './forms/BillboardSettingsPanels';
import { useBillboardLevelInfo, orderLevelCodes } from '@/hooks/useBillboardLevelNames';
import { FaceDimensionsEditor } from './forms/FaceDimensionsEditor';
import { validateFaceDimensions } from '@/lib/billboardFaces';
import React, { useEffect, useState, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ImageViewer } from '@/components/shared/ImageViewer';
import { Upload, ClipboardPaste, Loader2, Image as ImageIcon, RefreshCw, Plus, Ruler, ChevronDown, MapPin, SlidersHorizontal, Building2, Handshake, Save, X } from 'lucide-react';
import { BillboardImage } from '@/components/BillboardImage';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { MultiSelect } from '@/components/ui/multi-select';
import { uploadToImgbb } from '@/services/imgbbService';
import { normalizeGoogleImageUrl } from '@/utils/imageUtils';
import { calculatePrintMargins } from '@/utils/printMargins';
import { 
  QuickAddSizeDialog, 
  QuickAddMunicipalityDialog, 
  QuickAddCityDialog, 
  QuickAddTypeDialog, 
  QuickAddLevelDialog, 
  QuickAddFaceDialog 
} from './QuickAddDialogs';

interface BillboardEditDialogProps {
  editOpen: boolean;
  setEditOpen: (open: boolean) => void;
  editing: any;
  setEditing: (editing: any) => void;
  editForm: any;
  setEditForm: (form: any) => void;
  saving: boolean;
  setSaving: (saving: boolean) => void;
  imagePreview: string;
  setImagePreview: (preview: string) => void;
  selectedFile: File | null;
  setSelectedFile: (file: File | null) => void;
  uploadingImage: boolean;
  generateImageName: (name: string) => string;
  municipalities: any[];
  sizes: any[];
  levels: string[];
  citiesList: string[];
  faces: any[];
  billboardTypes: string[];
 billboards: any[]; // NEW: Add billboards prop for district suggestions
  setMunicipalities: (municipalities: any[]) => void;
  setDbMunicipalities: (municipalities: string[]) => void;
  loadBillboards: (options?: { silent?: boolean }) => Promise<void>;
  uploadImageToFolder: (file: File, fileName: string) => Promise<boolean>;
  addMunicipalityIfNew: (name: string, municipalities: any[], setMunicipalities: any, setDbMunicipalities: any) => Promise<void>;
  loadCities?: () => Promise<void>;
  loadMunicipalities?: () => Promise<void>;
  loadSizes?: () => Promise<void>;
  loadLevels?: () => Promise<void>;
  loadFaces?: () => Promise<void>;
  loadBillboardTypes?: () => Promise<void>;
}

export const BillboardEditDialog: React.FC<BillboardEditDialogProps> = ({
  editOpen,
  setEditOpen,
  editing,
  setEditing,
  editForm,
  setEditForm,
  saving,
  setSaving,
  imagePreview,
  setImagePreview,
  selectedFile,
  setSelectedFile,
  uploadingImage,
  generateImageName,
  municipalities,
  sizes,
  levels,
  citiesList,
  faces,
  billboardTypes,
 billboards = [], // NEW: Default empty array
  setMunicipalities,
  setDbMunicipalities,
  loadBillboards,
  uploadImageToFolder,
  addMunicipalityIfNew,
  loadCities,
  loadMunicipalities,
  loadSizes,
  loadLevels,
  loadFaces,
  loadBillboardTypes
}) => {
  const { data: levelInfo } = useBillboardLevelInfo();
  // Sub-dialog states for quick add
  const [sizeQuickAddOpen, setSizeQuickAddOpen] = useState(false);
  const [imageViewerOpen, setImageViewerOpen] = useState(false);
  const [munQuickAddOpen, setMunQuickAddOpen] = useState(false);
  const [cityQuickAddOpen, setCityQuickAddOpen] = useState(false);
  const [typeQuickAddOpen, setTypeQuickAddOpen] = useState(false);
  const [levelQuickAddOpen, setLevelQuickAddOpen] = useState(false);
  const [faceQuickAddOpen, setFaceQuickAddOpen] = useState(false);

  // ✅ NEW: State for district input and suggestions
  const [districtInput, setDistrictInput] = useState('');
  const [showDistrictSuggestions, setShowDistrictSuggestions] = useState(false);

  // State for partners list from database
  const [partners, setPartners] = useState<Array<{id: string, name: string}>>([]);
  const [loadingPartners, setLoadingPartners] = useState(false);
  
  // State for friend companies
  const [friendCompanies, setFriendCompanies] = useState<Array<{id: string, name: string}>>([]);
  const [loadingFriendCompanies, setLoadingFriendCompanies] = useState(false);
  
  // State for own companies
  const [ownCompanies, setOwnCompanies] = useState<Array<{id: string, name: string, logo_url?: string, brand_color?: string}>>([]);

  // ✅ NEW: Get unique districts from all billboards
  const availableDistricts = useMemo(() => {
    const districts = new Set<string>();
    billboards.forEach(billboard => {
      const district = billboard.District || billboard.district;
      if (district && String(district).trim()) {
        districts.add(String(district).trim());
      }
    });
    return Array.from(districts).sort();
  }, [billboards]);

  // ✅ NEW: Filter districts based on input
  const filteredDistricts = useMemo(() => {
    if (!districtInput.trim()) return availableDistricts;
    return availableDistricts.filter(district => 
      district.toLowerCase().includes(districtInput.toLowerCase())
    );
  }, [availableDistricts, districtInput]);

  // Enhanced initializeEditForm function with proper value matching and multiple column name attempts
  const initializeEditForm = (bb: any) => {
    try {
      console.log('Initializing edit form for billboard:', bb);
      console.log('Available data arrays:', {
        levels: levels,
        faces: faces,
        billboardTypes: billboardTypes
      });
      
      // Try multiple possible column names for faces count
      const facesCountRaw = bb.Faces_Count || bb.faces_count || bb.faces || bb.Number_of_Faces || bb.Faces || bb['Number of Faces'] || bb.face_count || bb.FacesCount || '';
      const facesCount = String(facesCountRaw || '');
      
      // Try multiple possible column names for billboard type
      const billboardType = bb.billboard_type || bb.Billboard_Type || bb.type || bb.Type || bb.board_type || bb.BoardType || bb.ad_type || bb.Ad_Type || '';
      
      // Try multiple possible column names for level
      const level = bb.Level || bb.level || bb.LEVEL || bb.grade || bb.Grade || bb.tier || bb.Tier || '';
      
      // Try multiple possible column names for size
      const size = bb.Size || bb.size || bb.SIZE || bb.dimensions || bb.Dimensions || bb.billboard_size || bb.Billboard_Size || '';
      
      // Try multiple possible column names for municipality
      const municipality = bb.Municipality || bb.municipality || bb.MUNICIPALITY || bb.city_council || bb.City_Council || bb.council || bb.Council || '';
      
      // ✅ NEW: Get district value
      const district = bb.District || bb.district || bb.area || bb.Area || '';
      
      console.log('Extracted values:', {
        facesCount,
        billboardType,
        level,
        size,
        municipality,
        district
      });
      
      // ✅ FIXED: Check if values exist in arrays using both count and face_count
      console.log('Value matching check:', {
        levelExists: levels.includes(level),
        facesExists: faces.some(f => String(f.count) === facesCount || String(f.face_count) === facesCount),
        typeExists: billboardTypes.includes(billboardType)
      });
      
      const matchedSizeObj = sizes.find(s => s.name === size || (bb.size_id && s.id === bb.size_id));
      const initialPrintSize = bb.print_size || matchedSizeObj?.print_size || '';

      setEditForm({
        Billboard_Name: bb.Billboard_Name || bb.name || bb.billboard_name || bb.Name || '',
        City: bb.City || bb.city || bb.CITY || '',
        Municipality: municipality,
        District: district,
        Nearest_Landmark: bb.Nearest_Landmark || bb.location || bb.landmark || bb.Location || bb.nearest_landmark || '',
        GPS_Coordinates: bb.GPS_Coordinates || bb.gps_coordinates || bb.coords || bb.coordinates || bb.GPS || bb.lat_lng || '',
        Faces_Count: facesCount,
        face_dimensions: bb.face_dimensions || [],
        Size: size,
        print_size: initialPrintSize,
        Status: bb.Status || bb.status || 'available',
        Level: level,
        Contract_Number: bb.contractNumber || bb.Contract_Number || bb.contract_number || '',
        Customer_Name: bb.clientName || bb.Customer_Name || bb.customer_name || bb.client_name || '',
        Ad_Type: bb.adType || bb.Ad_Type || bb.ad_type || bb.advertisement_type || '',
        Image_URL: bb.Image_URL || bb.image || bb.image_url || bb.imageUrl || '',
        image_name: bb.image_name || bb.Image_Name || bb.imageName || '',
        billboard_type: billboardType,
        is_partnership: !!bb.is_partnership,
        partner_companies: bb.partner_companies || bb.partners || bb.partner_company || [],
        capital: bb.capital || bb.Capital || 0,
        capital_remaining: bb.capital_remaining || bb.capitalRemaining || bb.remaining_capital || bb.capital || 0,
        friend_company_id: bb.friend_company_id || '',
        own_company_id: bb.own_company_id || ''
      });
      
      // ✅ NEW: Set district input
      setDistrictInput(district);
      
      const imageName = bb.image_name || bb.Image_Name || bb.imageName;
      const imageUrl = bb.Image_URL || bb.image || bb.image_url || bb.imageUrl;
      // Prioritize external URL (imgbb etc.) over local path
      setImagePreview(imageUrl || (imageName ? `/image/${imageName}` : ''));
    } catch (error) {
      console.error('Error initializing edit dialog:', error);
      toast.error('حدث خطأ في تجهيز بيانات التعديل');
    }
  };

  const [imgbbUploading, setImgbbUploading] = useState(false);
  const [pasteActive, setPasteActive] = useState(false);

  // Upload image to imgbb with professional naming
  const handleImgbbUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error('يرجى اختيار ملف صورة صحيح');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      toast.error('حجم الصورة يجب أن لا يتجاوز 25MB');
      return;
    }

    // Show preview immediately
    const reader = new FileReader();
    reader.onload = (e) => setImagePreview(e.target?.result as string);
    reader.readAsDataURL(file);

    setSelectedFile(file);
    setImgbbUploading(true);

    const { createUploadProgressTracker } = await import('@/hooks/useUploadProgress');
    const progress = createUploadProgressTracker();
    const fileSizeKB = Math.round(file.size / 1024);

    const bbName = editForm.Billboard_Name || 'billboard';
    const imageName = `${bbName.replace(/\s+/g, '-')}-${Date.now()}.jpg`;
    progress.start(imageName, fileSizeKB);

    let pct = 5;
    const interval = setInterval(() => {
      if (pct < 30) pct += 5;
      else if (pct < 70) pct += 3;
      else if (pct < 90) pct += 1;
      progress.update(pct);
    }, 250);

    try {
      const { uploadImageWithFallback } = await import('@/services/imageUploadService');
      const imageUrl = await uploadImageWithFallback(file, imageName, 'billboard-photos');
      
      clearInterval(interval);
      progress.update(100);
      progress.complete(true, 'تم رفع الصورة بنجاح');

      setEditForm((prev: any) => ({
        ...prev,
        Image_URL: imageUrl,
        image_name: imageName
      }));
      setSelectedFile(null); // Clear selectedFile on success
    } catch (error: any) {
      clearInterval(interval);
      console.error('Upload error:', error);
      progress.complete(false, error.message || 'فشل رفع الصورة. يمكنك الضغط على حفظ لمعاودة المحاولة.');
      setEditForm((prev: any) => ({
        ...prev,
        image_name: imageName
      }));
    } finally {
      setImgbbUploading(false);
    }
  };

  // Handle image selection (file input)
  const handleImageSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) await handleImgbbUpload(file);
  };

  // Handle paste from clipboard
  const handleBillboardImagePaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const file = item.getAsFile();
        if (file) await handleImgbbUpload(file);
        return;
      }
    }
    // Check for URL text
    const text = e.clipboardData?.getData('text');
    if (text && (text.startsWith('http://') || text.startsWith('https://'))) {
      e.preventDefault();
      const normalizedUrl = normalizeGoogleImageUrl(text);
      setEditForm((prev: any) => ({ ...prev, Image_URL: normalizedUrl }));
      setImagePreview(normalizedUrl);
      toast.success('تم لصق رابط الصورة');
    }
  };

  // Handle drag & drop
  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setPasteActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      await handleImgbbUpload(file);
    }
  };

  // ✅ NEW: Handle district input change
  const handleDistrictInputChange = (value: string) => {
    setDistrictInput(value);
    setEditForm((prev: any) => ({ ...prev, District: value }));
    setShowDistrictSuggestions(value.length > 0);
  };

  // ✅ NEW: Handle district suggestion selection
  const handleDistrictSuggestionSelect = (district: string) => {
    setDistrictInput(district);
    setEditForm((prev: any) => ({ ...prev, District: district }));
    setShowDistrictSuggestions(false);
  };

  // Save edit function
  const saveEdit = async () => {
    if (!editing) return;
    
    setSaving(true);
    try {
      const id = editing.ID ?? editing.id;
      const { Billboard_Name, City, Municipality, District, Nearest_Landmark, GPS_Coordinates, Faces_Count, Size, size_id, Level, Image_URL, image_name, billboard_type, is_partnership, partner_companies, capital, capital_remaining, friend_company_id, own_company_id } = editForm as any;
      
      await addMunicipalityIfNew(Municipality, municipalities, setMunicipalities, setDbMunicipalities);
      
      let finalImageUrl = Image_URL;
      if (selectedFile) {
        const { uploadImageWithFallback } = await import('@/services/imageUploadService');
        const { createUploadProgressTracker } = await import('@/hooks/useUploadProgress');
        const progress = createUploadProgressTracker();
        const finalName = image_name || `${(Billboard_Name || 'billboard').replace(/\s+/g, '-')}-${Date.now()}.jpg`;
        progress.start(finalName, Math.round(selectedFile.size / 1024));
        
        let pct = 5;
        const interval = setInterval(() => {
          if (pct < 85) pct += 5;
          progress.update(pct);
        }, 200);

        try {
          finalImageUrl = await uploadImageWithFallback(selectedFile, finalName, 'billboard-photos');
          clearInterval(interval);
          progress.update(100);
          progress.complete(true, 'تم رفع الصورة وحفظ التعديلات بنجاح');
          setSelectedFile(null);
        } catch (uploadErr: any) {
          clearInterval(interval);
          console.error('Save upload failed:', uploadErr);
          progress.complete(false, uploadErr.message || 'فشل رفع الصورة عند الحفظ');
          setSaving(false);
          return;
        }
      }
      
      // تحديد size_id إذا لم يكن موجوداً
      let finalSizeId = size_id;
      if (!finalSizeId && Size) {
        const matchedSize = sizes.find(s => s.name === Size);
        finalSizeId = matchedSize?.id || null;
      }

      validateFaceDimensions(editForm);
      const payload: any = { 
        ...(Billboard_Name ? { Billboard_Name } : {}),
        City, 
        Municipality, 
        District, 
        Nearest_Landmark, 
        GPS_Coordinates: GPS_Coordinates || null,
        Faces_Count: Faces_Count ? parseInt(String(Faces_Count)) : null,
        face_dimensions: (editForm.face_dimensions || []).slice(0, Number(Faces_Count) || 1),
        Size, 
        size_id: finalSizeId,
        ...(editForm.print_size?.trim() || editing.print_size !== undefined ? { print_size: editForm.print_size?.trim() || null } : {}),
        Level, 
        Image_URL: finalImageUrl,
        image_name,
        billboard_type,
        is_partnership: !!is_partnership, 
        partner_companies: Array.isArray(partner_companies) ? partner_companies : String(partner_companies).split(',').map(s=>s.trim()).filter(Boolean), 
        capital: Number(capital)||0, 
        capital_remaining: Number(capital_remaining)||Number(capital)||0,
        friend_company_id: friend_company_id || null,
        own_company_id: own_company_id || null
      };

      console.log('🔧 Saving edit payload:', payload);

      const { error } = await supabase.from('billboards').update(payload).eq('ID', Number(id));

      if (error) {
        console.error('❌ Error saving edit:', error);
        toast.error(`فشل حفظ التعديلات: ${error.message}`);
      } else {
        // Sync friend_billboard_rentals if friend_company_id changed
        const newFriendCompanyId = payload.friend_company_id || null;
        const oldFriendCompanyId = editing.friend_company_id || null;
        if (newFriendCompanyId !== oldFriendCompanyId) {
          if (!newFriendCompanyId) {
            await supabase.from('friend_billboard_rentals').delete().eq('billboard_id', Number(id));
          } else {
            await supabase.from('friend_billboard_rentals').update({ friend_company_id: newFriendCompanyId }).eq('billboard_id', Number(id));
          }
        }

        // Sync municipality name in municipality_collection_items if linked
        if (id && Municipality) {
          await supabase
            .from('municipality_collection_items')
            .update({ municipality: Municipality })
            .eq('billboard_id', Number(id));
        }

        toast.success('تم حفظ التعديلات');
        setEditOpen(false);
        setEditing(null);
        setImagePreview('');
        setSelectedFile(null);
        // Reload billboards in background without blocking
        loadBillboards({ silent: true }).catch(() => {});
      }
    } catch (err) {
      console.error('❌ Unexpected error saving billboard:', err);
      toast.error('حدث خطأ غير متوقع أثناء الحفظ');
    } finally {
      setSaving(false);
    }
  };

  // Load partners and friend companies from database
  useEffect(() => {
    const loadData = async () => {
      setLoadingPartners(true);
      setLoadingFriendCompanies(true);
      try {
        // Load partners
        const { data: partnersData, error: partnersError } = await supabase
          .from('partners')
          .select('id, name')
          .order('name');

        if (partnersError) throw partnersError;
        setPartners(partnersData || []);
        
        // Load friend companies
        const { data: friendData, error: friendError } = await supabase
          .from('friend_companies')
          .select('id, name, logo_url, brand_color, company_type')
          .order('name');

        if (friendError) throw friendError;
        setFriendCompanies((friendData || []).filter((c: any) => c.company_type !== 'own'));
        setOwnCompanies((friendData || []).filter((c: any) => c.company_type === 'own'));
      } catch (error) {
        console.error('Error loading data:', error);
        toast.error('فشل تحميل البيانات');
      } finally {
        setLoadingPartners(false);
        setLoadingFriendCompanies(false);
      }
    };

    if (editOpen) {
      loadData();
    }
  }, [editOpen]);

  // Update image name when billboard name changes
  useEffect(() => {
    if (editForm.Billboard_Name && selectedFile && editForm.image_name && !editForm.image_name.includes(editForm.Billboard_Name)) {
      const imageName = generateImageName(editForm.Billboard_Name);
      setEditForm((prev: any) => ({ ...prev, image_name: imageName, Image_URL: `/image/${imageName}` }));
    }
  }, [editForm.Billboard_Name, selectedFile]);

  // Initialize edit form when dialog is opened and editing is truthy
  useEffect(() => {
    if (editing && editOpen) {
      initializeEditForm(editing);
    }
  }, [editing, editOpen]);

  // ✅ Clean up pointer-events on body when dialog is closed to prevent UI freeze
  useEffect(() => {
    if (!editOpen) {
      const t = setTimeout(() => {
        if (document.body.style.pointerEvents === 'none') {
          document.body.style.pointerEvents = '';
        }
        document.body.style.removeProperty('overflow');
      }, 250);
      return () => clearTimeout(t);
    }
  }, [editOpen]);

  const districts = [...new Set(municipalities.map(m => m.district).filter(Boolean))];

  return (
    <Dialog open={editOpen} onOpenChange={(open) => {
      setEditOpen(open);
      if (!open) {
        setEditing(null);
      }
    }}>
      <DialogContent dir="rtl" className="billboard-edit-dialog flex flex-col gap-0 w-[calc(100vw-24px)] max-w-6xl max-h-[calc(100dvh-24px)] rounded-2xl bg-card border-border z-[9999]">
        <DialogHeader className="shrink-0 border-b border-border bg-muted/20 px-5 py-4 pl-14">
          <DialogTitle className="flex flex-wrap items-center gap-2 text-[18px] font-bold text-foreground">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary"><SlidersHorizontal className="h-4 w-4" /></span>
            تعديل اللوحة
            {editForm.Billboard_Name && <span dir="ltr" className="rounded-md border border-border bg-background px-2 py-1 text-[12px] font-medium text-muted-foreground">{editForm.Billboard_Name}</span>}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">بيانات اللوحة وموقعها ومواصفاتها في مكان واحد</DialogDescription>
        </DialogHeader>

        <BillboardSettingsPanels key={String(editing?.ID || 'edit')}
          details={<><section className="edit-section">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-primary" />
              البيانات الأساسية
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="billboard-edit-name" className="text-xs text-muted-foreground mb-1.5 block">اسم اللوحة</Label>
                <div className="flex gap-1.5">
                  <Input id="billboard-edit-name"
                    value={editForm.Billboard_Name || ''} 
                    disabled 
                    className="bg-muted/50 cursor-not-allowed text-sm font-medium text-muted-foreground border-border flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    title="تصحيح اسم اللوحة من البلدية + الرقم"
                    onClick={async () => {
                      try {
                        const municipality = editForm.Municipality;
                        const id = editForm.ID || editing?.ID;
                        if (!municipality || !id) {
                          toast.error('حدد البلدية ورقم اللوحة أولاً');
                          return;
                        }
                        const { data: mun } = await supabase
                          .from('municipalities')
                          .select('code')
                          .eq('name', municipality)
                          .maybeSingle();
                        const code = (mun as any)?.code || 'XX';
                        const paddedId = String(id).padStart(4, '0');
                        const newName = `${code}${paddedId}`;
                        const imageName = `${newName}.jpg`;
                        setEditForm((p: any) => ({
                          ...p,
                          Billboard_Name: newName,
                          image_name: imageName,
                          Image_URL: `/image/${imageName}`,
                        }));
                        toast.success(`تم تصحيح الاسم: ${newName}`);
                      } catch (e: any) {
                        toast.error('فشل التصحيح: ' + (e?.message || ''));
                      }
                    }}
                  >
                    <RefreshCw className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div>
                <Label htmlFor="billboard-edit-city" className="text-xs text-muted-foreground mb-1.5 block">المدينة</Label>
                <div className="flex gap-1 items-center">
                  <Select value={editForm.City || ''} onValueChange={(v) => setEditForm((p: any) => ({ ...p, City: v }))}>
                    <SelectTrigger id="billboard-edit-city" className="text-sm bg-background border-border text-foreground h-9 flex-1">
                      <SelectValue placeholder="اختر المدينة" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border-border">
                      {citiesList.filter(c => c && String(c).trim()).map((c) => (
                        <SelectItem key={c} value={c as string} className="text-popover-foreground hover:bg-accent hover:text-accent-foreground">{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0 cursor-pointer hover:text-primary hover:border-primary transition-all duration-200"
                    onClick={() => setCityQuickAddOpen(true)}
                    title="إضافة مدينة جديدة"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div>
                <Label htmlFor="billboard-edit-municipality" className="text-xs text-muted-foreground mb-1.5 block">البلدية</Label>
                <div className="flex gap-1 items-center">
                  <Select value={editForm.Municipality || ''} onValueChange={(v) => setEditForm((p: any) => ({ ...p, Municipality: v }))}>
                    <SelectTrigger id="billboard-edit-municipality" className="text-sm bg-background border-border text-foreground h-9 flex-1">
                      <SelectValue placeholder="اختر البلدية">
                        {editForm.Municipality || 'اختر البلدية'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="bg-popover border-border max-h-60">
                      {Array.isArray(municipalities) && municipalities.length > 0 ? (
                        municipalities.map((m) => (
                          <SelectItem 
                            key={m.id || m.name} 
                            value={m.name} 
                            className="text-popover-foreground hover:bg-accent hover:text-accent-foreground"
                          >
                            {m.name}
                          </SelectItem>
                        ))
                      ) : (
                        <SelectItem value="no-data" disabled className="text-muted-foreground">
                          لا توجد بلديات متاحة
                        </SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0 cursor-pointer hover:text-primary hover:border-primary transition-all duration-200"
                    onClick={() => setMunQuickAddOpen(true)}
                    title="إضافة بلدية جديدة"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="relative">
                <Label htmlFor="billboard-edit-district" className="text-xs text-muted-foreground mb-1.5 block">المنطقة</Label>
                <Input id="billboard-edit-district"
                  className="text-sm bg-background border-border text-foreground h-9" 
                  value={districtInput} 
                  onChange={(e) => handleDistrictInputChange(e.target.value)}
                  onFocus={() => setShowDistrictSuggestions(districtInput.length > 0)}
                  onBlur={() => setTimeout(() => setShowDistrictSuggestions(false), 200)}
                  placeholder="اكتب للبحث" 
                />
                {showDistrictSuggestions && filteredDistricts.length > 0 && (
                  <div className="absolute top-full left-0 right-0 z-50 mt-1 max-h-48 overflow-auto rounded-md border border-border bg-popover shadow-lg">
                    {filteredDistricts.map((district) => (
                      <div
                        key={district}
                        className="cursor-pointer px-3 py-2 text-sm text-popover-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                        onMouseDown={() => handleDistrictSuggestionSelect(district)}
                      >
                        {district}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section><section className="edit-section">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <MapPin className="h-4 w-4 text-primary" />
              الموقع
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="billboard-edit-landmark" className="text-xs text-muted-foreground mb-1.5 block">أقرب معلم</Label>
                <Input id="billboard-edit-landmark"
                  className="text-sm bg-background border-border text-foreground h-9" 
                  value={editForm.Nearest_Landmark || ''} 
                  onChange={(e) => setEditForm((p: any) => ({ ...p, Nearest_Landmark: e.target.value }))} 
                  placeholder="مثال: بجانب مصرف الجمهورية"
                />
              </div>
              <div>
                <Label htmlFor="billboard-edit-coordinates" className="text-xs text-muted-foreground mb-1.5 block">الإحداثيات GPS</Label>
                <Input id="billboard-edit-coordinates"
                  className="text-sm bg-background border-border text-foreground h-9 font-mono" 
                  value={editForm.GPS_Coordinates || ''} 
                  onChange={(e) => setEditForm((p: any) => ({ ...p, GPS_Coordinates: e.target.value }))} 
                  placeholder="32.8752, 13.1875" 
                  dir="ltr"
                />
              </div>
            </div>
          </section></>}
          specifications={<><section className="edit-section">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Ruler className="h-4 w-4 text-primary" />
              المواصفات الفنية
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="billboard-edit-size" className="text-xs text-muted-foreground mb-1.5 block">المقاس</Label>
                <div className="flex gap-1 items-center">
                  <Select value={editForm.Size || ''} onValueChange={(v) => {
                    const selectedSize = sizes.find(s => s.name === v);
                    const isSousset = v && (v.includes('سوسيت') || v.toLowerCase().includes('societ'));
                    setEditForm((p: any) => ({ 
                      ...p, 
                      Size: v,
                      size_id: selectedSize?.id || null,
                      print_size: selectedSize?.print_size || p.print_size || '',
                      ...(isSousset ? { Level: 'B' } : {})
                    }));
                  }}>
                    <SelectTrigger id="billboard-edit-size" className="text-sm bg-background border-border text-foreground h-9 flex-1">
                      <SelectValue placeholder="اختر المقاس">
                        {editForm.Size || 'اختر المقاس'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="bg-popover border-border max-h-60">
                      {sizes && sizes.length > 0 ? (
                        sizes.map((s) => (
                          <SelectItem 
                            key={s.id} 
                            value={s.name} 
                            className="text-popover-foreground hover:bg-accent hover:text-accent-foreground"
                          >
                            {s.name}
                          </SelectItem>
                        ))
                      ) : (
                        <SelectItem value="no-sizes" disabled className="text-muted-foreground">
                          لا توجد مقاسات متاحة
                        </SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0 cursor-pointer hover:text-primary hover:border-primary transition-all duration-200"
                    onClick={() => setSizeQuickAddOpen(true)}
                    title="إضافة مقاس جديد"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label htmlFor="editForm-print-size" className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Ruler className="h-3.5 w-3.5 text-primary" />
                    <span>مقاس الطباعة (متر)</span>
                  </Label>
                </div>
                <div className="flex gap-1.5 items-center">
                  <Input 
                    id="editForm-print-size" 
                    dir="ltr" 
                    value={editForm.print_size || ''} 
                    onChange={e => setEditForm((p: any) => ({ ...p, print_size: e.target.value }))} 
                    maxLength={100} 
                    placeholder={sizes.find(s => s.name === editForm.Size)?.print_size || 'مثال: 12.20 × 4.20'} 
                    className="text-sm bg-background border-border text-foreground h-9 font-mono flex-1"
                  />
                  {(() => {
                    const currentDefault = sizes.find(s => s.name === editForm.Size)?.print_size;
                    if (currentDefault && editForm.print_size && editForm.print_size !== currentDefault) {
                      return (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditForm((p: any) => ({ ...p, print_size: currentDefault }))}
                          className="text-[10px] h-9 px-2 text-primary hover:bg-primary/10 shrink-0"
                          title="استعادة المقاس الافتراضي"
                        >
                          الافتراضي
                        </Button>
                      );
                    }
                    return null;
                  })()}
                </div>
                {/* حساب هوامش الطباعة الدقيقة */}
                {(() => {
                  const matchedSize = sizes.find(s => s.name === editForm.Size || s.id === editForm.size_id);
                  const effectivePrintSize = editForm.print_size?.trim() || matchedSize?.print_size;
                  const marginCalc = calculatePrintMargins(
                    effectivePrintSize,
                    editForm.Size,
                    matchedSize?.width,
                    matchedSize?.height,
                    sizes
                  );
                  if (!marginCalc.hasValidPrintSize) {
                    return null;
                  }
                  return (
                    <details className="group mt-1 min-w-0">
                      <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1.5 rounded-md px-1 text-[11px] text-muted-foreground transition-all duration-200 hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 [&::-webkit-details-marker]:hidden">
                        <span className="shrink-0">هوامش الطباعة</span>
                        <span className="min-w-0 flex-1 truncate text-[10px]" title={marginCalc.summaryText}>{marginCalc.shortSummary}</span>
                        <ChevronDown className="h-3 w-3 shrink-0 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                      </summary>
                      <div className="mt-1 space-y-1.5 rounded-md border border-border/60 bg-background/60 p-2">
                        <span className="block font-mono text-[10px] text-muted-foreground" dir="ltr">
                          {marginCalc.printWidth} × {marginCalc.printHeight} م
                        </span>
                      <div className="space-y-1 text-[11px] text-foreground leading-relaxed">
                        {marginCalc.marginWidthCm !== null && (
                          <div>
                            العرض: <strong>{marginCalc.marginWidthCm > 0 ? `+${marginCalc.marginWidthCm}` : marginCalc.marginWidthCm} سم</strong>
                            <span className="text-muted-foreground"> ({marginCalc.marginPerSideWidthCm! > 0 ? `+${marginCalc.marginPerSideWidthCm}` : marginCalc.marginPerSideWidthCm} سم لكل جانب)</span>
                          </div>
                        )}
                        {marginCalc.marginHeightCm !== null && (
                          <div>
                            الارتفاع: <strong>{marginCalc.marginHeightCm > 0 ? `+${marginCalc.marginHeightCm}` : marginCalc.marginHeightCm} سم</strong>
                            <span className="text-muted-foreground"> ({marginCalc.marginPerSideHeightCm! > 0 ? `+${marginCalc.marginPerSideHeightCm}` : marginCalc.marginPerSideHeightCm} سم لكل جانب)</span>
                          </div>
                        )}
                        {marginCalc.marginWidthCm === 0 && marginCalc.marginHeightCm === 0 && (
                          <div className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            مطابق للمقاس الإعلاني تماماً
                          </div>
                        )}
                      </div>
                      </div>
                    </details>
                  );
                })()}
              </div>
              <div>
                <Label htmlFor="billboard-edit-faces" className="text-xs text-muted-foreground mb-1.5 block">عدد الأوجه</Label>
                <div className="flex gap-1 items-center">
                  <Select value={String(editForm.Faces_Count || '')} onValueChange={(v) => setEditForm((p: any) => ({ ...p, Faces_Count: v }))}>
                    <SelectTrigger id="billboard-edit-faces" className="text-sm bg-background border-border text-foreground h-9 flex-1">
                      <SelectValue placeholder="اختر">
                        {editForm.Faces_Count ? 
                          faces.find(f => String(f.count) === String(editForm.Faces_Count) || String(f.face_count) === String(editForm.Faces_Count))?.name || editForm.Faces_Count
                          : "اختر"
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="bg-popover border-border">
                      {faces.filter(face => face && face.id && (face.count != null || face.face_count != null)).map((face) => {
                        const faceCount = face.count || face.face_count;
                        return (
                          <SelectItem key={face.id} value={String(faceCount)} className="text-popover-foreground hover:bg-accent hover:text-accent-foreground">
                            {face.name} ({faceCount})
                          </SelectItem>
                        );
                      })}
                    {[1, 2, 3, 4].filter(n => !faces.some(f => Number(f.count || f.face_count) === n)).map(n => (
                        <SelectItem key={`physical-${n}`} value={String(n)}>{n} أوجه</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0 cursor-pointer hover:text-primary hover:border-primary transition-all duration-200"
                    onClick={() => setFaceQuickAddOpen(true)}
                    title="إضافة خيار أوجه جديد"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div>
                <Label htmlFor="billboard-edit-level" className="text-xs text-muted-foreground mb-1.5 block">المستوى</Label>
                <div className="flex gap-1 items-center">
                  <Select value={editForm.Level || ''} onValueChange={(v) => setEditForm((p: any) => ({ ...p, Level: v }))}>
                    <SelectTrigger id="billboard-edit-level" className="text-sm bg-background border-border text-foreground h-9 flex-1">
                      <SelectValue placeholder="اختر المستوى">
                        {editForm.Level || "اختر المستوى"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="bg-popover border-border">
                      {levels && levels.filter(lv => lv && String(lv).trim()).length > 0 ? (
                        orderLevelCodes(levels, levelInfo).map(({ code, name }) => (
                          <SelectItem key={code} value={code} className="text-popover-foreground hover:bg-accent hover:text-accent-foreground">
                            <span className="inline-flex items-center gap-2">
                              <span dir="ltr" className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1 text-xs font-bold">{code}</span>
                              {name && <span className="text-muted-foreground">{name}</span>}
                            </span>
                          </SelectItem>
                        ))
                      ) : (
                        <SelectItem value="placeholder" disabled className="text-muted-foreground">لا توجد مستويات</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0 cursor-pointer hover:text-primary hover:border-primary transition-all duration-200"
                    onClick={() => setLevelQuickAddOpen(true)}
                    title="إضافة مستوى جديد"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div>
                <Label htmlFor="billboard-edit-type" className="text-xs text-muted-foreground mb-1.5 block">نوع اللوحة</Label>
                <div className="flex gap-1 items-center">
                  <Select value={editForm.billboard_type || ''} onValueChange={(v) => setEditForm((p: any) => ({ ...p, billboard_type: v }))}>
                    <SelectTrigger id="billboard-edit-type" className="text-sm bg-background border-border text-foreground h-9 flex-1">
                      <SelectValue placeholder="اختر النوع">
                        {editForm.billboard_type || "اختر النوع"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="bg-popover border-border">
                      {billboardTypes && billboardTypes.filter(type => type && String(type).trim()).length > 0 ? (
                        billboardTypes.filter(type => type && String(type).trim()).map((type) => (
                          <SelectItem key={type} value={type} className="text-popover-foreground hover:bg-accent hover:text-accent-foreground">
                            {type}
                          </SelectItem>
                        ))
                      ) : (
                        <SelectItem value="placeholder" disabled className="text-muted-foreground">لا توجد أنواع</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0 cursor-pointer hover:text-primary hover:border-primary transition-all duration-200"
                    onClick={() => setTypeQuickAddOpen(true)}
                    title="إضافة نوع جديد"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
            <FaceDimensionsEditor form={editForm} setForm={setEditForm} sizes={sizes} />
          </section></>}
          image={<><section className="edit-section">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Upload className="h-3.5 w-3.5" />
              صورة اللوحة
              {imgbbUploading && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />}
            </h3>
            <div 
              className={`p-3 rounded-xl border border-dashed cursor-pointer transition-all duration-200 ${pasteActive ? 'border-primary bg-primary/5' : 'border-border bg-muted/30'}`}
              onPaste={handleBillboardImagePaste}
              onDrop={handleDrop}
              onDragOver={(e) => { e.preventDefault(); setPasteActive(true); }}
              onDragLeave={() => setPasteActive(false)}
              onClick={() => setPasteActive(true)}
              onBlur={() => setPasteActive(false)}
              tabIndex={0}
            >
              {pasteActive && (
                <div className="text-center text-xs text-primary font-medium mb-3 flex items-center justify-center gap-1.5">
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  اضغط Ctrl+V للصق صورة أو اسحب صورة هنا
                </div>
              )}
              
              {/* معاينة الصورة - كبيرة وواضحة */}
              <div className="mb-4">
                {(imagePreview || editForm.Image_URL) ? (
                  <div className="w-full aspect-[16/10] max-h-[220px] bg-muted/40 rounded-lg overflow-hidden border border-border">
                    <img 
                      src={imagePreview || editForm.Image_URL}
                      alt="معاينة الصورة"
                      className="w-full h-full object-contain cursor-zoom-in"
                      title="تكبير"
                      onClick={(e) => { e.stopPropagation(); setImageViewerOpen(true); }}
                    />
                  </div>
                ) : (
                  <div className="w-full aspect-[16/10] max-h-[220px] bg-muted/30 rounded-lg flex flex-col items-center justify-center gap-2">
                    <ImageIcon className="h-10 w-10 text-muted-foreground/30" />
                    <span className="text-sm text-muted-foreground">أضف صورة للوحة</span>
                  </div>
                )}
              </div>

              {/* أزرار الرفع */}
              <div className="grid grid-cols-1 gap-3">
                <div>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageSelect}
                    disabled={imgbbUploading || uploadingImage}
                    className="hidden"
                    id="edit-billboard-image-input"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full h-11 gap-2 text-sm"
                    disabled={imgbbUploading || uploadingImage}
                    onClick={() => document.getElementById('edit-billboard-image-input')?.click()}
                  >
                    {imgbbUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    {imgbbUploading ? 'جاري الرفع...' : 'اختيار صورة من الجهاز'}
                  </Button>
                </div>
                <div>
                  <Input
                    aria-label="رابط صورة اللوحة" placeholder="https://... رابط الصورة"
                    value={editForm.Image_URL || ''}
                    onChange={(e) => {
                      const normalized = normalizeGoogleImageUrl(e.target.value);
                      setEditForm((p: any) => ({ ...p, Image_URL: normalized }));
                      if (normalized && (normalized.startsWith('http') || normalized.startsWith('https'))) {
                        setImagePreview(normalized);
                      }
                    }}
                    className="text-sm bg-background border-border text-foreground h-11"
                    dir="ltr"
                  />
                </div>
              </div>
            </div>
          </section></>}
          ownership={<><section className="edit-section">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Building2 className="h-4 w-4 text-primary" />
              الشركة المالكة
            </h3>
            <div className="min-w-0">
              <Select
                value={editForm.own_company_id || 'none'}
                onValueChange={(v) => setEditForm((p: any) => ({ ...p, own_company_id: v === 'none' ? null : v }))}
              >
                <SelectTrigger aria-label="الشركة المالكة" className="text-sm bg-background border-border text-foreground h-9">
                  <SelectValue placeholder="اختر الشركة المالكة" />
                </SelectTrigger>
                <SelectContent className="bg-popover border-border">
                  <SelectItem value="none" className="text-popover-foreground">بدون تحديد</SelectItem>
                  {ownCompanies.map((company) => (
                    <SelectItem
                      key={company.id}
                      value={company.id}
                      className="text-popover-foreground hover:bg-accent hover:text-accent-foreground"
                    >
                      {company.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </section><section className="edit-section">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Handshake className="h-4 w-4 text-primary" />
              الشركة الصديقة
            </h3>
            <div className="min-w-0">
              <Select
                value={editForm.friend_company_id || 'none'}
                onValueChange={(v) => setEditForm((p: any) => ({ ...p, friend_company_id: v === 'none' ? null : v }))}
              >
                <SelectTrigger aria-label="الشركة الصديقة" className="text-sm bg-background border-border text-foreground h-9">
                  <SelectValue placeholder="اختر الشركة الصديقة" />
                </SelectTrigger>
                <SelectContent className="bg-popover border-border">
                  <SelectItem value="none" className="text-popover-foreground">بدون شركة صديقة</SelectItem>
                  {friendCompanies.map((company) => (
                    <SelectItem
                      key={company.id}
                      value={company.id}
                      className="text-popover-foreground hover:bg-accent hover:text-accent-foreground"
                    >
                      {company.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </section><section className="edit-section">
            <div className="flex items-center gap-3">
              <input 
                type="checkbox" 
                id="partnership-checkbox"
                checked={!!editForm.is_partnership} 
                onChange={(e)=> setEditForm((p:any)=>({...p, is_partnership: e.target.checked}))} 
                className="w-4 h-4 accent-primary rounded"
              />
              <Label htmlFor="partnership-checkbox" className="text-sm text-foreground cursor-pointer flex-1 py-2">
                لوحة شراكة
              </Label>
            </div>
          </section>          {editForm.is_partnership && (
            <div className="edit-section space-y-3">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 bg-primary rounded-full" />
                <span className="text-sm font-semibold text-foreground">إعدادات الشراكة</span>
              </div>
              
              {/* الشركات المشاركة */}
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">الشركات المشاركة</Label>
                {loadingPartners ? (
                  <div className="text-sm text-muted-foreground">جاري تحميل الشركاء...</div>
                ) : (
                  <Select
                    value=""
                    onValueChange={(v) => {
                      const currentPartners = Array.isArray(editForm.partner_companies) ? editForm.partner_companies : [];
                      if (v && !currentPartners.includes(v)) {
                        setEditForm((p: any) => ({ ...p, partner_companies: [...currentPartners, v] }));
                      }
                    }}
                  >
                    <SelectTrigger className="text-sm bg-background border-border text-foreground h-9">
                      <SelectValue placeholder="إضافة شريك جديد" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border-border">
                      {partners.filter(p => !editForm.partner_companies?.includes(p.name)).map((partner) => (
                        <SelectItem
                          key={partner.id}
                          value={partner.name}
                          className="text-popover-foreground hover:bg-accent hover:text-accent-foreground"
                        >
                          {partner.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                {Array.isArray(editForm.partner_companies) && editForm.partner_companies.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {editForm.partner_companies.map((partner: string, idx: number) => (
                      <div key={idx} className="inline-flex items-center gap-1 px-2.5 py-1 bg-primary/10 text-primary border border-primary/20 rounded-full text-xs">
                        <span>{partner}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const newPartners = editForm.partner_companies.filter((_: any, i: number) => i !== idx);
                            setEditForm((p: any) => ({ ...p, partner_companies: newPartners }));
                          }}
                          aria-label={`إزالة الشريك ${partner}`} className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-destructive transition-all duration-200 hover:bg-destructive/10"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* رأس المال */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="billboard-edit-capital" className="text-xs text-muted-foreground mb-1.5 block">إجمالي رأس المال</Label>
                  <Input id="billboard-edit-capital"
                    className="text-sm font-medium bg-background border-border text-foreground h-9" 
                    type="number" 
                    value={editForm.capital || 0} 
                    onChange={(e)=> setEditForm((p:any)=>({...p, capital: Number(e.target.value)}))} 
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">المتبقي للاسترداد</Label>
                  <div className="flex items-center gap-2 h-9 px-3 rounded-md bg-background border border-border">
                    <span className="text-sm font-bold text-primary">
                      {(editForm.capital_remaining || editForm.capital || 0).toLocaleString()}
                    </span>
                    <span className="text-xs text-muted-foreground">د.ل</span>
                  </div>
                </div>
              </div>
              
              {/* مؤشر التقدم */}
              {editForm.capital > 0 && (
                <div>
                  <div className="flex justify-between text-xs text-muted-foreground mb-1">
                    <span>نسبة الاسترداد</span>
                    <span>{(((editForm.capital - (editForm.capital_remaining || editForm.capital)) / editForm.capital) * 100).toFixed(1)}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                    <div 
                      className="h-full bg-gradient-to-r from-primary to-primary/70 transition-all duration-500"
                      style={{ width: `${((editForm.capital - (editForm.capital_remaining || editForm.capital)) / editForm.capital) * 100}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}</>}
        />

        {/* أزرار الحفظ */}
        <div className="shrink-0 flex items-center justify-end gap-2 border-t border-border bg-muted/20 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-5">
          <Button 
            variant="outline" 
            onClick={() => {
              setEditOpen(false);
              setImagePreview('');
              setSelectedFile(null);
            }} 
            disabled={saving || imgbbUploading || uploadingImage}
            className="min-w-20 px-5"
          >
            إلغاء
          </Button>
          <Button 
            onClick={saveEdit} 
            disabled={saving || uploadingImage || imgbbUploading}
            className="flex-1 gap-2 px-5 sm:flex-none bg-primary text-primary-foreground hover:bg-primary/90"
          >
            {(saving || uploadingImage || imgbbUploading) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? 'جارٍ الحفظ...' : (uploadingImage || imgbbUploading) ? 'جاري رفع الصورة...' : 'حفظ التعديلات'}
          </Button>
        </div>
        {/* Quick Add Dialogs */}
        <QuickAddSizeDialog
          open={sizeQuickAddOpen}
          onOpenChange={setSizeQuickAddOpen}
          onSuccess={(val) => {
            const selectedSize = sizes.find(s => s.name === val);
            setEditForm((prev: any) => ({ ...prev, Size: val, size_id: selectedSize?.id || null }));
          }}
          onRefresh={loadSizes || (() => Promise.resolve())}
        />
        <QuickAddMunicipalityDialog
          open={munQuickAddOpen}
          onOpenChange={setMunQuickAddOpen}
          onSuccess={(val) => setEditForm((prev: any) => ({ ...prev, Municipality: val }))}
          onRefresh={loadMunicipalities || (() => Promise.resolve())}
        />
        <QuickAddCityDialog
          open={cityQuickAddOpen}
          onOpenChange={setCityQuickAddOpen}
          onSuccess={(val) => setEditForm((prev: any) => ({ ...prev, City: val }))}
          onRefresh={loadCities || (() => Promise.resolve())}
        />
        <QuickAddTypeDialog
          open={typeQuickAddOpen}
          onOpenChange={setTypeQuickAddOpen}
          onSuccess={(val) => setEditForm((prev: any) => ({ ...prev, billboard_type: val }))}
          onRefresh={loadBillboardTypes || (() => Promise.resolve())}
        />
        <QuickAddLevelDialog
          open={levelQuickAddOpen}
          onOpenChange={setLevelQuickAddOpen}
          onSuccess={(val) => setEditForm((prev: any) => ({ ...prev, Level: val }))}
          onRefresh={loadLevels || (() => Promise.resolve())}
        />
        <QuickAddFaceDialog
          open={faceQuickAddOpen}
          onOpenChange={setFaceQuickAddOpen}
          onSuccess={(val) => setEditForm((prev: any) => ({ ...prev, Faces_Count: val }))}
          onRefresh={loadFaces || (() => Promise.resolve())}
        />
        {imageViewerOpen && (imagePreview || editForm.Image_URL) && (
          <ImageViewer images={[{ src: imagePreview || editForm.Image_URL, label: editForm.Billboard_Name || 'صورة اللوحة' }]} onClose={() => setImageViewerOpen(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
};
