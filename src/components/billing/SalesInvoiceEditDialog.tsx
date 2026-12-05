import { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { Plus, Trash2, Printer } from 'lucide-react';
import { formatAmount } from '@/lib/formatUtils';
import { useInvoiceSuggestions } from '@/hooks/useInvoiceSuggestions';
import { supabase } from '@/integrations/supabase/client';
import { generateSalesInvoiceHTML } from '@/components/billing/InvoiceTemplates';
import { ImageUploadZone } from '@/components/ui/image-upload-zone';
import { InvoiceItemCard, calculateItemTotalPrice } from '@/components/billing/InvoiceItemExtras';

interface SalesItem {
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

interface SalesInvoice {
  id: string;
  invoice_number: string;
  invoice_date: string;
  customer_id: string;
  customer_name: string;
  items: string;
  total_amount: number;
  paid_amount: number;
  paid: boolean;
  notes: string | null;
}

interface SalesInvoiceEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: SalesInvoice | null;
  onSuccess: () => void;
}

export function SalesInvoiceEditDialog({
  open,
  onOpenChange,
  invoice,
  onSuccess
}: SalesInvoiceEditDialogProps) {
  const [items, setItems] = useState<SalesItem[]>([
    { id: 'item-init', item_name: '', quantity: 1, unit: 'قطعة', unit_price: 0, total_price: 0, image_url: '' }
  ]);
  const [invoiceName, setInvoiceName] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [discount, setDiscount] = useState(0);
  const [notes, setNotes] = useState('');
  const [invoiceImageUrl, setInvoiceImageUrl] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const suggestions = useInvoiceSuggestions(open);
  const lastLoadedInvoiceIdRef = useRef<string | null>(null);


  useEffect(() => {
    if (open && invoice) {
      if (lastLoadedInvoiceIdRef.current !== invoice.id) {
        lastLoadedInvoiceIdRef.current = invoice.id;

        try {
          const parsedItems = typeof invoice.items === 'string'
            ? JSON.parse(invoice.items)
            : invoice.items;

          const loadedItems: SalesItem[] = Array.isArray(parsedItems) && parsedItems.length > 0
            ? parsedItems.map((item: any, idx: number) => {
                const quantity = Number(item.quantity) || 1;
                const unit_price = Number(item.unit_price ?? item.unitPrice) || 0;
                const width = item.width ?? null;
                const height = item.height ?? null;
                const depth = item.depth ?? null;
                const hasDims = (width != null && Number(width) > 0) ||
                  (height != null && Number(height) > 0) ||
                  (depth != null && Number(depth) > 0);
                return {
                  id: `item-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
                  item_name: item.item_name || item.description || '',
                  quantity,
                  unit: item.unit || 'قطعة',
                  unit_price,
                  total_price: hasDims
                    ? calculateItemTotalPrice({ quantity, unit_price, width, height, depth })
                    : (Number(item.total_price ?? item.total) || (quantity * unit_price)),
                  image_url: item.image_url || '',
                  width,
                  height,
                  depth,
                };
              })
            : [{ id: `item-${Date.now()}`, item_name: '', quantity: 1, unit: 'قطعة', unit_price: 0, total_price: 0, image_url: '' }];

          setItems(loadedItems);
        } catch (e) {
          console.error('Error parsing invoice items:', e);
          setItems([{ id: `item-${Date.now()}`, item_name: '', quantity: 1, unit: 'قطعة', unit_price: 0, total_price: 0, image_url: '' }]);
        }

        setInvoiceName((invoice as any).invoice_name || '');
        const rawDate = invoice.invoice_date || '';
        setInvoiceDate(rawDate ? rawDate.slice(0, 10) : '');
        setDiscount(Number((invoice as any).discount) || 0);
        setInvoiceImageUrl((invoice as any).image_url || '');
        setNotes(invoice.notes || '');
      }
    } else if (!open) {
      lastLoadedInvoiceIdRef.current = null;
    }
  }, [open, invoice]);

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

  const duplicateItem = (index: number, count: number) => {
    const src = items[index];
    if (!src.item_name.trim()) {
      toast.error('يرجى تعبئة اسم الصنف قبل النسخ');
      return;
    }
    const copies: SalesItem[] = Array.from({ length: count }, (_, cIdx) => ({
      ...src,
      id: `item-${Date.now()}-${cIdx}-${Math.random().toString(36).slice(2, 6)}`
    }));
    setItems([...items.slice(0, index + 1), ...copies, ...items.slice(index + 1)]);
    toast.success(`تم نسخ الصنف ${count} مرة`);
  };

  const updateItem = (index: number, field: keyof SalesItem, value: any) => {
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
  const totalAmount = Math.max(0, subtotal - (Number(discount) || 0));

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
        .filter(item => item.item_name.trim())
        .map(({ id, ...rest }) => ({
          item_name: rest.item_name.trim(),
          quantity: Number(rest.quantity) || 1,
          unit: rest.unit || 'قطعة',
          unit_price: Number(rest.unit_price) || 0,
          total_price: calculateItemTotalPrice({
            quantity: Number(rest.quantity) || 1,
            unit_price: Number(rest.unit_price) || 0,
            width: rest.width ?? null,
            height: rest.height ?? null,
            depth: rest.depth ?? null,
          }),
          image_url: rest.image_url ? rest.image_url.trim() : null,
          width: rest.width ?? null,
          height: rest.height ?? null,
          depth: rest.depth ?? null
        }));

      if (validItems.length === 0) {
        toast.error('يرجى إضافة صنف واحد على الأقل مع تحديد اسمه');
        return;
      }

      const savedSubtotal = validItems.reduce((sum: number, item: any) => sum + (Number(item.total_price) || 0), 0);
      const savedTotalAmount = Math.max(0, savedSubtotal - (Number(discount) || 0));

      const { data: updatedInvoice, error: invoiceError } = await (supabase as any)
        .from('sales_invoices')
        .update({
          items: JSON.stringify(validItems),
          total_amount: savedTotalAmount,
          invoice_name: invoiceName || null,
          invoice_date: invoiceDate || null,
          discount: Number(discount) || 0,
          image_url: invoiceImageUrl ? invoiceImageUrl.trim() : null,
          notes: notes || null
        })
        .eq('id', invoice.id)
        .select()
        .single();

      if (invoiceError) throw invoiceError;

      toast.success('تم تحديث فاتورة المبيعات بنجاح');

      if (shouldPrint) {
        printInvoice(updatedInvoice);
      }

      onOpenChange(false);
      onSuccess();
    } catch (error) {
      console.error('Error updating sales invoice:', error);
      toast.error('فشل تحديث فاتورة المبيعات');
    } finally {
      setIsSaving(false);
    }
  };

  const printInvoice = async (invoiceData: any) => {
    const rawItems = typeof invoiceData.items === 'string' ? JSON.parse(invoiceData.items) : invoiceData.items;
    const data = {
      invoiceNumber: invoiceData.invoice_number,
      invoiceDate: invoiceData.invoice_date,
      customerName: invoiceData.customer_name,
      customerId: invoiceData.customer_id || undefined,
      invoiceName: invoiceData.invoice_name || undefined,
      items: (rawItems || []).map((item: any) => ({
        description: item.item_name || item.description || '',
        quantity: item.quantity,
        unit: item.unit || '',
        unitPrice: item.unit_price ?? item.unitPrice ?? 0,
        total: item.total_price ?? item.total ?? 0,
        image_url: item.image_url || undefined,
        width: item.width ?? null,
        height: item.height ?? null,
        depth: item.depth ?? null
      })),
      discount: Number(invoiceData.discount) || 0,
      totalAmount: invoiceData.total_amount,
      notes: invoiceData.notes || undefined
    };

    const html = await generateSalesInvoiceHTML(data);
    const { showPrintPreview } = await import('@/components/print/PrintPreviewDialog');
    showPrintPreview(html, `فاتورة مبيعات ${invoiceData.invoice_number}${invoiceData.invoice_name ? ' - ' + invoiceData.invoice_name : ''}`, 'billing-invoices');
  };

  if (!invoice) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto bg-card border-border" dir="rtl">
        <DialogHeader className="border-b border-border pb-4">
          <DialogTitle className="text-lg font-bold text-primary text-right">
            تعديل فاتورة مبيعات - {invoice.invoice_number}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6 pt-4">
          {/* Invoice Name */}
          <div className="expenses-preview-item">
            <h3 className="expenses-preview-label">اسم الفاتورة (اختياري)</h3>
            <Input
              list="SalesInvoiceEditDialog-invoice-names"
              value={invoiceName}
              onChange={(e) => setInvoiceName(e.target.value)}
              className="bg-input border-border text-card-foreground"
              placeholder="مثال: فاتورة مبيعات لوحات إعلانية"
            />
            <datalist id="SalesInvoiceEditDialog-invoice-names">
              {suggestions.invoiceNames.map((n) => <option key={n} value={n} />)}
            </datalist>
          </div>

          {/* Invoice Date */}
          <div className="expenses-preview-item">
            <h3 className="expenses-preview-label">تاريخ الفاتورة</h3>
            <Input
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className="bg-input border-border text-card-foreground"
            />
          </div>

          {/* Items Table */}
          <div className="expenses-preview-item">
            <div className="flex justify-between items-center mb-3">
              <h3 className="expenses-preview-label font-bold text-base">الأصناف</h3>
              <Button onClick={addItem} size="sm" className="bg-primary text-primary-foreground hover:bg-primary/90 gap-1 font-medium">
                <Plus className="h-4 w-4" />
                إضافة صنف جديد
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
                  imagePrefix="sales-edit"
                  onUpdate={updateItem}
                  onRemove={removeItem}
                  onDuplicate={duplicateItem}
                />
              ))}
            </div>
          </div>

          {/* Discount */}
          <div className="expenses-preview-item">
            <h3 className="expenses-preview-label">التخفيض (اختياري)</h3>
            <Input
              type="number"
              value={discount}
              onChange={(e) => setDiscount(Number(e.target.value))}
              className="bg-input border-border text-card-foreground"
              placeholder="أدخل قيمة التخفيض"
              min="0"
              step="0.01"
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
              imageName={`sales-invoice-${invoice.id}`}
              folder="invoices"
              showUrlInput={false}
              showPreview={!!invoiceImageUrl}
              dropZoneHeight="h-20"
              previewHeight="h-32"
              label=""
            />
          </div>

          {/* Notes */}
          <div className="expenses-preview-item">
            <h3 className="expenses-preview-label">ملاحظات (اختياري)</h3>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="bg-input border-border text-card-foreground"
              placeholder="أضف ملاحظات إضافية"
            />
          </div>

          {/* Summary */}
          <div className="expenses-preview-item">
            <h3 className="expenses-preview-label">ملخص الفاتورة:</h3>
            <div className="space-y-3 text-card-foreground">
              <div className="flex justify-between text-lg">
                <span>المجموع الفرعي:</span>
                <span className="font-semibold">{formatAmount(subtotal)} د.ل</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-lg text-red-600 dark:text-red-400">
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

          {/* Actions */}
          <div className="expenses-actions justify-end pt-4 border-t border-border gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
              className="border-border text-muted-foreground hover:bg-muted"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              onClick={() => handleSave(false)}
              disabled={isSaving}
              className="stat-green bg-green-600 hover:bg-green-700 text-white font-semibold shadow"
            >
              حفظ التعديلات
            </Button>
            <Button
              type="button"
              onClick={() => handleSave(true)}
              disabled={isSaving}
              className="bg-primary text-primary-foreground hover:bg-primary/90 font-semibold shadow"
            >
              <Printer className="h-4 w-4 ml-1" />
              حفظ وطباعة
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
