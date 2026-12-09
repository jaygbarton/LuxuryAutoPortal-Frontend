import { money, type Quote } from "@/lib/directRental";

/**
 * Every line of a trip's price, the trip total, the deposit and what is due at booking. Under a length
 * discount it says why the discount applies and what happens if the trip gets shorter. Under the rental
 * line it says what a price discount saved. `showHint` adds
 * "Add 1 more day to get 20% off." while the renter can still change the dates.
 */
export function PriceBreakdown({ quote, paidCents, showHint }: { quote: Quote; paidCents?: number; showHint?: boolean }) {
  const hint = showHint ? quote.discountHint?.text : null;
  return (
    <dl className="space-y-2 text-sm" data-price-breakdown>
      {quote.lines.map(line => (
        <div key={line.code}>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-[#4A4438]">{line.label}{line.detail && <span className="ml-1.5 text-xs text-[#8A8275]">{line.detail}</span>}</dt>
            <dd className={`tabular-nums ${line.amountCents < 0 ? "text-[#2F6B3A]" : ""}`}>{line.amountCents < 0 ? `−${money(-line.amountCents)}` : money(line.amountCents)}</dd>
          </div>
          {line.code === "rental" && quote.priceDiscount && <p data-price-discount className="mt-1 text-xs font-medium leading-5 text-[#2F6B3A]">{quote.priceDiscount.percent}% off: usually {money(quote.priceDiscount.fullRentalCents)}, you save {money(quote.priceDiscount.savedCents)}.</p>}
          {line.code === "discount" && quote.discount?.rule && <p data-discount-rule className="mt-1 text-xs leading-5 text-[#686868]">{quote.discount.rule}</p>}
        </div>
      ))}
      {hint && <p data-discount-hint className="rounded-md bg-[#EEF5EC] px-3 py-2 text-xs font-medium text-[#2F6B3A]">{hint}</p>}
      <div className="flex items-baseline justify-between gap-4 border-t border-[#E8E1D5] pt-3 text-base font-semibold"><dt>Trip total</dt><dd className="tabular-nums">{money(quote.tripTotalCents)}</dd></div>
      <div className="flex items-baseline justify-between gap-4"><dt className="text-[#4A4438]">Security deposit <span className="text-xs text-[#8A8275]">returned 10 to 21 days after return</span></dt><dd className="tabular-nums">{money(quote.depositCents)}</dd></div>
      <div className="flex items-baseline justify-between gap-4 rounded-lg bg-[#F7F2E6] px-3 py-2.5 font-semibold">
        <dt>{paidCents ? "Paid" : "Due at booking"}</dt><dd className="tabular-nums">{money(paidCents || quote.dueNowCents)}</dd>
      </div>
    </dl>
  );
}
