import { POLICY_SECTIONS, TRIP_CARE } from "./policies";

const questions = [
  "How does a relocation trip work?",
  "How is the price calculated, and can I add days?",
  "How does the holding deposit work?",
  "What happens if I need to cancel?",
  "Who pays for fuel and other expenses?",
  "What insurance do I need?",
  "What if the owner's details differ from the listing?",
  "Who can drive, and what are the trip limits?",
];

export const FAQS = [...POLICY_SECTIONS.map((section, index) => ({
  q: questions[index] ?? section.title,
  a: section.text,
})), ...TRIP_CARE.slice(1).map(section => ({ q: section.title, a: section.text }))];
