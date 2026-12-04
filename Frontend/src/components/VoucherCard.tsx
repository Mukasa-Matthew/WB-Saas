import type { VoucherCardData } from "@/lib/voucherCards";

/**
 * One cut-out voucher card. Sized by the print page's sheet grid (3 × 8 on A4) and
 * styled by its `.vc-*` rules: black on white so it survives a cheap shop printer.
 */
export function VoucherCard({ card, businessName, logoUrl, ssid, supportPhone }: {
  card: VoucherCardData; businessName: string; logoUrl: string | null; ssid: string | null; supportPhone: string | null;
}) {
  return (
    <div data-testid="voucher-card" className="vc-card">
      <div className="vc-brand">
        {/* eslint-disable-next-line @next/next/no-img-element -- a local blob URL of the owner's logo */}
        {logoUrl && <img src={logoUrl} alt="" className="vc-logo" />}
        <span className="vc-name">{businessName}</span>
      </div>
      <div className="vc-plan"><span className="vc-plan-name">{card.packageName}</span>{" "}<span>·</span>{" "}<span data-testid="voucher-price" className="vc-price">{card.priceLabel}</span></div>
      <div className="vc-code">{card.code}</div>
      <ol className="vc-steps">
        <li>1. {ssid ? <>Connect to &quot;{ssid}&quot;</> : "Connect to the WiFi"}</li>
        <li>2. Enter the code on the page that opens</li>
      </ol>
      {supportPhone && <div className="vc-help">Help: {supportPhone}</div>}
      <div className="vc-batch">{card.batchReference ? `${card.batchReference} · ${card.position}` : card.position}</div>
    </div>
  );
}
