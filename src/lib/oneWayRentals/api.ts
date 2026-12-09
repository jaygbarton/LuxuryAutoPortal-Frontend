/**
 * One-Way Rentals: everything the section's pages need to talk to the server.
 *
 * The server decides prices, dates, who may see a request and whether a
 * payment counts (backend: src/services/oneWayRentals). Pages only show what
 * it returns. Sign-in is the website's own; a guest account is a driver.
 */
import { useQuery } from "@tanstack/react-query";
import { buildApiUrl } from "@/lib/queryClient";
import { SITE_CONTACT } from "@/lib/site-config";

/** Every page of the section, in one place so links never drift. */
export const OWR = {
  home: "/one-way-rentals",
  trips: "/one-way-rentals/trips",
  trip: (id: number | string) => `/one-way-rentals/trips/${id}`,
  book: (id: number | string) => `/one-way-rentals/book/${id}`,
  listYourVehicle: "/one-way-rentals/list-your-vehicle",
  howItWorks: "/one-way-rentals/how-it-works",
  terms: "/one-way-rentals/terms",
  privacy: "/one-way-rentals/privacy",
  about: "/one-way-rentals/about",
  contact: "/one-way-rentals/contact",
  myTrips: "/one-way-rentals/my-trips",
  account: "/one-way-rentals/account",
  supplier: "/one-way-rentals/supplier",
  /** Staff run the section from the staff portal, beside Direct Bookings. */
  admin: "/admin/operations?tab=one-way-rentals",
  notifications: "/one-way-rentals/notifications",
  faq: "/one-way-rentals#faq",
  dealAlerts: "/one-way-rentals#deal-alerts",
} as const;

export const BRAND = {
  name: "Golden Luxury Auto",
  section: "One-Way Rentals",
  fullName: "Golden Luxury Auto — Vehicle Relocations",
  email: SITE_CONTACT.emails[0],
  phone: SITE_CONTACT.phone,
  phoneHref: SITE_CONTACT.phoneHref,
  city: "Salt Lake City, UT",
  hours: "Available by appointment",
  years: 8,
} as const;

/** The site's own sign-in and sign-up pages, returning to `next` afterwards. */
export const signInHref = (next: string) => `/admin/login?next=${encodeURIComponent(next)}`;
export const signUpHref = (next: string) => `/signup?next=${encodeURIComponent(next)}`;

export const VEHICLE_TYPES = [
  { value: "car", label: "Car" },
  { value: "suv", label: "SUV" },
  { value: "truck", label: "Truck" },
  { value: "van", label: "Van" },
  { value: "rv", label: "RV" },
] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number]["value"];

export type Trip = {
  id: number; ownerId: number; ownerName: string; year: number; make: string; model: string; vehicleType: VehicleType; seats: number; transmission: string;
  /** Addresses on our own server; pass each through `fileUrl`. */
  images: string[];
  originCity: string; originState: string; originArea: string; destCity: string; destState: string; destArea: string;
  earliestPickup: string; latestDropoff: string; daysAllowed: number; extraDaysAvailable: number; extraDayPrice: number; pricePerDay: number;
  milesAllowed: number; distanceMiles: number | null; fuelReimbursement: number; deposit: number; minAge: number;
  description: string; ownerTerms: string; isPromo: boolean; status: "open" | "booked" | "closed"; createdAt: string | null;
};
export type OwnerTrip = Trip & { locked: boolean };
export type RequestStatus = "pending" | "approved" | "declined" | "cancelled" | "in_progress" | "completed";
export type PaymentStatus = "unpaid" | "awaiting_payment" | "paid";
export type TripPhoto = { id: number; requestId: number; phase: "pickup" | "dropoff"; url: string; createdAt: string | null };
export type TripRequest = {
  id: number; tripId: number; driverId: number; ownerId: number; pickupDate: string; dropoffDate: string; baseDays: number; extraDays: number;
  relocationFee: number; deposit: number; totalDue: number; agreedTerms: boolean; paymentStatus: PaymentStatus; status: RequestStatus; driverNote: string;
  paymentLink: string | null; paidAt: string | null; createdAt: string | null; trip: Trip | null;
};
export type MyRequest = TripRequest & { photos: TripPhoto[] };
export type Driver = { id: number; email: string; fullName: string; phone: string; dateOfBirth: string; driverStatus: AccountStatus; hasLicenseFront: boolean; hasLicenseBack: boolean };
export type RequestWithDriver = TripRequest & { driver: Driver | null };
export type AccountStatus = "pending" | "approved" | "suspended";
export type Profile = { fullName: string; phone: string; dateOfBirth: string; hasLicenseFront: boolean; hasLicenseBack: boolean; driverStatus: AccountStatus; isOwner: boolean };
export type Me = { user: { id: number; email: string; name: string }; profile: Profile; roles: { admin: boolean; owner: boolean }; unread: number };
export type Notice = { id: number; title: string; body: string; link: string | null; read: boolean; createdAt: string | null };
export type OwnerApplication = { id: number; userId: number; email: string; companyName: string; contactName: string; phone: string; website: string; city: string; fleetSize: string; message: string; status: AccountStatus; createdAt: string | null };
export type InboxMessage = { id: number; name: string; email: string; message: string; handledAt: string | null; createdAt: string | null };
export type InboxAlert = { id: number; email: string; fromCity: string; toCity: string; handledAt: string | null; createdAt: string | null };
export type AdminOverview = {
  stats: { openTrips: number; requestsThisMonth: number; paidRevenue: number };
  applications: OwnerApplication[]; drivers: Driver[]; trips: OwnerTrip[]; requests: RequestWithDriver[]; messages: InboxMessage[]; alerts: InboxAlert[];
  setup: { sectionPublic: boolean; paymentsConnected: boolean; paymentCheckReady: boolean };
};
/** What the form for posting or editing a trip sends. */
export type TripInput = Omit<Trip, "id" | "ownerId" | "ownerName" | "images" | "status" | "createdAt">;

