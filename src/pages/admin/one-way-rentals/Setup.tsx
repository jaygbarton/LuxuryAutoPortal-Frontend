import { CheckCircle2, CircleAlert } from "lucide-react";
import { buildApiUrl } from "@/lib/queryClient";
import { OWR } from "@/lib/oneWayRentals/api";
import { Failed, Loading, PageHead } from "../direct-bookings/model";
import { LINK, useOverview } from "./model";

function Step({ ok, title, children }: { ok: boolean; title: string; children: React.ReactNode }) {
  const Icon = ok ? CheckCircle2 : CircleAlert;
  return (
    <li className="flex gap-3 rounded-lg border bg-card p-4" data-ok={ok}>
      <Icon aria-hidden="true" className={`mt-0.5 h-5 w-5 shrink-0 ${ok ? "text-emerald-500" : "text-amber-500"}`} />
      <div className="min-w-0 space-y-1 text-sm"><p className="font-medium">{title}</p><div className="space-y-1 text-muted-foreground">{children}</div></div>
    </li>
  );
}

/** Settings > Setup: whether the public pages are on and whether drivers can pay yet, and what is still to do. */
export function SetupView() {
  const overview = useOverview();
  const setup = overview.data?.setup;
  const webhook = new URL(buildApiUrl("/api/one-way-rentals/ghl/workflow"), window.location.origin).href;
  return (
    <div className="space-y-4" data-owr-setup>
      <PageHead title="Setup">What One-Way Rentals runs on. These switches are set by the developer and in the server's settings, not on this screen.</PageHead>
      {overview.isLoading ? <Loading what="setup" /> : overview.isError || !setup ? <Failed error={overview.error} retry={() => void overview.refetch()} /> : (
        <ul className="space-y-2">
          <Step ok={setup.sectionPublic} title={setup.sectionPublic ? "The public pages are switched on" : "The public pages are switched off"}>
            <p>{setup.sectionPublic ? "Visitors can see One-Way Rentals and its link in the website's menu." : "Visitors cannot see One-Way Rentals yet. You can still post listings here so they are ready."}</p>
            <p>The switch is "One-Way Rentals (whole section)" under <a className={LINK} href="/admin/developer">Developer &gt; Public Pages</a>.
              {" "}<a className={LINK} href={setup.sectionPublic ? OWR.home : `${OWR.home}?devPreview=1`} target="_blank" rel="noreferrer">{setup.sectionPublic ? "Open the public pages" : "Preview the public pages (super admins)"}</a></p>
          </Step>
          <Step ok={setup.paymentsConnected} title={setup.paymentsConnected ? "Drivers are sent a GoHighLevel invoice" : "Drivers cannot pay yet"}>
            {setup.paymentsConnected
              ? <p>When a driver requests a trip, an invoice is created in GoHighLevel and the driver is sent to it.</p>
              : <p>Requests are saved as awaiting payment. Creating invoices needs these four settings on the server: GHL_PRIVATE_INTEGRATION_TOKEN, GHL_LOCATION_ID, GHL_WEBHOOK_SECRET and GHL_USER_ID.</p>}
          </Step>
          <Step ok={setup.paymentCheckReady} title={setup.paymentCheckReady ? "Payments are confirmed by GoHighLevel" : "Payment confirmation is not set up"}>
            <p>A request is marked paid only when GoHighLevel's "Invoice Paid" workflow calls the address below and the invoice checks out. Nobody can mark a request paid by hand.</p>
            <p className="break-all font-mono text-xs text-foreground" data-owr-webhook>{webhook}</p>
            <p>The workflow must send the header X-GLA-Webhook-Secret with the same value as GHL_WEBHOOK_SECRET.</p>
          </Step>
        </ul>
      )}
    </div>
  );
}
