import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CarFront, Check, ChevronLeft, ChevronRight, Fuel, Gauge, Loader2, Mail, Palette, Phone, Users } from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildApiUrl, getProxiedImageUrl } from "@/lib/queryClient";
import { SITE_CONTACT } from "@/lib/site-config";
import { rentalApi } from "@/lib/directRental";
import { saleCarTitle, saleInquiryMessage, saleMiles, salePrice, type SaleCar } from "@/lib/carsForSale";

/*
 * Used cars Golden Luxury Auto has for sale, listed under Pages. The cars come
 * from the staff screen (Cars for Sale in the admin sidebar): only those marked
 * "For sale" or "Sale pending" appear here. Nothing is sold or reserved online;
 * "Ask about this car" sends a message to the GLA inbox. The page states only
 * what staff entered for each car and makes no claims about condition, history,
 * warranty or financing.
 */

const PAGE_TITLE = "Cars for Sale | Golden Luxury Auto";
const PAGE_DESCRIPTION = "Used cars for sale from Golden Luxury Auto in Salt Lake City. See photos, miles and prices, and ask us about any car.";

function usePageMeta(title: string, description: string) {
  useEffect(() => {
    const previousTitle = document.title;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const previousDescription = meta?.content;
    document.title = title;
    if (meta) meta.content = description;
    return () => { document.title = previousTitle; if (meta && previousDescription !== undefined) meta.content = previousDescription; };
  }, [title, description]);
}

/** The car being looked at, kept in the address bar (?car=12) so a link to one car can be shared. */
function useOpenCar() {
  const [id, setId] = useState<number | null>(() => Number(new URLSearchParams(window.location.search).get("car")) || null);
  const open = (next: number | null) => {
    setId(next);
    window.history.replaceState(null, "", `${window.location.pathname}${next ? `?car=${next}` : ""}`);
  };
  return [id, open] as const;
}

/**
 * A car's photos. A car with no photo (or one that fails to load) shows a plain "photos coming
 * soon" panel: a stock picture of some other car would misrepresent what is for sale.
 */
function Photos({ car, size, className, onOpen }: { car: SaleCar; size: number; className: string; onOpen?: () => void }) {
  const [shot, setShot] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const count = Math.max(1, car.photos.length);
  const name = saleCarTitle(car);
  const url = car.photos[shot];
  const image = url && !failed.includes(url)
    ? <img key={url} src={getProxiedImageUrl(url, size)} alt={count > 1 ? `${name}, photo ${shot + 1} of ${count}` : name} loading="lazy" onError={() => setFailed(f => [...f, url])} className="h-full w-full object-cover" />
    : <span data-sale-no-photo className="flex h-full w-full flex-col items-center justify-center gap-2 text-sm text-[#8A8275]"><CarFront aria-hidden="true" className="h-10 w-10 text-[#B7A98C]" />Photos coming soon</span>;
  const arrow = "absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#211B11] shadow hover:bg-white";
  return (
    <div className={`relative overflow-hidden bg-[#E8E2D7] ${className}`}>
      {onOpen ? <button type="button" onClick={onOpen} className="block h-full w-full text-left" aria-label={`View ${name}`}>{image}</button> : image}
      {car.status === "sale_pending" && <span className="pointer-events-none absolute left-4 top-4 rounded-full bg-[#211B11]/85 px-3 py-1.5 text-xs font-semibold text-[#E0C791]">Sale pending</span>}
      {count > 1 && <>
        <button type="button" aria-label={`Previous photo of ${name}`} onClick={() => setShot(i => (i - 1 + count) % count)} className={`${arrow} left-2`}><ChevronLeft className="h-5 w-5" /></button>
        <button type="button" aria-label={`Next photo of ${name}`} onClick={() => setShot(i => (i + 1) % count)} className={`${arrow} right-2`}><ChevronRight className="h-5 w-5" /></button>
        <span className="pointer-events-none absolute bottom-3 right-3 rounded-md bg-black/60 px-2.5 py-1 text-xs font-medium text-white">{shot + 1} / {count}</span>
      </>}
    </div>
  );
}

function specs(car: SaleCar) {
  return [
    car.mileage != null ? { icon: Gauge, text: saleMiles(car.mileage) } : null,
    car.fuelType ? { icon: Fuel, text: car.fuelType } : null,
    car.seats ? { icon: Users, text: `${car.seats} seats` } : null,
    car.color ? { icon: Palette, text: car.color } : null,
  ].filter(Boolean) as { icon: typeof Gauge; text: string }[];
}

