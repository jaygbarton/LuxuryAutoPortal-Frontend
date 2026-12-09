/** The booking terms. The text lives in one place: lib/oneWayRentals/policies.ts. */
import { OneWayPage, PageHeader, Prose } from "@/components/one-way-rentals/layout";
import { BRAND } from "@/lib/oneWayRentals/api";
import { POLICY_SECTIONS } from "@/lib/oneWayRentals/policies";

export default function Terms() {
  return (
    <OneWayPage testId="page-owr-terms" title={`Terms of service | ${BRAND.name}`} description="Rules for drivers and suppliers.">
      <PageHeader eyebrow={BRAND.name} title="Terms of service" />
      <Prose>
        {POLICY_SECTIONS.map(section => (
          <section key={section.title}>
            <h2>{section.title}</h2>
            <p className="mt-3">{section.text}</p>
          </section>
        ))}
      </Prose>
    </OneWayPage>
  );
}
