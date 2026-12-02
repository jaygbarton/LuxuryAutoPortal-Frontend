/**
 * Cars for sale: shared types and wording for the public page
 * (/salt-lake-city/cars-for-sale) and the staff screen (/admin/cars-for-sale).
 */
export const CARS_FOR_SALE_PAGE = "/salt-lake-city/cars-for-sale";

export type SaleStatus = "draft" | "available" | "sale_pending" | "sold";

/** A car as the public page receives it. */
export interface SaleCar {
  id: number;
  year: number | null;
  make: string;
  model: string;
  trim: string;
  color: string;
  mileage: number | null;
  /** Asking price in cents; null means the price is given on request. */
  priceCents: number | null;
  vin: string;
  fuelType: string;
  seats: number | null;
  description: string;
  photos: string[];
  status: "available" | "sale_pending";
}

/** A listing as staff see it. */
export interface SaleListing extends Omit<SaleCar, "status"> {
  carId: number | null;
  status: SaleStatus;
  updatedAt: string | null;
  soldAt: string | null;
}

export const SALE_STATUS_LABEL: Record<SaleStatus, string> = {
  draft: "Draft (not on the website)",
  available: "For sale",
  sale_pending: "Sale pending",
  sold: "Sold (not on the website)",
};

type Named = { year: number | null; make: string; model: string };
export const saleCarTitle = (car: Named) => [car.year, car.make, car.model].filter(Boolean).join(" ");

/** "$62,500", "$62,499.50", or "Call for price" when no price is set. */
export function salePrice(cents: number | null): string {
  if (cents == null) return "Call for price";
  const whole = cents % 100 === 0;
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 });
}

export const saleMiles = (miles: number | null) => (miles == null ? "" : `${miles.toLocaleString("en-US")} miles`);

/** Dollars typed by staff ("62,500", "$62500.00") to cents; "" is "no price"; anything else is not a price. */
export function priceToCents(text: string): number | null | undefined {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return undefined;
  return Math.round(Number(cleaned) * 100);
}

/** A whole number typed by staff ("48,210") or null when left empty; undefined when it is not a number. */
export function wholeNumber(text: string): number | null | undefined {
  const cleaned = text.replace(/[,\s]/g, "");
  if (!cleaned) return null;
  return /^\d+$/.test(cleaned) ? Number(cleaned) : undefined;
}

/** The message sent to the GLA inbox when someone asks about a car. Always long enough for the contact form's minimum. */
export function saleInquiryMessage(car: SaleCar | null, note: string): string {
  const about = car
    ? [`Asking about: ${saleCarTitle(car)}${car.trim ? ` ${car.trim}` : ""} (listing #${car.id})`, car.vin && `VIN: ${car.vin}`, `Listed price: ${salePrice(car.priceCents)}`].filter(Boolean).join("\n")
    : "Asking about the cars Golden Luxury Auto has for sale.";
  return [about, note.trim() && `\n${note.trim()}`].filter(Boolean).join("\n");
}
