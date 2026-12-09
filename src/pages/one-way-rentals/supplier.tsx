/**
 * Supplier dashboard: an approved owner posts and edits one-way trips, adds
 * their photos, opens and closes listings, and handles paid requests.
 * A listing with a confirmed booking is locked; the server enforces that.
 */
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Loading, OneWayPage, PageHeader, RequireSignIn, StatusBadge, card, fieldClass, smallDanger, smallGold, smallOutline } from "@/components/one-way-rentals/layout";
import { RequestList } from "@/components/one-way-rentals/request-list";
import { BRAND, MAX_UPLOAD_BYTES, OwrError, VEHICLE_TYPES, fileToDataUrl, fileUrl, owr, owrKeys, tripTitle,
  type Me, type OwnerTrip, type RequestWithDriver, type Trip, type TripInput, type VehicleType } from "@/lib/oneWayRentals/api";
import { latestPickup } from "@/lib/oneWayRentals/pricing";

const linkClass = "font-semibold text-[#795B26] underline underline-offset-4";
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

export default function SupplierPage() {
  return (
    <OneWayPage title="Supplier dashboard | Golden Luxury Auto" description="Manage vehicle listings and paid relocation requests." testId="owr-supplier-page">
      <RequireSignIn need="owner">{me => <Supplier me={me} />}</RequireSignIn>
    </OneWayPage>
  );
}

/**
 * Posts a trip, or edits one. Photos live on a saved trip: on a new trip the
 * chosen photos are added right after it is posted and the form stays open on
 * it; on an existing trip they are added and removed straight away.
 */
