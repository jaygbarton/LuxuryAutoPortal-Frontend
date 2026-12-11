/*
 * What a visitor can pick as the subject of a Contact Us message.
 *
 * The list follows the site menu: a service is offered as a subject only where
 * its page is offered (Cybercab and Cars for Sale are Salt Lake City pages; the
 * Co-Host Program, Cybercab and One-Way Rentals appear once switched on). The
 * value is what staff read in the subject line of the message they receive.
 */

export interface ContactSubject { value: string; label: string }

export interface ContactSubjectRules {
  /** The city site the visitor is on ("slc", "wilmington" …), or null on the city chooser. */
  locationId: string | null;
  /** Whether that city has a Cars for Sale page. */
  carsForSale: boolean;
  coHostLive: boolean;
  cybercabLive: boolean;
  oneWayRentalsLive: boolean;
}

export const SUBJECT_PLACEHOLDER = "select";
/** "Something else": the visitor types their own subject. */
export const SUBJECT_OTHER = "custom";

export function contactSubjects(rules: ContactSubjectRules): ContactSubject[] {
  const offered: (ContactSubject | false)[] = [
    { value: SUBJECT_PLACEHOLDER, label: "Select" },
    { value: "rent a car", label: "Rent A Car" },
    { value: "listing your car", label: "Listing Your Car" },
    rules.coHostLive && { value: "co-host program", label: "Co-Host Program" },
    rules.cybercabLive && rules.locationId === "slc" && { value: "cybercab", label: "Cybercab" },
    rules.carsForSale && { value: "cars for sale", label: "Cars for Sale" },
    rules.oneWayRentalsLive && { value: "one-way rentals", label: "One-Way Rentals" },
    { value: "chauffeur service", label: "Chauffeur Service" },
    { value: "detail shop", label: "Detail Shop" },
    { value: "ev charging", label: "EV Charging" },
    { value: "careers", label: "Careers" },
    { value: SUBJECT_OTHER, label: "Something Else" },
  ];
  return offered.filter(Boolean) as ContactSubject[];
}

const key = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "");

/**
 * The subject a link asked for, e.g. /contact?subject=cybercab or ?subject=cars-for-sale, so a
 * page can send visitors to the form with the right subject already chosen. Anything that is
 * not on the list is ignored and the visitor picks for themselves.
 */
export function subjectFromLink(search: string, subjects: ContactSubject[]): string {
  const asked = key(new URLSearchParams(search).get("subject") ?? "");
  if (!asked) return SUBJECT_PLACEHOLDER;
  const match = subjects.find(s => s.value !== SUBJECT_PLACEHOLDER && s.value !== SUBJECT_OTHER && (key(s.value) === asked || key(s.label) === asked));
  return match?.value ?? SUBJECT_PLACEHOLDER;
}
