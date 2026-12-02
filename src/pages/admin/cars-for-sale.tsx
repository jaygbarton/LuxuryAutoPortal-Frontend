import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, CarFront, ExternalLink, ImagePlus, Loader2, Plus, Trash2, X } from "lucide-react";
import { AdminLayout } from "@/components/admin/admin-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { buildApiUrl, getProxiedImageUrl } from "@/lib/queryClient";
import { rentalApi } from "@/lib/directRental";
import { CARS_FOR_SALE_PAGE, SALE_STATUS_LABEL, priceToCents, saleCarTitle, saleMiles, salePrice, wholeNumber, type SaleListing, type SaleStatus } from "@/lib/carsForSale";

/*
 * Staff screen for the website's Cars for Sale page. A listing shows on the
 * website only while its status is "For sale" or "Sale pending".
 */

const ROOT = "/api/admin/cars-for-sale";
const MAX_PHOTOS = 40;
const SELECT = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
const TONE: Record<SaleStatus, string> = {
  draft: "border-zinc-400 text-zinc-500", available: "border-emerald-500 text-emerald-600",
  sale_pending: "border-amber-500 text-amber-600", sold: "border-zinc-400 text-zinc-500",
};
const SHORT: Record<SaleStatus, string> = { draft: "Draft", available: "For sale", sale_pending: "Sale pending", sold: "Sold" };

interface FleetCar { id: number; label: string; year: number | null; make: string; model: string; trim: string; color: string; mileage: number | null; vin: string; fuelType: string; seats: number | null }
interface Draft {
  carId: number | null; year: string; make: string; model: string; trim: string; color: string; mileage: string; price: string; vin: string;
  fuelType: string; seats: string; description: string; photos: string[]; status: SaleStatus;
}
const emptyDraft: Draft = { carId: null, year: "", make: "", model: "", trim: "", color: "", mileage: "", price: "", vin: "", fuelType: "", seats: "", description: "", photos: [], status: "draft" };
const num = (value: number | null) => (value == null ? "" : String(value));
const toDraft = (l: SaleListing): Draft => ({
  carId: l.carId, year: num(l.year), make: l.make, model: l.model, trim: l.trim, color: l.color, mileage: num(l.mileage),
  price: l.priceCents == null ? "" : (l.priceCents / 100).toFixed(l.priceCents % 100 ? 2 : 0), vin: l.vin, fuelType: l.fuelType, seats: num(l.seats),
  description: l.description, photos: l.photos, status: l.status,
});

/** What is wrong with the form, in the words staff need, or the details ready to save. */
function check(draft: Draft): { problem: string } | { body: Record<string, unknown> } {
  const year = wholeNumber(draft.year), mileage = wholeNumber(draft.mileage), seats = wholeNumber(draft.seats), priceCents = priceToCents(draft.price);
  const vin = draft.vin.trim().toUpperCase();
  if (!draft.make.trim()) return { problem: "Enter the make." };
  if (!draft.model.trim()) return { problem: "Enter the model." };
  if (year === undefined || (year != null && (year < 1950 || year > new Date().getFullYear() + 2))) return { problem: "Enter the model year as four digits, such as 2021." };
  if (mileage === undefined) return { problem: "Enter the miles as a number, such as 48,210." };
  if (priceCents === undefined) return { problem: "Enter the price as a number, such as 62,500. Leave it empty to show \"Call for price\"." };
  if (seats === undefined || (seats != null && (seats < 1 || seats > 20))) return { problem: "Enter the number of seats, such as 5." };
  if (vin && !/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return { problem: "A VIN is 17 letters and numbers (never I, O or Q). Leave it empty to hide it." };
  return { body: { carId: draft.carId, year, make: draft.make.trim(), model: draft.model.trim(), trim: draft.trim.trim(), color: draft.color.trim(), mileage, priceCents, vin,
    fuelType: draft.fuelType.trim(), seats, description: draft.description.trim(), photos: draft.photos, status: draft.status } };
}

async function uploadPhotos(files: File[]): Promise<string[]> {
  const body = new FormData();
  files.forEach(file => body.append("photos", file));
  let response: Response;
  try { response = await fetch(buildApiUrl(`${ROOT}/photos`), { method: "POST", credentials: "include", body }); }
  catch { throw new Error("We couldn't reach the server. Check your connection and try again."); }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.success) throw new Error(data?.error || "The photos could not be uploaded. Please try again.");
  return data.urls as string[];
}

