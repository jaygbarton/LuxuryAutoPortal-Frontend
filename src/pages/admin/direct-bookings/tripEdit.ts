/**
 * What staff typed in "Edit trip", turned into the request the server prices and saves. No React here.
 * Only what differs from the booking is sent: the dates always, the pick-up location and the extras when they changed.
 * A move to another car always sends the location too, because pick-up locations belong to a car.
 */
export interface TripExtra { id: number; label: string; unitCents: number; perDay: boolean; quantity: number }
/** What a trip can be changed to, beside what the booking has now. */
export interface TripOptions {
  locations: { id: number; name: string; feeCents: number; custom: boolean; isHome: boolean }[];
  extras: { id: number; label: string; unitCents: number; perDay: boolean; maxQuantity: number }[];
  current: { locationId: number | null; locationName: string; deliveryCents: number; customDelivery: boolean; deliveryAddress: string; extras: TripExtra[] };
  customDeliveryMiles: number;
  /** The car these locations and extras are for: the booking's own, or the one staff are moving it to. */
  carId?: number;
  /** The cars the booking can be moved to. Empty once the car has been picked up. */
  canChangeCar?: boolean; cars?: { id: number; label: string; plate: string }[];
}
export interface TripForm {
  start: string; end: string;
  /** The location chosen, or null while the options are not loaded (the location then stays as booked). */
  locationId: number | null; deliveryAddress: string;
  /** Extra id to quantity. An extra that is not wanted is absent or 0. */
  extras: Record<number, number>;
  /** Another car to move the booking to. Absent or null keeps the car it has. */
  carId?: number | null;
}
export interface TripRequest { start: string; end: string; carId?: number; locationId?: number; deliveryAddress?: string; extras?: { id: number; quantity: number }[] }

const wall = (value: string) => value.replace(" ", "T").slice(0, 16);
const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

/** The form as the booking stands. */
export function tripForm(booking: { start: string; end: string }, options?: TripOptions): TripForm {
  return { start: wall(booking.start), end: wall(booking.end), locationId: options?.current.locationId ?? null, deliveryAddress: options?.current.deliveryAddress ?? "",
    extras: Object.fromEntries((options?.current.extras ?? []).map(extra => [extra.id, extra.quantity])) };
}

/** Every extra staff can tick: the ones on offer today, then any the booking has that are no longer offered. A booked extra shows the price it was booked at. */
export function extraChoices(options: TripOptions): { id: number; label: string; unitCents: number; perDay: boolean; max: number; booked: number }[] {
  const booked = new Map(options.current.extras.map(extra => [extra.id, extra]));
  return [
    ...options.extras.map(extra => { const had = booked.get(extra.id); return { id: extra.id, label: had?.label ?? extra.label, unitCents: had?.unitCents ?? extra.unitCents, perDay: had?.perDay ?? extra.perDay, max: Math.max(extra.maxQuantity, had?.quantity ?? 1), booked: had?.quantity ?? 0 }; }),
    ...options.current.extras.filter(extra => !options.extras.some(offered => offered.id === extra.id)).map(extra => ({ id: extra.id, label: extra.label, unitCents: extra.unitCents, perDay: extra.perDay, max: extra.quantity, booked: extra.quantity })),
  ];
}

/** The request for the form, whether it changes anything, and what stops it from being priced. */
export function tripRequest(booking: { start: string; end: string; car?: { id: number } }, options: TripOptions | undefined, form: TripForm): { body: TripRequest; changed: boolean; problem: string | null } {
  const body: TripRequest = { start: form.start, end: form.end };
  const carChanged = form.carId != null && booking.car != null && form.carId !== booking.car.id;
  if (carChanged) body.carId = form.carId!;
  const datesChanged = form.start !== wall(booking.start) || form.end !== wall(booking.end);
  let problem: string | null = form.start.length === 16 && form.end.length === 16 && form.end > form.start ? null : "The return must be after the pick-up.";
  let placeChanged = false, extrasChanged = false;
  if (options) {
    const chosen = options.locations.find(location => location.id === form.locationId), address = tidy(form.deliveryAddress);
    // On another car the options are that car's, and the place is always sent.
    if (carChanged && !chosen) problem ??= "Choose where the new vehicle is picked up and returned.";
    if (chosen) {
      placeChanged = carChanged ? true : chosen.custom ? !(options.current.customDelivery && chosen.id === options.current.locationId && address === tidy(options.current.deliveryAddress))
        : chosen.id !== options.current.locationId || options.current.customDelivery;
      if (placeChanged) {
        body.locationId = chosen.id;
        if (chosen.custom) { body.deliveryAddress = address; if (address.length < 8) problem ??= "Type the full address where the car should be delivered."; }
      }
    }
    const wanted = Object.entries(form.extras).map(([id, quantity]) => ({ id: Number(id), quantity })).filter(extra => extra.quantity > 0).sort((a, b) => a.id - b.id);
    const key = (list: { id: number; quantity: number }[]) => list.map(extra => `${extra.id}x${extra.quantity}`).join(",");
    extrasChanged = key(wanted) !== key([...options.current.extras].sort((a, b) => a.id - b.id));
    if (extrasChanged) body.extras = wanted;
  }
  else if (carChanged) problem ??= "Choose where the new vehicle is picked up and returned.";
  return { body, changed: datesChanged || carChanged || placeChanged || extrasChanged, problem };
}

/** The renter's details staff can correct, in the order of the form. */
export const RENTER_FIELDS = [
  { key: "firstName", label: "First name" }, { key: "lastName", label: "Last name" }, { key: "email", label: "Email", type: "email" }, { key: "phone", label: "Phone", type: "tel" },
  { key: "address", label: "Street address", wide: true }, { key: "city", label: "City" }, { key: "state", label: "State" }, { key: "zip", label: "ZIP" }, { key: "dateOfBirth", label: "Date of birth", type: "date" },
  { key: "licenseNumber", label: "License number" }, { key: "licenseState", label: "License state" }, { key: "licenseExpiry", label: "License expires", type: "date" },
] as const;
export type RenterKey = (typeof RENTER_FIELDS)[number]["key"];
export type RenterForm = Record<RenterKey, string>;

export const renterForm = (customer: Record<string, unknown>): RenterForm =>
  Object.fromEntries(RENTER_FIELDS.map(field => [field.key, String(customer[field.key] ?? "")])) as RenterForm;

/** Only the fields that differ from the booking, and the first thing wrong with them. An emptied field is a mistake, not a change. */
export function renterChanges(customer: Record<string, unknown>, form: RenterForm): { changes: Partial<RenterForm>; problem: string | null } {
  const changes: Partial<RenterForm> = {};
  let problem: string | null = null;
  for (const field of RENTER_FIELDS) {
    const value = form[field.key].trim(), was = String(customer[field.key] ?? "").trim();
    if (value === was || (field.key === "email" && value.toLowerCase() === was.toLowerCase())) continue;
    if (!value) { problem ??= `${field.label} cannot be left empty.`; continue; }
    if (field.key === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) problem ??= "Type a full email address, like name@example.com.";
    changes[field.key] = value;
  }
  return { changes, problem };
}
