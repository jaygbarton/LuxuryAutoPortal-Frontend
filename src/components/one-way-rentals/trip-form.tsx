/**
 * The form for posting or editing a one-way trip: the vehicle, the route, the
 * pickup window, prices and photos. Suppliers use it on the public section
 * (`look="site"`); staff use it in the portal under Operations (`look="portal"`).
 * The server checks everything again and locks a listing with a confirmed booking.
 */
import { useState, type FormEvent } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { fieldClass, smallGold, smallOutline } from "@/components/one-way-rentals/layout";
import { MAX_UPLOAD_BYTES, OwrError, VEHICLE_TYPES, fileToDataUrl, fileUrl, owr, type Trip, type TripInput, type VehicleType } from "@/lib/oneWayRentals/api";
import { latestPickup } from "@/lib/oneWayRentals/pricing";

/** The same form in the public site's colours or in the staff portal's. */
const LOOKS = {
  site: {
    form: "grid gap-4 rounded-2xl border border-[#E8DDC8] bg-[#F8F3E8] p-5 sm:grid-cols-2 sm:p-6", field: fieldClass,
    select: "block h-11 w-full rounded-md border border-[#D9CEB8] bg-white px-3 text-base text-[#171717] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B08A45] focus-visible:ring-offset-2 md:text-sm",
    area: "border-[#D9CEB8] bg-white text-[#171717]", toggle: "data-[state=checked]:bg-[#B08A45] data-[state=unchecked]:bg-[#D9CEB8] [&>span]:bg-white",
    thumb: "border-[#E3DACA]", save: smallGold, remove: cn(smallOutline, "px-2 text-xs"), error: "border-red-200 bg-red-50 text-red-800",
  },
  portal: {
    form: "grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2", field: "", select: "block h-10 w-full rounded-md border border-input bg-background px-3 text-sm",
    area: "", toggle: "", thumb: "", save: buttonVariants(), remove: buttonVariants({ variant: "outline", size: "sm" }), error: "border-destructive/40 bg-destructive/10 text-destructive",
  },
} as const;

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MONEY_FIELDS = ["pricePerDay", "extraDayPrice", "fuelReimbursement", "deposit"];
const OPTIONAL_FIELDS = ["originArea", "destArea", "distanceMiles"];
/** The form's fields, in the order they are shown. `max` is the most the server accepts. */
const FIELDS: { key: string; label: string; type: "text" | "number" | "date"; min?: number; max?: number }[] = [
  { key: "year", label: "Year", type: "number", min: 1980, max: 2100 }, { key: "make", label: "Make", type: "text", max: 60 }, { key: "model", label: "Model", type: "text", max: 60 },
  { key: "seats", label: "Seats", type: "number", min: 1, max: 60 }, { key: "transmission", label: "Transmission", type: "text", max: 40 },
  { key: "originCity", label: "From city", type: "text", max: 80 }, { key: "originState", label: "From state", type: "text", max: 40 }, { key: "originArea", label: "Pickup location / instructions", type: "text", max: 160 },
  { key: "destCity", label: "To city", type: "text", max: 80 }, { key: "destState", label: "To state", type: "text", max: 40 }, { key: "destArea", label: "Return location / instructions", type: "text", max: 160 },
  { key: "earliestPickup", label: "Earliest pickup", type: "date" }, { key: "latestDropoff", label: "Latest drop-off", type: "date" }, { key: "daysAllowed", label: "Included days", type: "number", min: 1, max: 60 },
  { key: "extraDaysAvailable", label: "Extra days available", type: "number", min: 0, max: 30 }, { key: "extraDayPrice", label: "Price per extra day $", type: "number", min: 0, max: 10000 }, { key: "pricePerDay", label: "Daily price $", type: "number", min: 0, max: 10000 },
  { key: "milesAllowed", label: "Miles allowed", type: "number", min: 1, max: 20000 }, { key: "distanceMiles", label: "Route distance miles (optional)", type: "number", min: 0, max: 20000 },
  { key: "fuelReimbursement", label: "Fuel reimbursement $", type: "number", min: 0, max: 10000 }, { key: "deposit", label: "Holding deposit $", type: "number", min: 0, max: 10000 }, { key: "minAge", label: "Minimum driver age", type: "number", min: 21, max: 99 },
];
const DEFAULTS: Record<string, string> = { vehicleType: "car", seats: "5", transmission: "Automatic", daysAllowed: "3", extraDaysAvailable: "0", extraDayPrice: "0", pricePerDay: "1", milesAllowed: "1000", fuelReimbursement: "0", deposit: "250", minAge: "21" };

