/**
 * Pickup and drop-off photos for one request. The driver adds and removes
 * their own; the trip's owner and our staff only look (`canEdit` false).
 */
import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { fieldClass } from "@/components/one-way-rentals/layout";
import { MAX_UPLOAD_BYTES, OwrError, fileToDataUrl, fileUrl, owr, owrKeys, type TripPhoto } from "@/lib/oneWayRentals/api";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHASES = [{ phase: "pickup", label: "Pickup" }, { phase: "dropoff", label: "Drop-off" }] as const;
type Phase = (typeof PHASES)[number]["phase"];

export const tripPhotosKey = (requestId: number) => ["one-way-rentals", "photos", requestId] as const;

export function TripPhotos({ requestId, canEdit = false, initialPhotos }: { requestId: number; canEdit?: boolean; initialPhotos?: TripPhoto[] }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fieldId = useId();
  const [busy, setBusy] = useState(false);
  const { data: photos = [], isError, isLoading, refetch } = useQuery({
    queryKey: tripPhotosKey(requestId), retry: false, initialData: initialPhotos,
    queryFn: async () => (await owr<{ photos: TripPhoto[] }>(`/requests/${requestId}/photos`)).photos,
  });
  const refresh = () => Promise.all([refetch(), queryClient.invalidateQueries({ queryKey: owrKeys.myRequests })]);

  const upload = async (phase: Phase, files: FileList | null) => {
    if (!files?.length || !canEdit) return;
    const chosen = Array.from(files);
    // Checked before anything is sent, so one wrong file doesn't leave half a set uploaded.
    if (chosen.some(file => !PHOTO_TYPES.includes(file.type) || file.size > MAX_UPLOAD_BYTES)) {
      toast({ title: "Choose JPG, PNG or WebP photos up to 10MB each.", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      for (const file of chosen) await owr(`/requests/${requestId}/photos`, "POST", { phase, file: await fileToDataUrl(file), fileName: file.name });
      toast({ title: "Trip photos uploaded" });
    } catch (error) {
      // The server's own reason when it gave one (too many photos, wrong file); otherwise the general message.
      const refused = error instanceof OwrError && error.status >= 400 && error.status < 500;
      toast({ title: refused ? error.message : "Couldn't save trip photos. Check the photo size and try again; private photo storage may not be ready yet.", variant: "destructive" });
    } finally {
      await refresh();
      setBusy(false);
    }
  };
  const remove = async (photo: TripPhoto) => {
    setBusy(true);
    try {
      await owr(`/photos/${photo.id}`, "DELETE");
      toast({ title: "Photo removed" });
    } catch (error) {
      toast({ title: error instanceof Error ? error.message : "Something went wrong. Please try again.", variant: "destructive" });
    } finally {
      await refresh();
      setBusy(false);
    }
  };

  return (
    <section className="w-full space-y-4 border-t border-[#E8DDC8] pt-4" aria-busy={busy} data-testid={`owr-trip-photos-${requestId}`}>
      <h3 className="font-serif text-xl">Pickup and drop-off photos</h3>
      <p className="text-sm text-[#625C50]">Include all sides, odometer, fuel gauge and parking spot. Private to the driver, trip owner and our staff.</p>
      {isError && (
        <p className="text-sm text-[#625C50]" role="alert">
          Private trip photos couldn't load. <button type="button" className="min-h-11 font-semibold text-[#795B26] underline underline-offset-4" onClick={() => { void refetch(); }}>Retry</button>
        </p>
      )}
      {isLoading && <p className="flex items-center gap-2 text-sm text-[#625C50]" role="status"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />Loading…</p>}
      <div className="grid gap-5 sm:grid-cols-2">
        {PHASES.map(({ phase, label }) => {
          const shown = photos.filter(photo => photo.phase === phase);
          return (
            <div key={phase} className="min-w-0 space-y-2">
              {canEdit
                ? <Label htmlFor={`${fieldId}-${phase}`}>{label} photos</Label>
                : <p className="text-sm font-medium">{label} photos</p>}
              {canEdit && (
                <Input id={`${fieldId}-${phase}`} type="file" accept={PHOTO_TYPES.join(",")} multiple disabled={busy} className={fieldClass}
                  onChange={event => { void upload(phase, event.target.files); event.target.value = ""; }} data-testid={`owr-photo-input-${phase}-${requestId}`} />
              )}
              <ul className="flex flex-wrap gap-3" data-testid={`owr-photos-${phase}-${requestId}`}>
                {shown.map(photo => (
                  <li key={photo.id} className="relative" data-testid={`owr-photo-${photo.id}`}>
                    <a href={fileUrl(photo.url)} target="_blank" rel="noreferrer" aria-label={`View ${phase} photo`} className="block rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B08A45]">
                      <img src={fileUrl(photo.url)} alt={`${phase} vehicle photo`} loading="lazy" className="h-20 w-24 rounded border border-[#E3DACA] object-cover" />
                    </a>
                    {canEdit && (
                      <button type="button" disabled={busy} onClick={() => { void remove(photo); }} aria-label={`Remove ${phase} photo`}
                        className="mt-1 inline-flex min-h-11 w-24 items-center justify-center gap-1 rounded-md border border-[#CDBE9F] bg-white text-xs font-semibold text-[#242019] hover:bg-[#F6F0E2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B08A45] disabled:cursor-not-allowed disabled:opacity-60"
                        data-testid={`owr-photo-remove-${photo.id}`}>
                        <X aria-hidden="true" className="h-3.5 w-3.5" />Remove
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {!isLoading && !isError && shown.length === 0 && <p className="text-xs text-[#625C50]">No photos yet.</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
