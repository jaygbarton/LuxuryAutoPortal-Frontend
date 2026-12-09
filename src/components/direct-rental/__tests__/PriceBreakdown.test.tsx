import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PriceBreakdown } from "../PriceBreakdown";
import type { Quote } from "@/lib/directRental";

const RULE = "Weekly discount (20% off) applies because your trip is 7 days or longer. If the trip is shortened below 7 days, this discount is removed and the trip is re-priced.";
const base: Quote = { days: 7, rentalCents: 70000, discountCents: 14000, feeCents: 17584, tripTotalCents: 73584, depositCents: 100000, dueNowCents: 173584, includedMiles: 1400, dayRates: [],
  lines: [{ code: "rental", label: "7 days", amountCents: 70000 }, { code: "discount", label: "Weekly discount", amountCents: -14000, detail: "20% off" }, { code: "utah_state_fee", label: "Utah state fee", amountCents: 4340 }] };
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the price summary on the booking page and at checkout", () => {
  it("puts the discount rule straight under the discount line", () => {
    const html = renderToStaticMarkup(<PriceBreakdown quote={{ ...base, discount: { label: "Weekly discount", percent: 20, minDays: 7, rule: RULE } }} />);
    expect(text(html)).toContain(`Weekly discount 20% off −$140.00 ${RULE} Utah state fee`);
    expect(html.match(/data-discount-rule/g)).toHaveLength(1);
  });

  it("shows the hint only where the renter can still change the dates", () => {
    const six: Quote = { ...base, days: 6, lines: [{ code: "rental", label: "6 days", amountCents: 60000 }],
      discountHint: { label: "Weekly discount", percent: 20, minDays: 7, addDays: 1, text: "Add 1 more day to get 20% off." } };
    expect(text(renderToStaticMarkup(<PriceBreakdown quote={six} showHint />))).toContain("Add 1 more day to get 20% off. Trip total");
    expect(renderToStaticMarkup(<PriceBreakdown quote={six} />)).not.toContain("Add 1 more day");
  });

  it("says what a price discount on the car saved, under the rental line", () => {
    const quote: Quote = { ...base, lines: [{ code: "rental", label: "7 days", amountCents: 70000, detail: "$100.00 a day, after 20% off the usual price" }, base.lines[2]],
      priceDiscount: { percent: 20, fullRentalCents: 87500, savedCents: 17500 } };
    const html = renderToStaticMarkup(<PriceBreakdown quote={quote} />);
    expect(text(html)).toContain("7 days $100.00 a day, after 20% off the usual price $700.00 20% off: usually $875.00, you save $175.00. Utah state fee");
    expect(html.match(/data-price-discount/g)).toHaveLength(1);
    expect(renderToStaticMarkup(<PriceBreakdown quote={{ ...base, priceDiscount: null }} />)).not.toContain("data-price-discount");
  });

  it("is unchanged for a quote saved before the rule was stored with it", () => {
    const html = renderToStaticMarkup(<PriceBreakdown quote={base} showHint />);
    expect(html).not.toContain("data-discount-rule");
    expect(html).not.toContain("data-discount-hint");
    expect(text(html)).toContain("Trip total $735.84");
  });
});
