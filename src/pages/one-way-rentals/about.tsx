/** Who runs One-Way Rentals. */
import { OneWayPage, PageHeader, Prose } from "@/components/one-way-rentals/layout";
import { BRAND } from "@/lib/oneWayRentals/api";

export default function About() {
  return (
    <OneWayPage testId="page-owr-about" title={`About us | ${BRAND.name}`} description={`${BRAND.name} has hosted premium vehicles in Utah for ${BRAND.years} years.`}>
      <PageHeader eyebrow={BRAND.name} title="About us" />
      <Prose>
        <p>Golden Luxury Auto is a Utah-based Turo host with {BRAND.years} years on the road. We built this relocation marketplace to move vehicles one-way between cities — owners skip the transport truck, drivers get a road trip for $1/day.</p>
      </Prose>
    </OneWayPage>
  );
}
