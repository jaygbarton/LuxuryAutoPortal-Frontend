/** How One-Way Rentals works, for drivers and for owners. */
import { OneWayPage, PageHeader, Prose } from "@/components/one-way-rentals/layout";
import { BRAND, usePaymentsConnected } from "@/lib/oneWayRentals/api";

export default function HowItWorks() {
  const { data: paymentsConnected } = usePaymentsConnected();
  return (
    <OneWayPage testId="page-owr-how-it-works" title={`How it works | ${BRAND.name}`} description="Browse, request and drive one-way relocation deals.">
      <PageHeader eyebrow={BRAND.name} title="How it works" />
      <Prose>
        <h2>1. Browse</h2>
        <p>Find a one-way deal between the cities you want.</p>
        <h2>2. Request</h2>
        <p>Pick dates within the window, add extra days and agree to the booking rules. You'll pay securely after you request — your request goes to the owner once paid. The total includes the listed daily fee, any extra days and the holding deposit.</p>
        {/* Only while drivers can't be sent to pay yet. */}
        {paymentsConnected === false && <p data-testid="owr-payments-notice">Payments are not yet connected. For now, saved requests remain awaiting payment and aren't sent to the owner.</p>}
        <h2>3. Drive</h2>
        <p>Once approved, follow the confirmed pickup instructions, photograph the vehicle, drive within the miles allowed and upload your drop-off photos. Deposit returns follow our booking terms.</p>
        <h2>For owners</h2>
        <p>Apply as a supplier, post trips, approve paid driver requests, and mark pickup and drop-off complete.</p>
      </Prose>
    </OneWayPage>
  );
}
