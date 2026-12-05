import { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { Plus, Trash2, Printer } from 'lucide-react';
import { formatAmount } from '@/lib/formatUtils';
import { useInvoiceSuggestions } from '@/hooks/useInvoiceSuggestions';
import { supabase } from '@/integrations/supabase/client';
import { generatePurchaseInvoiceHTML } from '@/components/billing/InvoiceTemplates';
import { ImageUploadZone } from '@/components/ui/image-upload-zone';
import { InvoiceItemCard, calculateItemTotalPrice } from '@/components/billing/InvoiceItemExtras';

interface PurchaseItem {
  id?: string;
  item_name: string;
  quantity: number;
  unit: string;
  unit_price: number;
  total_price: number;
  image_url?: string;
  width?: number | null;
  height?: number | null;
  depth?: number | null;
}

interface PurchaseInvoice {
  id: string;
  invoice_number: string;
  invoice_date: string;
  customer_id: string;
  customer_name: string;
  total_amount: number;
  paid_amount: number;
  paid?: boolean;
  locked?: boolean;
  invoice_name: string | null;
  notes: string | null;
  used_as_payment?: number;
}

interface PurchaseInvoiceEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: PurchaseInvoice | null;
  onSuccess: () => void;
}

export function PurchaseInvoiceEditDialog({
  open,
  onOpenChange,
  invoice,
  onSuccess
}: PurchaseInvoiceEditDialogProps) {
  const [items, setItems] = useState<PurchaseItem[]>([
    { id: 'item-init', item_name: '', quantity: 1, unit: 'قطعة', unit_price: 0, total_price: 0, image_url: '' }
  ]);
  const [invoiceName, setInvoiceName] = useState('فاتورة مشتريات');
  const [invoiceDate, setInvoiceDate] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [discount, setDiscount] = useState(0);
  const [invoiceImageUrl, setInvoiceImageUrl] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const suggestions = useInvoiceSuggestions(open);
  const lastLoadedInvoiceIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (open && invoice) {
      if (lastLoadedInvoiceIdRef.current !== invoice.id) {
        lastLoadedInvoiceIdRef.current = invoice.id;
        loadInvoiceItems();
        setInvoiceName(invoice.invoice_name || 'فاتورة مشتريات');
        setNotes(invoice.notes || '');
        setDiscount(Number((invoice as any).discount) || 0);
        setInvoiceImageUrl((invoice as any).image_url || '');
        const raw = invoice.invoice_date || '';
        const iso = raw ? new Date(raw).toISOString().slice(0, 10) : '';
        setInvoiceDate(iso || raw.slice(0, 10));
      }
    } else if (!open) {
      lastLoadedInvoiceIdRef.current = null;
    }
  }, [open, invoice]);

  const loadInvoiceItems = async () => {
    if (!invoice) return;

    try {
      const { data, error } = await supabase
        .from('purchase_invoice_items')
        .select('*')
        .eq('invoice_id', invoice.id)
        .order('created_at', { ascending: true });

      if (error) throw error;

      if (data && data.length > 0) {
        setItems(data.map((item: any, idx: number) => {
          const hasDims = (item.width != null && Number(item.width) > 0) ||
            (item.height != null && Number(item.height) > 0) ||
            (item.depth != null && Number(item.depth) > 0);
          return {
            id: item.id || `item-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            item_name: item.item_name,
            quantity: item.quantity,
            unit: item.unit || 'قطعة',
            unit_price: item.unit_price,
            total_price: hasDims
              ? calculateItemTotalPrice({
                  quantity: item.quantity,
                  unit_price: item.unit_price,
                  width: item.width ?? null,
                  height: item.height ?? null,
                  depth: item.depth ?? null,
                })
              : item.total_price,
            image_url: item.image_url || '',
            width: item.width ?? null,
            height: item.height ?? null,
            depth: item.depth ?? null,
          };
        }));
      } else {
        setItems([{ id: `item-${Date.now()}`, item_name: '', quantity: 1, unit: 'قطعة', unit_price: 0, total_price: 0, image_url: '' }]);
      }
    } catch (error) {
      console.error('Error loading invoice items:', error);
      toast.error('فشل تحميل عناصر الفاتورة');
    }
  };

  const addItem = () => {
    setItems([
      ...items,
      {
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        item_name: '',
        quantity: 1,
        unit: 'قطعة',
        unit_price: 0,
        total_price: 0,
        image_url: '',
        width: null,
        height: null,
        depth: null
      }
    ]);
  };

  const duplicateItem = (index: number, count: number) => {
    const src = items[index];
    if (!src.item_name.trim()) {
      toast.error('يرجى تعبئة اسم الصنف قبل النسخ');
      return;
    }
    const copies: PurchaseItem[] = Array.from({ length: count }, (_, cIdx) => ({
      ...src,
      id: `item-${Date.now()}-${cIdx}-${Math.random().toString(36).slice(2, 6)}`
    }));
    setItems([...items.slice(0, index + 1), ...copies, ...items.slice(index + 1)]);
    toast.success(`تم نسخ الصنف ${count} مرة`);
  };

  const removeItem = (index: number) => {
    if (items.length <= 1) {
      setItems([
        {
          id: `item-${Date.now()}`,
          item_name: '',
          quantity: 1,
          unit: 'قطعة',
          unit_price: 0,
          total_price: 0,
          image_url: '',
          width: null,
          height: null,
          depth: null
        }
      ]);
      toast.info('تم تفريغ بيانات الصنف');
      return;
    }
    setItems(items.filter((_, i) => i !== index));
    toast.success('تم حذف الصنف');
  };

  const updateItem = (index: number, field: keyof PurchaseItem, value: any) => {
    setItems((prev) => {
    const newItems = [...prev];
    newItems[index] = { ...newItems[index], [field]: value };

    if (
      field === 'quantity' ||
      field === 'unit_price' ||
      field === 'width' ||
      field === 'height' ||
      field === 'depth'
    ) {
      newItems[index].total_price = calculateItemTotalPrice(newItems[index]);
    }

    return newItems;
    });
  };

  const subtotal = items.reduce((sum, item) => sum + (Number(item.total_price) || 0), 0);
  const totalAmount = Math.max(0, subtotal - (discount || 0));

  const handleSave = async (shouldPrint: boolean = false) => {
    if (!invoice) return;

    try {
      setIsSaving(true);

      const unnamedPricedItem = items.find(
        (item) => !item.item_name.trim() && (Number(item.unit_price) > 0 || Number(item.total_price) > 0)
      );
      if (unnamedPricedItem) {
        toast.error('يرجى إدخال اسم الصنف لجميع الأصناف التي تحتوي على سعر');
        return;
      }

      const validItems = items
        .filter(item => item.item_name.trim() && item.quantity > 0)
        .map(item => ({
          ...item,
          total_price: calculateItemTotalPrice(item),
        }));
      if (validItems.length === 0) {
        toast.error('يرجى إضافة عنصر واحد على الأقل');
        return;
      }

      const savedSubtotal = validItems.reduce((sum, item) => sum + (Number(item.total_price) || 0), 0);
      const savedTotalAmount = Math.max(0, savedSubtotal - (discount || 0));

      const { data: updatedInvoice, error: invoiceError } = await (supabase as any)
        .from('purchase_invoices')
        .update({
          total_amount: savedTotalAmount,
          discount: discount || 0,
          invoice_name: invoiceName || 'فاتورة مشتريات',
          invoice_date: invoiceDate || invoice.invoice_date,
          image_url: invoiceImageUrl ? invoiceImageUrl.trim() : null,
          notes: notes || null
        })
        .eq('id', invoice.id)
        .select()
        .single();

      if (invoiceError) throw invoiceError;

      await supabase
        .from('purchase_invoice_items')
        .delete()
        .eq('invoice_id', invoice.id);

      const { error: itemsError } = await (supabase as any)
        .from('purchase_invoice_items')
        .insert(
          validItems.map(item => ({
            invoice_id: invoice.id,
            item_name: item.item_name,
            quantity: item.quantity,
            unit: item.unit || 'قطعة',
            unit_price: item.unit_price,
            total_price: item.total_price,
            image_url: item.image_url || null,
            width: item.width ?? null,
            height: item.height ?? null,
            depth: item.depth ?? null
          }))
        );

      if (itemsError) throw itemsError;

      // تحديث حركة الدفع المرتبطة بالفاتورة في جدول customer_payments
      const { data: existingPayments, error: searchError } = await supabase
        .from('customer_payments')
        .select('id')
        .eq('entry_type', 'purchase_invoice')
        .or(`purchase_invoice_id.eq.${invoice.id},notes.like.%${invoice.invoice_number}%`);

      if (!searchError && existingPayments && existingPayments.length > 0) {
        await supabase
          .from('customer_payments')
          .update({
            amount: -savedTotalAmount,
            notes: `فاتورة مشتريات ${invoice.invoice_number}` + (notes ? ` - ${notes}` : ''),
            purchase_invoice_id: invoice.id
          })
          .eq('id', existingPayments[0].id);
      } else {
        // إذا لم توجد، نقوم بإنشائها
        await supabase
          .from('customer_payments')
          .insert({
            customer_id: invoice.customer_id,
            amount: -savedTotalAmount,
            method: 'نقدي',
            paid_at: invoiceDate || invoice.invoice_date,
            notes: `فاتورة مشتريات ${invoice.invoice_number}` + (notes ? ` - ${notes}` : ''),
            entry_type: 'purchase_invoice',
            purchase_invoice_id: invoice.id
          });
      }

      toast.success('تم تحديث فاتورة المشتريات بنجاح');

      if (shouldPrint) {
        handlePrint(updatedInvoice, validItems);
      }

      onOpenChange(false);
      onSuccess();
    } catch (error) {
      console.error('Error updating purchase invoice:', error);
      toast.error('فشل تحديث فاتورة المشتريات');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePrint = async (invoiceData: any, items: PurchaseItem[]) => {
    const data = {
      invoiceNumber: invoiceData.invoice_number,
      invoiceDate: invoiceData.invoice_date,
      customerName: invoiceData.customer_name,
      customerId: invoiceData.customer_id || undefined,
      invoiceName: invoiceData.invoice_name || invoiceName,
      items: items.map(item => ({
        description: item.item_name,
        quantity: item.quantity,
        unit: item.unit || 'قطعة',
        unitPrice: item.unit_price,
        total: item.total_price,
        image_url: item.image_url || undefined,
        width: item.width ?? null,
        height: item.height ?? null,
        depth: item.depth ?? null
      })),
      discount: discount || 0,
      totalAmount: totalAmount,
      notes: invoiceData.notes || undefined
    };

    const html = await generatePurchaseInvoiceHTML(data);
    const { showPrintPreview } = await import('@/components/print/PrintPreviewDialog');
    showPrintPreview(html, `فاتورة مشتريات ${invoiceData.invoice_number} - ${invoiceData.customer_name}`, 'billing-invoices');
  };

  if (!invoice) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto bg-card border-border" dir="rtl">
        <DialogHeader className="border-b border-border pb-4">
          <DialogTitle className="text-lg font-bold text-primary text-right">
            تعديل فاتورة مشتريات - {invoice.invoice_number}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6 pt-4">
          {/* عنوان الفاتورة + التاريخ */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="expenses-preview-item">
              <h3 className="expenses-preview-label">عنوان الفاتورة</h3>
              <Input
                list="PurchaseInvoiceEditDialog-invoice-names"
                value={invoiceName}
                onChange={(e) => setInvoiceName(e.target.value)}
                placeholder="مثال: فاتورة قطع، فاتورة مواد..."
                className="bg-input border-border text-card-foreground"
              />
              <datalist id="PurchaseInvoiceEditDialog-invoice-names">
                {suggestions.invoiceNames.map((n) => <option key={n} value={n} />)}
              </datalist>
            </div>
            <div className="expenses-preview-item">
              <h3 className="expenses-preview-label">تاريخ الفاتورة</h3>
              <Input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="bg-input border-border text-card-foreground"
              />
            </div>
          </div>
          {/* العناصر */}
          <div className="expenses-preview-item">
            <div className="flex justify-between items-center mb-3">
              <h3 className="expenses-preview-label">الأصناف</h3>
              <Button
                type="button"
                size="sm"
                onClick={addItem}
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                <Plus className="h-4 w-4 ml-2" />
                إضافة صنف
              </Button>
            </div>

            <div className="space-y-4">
              {items.map((item, index) => (
                <InvoiceItemCard
                  key={item.id || `item-${index}`}
                  item={item}
                  index={index}
                  totalItems={items.length}
                  unitSuggestions={suggestions.units}
                  itemSuggestions={suggestions.itemNames}
                  itemInfo={suggestions.itemInfo}
                  imagePrefix="purchase-edit"
                  onUpdate={updateItem}
                  onRemove={removeItem}
                  onDuplicate={duplicateItem}
                />
              ))}
            </div>
          </div>

          {/* التخفيض */}
          <div className="expenses-preview-item">
            <h3 className="expenses-preview-label">التخفيض (اختياري)</h3>
            <Input
              type="number"
              value={discount}
              onChange={(e) => setDiscount(Number(e.target.value) || 0)}
              placeholder="أدخل قيمة التخفيض"
              min="0"
              step="0.01"
              className="bg-input border-border text-card-foreground"
            />
          </div>

          {/* صورة الفاتورة */}
          <div className="expenses-preview-item">
            <div className="flex items-center justify-between mb-2">
              <h3 className="expenses-preview-label">صورة الفاتورة (اختياري)</h3>
              {invoiceImageUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setInvoiceImageUrl('');
                    toast.success('تم حذف صورة الفاتورة');
                  }}
                  className="text-xs text-destructive hover:text-destructive hover:bg-destructive/10 h-7 px-2 gap-1 font-medium"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  حذف الصورة
                </Button>
              )}
            </div>
            <ImageUploadZone
              value={invoiceImageUrl}
              onChange={(url) => setInvoiceImageUrl(url)}
              onClear={() => setInvoiceImageUrl('')}
              imageName={`purchase-invoice-${invoice.id}`}
              folder="invoices"
              showUrlInput={false}
              showPreview={!!invoiceImageUrl}
              dropZoneHeight="h-20"
              previewHeight="h-32"
              label=""
            />
          </div>

          {/* الملاحظات */}
          <div className="expenses-preview-item">
            <h3 className="expenses-preview-label">ملاحظات (اختياري)</h3>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظات إضافية (اختياري)"
              className="bg-input border-border text-card-foreground"
            />
          </div>

          {/* الملخص */}
          <div className="expenses-preview-item">
            <h3 className="expenses-preview-label">ملخص الفاتورة:</h3>
            <div className="space-y-3 text-card-foreground">
              <div className="flex justify-between text-lg">
                <span>المجموع الفرعي:</span>
                <span className="font-semibold">{formatAmount(subtotal)} د.ل</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-lg text-red-600">
                  <span>التخفيض:</span>
                  <span className="font-semibold">- {formatAmount(discount)} د.ل</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-xl pt-2 border-t border-border">
                <span>الإجمالي النهائي:</span>
                <span className="text-primary">{formatAmount(totalAmount)} د.ل</span>
              </div>
            </div>
          </div>

          {/* الأزرار */}
          <div className="expenses-actions justify-end pt-4 border-t border-border">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
              className="border-border text-muted-foreground hover:bg-muted"
            >
              إلغاء
            </Button>
            <Button
              onClick={() => handleSave(false)}
              disabled={isSaving || totalAmount === 0}
              className="stat-green bg-green-600 hover:bg-green-700 text-white font-semibold"
            >
              حفظ التعديلات
            </Button>
            <Button
              onClick={() => handleSave(true)}
              disabled={isSaving || totalAmount === 0}
              className="bg-primary text-primary-foreground hover:bg-primary/90 font-semibold"
            >
              <Printer className="h-4 w-4 ml-2" />
              حفظ وطباعة
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
