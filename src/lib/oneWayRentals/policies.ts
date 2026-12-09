export const RELOCATION_POLICY = {
  depositRefundDays: 14,
  minimumDriverAge: 21,
  minimumRvAge: 25,
} as const;

export function minimumDriverAge(vehicleType: string, listingMinimum: number) {
  return Math.max(listingMinimum, vehicleType === "rv" ? RELOCATION_POLICY.minimumRvAge : RELOCATION_POLICY.minimumDriverAge);
}

export const POLICY_SECTIONS = [
  {
    title: "A one-way trip, not a regular rental",
    text: "Golden Luxury Auto connects drivers with vehicle owners who need cars, SUVs, trucks, vans and RVs moved from one city to another at a very low cost. The owner may be Golden Luxury Auto, a rental company, a Turo host or another supplier. When you book, you accept both our terms and the listing owner's relocation terms. These relocation terms apply to your booking, not the owner's normal rental terms.",
  },
  {
    title: "Your trip price and extra days",
    text: "Your relocation fee is the listed daily price—usually $1 per day—multiplied by the included days. If extra days are offered, you pay for them at booking at the listing's extra-day rate. This special rate is only available when the days are added before your trip starts. Changes after pickup may be charged at the owner's regular rental rate.",
  },
  {
    title: "Your holding deposit",
    text: `The holding deposit shown on the listing is charged when you book, alongside your relocation fee and any extra days. We refund it within ${RELOCATION_POLICY.depositRefundDays} days after your trip is completed, once the owner confirms an on-time, clean and undamaged drop-off. Damage, tolls, tickets, cleaning, extra miles, late return or a fuel shortfall may be deducted before the refund. Some owners also collect their own security bond at pickup; please ask that owner about their bond. Debit card users may be asked for an additional deposit. Cancellation rules below can make the holding deposit non-refundable.`,
  },
  {
    title: "If plans change",
    text: "If you cancel before the owner confirms your booking, we refund everything you paid. Once the owner confirms, your relocation fee, holding deposit and extra-day payments are non-refundable. If you might need to cancel, please don't book. If the owner cancels, we refund everything you paid to Golden Luxury Auto, but we don't cover flights, hotels, meals or other travel costs. We recommend travel insurance. Any listing marked special or promo is non-refundable.",
  },
  {
    title: "Fuel, expenses and receipts",
    text: "Use premium fuel only and return the vehicle with the same fuel level you received. Keep fuel receipts. If your listing includes a fuel or expense allowance, the owner reimburses you after drop-off against valid receipts, up to the amount shown. Anything above that allowance, along with tolls, is your responsibility.",
  },
  {
    title: "Coverage before you collect the keys",
    text: "Vehicle coverage is arranged for each trip. Before pickup, you must have rental car coverage through Bonzah (bonzah.com), or provide other proof of coverage that the owner accepts. You are responsible for any deductible or excess, damage caused by misuse, and traffic or parking tickets. Don't assume a relocation automatically includes the owner's commercial or host insurance.",
  },
  {
    title: "Check the final details before pickup",
    text: "The owner provides the final trip details. If anything they tell you differs from the listing, raise it before pickup so it can be resolved before you start driving. Golden Luxury Auto's liability is limited to refunding the booking fee, holding deposit and extra-day payments you paid to us.",
  },
  {
    title: "Who can drive and when to return",
    text: `Drivers must be at least ${RELOCATION_POLICY.minimumDriverAge}, or ${RELOCATION_POLICY.minimumRvAge} for RVs and wherever the listing requires it. Any higher age requirement on the listing also applies. You need a valid full driver's license, a clean driving record and a booking name that matches your license. Complete the trip within the allowed days and miles.`,
  },
];

export const TRIP_CARE = [
  { title: "Premium fuel and receipts", text: POLICY_SECTIONS[4]?.text ?? "Use premium fuel only, return at the starting fuel level, and keep receipts." },
  { title: "No smoking or vaping", text: "Please keep the vehicle smoke- and vape-free. Smoking or vaping leads to a cleaning fee." },
  { title: "Your route", text: "Vehicles have GPS tracking. Follow a reasonable route and stay within your listing's allowed miles." },
  { title: "Pickup and drop-off photos", text: "Photograph every side of the vehicle, the odometer, fuel gauge and parking spot at both pickup and drop-off. Upload them in My trips; only you, the trip owner and our staff can view them." },
  { title: "Where to collect and return", text: "Use the pickup and return locations in your listing. Our own Salt Lake City cars use the Golden Luxury Auto lot inside Diamond Parking, 50 South Redwood Road, Salt Lake City, UT 84116, or SLC airport's short-term garage on Level 2, near Airport Valet, Column G-4. Exact instructions arrive after confirmation. Wilmington, NC cars have their own instructions. Large vans, including Sprinters, cannot use the airport short-term garage." },
  { title: "If something feels unsafe", text: "If a warning light comes on or anything feels unsafe, pull over safely and contact us. Please don't arrange repairs without our approval." },
  { title: "Help on the road", text: "Call 1-800-346-1394 or use our contact page if you need help during your trip." },
];

export function cancellationRefundEligible(status: string, promo = false) {
  return status === "pending" && !promo;
}
export function cancellationRule(status: string, promo = false) {
  if (promo) return "This special/promo trip is non-refundable.";
  return cancellationRefundEligible(status, promo) ? "Before the owner confirms, everything paid is refundable." : "The owner has confirmed: the relocation fee, holding deposit and extra days are non-refundable.";
}
