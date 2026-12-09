/**
 * Requests as an owner or our staff see them: the supplier dashboard's paid
 * requests, and the admin page's "Bookings" and "Awaiting payment" tabs.
 * The server decides who may change a request; this only shows its answer.
 */
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { StatusBadge, card, smallGold, smallOutline } from "@/components/one-way-rentals/layout";
import { TripPhotos } from "@/components/one-way-rentals/trip-photos";
import { licenseUrl, owr, owrKeys, tripTitle, type RequestStatus, type RequestWithDriver } from "@/lib/oneWayRentals/api";
import { money, shortDate } from "@/lib/oneWayRentals/pricing";

const linkClass = "font-semibold text-[#795B26] underline underline-offset-4";

export function RequestList({ requests, scope, isError = false, retry, testId = "owr-request-list" }: {
  requests: RequestWithDriver[];
  /** "owner": the supplier dashboard (paid requests only). "admin": staff, who also see amounts and the invoice link. */
  scope: "owner" | "admin";
  isError?: boolean;
  retry?: () => void;
  testId?: string;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [photosFor, setPhotosFor] = useState<number | null>(null);
  const [driverFor, setDriverFor] = useState<number | null>(null);
  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: number; status: RequestStatus }) => owr(`/requests/${id}/status`, "POST", { status }),
    onSuccess: () => toast({ title: "Trip status updated" }),
    onError: (error: Error) => toast({ title: error.message, variant: "destructive" }),
    // A confirmed request also books and locks its listing, so the lists that show those are refreshed too.
    onSettled: () => { for (const queryKey of [owrKeys.ownerRequests, owrKeys.admin, owrKeys.ownerTrips, owrKeys.trips]) void queryClient.invalidateQueries({ queryKey }); },
  });
  const busyId = setStatus.isPending ? setStatus.variables?.id : null;
  const action = (request: RequestWithDriver, status: RequestStatus, label: string, className: string) => (
    <button type="button" className={className} disabled={busyId === request.id} onClick={() => setStatus.mutate({ id: request.id, status })}
      data-testid={`owr-request-${status}-${request.id}`}>{label}</button>
  );

  return (
    <div className="space-y-3" data-testid={testId}>
      {isError
        ? <p role="alert">Requests couldn't load. {retry && <button type="button" className={`min-h-11 ${linkClass}`} onClick={retry}>Retry</button>}</p>
        : !requests.length && <p className="text-[#625C50]">No requests yet.</p>}
      {requests.map(request => {
        const { trip, driver } = request;
        const awaiting = request.paymentStatus === "unpaid" || request.paymentStatus === "awaiting_payment";
        return (
          <div key={request.id} className={`${card} flex flex-wrap items-center gap-3 p-5`} data-testid={`owr-request-${request.id}`}>
            <div className="min-w-0 flex-1 basis-[220px]">
              <p className="font-semibold">{trip?.originCity} → {trip?.destCity}</p>
              <p className="text-sm text-[#625C50]">{trip && tripTitle(trip)} · {shortDate(request.pickupDate)}–{shortDate(request.dropoffDate)}</p>
              {scope === "admin" && (
                <p className="mt-1 break-words text-sm">
                  {awaiting ? "Awaiting payment" : request.paymentStatus.replace(/_/g, " ")} · Fee {money(request.relocationFee)} · Deposit {money(request.deposit)} · Total {money(request.totalDue)}
                </p>
              )}
              {scope === "admin" && request.paymentLink?.startsWith("https://") && (
                <a className={`inline-flex min-h-11 items-center text-sm ${linkClass}`} href={request.paymentLink} target="_blank" rel="noreferrer" data-testid={`owr-request-invoice-${request.id}`}>GHL invoice</a>
              )}
            </div>
            <StatusBadge status={request.status} />
            <button type="button" className={smallOutline} aria-expanded={driverFor === request.id} aria-controls={`owr-request-driver-${request.id}`}
              onClick={() => setDriverFor(driverFor === request.id ? null : request.id)} data-testid={`owr-request-driver-button-${request.id}`}>Driver</button>
            {request.status === "pending" && <>{action(request, "approved", "Approve", smallGold)}{action(request, "declined", "Decline", smallOutline)}</>}
            {request.status === "approved" && action(request, "in_progress", "Mark picked up", smallGold)}
            {request.status === "in_progress" && action(request, "completed", "Mark dropped off", smallGold)}
            <button type="button" className={smallOutline} aria-expanded={photosFor === request.id}
              onClick={() => setPhotosFor(photosFor === request.id ? null : request.id)} data-testid={`owr-request-photos-button-${request.id}`}>Trip photos</button>

            {driverFor === request.id && (
              <section id={`owr-request-driver-${request.id}`} aria-label="Driver" className="w-full rounded-xl border border-[#E8DDC8] bg-[#F8F3E8] p-4 text-sm" data-testid={`owr-request-driver-${request.id}`}>
                {!driver ? <p role="alert">Profile unavailable</p> : (
                  <>
                    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                      <div><dt className="text-xs uppercase tracking-[0.12em] text-[#625C50]">Driver</dt><dd className="break-words font-semibold">{driver.fullName || driver.email}</dd></div>
                      <div><dt className="text-xs uppercase tracking-[0.12em] text-[#625C50]">Email</dt><dd className="break-all"><a className={linkClass} href={`mailto:${driver.email}`}>{driver.email}</a></dd></div>
                      <div><dt className="text-xs uppercase tracking-[0.12em] text-[#625C50]">Phone</dt><dd>{driver.phone ? <a className={linkClass} href={`tel:${driver.phone}`}>{driver.phone}</a> : "no phone"}</dd></div>
                      <div><dt className="text-xs uppercase tracking-[0.12em] text-[#625C50]">Date of birth</dt><dd>{driver.dateOfBirth || "—"}</dd></div>
                      <div><dt className="text-xs uppercase tracking-[0.12em] text-[#625C50]">Verification status</dt><dd className="mt-1"><StatusBadge status={driver.driverStatus} /></dd></div>
                      <div>
                        <dt className="text-xs uppercase tracking-[0.12em] text-[#625C50]">License</dt>
                        <dd className="flex flex-wrap gap-x-4">
                          {driver.hasLicenseFront && <a className={`inline-flex min-h-11 items-center ${linkClass}`} href={licenseUrl(driver.id, "front")} target="_blank" rel="noreferrer" data-testid={`owr-license-front-${request.id}`}>License front</a>}
                          {driver.hasLicenseBack && <a className={`inline-flex min-h-11 items-center ${linkClass}`} href={licenseUrl(driver.id, "back")} target="_blank" rel="noreferrer" data-testid={`owr-license-back-${request.id}`}>License back</a>}
                          {!driver.hasLicenseFront && !driver.hasLicenseBack && "No license"}
                        </dd>
                      </div>
                    </dl>
                    {request.driverNote && <p className="mt-3 whitespace-pre-wrap break-words border-t border-[#E8DDC8] pt-3"><b>Note from the driver:</b> {request.driverNote}</p>}
                  </>
                )}
              </section>
            )}
            {photosFor === request.id && <TripPhotos requestId={request.id} />}
          </div>
        );
      })}
    </div>
  );
}
