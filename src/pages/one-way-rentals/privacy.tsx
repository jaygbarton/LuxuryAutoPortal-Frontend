/** How One-Way Rentals handles a person's information. */
import { OneWayPage, PageHeader, Prose } from "@/components/one-way-rentals/layout";
import { BRAND } from "@/lib/oneWayRentals/api";

export default function Privacy() {
  return (
    <OneWayPage testId="page-owr-privacy" title={`Privacy policy | ${BRAND.name}`} description="How we handle your data and license files.">
      <PageHeader eyebrow={BRAND.name} title="Privacy policy" />
      <Prose>
        <h2>Your account and trip information</h2>
        <p>We use your profile, contact details, booking information and driver's license to manage relocation requests and check driver eligibility. License images and pickup/drop-off photos are stored privately and are visible only to you, our staff and the owner of your trip. Vehicles have GPS tracking to help manage relocations and vehicle safety. We never sell your data.</p>
        <h2>Payments through GoHighLevel</h2>
        <p>Payments are processed through our GoHighLevel payment system. Card details are handled securely by the payment processor, not stored by Golden Luxury Auto. We retain payment references, amounts and payment or refund status to manage your booking, deposits and refunds.</p>
        <h2>Contact us</h2>
        <p>For questions about your information, contact us at <a href={`mailto:${BRAND.email}`}>{BRAND.email}</a>.</p>
      </Prose>
    </OneWayPage>
  );
}