const GOLD_BUTTON = "flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#D3BC8D] px-5 py-3 text-sm font-semibold text-[#211B11] hover:bg-[#E3CCA0]";
const OUTLINE_BUTTON = "flex min-h-12 items-center justify-center gap-2 rounded-lg border border-[#CFC3AA] bg-white px-5 py-3 text-sm font-semibold text-[#211B11] hover:border-[#96712D]";

function CarCard({ car, onOpen, onAsk }: { car: SaleCar; onOpen: () => void; onAsk: () => void }) {
  return (
    <article data-sale-card className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#E3DACA] bg-white shadow-[0_8px_28px_rgba(36,37,30,0.04)]">
      <Photos car={car} size={720} className="aspect-[4/3]" onOpen={onOpen} />
      <div className="flex flex-1 flex-col p-6">
        <h3 className="font-serif text-3xl leading-tight">{saleCarTitle(car)}</h3>
        {car.trim && <p className="mt-1 text-sm text-[#686868]">{car.trim}</p>}
        <p className="mt-4 text-2xl font-semibold text-[#211B11]" data-sale-price>{salePrice(car.priceCents)}</p>
        <ul className="mb-6 mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-[#E8E1D5] pt-4 text-sm text-[#4A4438]">
          {specs(car).map(({ icon: Icon, text }) => <li key={text} className="flex items-center gap-2"><Icon aria-hidden="true" className="h-4 w-4 text-[#87632C]" />{text}</li>)}
        </ul>
        <div className="mt-auto grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={onOpen} className={OUTLINE_BUTTON}>View details</button>
          <button type="button" onClick={onAsk} className={GOLD_BUTTON}>Ask about it<ArrowRight aria-hidden="true" className="h-4 w-4" /></button>
        </div>
      </div>
    </article>
  );
}

