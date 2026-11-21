import { Button } from '@/components/ui/button';
import { Download, Eye, FileText, Printer, Send, Upload } from 'lucide-react';

interface ContractPDFActionsProps {
  documentLabel: string;
  contractDisabled: boolean;
  invoiceDisabled: boolean;
  onPrintContract: () => void;
  onPreviewContract: () => void;
  onDownloadContract: () => void;
  onSendContractWhatsApp?: () => void;
  onUploadToDrive: () => void;
  onPrintInvoice: () => void;
  onPreviewInvoice: () => void;
  onDownloadInvoice: () => void;
}

export function ContractPDFActions({
  documentLabel,
  contractDisabled,
  invoiceDisabled,
  onPrintContract,
  onPreviewContract,
  onDownloadContract,
  onSendContractWhatsApp,
  onUploadToDrive,
  onPrintInvoice,
  onPreviewInvoice,
  onDownloadInvoice,
}: ContractPDFActionsProps) {
  return (
    <footer className="shrink-0 space-y-2 border-t border-border bg-muted/20 px-4 py-3 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" disabled={contractDisabled} onClick={onPrintContract}>
            <Printer aria-hidden="true" /> طباعة {documentLabel}
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={contractDisabled} onClick={onPreviewContract}>
            <Eye aria-hidden="true" /> معاينة
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={contractDisabled} onClick={onDownloadContract}>
            <Download aria-hidden="true" /> PDF
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Button type="button" size="sm" variant="ghost" disabled={contractDisabled} onClick={onUploadToDrive}>
            <Upload aria-hidden="true" /> رفع إلى Drive
          </Button>
          {onSendContractWhatsApp && (
            <Button type="button" size="sm" variant="ghost" disabled={contractDisabled} onClick={onSendContractWhatsApp}>
              <Send aria-hidden="true" /> واتساب
            </Button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1 border-t border-border/70 pt-2">
        <span className="ml-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <FileText className="size-3.5" aria-hidden="true" /> الفاتورة
        </span>
        <Button type="button" size="sm" variant="ghost" className="h-8 px-2.5" aria-label="طباعة الفاتورة" disabled={invoiceDisabled} onClick={onPrintInvoice}>طباعة</Button>
        <Button type="button" size="sm" variant="ghost" className="h-8 px-2.5" aria-label="معاينة الفاتورة" disabled={invoiceDisabled} onClick={onPreviewInvoice}>معاينة</Button>
        <Button type="button" size="sm" variant="ghost" className="h-8 px-2.5" aria-label="تنزيل الفاتورة PDF" disabled={invoiceDisabled} onClick={onDownloadInvoice}>PDF</Button>
      </div>
    </footer>
  );
}
