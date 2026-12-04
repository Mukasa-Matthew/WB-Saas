import { ugx } from "@/components/BillingUI";

/** sessionStorage key holding a JSON string[] of voucher codes ticked for printing. */
export const PRINT_SELECTION_KEY = "wb_print_codes";
/** One A4 sheet: 3 columns × 8 rows. */
export const CARDS_PER_SHEET = 24;

export interface PrintableVoucher {
  code: string; status: string; archived: boolean; packageId?: number; packageName: string;
  price: number; saleType: string; batchReference: string | null; customerId?: number | null;
  printedAt?: string | null;
}

export interface VoucherCardData {
  code: string; packageName: string; priceLabel: string; batchReference: string | null; position: string;
}

/**
 * Only codes still in stock belong on paper. A sold voucher stays "unused" until its first
 * login (walk-in, online and school sales only change saleType), so the sale channel and
 * customer assignment matter as much as the status: a paid code printed again is a dead card.
 */
const IN_STOCK = new Set(["INVENTORY", "GIVEAWAY"]);
export const isPrintable = (v: PrintableVoucher) =>
  v.status === "unused" && !v.archived && IN_STOCK.has(v.saleType) && v.customerId == null;

/** In-stock inventory never printed before: what a new print run for a plan can take (mirrors the server). */
export const isUnprintedStock = (v: PrintableVoucher) =>
  v.status === "unused" && !v.archived && (v.saleType == null || v.saleType === "INVENTORY") && v.customerId == null && !v.printedAt;

/** Hands the codes the server just marked printed to the print page. */
export function startPrint(codes: string[], push: (href: string) => void) {
  try { sessionStorage.setItem(PRINT_SELECTION_KEY, JSON.stringify(codes)); } catch { /* storage blocked: the print page says nothing is selected */ }
  push("/dashboard/vouchers/print?selection=1");
}

/**
 * Cards for the printable vouchers, in the given order, numbered over the printed set
 * ("07/50") so the owner can note on paper which cards went to which shop.
 */
export function buildCards(vouchers: PrintableVoucher[]): { cards: VoucherCardData[]; skipped: number } {
  const printable = vouchers.filter(isPrintable);
  const total = printable.length;
  const width = String(total).length;
  const cards = printable.map((v, i) => ({
    code: v.code,
    packageName: v.packageName,
    priceLabel: v.saleType === "GIVEAWAY" ? "Free" : ugx(v.price),
    batchReference: v.batchReference,
    position: `${String(i + 1).padStart(width, "0")}/${total}`,
  }));
  return { cards, skipped: vouchers.length - total };
}

export function sheets<T>(items: T[], size = CARDS_PER_SHEET): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Codes ticked on the Vouchers page; anything unreadable counts as nothing ticked. */
export function readPrintSelection(): string[] {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(PRINT_SELECTION_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((c): c is string => typeof c === "string") : [];
  } catch { return []; }
}