function CarDialog({ car, onClose, onAsk }: { car: SaleCar; onClose: () => void; onAsk: () => void }) {
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto bg-white text-[#262626]" data-sale-dialog>
        <DialogHeader>
          <DialogTitle className="font-serif text-3xl font-normal leading-tight">{saleCarTitle(car)}</DialogTitle>
          <DialogDescription className="text-sm text-[#686868]">{[car.trim, car.status === "sale_pending" ? "Sale pending" : "For sale"].filter(Boolean).join(" · ")}</DialogDescription>
        </DialogHeader>
        <Photos car={car} size={1280} className="aspect-[16/10] rounded-xl" />
        <p className="text-3xl font-semibold text-[#211B11]">{salePrice(car.priceCents)}</p>
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-[#4A4438]">
          {specs(car).map(({ icon: Icon, text }) => <li key={text} className="flex items-center gap-2"><Icon aria-hidden="true" className="h-4 w-4 text-[#87632C]" />{text}</li>)}
        </ul>
        {car.description && <p className="whitespace-pre-line text-sm leading-7 text-[#4A4438]">{car.description}</p>}
        {car.vin && <p className="text-sm text-[#4A4438]"><span className="font-semibold">VIN:</span> <span className="font-mono tracking-wide">{car.vin}</span></p>}
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={onAsk} className={GOLD_BUTTON}>Ask about this car<ArrowRight aria-hidden="true" className="h-4 w-4" /></button>
          <a href={SITE_CONTACT.phoneHref} className={OUTLINE_BUTTON}><Phone aria-hidden="true" className="h-4 w-4" />Call {SITE_CONTACT.phone}</a>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AskForm({ cars, carId, onCar }: { cars: SaleCar[]; carId: number | null; onCar: (id: number | null) => void }) {
  const [form, setForm] = useState({ name: "", email: "", phone: "", message: "" });
  const [status, setStatus] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");
  const car = cars.find(c => c.id === carId) ?? null;
  const set = (key: keyof typeof form, value: string) => setForm(f => ({ ...f, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setStatus("sending");
    try {
      const response = await fetch(buildApiUrl("/api/contact"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(), email: form.email.trim(), ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
          subject: car ? `Car for sale inquiry: ${saleCarTitle(car)}` : "Cars for sale inquiry", message: saleInquiryMessage(car, form.message),
        }),
      });
      if (!response.ok) throw new Error(`Your message could not be sent. Please try again, or call ${SITE_CONTACT.phone}.`);
      setStatus("done");
    } catch (e) {
      setError(e instanceof Error && !/fetch/i.test(e.message) ? e.message : `Your message could not be sent. Please try again, or call ${SITE_CONTACT.phone}.`);
      setStatus("idle");
    }
  }

  if (status === "done") {
    return (
      <div role="status" className="rounded-2xl border border-[#D3BC8D]/50 bg-white/[0.06] p-6">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-[#D3BC8D] text-[#15110A]"><Check className="h-5 w-5" /></div>
        <h3 className="text-xl font-semibold text-white">Thank you, {form.name.trim().split(/\s+/)[0]}</h3>
        <p className="mt-2 text-sm leading-6 text-white/75">We've received your message{car ? ` about the ${saleCarTitle(car)}` : ""} and will reply to {form.email}.</p>
      </div>
    );
  }

  const field = "h-11 bg-white text-[#171717]";
  return (
    <form onSubmit={submit} className="grid gap-4 rounded-2xl border border-white/15 bg-white/[0.06] p-5 sm:grid-cols-2 sm:p-6" data-testid="form-cars-for-sale">
      {cars.length > 0 && (
        <label className="text-sm text-white/80 sm:col-span-2">Which car?
          <select value={carId ?? ""} onChange={e => onCar(Number(e.target.value) || null)} className={`mt-1 w-full rounded-md border px-3 ${field}`}>
            <option value="">Not sure yet / a general question</option>
            {cars.map(c => <option key={c.id} value={c.id}>{saleCarTitle(c)}{c.trim ? ` ${c.trim}` : ""} · {salePrice(c.priceCents)}</option>)}
          </select>
        </label>
      )}
      <label className="text-sm text-white/80 sm:col-span-2">Full name
        <Input required minLength={2} maxLength={100} autoComplete="name" value={form.name} onChange={e => set("name", e.target.value)} className={`mt-1 ${field}`} />
      </label>
      <label className="text-sm text-white/80">Email
        <Input required type="email" maxLength={255} autoComplete="email" value={form.email} onChange={e => set("email", e.target.value)} className={`mt-1 ${field}`} />
      </label>
      <label className="text-sm text-white/80">Phone (optional)
        <Input type="tel" maxLength={20} autoComplete="tel" value={form.phone} onChange={e => set("phone", e.target.value)} className={`mt-1 ${field}`} />
      </label>
      <label className="text-sm text-white/80 sm:col-span-2">{cars.length > 0 ? "Questions (optional)" : "What are you looking for? (optional)"}
        <Textarea maxLength={1500} value={form.message} onChange={e => set("message", e.target.value)} className="mt-1 min-h-24 bg-white text-[#171717]" />
      </label>
      {error && <p role="alert" className="text-sm text-red-300 sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2">
        <button type="submit" disabled={status === "sending"} className={`${GOLD_BUTTON} w-full disabled:opacity-70 sm:w-auto`} data-testid="button-cars-for-sale-submit">
          {status === "sending" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Send my question <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </button>
        <p className="mt-3 text-xs leading-5 text-white/55">Sending a question doesn't reserve the car or commit you to anything.</p>
      </div>
    </form>
  );
}

export default function CarsForSalePage() {
  usePageMeta(PAGE_TITLE, PAGE_DESCRIPTION);
  const [openId, setOpenId] = useOpenCar();
  const [askId, setAskId] = useState<number | null>(null);
  const listings = useQuery({ queryKey: ["/api/cars-for-sale"], staleTime: 60_000, retry: 1, queryFn: () => rentalApi<{ listings: SaleCar[] }>("/api/cars-for-sale") });
  const cars = useMemo(() => listings.data?.listings ?? [], [listings.data]);
  const openCar = cars.find(car => car.id === openId) ?? null;
  const ask = (id: number | null) => {
    setAskId(id);
    setOpenId(null);
    requestAnimationFrame(() => document.getElementById("ask")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div className="min-h-screen bg-[#FAF8F2] text-[#262626]">
      <Navbar />
      <main className="public-page pt-[68px]">
        <section className="relative overflow-hidden bg-[#171717] text-white">
          <div className="absolute inset-0">
            <img src="/list-your-car-key-handoff-enhanced.webp" alt="" aria-hidden="true" fetchPriority="high" className="h-full w-full object-cover object-center" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/85 via-black/60 to-black/25" />
          </div>
          <div className="relative mx-auto flex min-h-[340px] max-w-[1440px] items-center px-5 py-14 sm:px-8">
            <div className="max-w-xl">
              <p className="mb-5 text-xs font-semibold uppercase tracking-[0.24em] text-[#D3BC8D]">Cars for sale · Salt Lake City</p>
              <h1 className="font-serif text-4xl font-light leading-[1.08] sm:text-5xl">Used cars for sale<br /><span className="italic text-[#DFC899]">from Golden Luxury Auto.</span></h1>
              <p className="mt-5 text-base leading-8 text-white/75">See what we have for sale right now, with photos, miles and prices. Ask us about any car and we'll get back to you.</p>
            </div>
          </div>
        </section>

        <section aria-labelledby="sale-heading" className="mx-auto max-w-[1920px] px-5 py-12 sm:px-8 lg:py-16">
          <div className="mb-8 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div><p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-[#87632C]">Available now</p><h2 id="sale-heading" className="font-serif text-4xl sm:text-5xl">Cars for sale.</h2></div>
            <p className="max-w-sm text-sm leading-7 text-[#686868]" role="status">
              {listings.isLoading ? "Loading cars…" : listings.isError ? "" : cars.length === 0 ? "" : `${cars.length} ${cars.length === 1 ? "car" : "cars"} listed. Questions? Call ${SITE_CONTACT.phone}.`}
            </p>
          </div>

          {listings.isLoading ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-label="Loading cars">{[1, 2, 3].map(n => <div key={n} className="overflow-hidden rounded-2xl border border-[#E3DACA] bg-white"><div className="aspect-[4/3] animate-pulse bg-[#E8E2D7]" /><div className="h-40" /></div>)}</div>
          ) : listings.isError ? (
            <div role="alert" className="rounded-2xl border border-[#DCD5C7] bg-white p-10 text-center">
              <p>The cars for sale could not be loaded right now.</p>
              <button type="button" className={`${OUTLINE_BUTTON} mx-auto mt-5`} onClick={() => void listings.refetch()}>Try again</button>
            </div>
          ) : cars.length === 0 ? (
            <div className="rounded-2xl border border-[#DCD5C7] bg-white px-6 py-16 text-center" data-sale-empty>
              <p className="font-serif text-2xl">No cars are listed for sale right now.</p>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-[#686868]">Cars are added here as they become available. Tell us what you're looking for and we'll let you know what we have, or call {SITE_CONTACT.phone}.</p>
              <button type="button" className={`${GOLD_BUTTON} mx-auto mt-6`} onClick={() => ask(null)}>Tell us what you're looking for<ArrowRight aria-hidden="true" className="h-4 w-4" /></button>
            </div>
          ) : (
            <div className="grid items-stretch gap-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 lg:gap-8" data-sale-grid>
              {cars.map(car => <CarCard key={car.id} car={car} onOpen={() => setOpenId(car.id)} onAsk={() => ask(car.id)} />)}
            </div>
          )}
        </section>

        <section id="ask" aria-labelledby="sale-ask-title" className="scroll-mt-20 bg-[#171717] px-5 py-16 text-white sm:px-8 sm:py-20">
          <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
            <div>
              <p className="mb-4 text-xs font-semibold uppercase tracking-[0.18em] text-[#E0C791]">Ask about a car</p>
              <h2 id="sale-ask-title" className="font-serif text-4xl font-light leading-[1.12] sm:text-5xl">Questions, or want<br /><span className="text-[#E0C791]">to come see one?</span></h2>
              <p className="mt-6 text-base leading-8 text-white/75">Send us a message and we'll answer your questions and arrange a time for you to see the car.</p>
              <div className="mt-8 rounded-2xl border border-white/15 p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#E0C791]">Prefer to talk?</p>
                <ul className="mt-3 grid gap-3 text-sm text-white/80">
                  <li className="flex items-center gap-3"><Phone aria-hidden="true" className="h-4 w-4 text-[#D3BC8D]" /><a className="underline underline-offset-4" href={SITE_CONTACT.phoneHref}>{SITE_CONTACT.phone}</a></li>
                  {SITE_CONTACT.emails.map(email => (
                    <li key={email} className="flex items-center gap-3"><Mail aria-hidden="true" className="h-4 w-4 text-[#D3BC8D]" /><a className="underline underline-offset-4" href={`mailto:${email}`}>{email}</a></li>
                  ))}
                </ul>
              </div>
            </div>
            <AskForm cars={cars} carId={askId} onCar={setAskId} />
          </div>
          <p className="mx-auto mt-12 max-w-7xl text-xs leading-5 text-white/45">Cars are subject to prior sale. Please confirm the price, the details and any taxes or fees with us before buying.</p>
        </section>
      </main>
      <Footer />
      {openCar && <CarDialog car={openCar} onClose={() => setOpenId(null)} onAsk={() => ask(openCar.id)} />}
    </div>
  );
}