function TripForm({ initial, ownerName, onCreated, onDone, onChanged }: { initial?: Trip; ownerName: string; onCreated: (trip: Trip) => void; onDone: () => void; onChanged: () => void }) {
  const { toast } = useToast();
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
    <form className="grid gap-4 rounded-2xl border border-[#E8DDC8] bg-[#F8F3E8] p-5 sm:grid-cols-2 sm:p-6" onSubmit={submit} aria-busy={busy} data-testid="owr-trip-form">
      <div className="space-y-1 text-sm">
        <label htmlFor="owr-trip-ownerName" className="font-semibold">Owner / company name</label>
        <Input id="owr-trip-ownerName" value={initial?.ownerName ?? ownerName} disabled readOnly className={fieldClass} />
      </div>
      {FIELDS.map(({ key, label, type, min, max }) => (
        <div key={key} className="space-y-1 text-sm">
          <label htmlFor={`owr-trip-${key}`} className="font-semibold">{label}</label>
          <Input id={`owr-trip-${key}`} required={!OPTIONAL_FIELDS.includes(key)} type={type} value={f[key] ?? ""} onChange={event => set(key, event.target.value)}
            {...(type === "number" ? { min, max, step: MONEY_FIELDS.includes(key) ? "0.01" : "1", inputMode: MONEY_FIELDS.includes(key) ? "decimal" as const : "numeric" as const } : {})}
            maxLength={type === "text" ? max : undefined} aria-invalid={failure?.field === key || undefined}
            className={cn(fieldClass, failure?.field === key && "border-red-500")} data-testid={`owr-trip-${key}`} />
        </div>
      ))}
      <div className="space-y-1 text-sm">
        <Label htmlFor="owr-trip-vehicleType" className="font-semibold">Vehicle type</Label>
        <select id="owr-trip-vehicleType" value={f.vehicleType ?? "car"} onChange={event => set("vehicleType", event.target.value)}
          className="block h-11 w-full rounded-md border border-[#D9CEB8] bg-white px-3 text-base text-[#171717] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B08A45] focus-visible:ring-offset-2 md:text-sm" data-testid="owr-trip-vehicleType">
          {VEHICLE_TYPES.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}
        </select>
      </div>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <Label htmlFor="owr-trip-promo">Special / promo (non-refundable)</Label>
        <Switch id="owr-trip-promo" checked={promo} onCheckedChange={setPromo} className="data-[state=checked]:bg-[#B08A45] data-[state=unchecked]:bg-[#D9CEB8] [&>span]:bg-white" data-testid="owr-trip-promo" />
      </div>
      <div className="space-y-1 text-sm sm:col-span-2">
        <label htmlFor="owr-trip-description" className="font-semibold">Description</label>
        <Textarea id="owr-trip-description" value={f.description ?? ""} onChange={event => set("description", event.target.value)} maxLength={4000} className="border-[#D9CEB8] bg-white text-[#171717]" data-testid="owr-trip-description" />
      </div>
      <div className="space-y-1 text-sm sm:col-span-2">
        <label htmlFor="owr-trip-ownerTerms" className="font-semibold">Listing owner's terms</label>
        <Textarea id="owr-trip-ownerTerms" value={f.ownerTerms ?? ""} onChange={event => set("ownerTerms", event.target.value)} maxLength={4000} className="border-[#D9CEB8] bg-white text-[#171717]" data-testid="owr-trip-ownerTerms" />
      </div>
      {images.length > 0 && (
        <ul className="flex flex-wrap gap-3 sm:col-span-2" data-testid="owr-trip-images">
          {images.map((url, i) => (
            <li key={`${url}-${i}`} className="space-y-1">
              <img src={fileUrl(url)} alt={`Trip photo ${i + 1}`} className="h-20 w-28 rounded border border-[#E3DACA] object-cover" />
              <button type="button" className={cn(smallOutline, "px-2 text-xs")} disabled={busy} onClick={() => { void removePhoto(i); }} data-testid={`owr-trip-image-remove-${i}`}>Remove photo {i + 1}</button>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-1 text-sm sm:col-span-2">
        <label htmlFor="owr-trip-photos" className="font-semibold">Add photos</label>
        <Input id="owr-trip-photos" type="file" multiple accept={PHOTO_TYPES.join(",")} disabled={busy} className={fieldClass} data-testid="owr-trip-photos"
          onChange={event => {
            const chosen = Array.from(event.target.files ?? []);
            if (initial) { void addNow(chosen); event.target.value = ""; } else setFiles(chosen);
          }} />
      </div>
      {failure && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 sm:col-span-2" data-testid="owr-trip-error">{failure.message}</p>}
      <button type="submit" className={cn(smallGold, "sm:col-span-2")} disabled={busy} data-testid="owr-trip-save">{busy ? "Saving…" : initial ? "Save trip" : "Post trip"}</button>
    </form>
  );
}

function Supplier({ me }: { me: Me }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Trip | "new" | null>(null);
  const [deleting, setDeleting] = useState<OwnerTrip | null>(null);
  const trips = useQuery({ queryKey: owrKeys.ownerTrips, queryFn: async () => (await owr<{ trips: OwnerTrip[] }>("/owner/trips")).trips });
  const requests = useQuery({ queryKey: owrKeys.ownerRequests, retry: false, queryFn: async () => (await owr<{ requests: RequestWithDriver[] }>("/owner/requests")).requests });
  // The name a new listing will carry: the server takes it from the approved application (our own name for staff).
  const application = useQuery({
    queryKey: [...owrKeys.application, "owner-name"], enabled: !me.roles.admin, staleTime: 60_000,
    queryFn: async () => (await owr<{ application: { companyName: string; status: string } | null }>("/owner-applications/mine")).application,
  });
  const ownerName = !me.roles.admin && application.data?.status === "approved" && application.data.companyName ? application.data.companyName : BRAND.name;
  const refresh = () => { for (const queryKey of [owrKeys.ownerTrips, owrKeys.trips]) void queryClient.invalidateQueries({ queryKey }); };

  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: number; status: "open" | "closed" }) => owr(`/owner/trips/${id}/status`, "POST", { status }),
    onError: (error: Error) => toast({ title: error.message, variant: "destructive" }),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: number) => owr(`/owner/trips/${id}`, "DELETE"),
    onSuccess: (_result, id) => { toast({ title: "Deleted" }); setDeleting(null); if (editing && editing !== "new" && editing.id === id) setEditing(null); },
    onError: (error: Error) => toast({ title: error.message, variant: "destructive" }),
    onSettled: refresh,
  });

  return (
    <>
      <PageHeader eyebrow="Supplier" title="Your relocations" />
      <div className="mx-auto max-w-5xl space-y-10 px-5 py-12 sm:px-8 sm:py-14">
        <section aria-labelledby="owr-listings-heading">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="owr-listings-heading" className="font-serif text-2xl font-light">Listings</h2>
            <button type="button" className={smallGold} onClick={() => setEditing(editing ? null : "new")} data-testid="owr-post-trip">{editing ? "Close editor" : "Post a trip"}</button>
          </div>
          {editing && (
            <TripForm key={editing === "new" ? "new" : editing.id} ownerName={ownerName} {...(editing !== "new" ? { initial: editing } : {})}
              onCreated={setEditing} onDone={() => setEditing(null)} onChanged={refresh} />
          )}
          {trips.isLoading && <Loading />}
          {trips.isError && <p role="alert" className="mt-4">Listings couldn't load. <button type="button" className={`min-h-11 ${linkClass}`} onClick={() => { void trips.refetch(); }}>Retry</button></p>}
          <div className="mt-4 space-y-2" data-testid="owr-listings">
            {(trips.data ?? []).map(trip => (
              <div key={trip.id} className={`${card} flex flex-wrap items-center justify-between gap-3 p-4`} data-testid={`owr-listing-${trip.id}`}>
                <span className="min-w-0 flex-1 basis-[200px] break-words">{trip.originCity} → {trip.destCity} · {tripTitle(trip)}</span>
                <StatusBadge status={trip.status} />
                <button type="button" className={smallOutline} disabled={trip.locked} title={trip.locked ? "A confirmed booking locks this trip" : "Edit trip"}
                  aria-describedby={trip.locked ? `owr-listing-locked-${trip.id}` : undefined} onClick={() => setEditing(trip)} data-testid={`owr-listing-edit-${trip.id}`}>Edit trip</button>
                {trip.status !== "booked" && (
                  <button type="button" className={smallOutline} disabled={setStatus.isPending} data-testid={`owr-listing-status-${trip.id}`}
                    onClick={() => setStatus.mutate({ id: trip.id, status: trip.status === "closed" ? "open" : "closed" })}>{trip.status === "closed" ? "Reopen" : "Close"}</button>
                )}
                <button type="button" className={smallDanger} disabled={trip.locked} onClick={() => setDeleting(trip)} data-testid={`owr-listing-delete-${trip.id}`}>Delete</button>
                {trip.locked && <p id={`owr-listing-locked-${trip.id}`} className="w-full text-xs text-[#625C50]">A confirmed booking locks this trip</p>}
              </div>
            ))}
          </div>
        </section>
        <section aria-labelledby="owr-incoming-heading">
          <h2 id="owr-incoming-heading" className="mb-4 font-serif text-2xl font-light">Incoming paid requests</h2>
          {requests.isLoading ? <Loading /> : <RequestList scope="owner" requests={requests.data ?? []} isError={requests.isError} retry={() => { void requests.refetch(); }} testId="owr-incoming-requests" />}
        </section>
      </div>
      <AlertDialog open={!!deleting} onOpenChange={open => { if (!open && !remove.isPending) setDeleting(null); }}>
        <AlertDialogContent className="border-[#E3DACA] bg-white text-[#242019]" data-testid="owr-listing-delete-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif text-2xl font-light">Delete this trip?</AlertDialogTitle>
            <AlertDialogDescription className="text-[#625C50]">
              {deleting && <>{deleting.originCity} → {deleting.destCity} · {tripTitle(deleting)}. </>}This permanently removes the listing and any unpaid requests for it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending} className={smallOutline}>Keep trip</AlertDialogCancel>
            <AlertDialogAction disabled={remove.isPending} className={smallDanger} data-testid="owr-listing-delete-confirm"
              onClick={event => { event.preventDefault(); if (deleting) remove.mutate(deleting.id); }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