const message = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Please try again.");
const photosAllowed = (files: File[]) => files.every(file => PHOTO_TYPES.includes(file.type) && file.size <= MAX_UPLOAD_BYTES);

export function TripForm({ initial, ownerName, onCreated, onDone, onChanged, look = "site" }: {
  initial?: Trip; ownerName: string; onCreated: (trip: Trip) => void; onDone: () => void; onChanged: () => void; look?: keyof typeof LOOKS;
}) {
  const { toast } = useToast();
  const style = LOOKS[look];
  const [f, setF] = useState<Record<string, string>>(() => {
    const values = { ...DEFAULTS };
    if (initial) for (const [key, value] of Object.entries(initial)) if (typeof value === "string" || typeof value === "number") values[key] = String(value);
    return values;
  });
  const [promo, setPromo] = useState(initial?.isPromo ?? false);
  const [images, setImages] = useState<string[]>(initial?.images ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ message: string; field?: string } | null>(null);
  const set = (key: string, value: string) => setF(old => ({ ...old, [key]: value }));
  const fail = (text: string, field?: string) => { setFailure({ message: text, field }); toast({ title: text, variant: "destructive" }); };

  const addPhotos = async (tripId: number, chosen: File[]) => {
    let latest: Trip | undefined;
    for (const file of chosen) latest = (await owr<{ trip: Trip }>(`/owner/trips/${tripId}/images`, "POST", { file: await fileToDataUrl(file), fileName: file.name })).trip;
    return latest;
  };
  /** On a saved trip a chosen photo is added at once. */
  const addNow = async (chosen: File[]) => {
    if (!initial || !chosen.length) return;
    if (!photosAllowed(chosen)) { toast({ title: "Choose JPG, PNG or WebP photos up to 10MB each.", variant: "destructive" }); return; }
    setBusy(true);
    try {
      const latest = await addPhotos(initial.id, chosen);
      if (latest) setImages(latest.images);
      toast({ title: "Trip photos uploaded" });
    } catch (error) { toast({ title: message(error), variant: "destructive" }); }
    finally { setBusy(false); onChanged(); }
  };
  const removePhoto = async (index: number) => {
    if (!initial) return;
    setBusy(true);
    try { setImages((await owr<{ trip: Trip }>(`/owner/trips/${initial.id}/images/${index}`, "DELETE")).trip.images); }
    catch (error) { toast({ title: message(error), variant: "destructive" }); }
    finally { setBusy(false); onChanged(); }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    const days = Number(f.daysAllowed);
    if (!f.earliestPickup || !f.latestDropoff || !(days >= 1 && days <= 60) || latestPickup(f.latestDropoff, days) < f.earliestPickup) { fail("The pickup window must leave room for all included days.", "latestDropoff"); return; }
    if (!initial && !photosAllowed(files)) { fail("Choose JPG, PNG or WebP photos up to 10MB each."); return; }
    const input: TripInput = {
      year: Number(f.year), make: (f.make ?? "").trim(), model: (f.model ?? "").trim(), vehicleType: (f.vehicleType ?? "car") as VehicleType, seats: Number(f.seats), transmission: f.transmission?.trim() || "Automatic",
      originCity: f.originCity?.trim() ?? "", originState: f.originState?.trim().toUpperCase() ?? "", originArea: f.originArea ?? "",
      destCity: f.destCity?.trim() ?? "", destState: f.destState?.trim().toUpperCase() ?? "", destArea: f.destArea ?? "",
      earliestPickup: f.earliestPickup ?? "", latestDropoff: f.latestDropoff ?? "", daysAllowed: days,
      extraDaysAvailable: Number(f.extraDaysAvailable), extraDayPrice: Number(f.extraDayPrice), pricePerDay: Number(f.pricePerDay),
      milesAllowed: Number(f.milesAllowed), distanceMiles: f.distanceMiles ? Number(f.distanceMiles) : null,
      fuelReimbursement: Number(f.fuelReimbursement), deposit: Number(f.deposit), minAge: Number(f.minAge),
      description: f.description ?? "", ownerTerms: f.ownerTerms ?? "", isPromo: promo,
    };
    setBusy(true);
    try {
      if (initial) {
        await owr<{ trip: Trip }>(`/owner/trips/${initial.id}`, "PUT", input);
        toast({ title: "Trip updated" });
        onDone();
        return;
      }
      let created = (await owr<{ trip: Trip }>("/owner/trips", "POST", input)).trip;
      toast({ title: "Trip posted" });
      // The trip exists from here on: a photo that fails must not lead to posting it twice, so the form moves onto the saved trip either way.
      try { created = (await addPhotos(created.id, files)) ?? created; }
      catch (error) { toast({ title: message(error), variant: "destructive" }); }
      onCreated(created);
    } catch (error) {
      fail(error instanceof OwrError || error instanceof Error ? error.message : "Couldn't save this trip. Listing setup may still be pending.", error instanceof OwrError ? error.field : undefined);
    } finally { setBusy(false); onChanged(); }
  };

  return (
    <form className={style.form} onSubmit={submit} aria-busy={busy} data-testid="owr-trip-form">
      <div className="space-y-1 text-sm">
        <label htmlFor="owr-trip-ownerName" className="font-semibold">Owner / company name</label>
        <Input id="owr-trip-ownerName" value={initial?.ownerName ?? ownerName} disabled readOnly className={style.field} />
      </div>
      {FIELDS.map(({ key, label, type, min, max }) => (
        <div key={key} className="space-y-1 text-sm">
          <label htmlFor={`owr-trip-${key}`} className="font-semibold">{label}</label>
          <Input id={`owr-trip-${key}`} required={!OPTIONAL_FIELDS.includes(key)} type={type} value={f[key] ?? ""} onChange={event => set(key, event.target.value)}
            {...(type === "number" ? { min, max, step: MONEY_FIELDS.includes(key) ? "0.01" : "1", inputMode: MONEY_FIELDS.includes(key) ? "decimal" as const : "numeric" as const } : {})}
            maxLength={type === "text" ? max : undefined} aria-invalid={failure?.field === key || undefined}
            className={cn(style.field, failure?.field === key && "border-red-500")} data-testid={`owr-trip-${key}`} />
        </div>
      ))}
      <div className="space-y-1 text-sm">
        <Label htmlFor="owr-trip-vehicleType" className="font-semibold">Vehicle type</Label>
        <select id="owr-trip-vehicleType" value={f.vehicleType ?? "car"} onChange={event => set("vehicleType", event.target.value)}
          className={style.select} data-testid="owr-trip-vehicleType">
          {VEHICLE_TYPES.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}
        </select>
      </div>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <Label htmlFor="owr-trip-promo">Special / promo (non-refundable)</Label>
        <Switch id="owr-trip-promo" checked={promo} onCheckedChange={setPromo} className={style.toggle} data-testid="owr-trip-promo" />
      </div>
      <div className="space-y-1 text-sm sm:col-span-2">
        <label htmlFor="owr-trip-description" className="font-semibold">Description</label>
        <Textarea id="owr-trip-description" value={f.description ?? ""} onChange={event => set("description", event.target.value)} maxLength={4000} className={style.area} data-testid="owr-trip-description" />
      </div>
      <div className="space-y-1 text-sm sm:col-span-2">
        <label htmlFor="owr-trip-ownerTerms" className="font-semibold">Listing owner's terms</label>
        <Textarea id="owr-trip-ownerTerms" value={f.ownerTerms ?? ""} onChange={event => set("ownerTerms", event.target.value)} maxLength={4000} className={style.area} data-testid="owr-trip-ownerTerms" />
      </div>
      {images.length > 0 && (
        <ul className="flex flex-wrap gap-3 sm:col-span-2" data-testid="owr-trip-images">
          {images.map((url, i) => (
            <li key={`${url}-${i}`} className="space-y-1">
              <img src={fileUrl(url)} alt={`Trip photo ${i + 1}`} className={cn("h-20 w-28 rounded border object-cover", style.thumb)} />
              <button type="button" className={style.remove} disabled={busy} onClick={() => { void removePhoto(i); }} data-testid={`owr-trip-image-remove-${i}`}>Remove photo {i + 1}</button>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-1 text-sm sm:col-span-2">
        <label htmlFor="owr-trip-photos" className="font-semibold">Add photos</label>
        <Input id="owr-trip-photos" type="file" multiple accept={PHOTO_TYPES.join(",")} disabled={busy} className={style.field} data-testid="owr-trip-photos"
          onChange={event => {
            const chosen = Array.from(event.target.files ?? []);
            if (initial) { void addNow(chosen); event.target.value = ""; } else setFiles(chosen);
          }} />
      </div>
      {failure && <p role="alert" className={cn("rounded-lg border p-3 text-sm sm:col-span-2", style.error)} data-testid="owr-trip-error">{failure.message}</p>}
      <button type="submit" className={cn(style.save, "sm:col-span-2")} disabled={busy} data-testid="owr-trip-save">{busy ? "Saving…" : initial ? "Save trip" : "Post trip"}</button>
    </form>
  );
}