function Field({ label, hint, className = "", children }: { label: string; hint?: string; className?: string; children: React.ReactNode }) {
  return <label className={`block text-xs text-muted-foreground ${className}`}>{label}<span className="mt-1 block text-foreground">{children}</span>{hint && <span className="mt-1 block">{hint}</span>}</label>;
}

function ListingDialog({ listing, onClose }: { listing: SaleListing | null; onClose: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft>(listing ? toDraft(listing) : emptyDraft);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(d => ({ ...d, [key]: value }));
  const done = () => { void queryClient.invalidateQueries({ queryKey: [ROOT] }); void queryClient.invalidateQueries({ queryKey: ["/api/cars-for-sale"] }); onClose(); };

  const fleet = useQuery({ queryKey: [ROOT, "fleet"], enabled: !listing, staleTime: 5 * 60_000, queryFn: () => rentalApi<{ cars: FleetCar[] }>(`${ROOT}/fleet`) });
  const fill = useMutation({
    mutationFn: (carId: number) => rentalApi<{ car: FleetCar & { photos: string[] } }>(`${ROOT}/fleet/${carId}`),
    onSuccess: ({ car }) => setDraft(d => ({ ...d, carId: car.id, year: num(car.year), make: car.make, model: car.model, trim: car.trim, color: car.color, mileage: num(car.mileage),
      vin: car.vin, fuelType: car.fuelType, seats: num(car.seats), photos: car.photos })),
    onError: (error: Error) => toast({ title: "That car's details could not be loaded", description: error.message, variant: "destructive" }),
  });
  const upload = useMutation({
    mutationFn: uploadPhotos,
    onSuccess: urls => setDraft(d => ({ ...d, photos: [...d.photos, ...urls].slice(0, MAX_PHOTOS) })),
    onError: (error: Error) => toast({ title: "Photos not uploaded", description: error.message, variant: "destructive" }),
  });
  const checked = check(draft);
  const save = useMutation({
    mutationFn: () => {
      if ("problem" in checked) throw new Error(checked.problem);
      return listing ? rentalApi(`${ROOT}/${listing.id}`, "PUT", checked.body) : rentalApi(ROOT, "POST", checked.body);
    },
    onSuccess: () => {
      const onSite = draft.status === "available" || draft.status === "sale_pending";
      toast({ title: "Listing saved", description: onSite ? "It is on the website's Cars for Sale page (allow a minute for the page to update)." : "It is not on the website. Set the status to \"For sale\" to show it." });
      done();
    },
    onError: (error: Error) => toast({ title: "Listing not saved", description: error.message, variant: "destructive" }),
  });
  const remove = useMutation({
    mutationFn: () => rentalApi(`${ROOT}/${listing!.id}`, "DELETE"),
    onSuccess: () => { toast({ title: "Listing removed" }); done(); },
    onError: (error: Error) => toast({ title: "Listing not removed", description: error.message, variant: "destructive" }),
  });
  const movePhoto = (index: number, step: number) => setDraft(d => {
    const photos = [...d.photos], target = index + step;
    if (target < 0 || target >= photos.length) return d;
    [photos[index], photos[target]] = [photos[target], photos[index]];
    return { ...d, photos };
  });
  const pick = (files: FileList | null) => {
    const chosen = Array.from(files ?? []);
    if (fileInput.current) fileInput.current.value = "";
    if (chosen.length === 0) return;
    const room = MAX_PHOTOS - draft.photos.length;
    if (chosen.length > room) { toast({ title: `A listing can have up to ${MAX_PHOTOS} photos`, description: room > 0 ? `Choose ${room} or fewer.` : "Remove a photo first.", variant: "destructive" }); return; }
    if (chosen.length > 20) { toast({ title: "Upload up to 20 photos at a time", variant: "destructive" }); return; }
    upload.mutate(chosen);
  };
  const busy = save.isPending || remove.isPending || upload.isPending || fill.isPending;

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto" data-sale-editor>
        <DialogHeader>
          <DialogTitle>{listing ? `Edit ${saleCarTitle(listing)}` : "Add a car for sale"}</DialogTitle>
          <DialogDescription>Buyers see exactly what you enter here. The car is on the website only while its status is "For sale" or "Sale pending".</DialogDescription>
        </DialogHeader>

        {!listing && (
          <Field label="Start from a car already in the system (optional)" hint="Copies that car's year, make, model, miles, VIN and photos into this listing. You can change anything afterwards; the fleet car itself is not changed.">
            <select aria-label="Start from a car already in the system" className={SELECT} value={draft.carId ?? ""} disabled={fleet.isLoading || fill.isPending}
              onChange={e => { const id = Number(e.target.value); if (id) fill.mutate(id); else set("carId", null); }}>
              <option value="">{fleet.isLoading ? "Loading cars…" : fleet.isError ? "Cars could not be loaded; type the details below" : "Type the details in myself"}</option>
              {(fleet.data?.cars ?? []).map(car => <option key={car.id} value={car.id}>{car.label}</option>)}
            </select>
          </Field>
        )}

        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Year"><Input aria-label="Year" inputMode="numeric" value={draft.year} onChange={e => set("year", e.target.value)} /></Field>
          <Field label="Make" className="sm:col-span-1"><Input aria-label="Make" value={draft.make} maxLength={80} onChange={e => set("make", e.target.value)} /></Field>
          <Field label="Model" className="sm:col-span-2"><Input aria-label="Model" value={draft.model} maxLength={120} onChange={e => set("model", e.target.value)} /></Field>
          <Field label="Trim" className="sm:col-span-2"><Input aria-label="Trim" value={draft.trim} maxLength={120} onChange={e => set("trim", e.target.value)} /></Field>
          <Field label="Color" className="sm:col-span-2"><Input aria-label="Color" value={draft.color} maxLength={80} onChange={e => set("color", e.target.value)} /></Field>
          <Field label="Price ($)" className="sm:col-span-2" hint={'Leave empty to show "Call for price".'}><Input aria-label="Price" inputMode="decimal" value={draft.price} onChange={e => set("price", e.target.value)} /></Field>
          <Field label="Miles" className="sm:col-span-2"><Input aria-label="Miles" inputMode="numeric" value={draft.mileage} onChange={e => set("mileage", e.target.value)} /></Field>
          <Field label="Fuel" className="sm:col-span-1"><Input aria-label="Fuel" value={draft.fuelType} maxLength={40} placeholder="Gas, Hybrid, Electric" onChange={e => set("fuelType", e.target.value)} /></Field>
          <Field label="Seats" className="sm:col-span-1"><Input aria-label="Seats" inputMode="numeric" value={draft.seats} onChange={e => set("seats", e.target.value)} /></Field>
          <Field label="VIN" className="sm:col-span-2" hint="Shown on the listing. Leave empty to hide it."><Input aria-label="VIN" value={draft.vin} maxLength={17} className="font-mono uppercase" onChange={e => set("vin", e.target.value)} /></Field>
          <Field label="Description" className="sm:col-span-4" hint="Condition, features, service history, title status: whatever a buyer should know.">
            <Textarea aria-label="Description" value={draft.description} maxLength={5000} className="min-h-28" onChange={e => set("description", e.target.value)} />
          </Field>
        </div>

        <fieldset className="rounded-md border p-3" data-sale-photos>
          <legend className="px-1 text-sm font-semibold">Photos ({draft.photos.length})</legend>
          <p className="mb-3 text-xs text-muted-foreground">The first photo is the cover. JPG, PNG or WebP, up to 10 MB each.</p>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {draft.photos.map((url, index) => (
              <li key={url} className="overflow-hidden rounded-md border">
                <img src={getProxiedImageUrl(url, 256)} alt={`Photo ${index + 1}${index === 0 ? " (cover)" : ""}`} className="aspect-[4/3] w-full object-cover" />
                <div className="flex items-center justify-between p-1">
                  <span className="pl-1 text-xs text-muted-foreground">{index === 0 ? "Cover" : index + 1}</span>
                  <span className="flex">
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={`Move photo ${index + 1} earlier`} disabled={index === 0} onClick={() => movePhoto(index, -1)}><ArrowLeft className="h-4 w-4" /></Button>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={`Move photo ${index + 1} later`} disabled={index === draft.photos.length - 1} onClick={() => movePhoto(index, 1)}><ArrowRight className="h-4 w-4" /></Button>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={`Remove photo ${index + 1}`} onClick={() => set("photos", draft.photos.filter((_, i) => i !== index))}><X className="h-4 w-4" /></Button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" aria-label="Choose photos" onChange={e => pick(e.target.files)} />
          <Button type="button" variant="outline" className="mt-3" disabled={upload.isPending || draft.photos.length >= MAX_PHOTOS} onClick={() => fileInput.current?.click()}>
            {upload.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-2 h-4 w-4" />}{upload.isPending ? "Uploading…" : "Add photos"}
          </Button>
        </fieldset>

        <Field label="Status">
          <select aria-label="Status" className={SELECT} value={draft.status} onChange={e => set("status", e.target.value as SaleStatus)}>
            {(Object.keys(SALE_STATUS_LABEL) as SaleStatus[]).map(status => <option key={status} value={status}>{SALE_STATUS_LABEL[status]}</option>)}
          </select>
        </Field>

        {"problem" in checked && (draft.make || draft.model) && <p role="alert" className="text-sm text-destructive">{checked.problem}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {listing ? (confirmDelete
            ? <span className="flex items-center gap-2 text-sm">Remove this listing for good?
                <Button variant="destructive" size="sm" disabled={busy} onClick={() => remove.mutate()}>{remove.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Yes, remove</Button>
                <Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirmDelete(false)}>Keep it</Button></span>
            : <Button variant="ghost" className="text-destructive" disabled={busy} onClick={() => setConfirmDelete(true)}><Trash2 className="mr-2 h-4 w-4" />Remove listing</Button>) : <span />}
          <span className="flex gap-2">
            <Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button disabled={busy || "problem" in checked} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save listing</Button>
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function CarsForSaleAdminPage() {
  const list = useQuery({ queryKey: [ROOT], queryFn: () => rentalApi<{ listings: SaleListing[] }>(ROOT) });
  const [editing, setEditing] = useState<SaleListing | "new" | null>(null);
  const rows = list.data?.listings ?? [];
  const onSite = rows.filter(row => row.status === "available" || row.status === "sale_pending").length;

  return (
    <AdminLayout>
      <div className="space-y-6 p-4 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h1 className="flex items-center gap-2 text-xl font-semibold leading-tight text-primary sm:text-2xl"><CarFront className="h-6 w-6" />Cars for Sale</h1>
            <p className="mt-1 text-sm text-muted-foreground">The used cars shown on the website's Cars for Sale page.{list.data ? ` ${onSite} of ${rows.length} ${rows.length === 1 ? "listing is" : "listings are"} on the website now.` : ""}</p></div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setEditing("new")}><Plus className="mr-2 h-4 w-4" />Add a car</Button>
            <Button variant="outline" asChild><a href={CARS_FOR_SALE_PAGE} target="_blank" rel="noreferrer">Website page<ExternalLink className="ml-2 h-4 w-4" /></a></Button>
          </div>
        </div>

        {list.isLoading ? <p className="flex items-center text-sm text-muted-foreground" role="status"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading listings…</p>
          : list.isError ? <p role="alert" className="text-sm text-destructive">{(list.error as Error).message} <button type="button" className="underline" onClick={() => void list.refetch()}>Retry</button></p>
          : rows.length === 0 ? <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">No cars are listed yet. Use Add a car to create the first listing. The website page says no cars are listed until one is set to "For sale".</CardContent></Card>
          : (
            <ul className="space-y-2" data-sale-list>
              {rows.map(row => (
                <li key={row.id}>
                  <button type="button" onClick={() => setEditing(row)} className="grid w-full grid-cols-[5rem_1fr] items-center gap-x-4 gap-y-2 rounded-lg border bg-card p-3 text-left hover:border-primary md:grid-cols-[6rem_1.6fr_1fr_auto]">
                    {row.photos[0] ? <img src={getProxiedImageUrl(row.photos[0], 256)} alt="" className="aspect-[4/3] w-full rounded-md object-cover" /> : <span className="flex aspect-[4/3] w-full items-center justify-center rounded-md bg-muted text-muted-foreground"><CarFront className="h-6 w-6" /></span>}
                    <span><span className="block font-medium">{saleCarTitle(row)}{row.trim ? ` ${row.trim}` : ""}</span>
                      <span className="block text-xs text-muted-foreground">{[saleMiles(row.mileage), row.color, row.vin, `${row.photos.length} ${row.photos.length === 1 ? "photo" : "photos"}`].filter(Boolean).join(" · ")}</span></span>
                    <span className="col-start-2 text-sm font-medium md:col-start-auto">{salePrice(row.priceCents)}</span>
                    <Badge variant="outline" className={`col-start-2 w-fit md:col-start-auto ${TONE[row.status]}`}>{SHORT[row.status]}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
      </div>
      {editing && <ListingDialog key={editing === "new" ? "new" : editing.id} listing={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </AdminLayout>
  );
}