export const tripTitle = (t: Pick<Trip, "year" | "make" | "model">) => `${t.year} ${t.make} ${t.model}`;
/** A stored file's address on our server (listing photos, trip photos, license photos). */
export const fileUrl = (path: string) => buildApiUrl(path);
/** A listing's first photo, or one of our own fleet photos when it has none. */
export const tripImage = (t: Pick<Trip, "images">) => (t.images?.[0] ? fileUrl(t.images[0]) : "/homepage-hero-escalade.jpg");
export const tripPageTitle = (t: Pick<Trip, "year" | "make" | "model" | "originCity" | "destCity">) => `${tripTitle(t)} · ${t.originCity} → ${t.destCity} | Golden Luxury Auto`;
export const licenseUrl = (driverId: number, side: "front" | "back") => buildApiUrl(`/api/one-way-rentals/drivers/${driverId}/license/${side}`);

export const confirmedStatuses: RequestStatus[] = ["approved", "in_progress", "completed"];
export const paidRevenue = (requests: { paymentStatus: string; relocationFee: number }[]) =>
  requests.filter(r => r.paymentStatus === "paid").reduce((sum, r) => sum + Number(r.relocationFee), 0);

export class OwrError extends Error {
  constructor(message: string, readonly status: number, readonly field?: string) { super(message); }
}
/** Calls the One-Way Rentals API. `path` starts after /api/one-way-rentals. Throws OwrError with a message fit to show. */
export async function owr<T = Record<string, unknown>>(path: string, method: "GET" | "POST" | "PUT" | "DELETE" = "GET", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(buildApiUrl(`/api/one-way-rentals${path}`), { method, credentials: "include",
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
  } catch { throw new OwrError("We couldn't reach the server. Check your connection and try again.", 0); }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result || result.success === false)
    throw new OwrError(result?.error || (response.status === 401 ? "Please sign in to continue." : "Something went wrong. Please try again."), response.status, result?.field);
  return result as T;
}

/** A chosen file as the data address the upload routes take. */
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new OwrError("That file couldn't be read. Please choose it again.", 0));
    reader.readAsDataURL(file);
  });
}
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const owrKeys = {
  me: ["one-way-rentals", "me"] as const,
  setup: ["one-way-rentals", "setup"] as const,
  trips: ["one-way-rentals", "trips"] as const,
  trip: (id: number | string) => ["one-way-rentals", "trip", String(id)] as const,
  myRequests: ["one-way-rentals", "my-requests"] as const,
  notifications: ["one-way-rentals", "notifications"] as const,
  application: ["one-way-rentals", "my-application"] as const,
  ownerTrips: ["one-way-rentals", "owner-trips"] as const,
  ownerRequests: ["one-way-rentals", "owner-requests"] as const,
  admin: ["one-way-rentals", "admin"] as const,
};

/** The signed-in person on One-Way Rentals, or null when nobody is signed in. */
export function useOwrMe() {
  return useQuery<Me | null>({
    queryKey: owrKeys.me,
    queryFn: async () => {
      try { return await owr<Me>("/me"); }
      catch (error) { if (error instanceof OwrError && (error.status === 401 || error.status === 403)) return null; throw error; }
    },
    staleTime: 30_000, retry: false,
  });
}
/** Open trips, as anyone sees them. */
export function useOpenTrips() {
  return useQuery<Trip[]>({ queryKey: owrKeys.trips, queryFn: async () => (await owr<{ trips: Trip[] }>("/trips")).trips, staleTime: 30_000 });
}
/** Whether a driver can be sent to pay yet. Until then pages show "Payments are not yet connected". */
export function usePaymentsConnected() {
  return useQuery<boolean>({ queryKey: owrKeys.setup, queryFn: async () => (await owr<{ paymentsConnected: boolean }>("/setup")).paymentsConnected, staleTime: 60_000 });
}
