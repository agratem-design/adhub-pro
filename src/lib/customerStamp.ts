export interface CustomerStamp {
  stamp_image?: string | null;
  stamp_enabled?: boolean;
  stamp_x?: number;
  stamp_y?: number;
  stamp_width?: number;
}

/**
 * يستخرج بيانات ختم العميل سواءً كانت محفوظة مباشرة كخصائص أعلى الكائن (مثل صف جدول customers في snapshot)
 * أو داخل حقل `.stamp`، مع دعم الرجوع لبيانات العميل الحية من جدول customers عند عدم توفر الختم في اللقطة.
 */
export function extractCustomerStamp(
  savedCustomer?: Record<string, any> | null,
  liveCustomer?: Record<string, any> | null,
): CustomerStamp | undefined {
  const fromSaved: CustomerStamp | undefined = savedCustomer?.stamp?.stamp_image
    ? savedCustomer.stamp
    : savedCustomer?.stamp_image
      ? (savedCustomer as CustomerStamp)
      : undefined;

  const fromLive: CustomerStamp | undefined = liveCustomer?.stamp?.stamp_image
    ? liveCustomer.stamp
    : liveCustomer?.stamp_image
      ? (liveCustomer as CustomerStamp)
      : undefined;

  if (fromLive?.stamp_image && (fromLive.stamp_enabled || !fromSaved?.stamp_image)) {
    return fromLive;
  }
  return fromSaved || fromLive;
}

export function renderCustomerStamp(stamp?: CustomerStamp, isOffer = false, position = { x: 360, y: 3060, width: 300 }): string {
  if (isOffer || !stamp?.stamp_enabled || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(stamp.stamp_image || '')) return '';
  // Fixed to the second-party box in the 2480 × 3508 contract template.
  // Ignore legacy per-customer coordinates so all customer stamps align consistently.
  const { x, y, width } = position;
  return `<image data-customer-stamp="true" href="${stamp.stamp_image}" x="${x}" y="${y}" width="${width}" height="${width}" preserveAspectRatio="xMidYMid meet" />`;
}
