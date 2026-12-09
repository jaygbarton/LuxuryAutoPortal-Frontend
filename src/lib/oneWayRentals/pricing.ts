/**
 * One-Way Rentals price and date sums, shown to a driver before they ask for a
 * trip. The server works out the same numbers again and only its numbers are
 * saved (backend: src/services/oneWayRentals/rules.ts).
 */
import { mtDayKey } from "@/lib/mt-datetime";

export type PricingTrip = { daysAllowed: number; pricePerDay: number; extraDayPrice: number; extraDaysAvailable: number; deposit: number };

/** Fee = daily price × included days + extra days × extra-day price. Total = fee + holding deposit. */
export function quote(trip: PricingTrip, extraDays: number) {
  const extra = Math.max(0, Math.min(Number.isFinite(extraDays) ? Math.floor(extraDays) : 0, trip.extraDaysAvailable));
  const relocationFee = (Math.round(trip.pricePerDay * 100) * trip.daysAllowed + Math.round(trip.extraDayPrice * 100) * extra) / 100;
  return { extraDays: extra, totalDays: trip.daysAllowed + extra, relocationFee, deposit: trip.deposit, totalDue: Math.round((relocationFee + trip.deposit) * 100) / 100 };
}

export function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Latest pickup date so the base trip still ends by the latest drop-off date. */
export function latestPickup(latestDropoff: string, daysAllowed: number) {
  return addDays(latestDropoff, -daysAllowed);
}

export function validBookingDates(trip: Pick<PricingTrip, "daysAllowed" | "extraDaysAvailable"> & { earliestPickup: string; latestDropoff: string }, pickup: string, extra: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(pickup) || !Number.isInteger(extra) || extra < 0 || extra > trip.extraDaysAvailable) return false;
  return pickup >= trip.earliestPickup && pickup <= latestPickup(trip.latestDropoff, trip.daysAllowed);
}

export const money = (n: number | string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: Number(n) % 1 ? 2 : 0 }).format(Number(n));

export const shortDate = (iso: string) =>
  new Date(iso + (iso.length === 10 ? "T12:00:00" : "")).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/**
 * Today's date in Salt Lake City, where trips are handed over. The server
 * checks pickup dates against this same day, so it stays on the business's
 * clock (the default of mtDayKey) whatever the viewer's own timezone is.
 */
export const todayInDenver = (now: Date = new Date()) => mtDayKey(now);
