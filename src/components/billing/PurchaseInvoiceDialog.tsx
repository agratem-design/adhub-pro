import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Plus, Trash2, Printer } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { generatePurchaseInvoiceHTML } from '@/components/billing/InvoiceTemplates';
import { ImageUploadZone } from '@/components/ui/image-upload-zone';
import { InvoiceItemCard, calculateItemTotalPrice } from '@/components/billing/InvoiceItemExtras';
import { formatAmount } from '@/lib/formatUtils';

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

interface PurchaseInvoiceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerId: string;
  customerName: string;
  onSuccess: () => void;
}

export function PurchaseInvoiceDialog({
  open,
  onOpenChange,
  customerId,
  customerName,
  onSuccess
}: PurchaseInvoiceDialogProps) {
  const [items, setItems] = useState<PurchaseItem[]>([
    { id: 'item-init', item_name: '', quantity: 1, unit: 'قطعة', unit_price: 0, total_price: 0, image_url: '' }
  ]);
  const [invoiceName, setInvoiceName] = useState('فاتورة مشتريات');
  const [notes, setNotes] = useState('');
  const [discount, setDiscount] = useState(0);
  const [invoiceImageUrl, setInvoiceImageUrl] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [unitSuggestions, setUnitSuggestions] = useState<string[]>([]);

  const defaultUnits = ['قطعة', 'متر', 'كيلو', 'لفة', 'علبة', 'كرتون', 'لتر', 'طن', 'حبة', 'عدد'];

  useEffect(() => {
    if (open) {
      supabase
        .from('purchase_invoice_items')
        .select('unit')
        .not('unit', 'is', null)
        .then(({ data }) => {
          if (data) {
            const unique = [...new Set(data.map(d => d.unit).filter(Boolean) as string[])];
            const merged = [...new Set([...defaultUnits, ...unique])];
            setUnitSuggestions(merged);
          }
        });
    }
  }, [open]);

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
    const copies: PurchaseItem[] = Array.from({ length: count }, (_, cIdx) => ({
      ...src,
      id: `item-${Date.now()}-${cIdx}-${Math.random().toString(36).slice(2, 6)}`
    }));
    const next = [...items.slice(0, index + 1), ...copies, ...items.slice(index + 1)];
    setItems(next);
    toast.success(`تم نسخ الصنف ${count} مرة`);
  };

  const updateItem = (index: number, field: keyof PurchaseItem, value: any) => {
    const newItems = [...items];
    newItems[index] = { ...newItems[index], [field]: value };
    
    // حساب الإجمالي تلقائياً
    if (
      field === 'quantity' ||
      field === 'unit_price' ||
      field === 'width' ||
      field === 'height' ||
      field === 'depth'
    ) {
      newItems[index].total_price = calculateItemTotalPrice(newItems[index]);
    }
    
    setItems(newItems);
  };

  const subtotal = items.reduce((sum, item) => sum + (Number(item.total_price) || 0), 0);
  const totalAmount = Math.max(0, subtotal - (Number(discount) || 0));

  const handleSave = async (shouldPrint: boolean = false) => {
    try {
      setIsSaving(true);

      const unnamedPricedItem = items.find(
        (item) => !item.item_name.trim() && (Number(item.unit_price) > 0 || Number(item.total_price) > 0)
      );
      if (unnamedPricedItem) {
        toast.error('يرجى إدخال اسم الصنف لجميع الأصناف التي تحتوي على سعر');
        return;
      }

      // التحقق من البيانات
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

      const savedSubtotal = validItems.reduce((sum, item) => sum + (Number(item.total_price) || 0), 0);
      const savedTotalAmount = Math.max(0, savedSubtotal - (Number(discount) || 0));

      // توليد رقم الفاتورة
      const invoiceNumber = `PUR-${Date.now()}`;

      // إنشاء الفاتورة
      const { data: invoice, error: invoiceError } = await (supabase as any)
        .from('purchase_invoices')
        .insert({
          invoice_number: invoiceNumber,
          customer_id: customerId,
          customer_name: customerName,
          total_amount: savedTotalAmount,
          discount: discount || 0,
          invoice_name: invoiceName || 'فاتورة مشتريات',
          image_url: invoiceImageUrl ? invoiceImageUrl.trim() : null,
          notes: notes || null
        })
        .select()
        .single();

      if (invoiceError) throw invoiceError;

      // إضافة العناصر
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

      // إضافة الدفعة إلى قائمة الدفعات
      await supabase
        .from('customer_payments')
        .insert({
          customer_id: customerId,
          amount: -savedTotalAmount, // سالب لأنها مشتريات (دين للعميل)
          method: 'نقدي',
          paid_at: new Date().toISOString().split('T')[0],
          notes: `فاتورة مشتريات ${invoiceNumber}` + (notes ? ` - ${notes}` : ''),
          entry_type: 'purchase_invoice',
          purchase_invoice_id: invoice.id
        });

      toast.success('تم حفظ فاتورة المشتريات بنجاح');
      
      if (shouldPrint) {
        handlePrint(invoice, validItems);
      }
      
      onOpenChange(false);
      onSuccess();
      resetForm();
    } catch (error) {
      console.error('Error saving purchase invoice:', error);
      toast.error('فشل حفظ فاتورة المشتريات');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePrint = async (invoice: any, items: PurchaseItem[]) => {
    const invoiceData = {
      invoiceNumber: invoice.invoice_number,
      invoiceDate: invoice.invoice_date,
      customerName: invoice.customer_name,
      invoiceName: invoice.invoice_name || invoiceName,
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
      notes: invoice.notes || undefined
    };

    const html = await generatePurchaseInvoiceHTML(invoiceData);
    const { showPrintPreview } = await import('@/components/print/PrintPreviewDialog');
    showPrintPreview(html, `فاتورة مشتريات ${invoice.invoice_number} - ${invoice.customer_name}`, 'billing-invoices');
  };

  const resetForm = () => {
    setItems([{ id: `item-${Date.now()}`, item_name: '', quantity: 1, unit: 'قطعة', unit_price: 0, total_price: 0, image_url: '' }]);
    setInvoiceName('فاتورة مشتريات');
    setNotes('');
    setDiscount(0);
    setInvoiceImageUrl('');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto bg-card border-border" dir="rtl">
        <DialogHeader className="border-b border-border pb-4">
          <DialogTitle className="text-lg font-bold text-primary text-right">
            فاتورة مشتريات جديدة - {customerName}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6 pt-4">
          {/* عنوان الفاتورة */}
          <div className="expenses-preview-item">
            <h3 className="expenses-preview-label">عنوان الفاتورة</h3>
            <Input
              value={invoiceName}
              onChange={(e) => setInvoiceName(e.target.value)}
              placeholder="مثال: فاتورة قطع، فاتورة مواد..."
              className="bg-input border-border text-card-foreground"
            />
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
                  unitSuggestions={unitSuggestions}
                  imagePrefix="purchase"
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
              imageName={`purchase-invoice-${Date.now()}`}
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
              حفظ الفاتورة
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