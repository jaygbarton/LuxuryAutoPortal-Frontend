/**
 * One-Way Rentals home: what the section is, the trip search, a few trips
 * leaving soon, how it works for drivers and owners, the questions drivers
 * ask (#faq) and the deal-alert form (#deal-alerts).
 */
import { useEffect, useRef, useState } from "react";
import { Link, useSearch } from "wouter";
import { ArrowRight, Car, ChevronDown, Coins, Fuel, KeyRound, Map, MapPin, Route as RouteIcon, Search, Send, ShieldCheck } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ScrollReveal } from "@/components/animations/ScrollReveal";
import { Eyebrow, OneWayPage, card, darkOutlineButton, goldButton, outlineButton, smallGold, smallOutline } from "@/components/one-way-rentals/layout";
import { SearchBar } from "@/components/one-way-rentals/search-bar";
import { TripCard } from "@/components/one-way-rentals/trip-card";
import { DealAlert } from "@/components/one-way-rentals/deal-alert";
import { cn } from "@/lib/utils";
import { BRAND, OWR, useOpenTrips } from "@/lib/oneWayRentals/api";
import { FAQS } from "@/lib/oneWayRentals/faqs";

const STEPS = [
  { icon: Search, title: "Browse", text: "Find a one-way deal between the cities you want, in the window that fits you." },
  { icon: Send, title: "Request", text: "Pick your dates, add extra days if offered, and send your request with your deposit." },
  { icon: KeyRound, title: "Drive", text: "Once the owner approves, pick up the keys and enjoy the drive. Drop off on time, get your deposit back." },
];

/** The parts of this page other pages link to (#faq, #deal-alerts). */
const ANCHORS = ["faq", "deal-alerts"];

/**
 * Pages load after the address does, so the browser can't jump to #faq or
 * #deal-alerts by itself. Go there once the page is drawn, and once more when
 * the trips above have loaded and pushed the section down, unless the visitor
 * has started scrolling in the meantime.
 */
function useScrollToAnchor(settled: boolean) {
  const visitorScrolled = useRef(false);
  useEffect(() => {
    const stop = () => { visitorScrolled.current = true; };
    const events = ["wheel", "touchmove", "keydown"] as const;
    events.forEach(name => window.addEventListener(name, stop, { passive: true, once: true }));
    return () => events.forEach(name => window.removeEventListener(name, stop));
  }, []);
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!ANCHORS.includes(id) || visitorScrolled.current) return;
    document.getElementById(id)?.scrollIntoView();
  }, [settled]);
}

export default function Home() {
  const query = new URLSearchParams(useSearch());
  const alertFrom = query.get("alertFrom") ?? undefined;
  const alertTo = query.get("alertTo") ?? undefined;
  const [featuredMode, setFeaturedMode] = useState<"soon" | "fuel">("soon");
  const { data: trips, isLoading, isError } = useOpenTrips();
  useScrollToAnchor(!isLoading);

  const pending = isError ? "—" : "…";
  const cities = new Set(trips?.flatMap(t => [`${t.originCity}, ${t.originState}`, `${t.destCity}, ${t.destState}`])).size;
  const stats = [
    { key: "trips", icon: Car, value: trips ? String(trips.length) : pending, label: "Trips available" },
    { key: "cities", icon: Map, value: trips ? String(cities) : pending, label: "Cities served" },
    { key: "price", icon: Coins, value: "$1/day", label: "Trips from" },
    { key: "fuel", icon: Fuel, value: trips ? String(trips.filter(t => Number(t.fuelReimbursement) > 0).length) : pending, label: "Trips with fuel reimbursed" },
  ];
  // The six trips leaving soonest; "Fuel included" narrows those six.
  const soonest = [...(trips ?? [])].sort((a, b) => a.earliestPickup.localeCompare(b.earliestPickup)).slice(0, 6);
  const featured = featuredMode === "fuel" ? soonest.filter(t => Number(t.fuelReimbursement) > 0) : soonest;

  return (
    <OneWayPage testId="page-owr-home"
      title={`${BRAND.fullName} — One-way car relocations from $1/day`}
      description="Drive a car one-way between cities for as little as $1/day, often with fuel included. Owners get their vehicles moved without a transport truck.">
      {/* Hero, with the trip search and live numbers */}
      <section className="relative isolate z-10 bg-[#141414] text-white" data-testid="owr-hero">
        <img src="/bmw-x6-cta.webp" alt="" fetchPriority="high" className="absolute inset-0 -z-10 h-full w-full object-cover object-[62%_center]" />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-black/90 via-black/65 to-black/30" />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-[#141414] via-[#141414]/55 to-black/25" />
        <div className="mx-auto max-w-7xl px-5 pb-10 pt-14 sm:px-8 sm:pb-12 sm:pt-20">
          <ScrollReveal preset="hero">
            <Eyebrow tone="dark">One-way relocations · Salt Lake City, UT</Eyebrow>
            <h1 className="max-w-4xl font-serif text-[clamp(2.1rem,8vw,3rem)] font-light leading-[1.06] tracking-tight sm:text-[clamp(2.6rem,4.6vw,4.4rem)]">
              {BRAND.name}<br /><span className="text-[#E0C791]">One-way from $1/day.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-white/80 sm:text-lg sm:leading-8">Owners need their cars moved between cities. You get the keys, the open road, and often the fuel — for almost nothing.</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href={OWR.trips} className={goldButton} data-testid="owr-hero-find">Find a trip <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
              <Link href={OWR.listYourVehicle} className={darkOutlineButton} data-testid="owr-hero-list">List your vehicle <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-x-7 text-xs text-white/75">
              <Link href={OWR.contact} className="flex min-h-11 items-center gap-2 hover:text-[#E0C791]"><MapPin aria-hidden="true" className="h-3.5 w-3.5 text-[#D3BC8D]" />{BRAND.city}</Link>
              <Link href={OWR.contact} className="flex min-h-11 items-center underline underline-offset-4 hover:text-[#E0C791]">Talk to our team</Link>
              <span className="flex min-h-11 items-center">{BRAND.years} years on the road</span>
            </div>
            <button type="button" onClick={() => document.getElementById("explore")?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className="mt-4 flex min-h-11 items-center gap-3 text-[10px] font-semibold tracking-widest text-white/60 hover:text-[#E0C791]" data-testid="owr-hero-scroll">
              SCROLL TO EXPLORE <ChevronDown aria-hidden="true" className="h-4 w-4 text-[#D3BC8D]" />
            </button>
          </ScrollReveal>
        </div>
        <div id="explore" className="scroll-mt-28 px-5 pb-14 sm:px-8 sm:pb-16">
          <div className="mx-auto max-w-6xl"><SearchBar /></div>
          <ul className="mx-auto mt-8 grid max-w-7xl grid-cols-2 gap-3 md:grid-cols-4 md:gap-5" aria-label="One-Way Rentals right now" data-testid="owr-stats">
            {stats.map(s => (
              <li key={s.key} className="rounded-2xl border border-white/15 bg-white/[0.07] px-4 py-5 backdrop-blur-sm sm:px-5 sm:py-6">
                <s.icon aria-hidden="true" className="mb-4 h-5 w-5 text-[#D3BC8D]" />
                <p className="font-serif text-3xl font-light" data-testid={`owr-stat-${s.key}`}>{s.value}</p>
                <p className="mt-2 text-xs text-white/65">{s.label}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Intro */}
      <section aria-labelledby="owr-intro-title" className="bg-[#FBF9F4] px-5 py-16 sm:px-8 sm:py-24">
        <ScrollReveal preset="soft" className="mx-auto max-w-3xl text-center">
          <Eyebrow center>{BRAND.name} · Salt Lake City</Eyebrow>
          <h2 id="owr-intro-title" className="font-serif text-3xl font-light leading-[1.12] sm:text-4xl">More from every mile.</h2>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-8 text-[#625C50]">One-way vehicle relocations, not regular rentals. Owners get their vehicles moved without a transport truck. Drivers get an open-road journey for as little as $1 a day, often with fuel included.</p>
        </ScrollReveal>
      </section>

      {/* Featured trips */}
      <section aria-labelledby="owr-featured-title" className="bg-white px-5 py-16 sm:px-8 sm:py-24">
        <div className="mx-auto max-w-7xl">
          <ScrollReveal preset="soft" className="text-center">
            <Eyebrow center>Featured trips</Eyebrow>
            <h2 id="owr-featured-title" className="font-serif text-3xl font-light leading-[1.12] sm:text-4xl">Your next great drive.</h2>
            <p className="mt-4 text-[#625C50]">Leaving soon — one-way trips ready for the road.</p>
          </ScrollReveal>
          <div className="mt-8 flex justify-center gap-3" role="group" aria-label="Featured trips">
            <button type="button" className={featuredMode === "soon" ? smallGold : smallOutline} aria-pressed={featuredMode === "soon"} onClick={() => setFeaturedMode("soon")} data-testid="owr-featured-soon">Leaving soon</button>
            <button type="button" className={featuredMode === "fuel" ? smallGold : smallOutline} aria-pressed={featuredMode === "fuel"} onClick={() => setFeaturedMode("fuel")} data-testid="owr-featured-fuel"><Fuel aria-hidden="true" className="h-4 w-4" />Fuel included</button>
          </div>
          <div className="mt-10 grid gap-7 sm:grid-cols-2 lg:grid-cols-3" data-testid="owr-featured-list">{featured.map(t => <TripCard key={t.id} trip={t} />)}</div>
          {isLoading && <p role="status" className="py-10 text-center text-[#625C50]">Loading trips…</p>}
          {!isLoading && featured.length === 0 && <p role={isError ? "alert" : "status"} className="py-10 text-center text-[#625C50]" data-testid="owr-featured-empty">{isError ? "Trips couldn't load. Please try again." : "No trips available just yet. Check back soon for your next drive."}</p>}
          <div className="mt-10 flex justify-center"><Link href={OWR.trips} className={outlineButton} data-testid="owr-featured-all">View all deals <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link></div>
        </div>
      </section>

      {/* For drivers, for vehicle owners */}
      <section aria-labelledby="owr-two-ways-title" className="bg-[#FAF8F2] px-5 py-16 sm:px-8 sm:py-24">
        <div className="mx-auto max-w-7xl">
          <ScrollReveal preset="soft" className="text-center">
            <Eyebrow center>The Golden Luxury experience</Eyebrow>
            <h2 id="owr-two-ways-title" className="font-serif text-3xl font-light leading-[1.12] sm:text-4xl">One company.<br />Two ways to go further.</h2>
          </ScrollReveal>
          <div className="mt-12 grid gap-8 md:grid-cols-2">
            <article className={cn(card, "overflow-hidden")} data-testid="owr-for-drivers">
              <div className="relative aspect-[16/9]">
                <img src="/pickup-dropoff-hero.webp" alt="Premium vehicle interior for your next drive" loading="lazy" className="h-full w-full object-cover" />
                <span className="absolute left-5 top-5 rounded-full bg-[#141414]/80 px-4 py-2 text-xs text-white">For drivers</span>
                <span aria-hidden="true" className="absolute bottom-4 right-5 font-serif text-4xl text-white [text-shadow:0_1px_12px_rgba(0,0,0,0.55)]">01</span>
              </div>
              <div className="p-6 md:p-8">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E8DDC8] bg-[#F8F3E8] text-[#886524]"><RouteIcon aria-hidden="true" className="h-5 w-5" /></span>
                <h3 className="mt-5 font-serif text-3xl font-light">Find your next great drive.</h3>
                <p className="mt-4 leading-7 text-[#625C50]">Find a one-way deal between the cities you want, in the window that fits you. Pick up the keys, enjoy the drive, and drop off on time.</p>
                <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                  <Link href={OWR.trips} className={smallGold}>Find a trip <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
                  <Link href={OWR.howItWorks} className={smallOutline}>How it works <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
                </div>
              </div>
            </article>
            <article className={cn(card, "overflow-hidden")} data-testid="owr-for-owners">
              <div className="relative aspect-[16/9]">
                <img src="/list-your-car-key-handoff-enhanced.webp" alt="Vehicle owner handing over keys" loading="lazy" className="h-full w-full object-cover" />
                <span className="absolute left-5 top-5 rounded-full bg-[#141414]/80 px-4 py-2 text-xs text-white">For vehicle owners</span>
                <span aria-hidden="true" className="absolute bottom-4 right-5 font-serif text-4xl text-white [text-shadow:0_1px_12px_rgba(0,0,0,0.55)]">02</span>
              </div>
              <div className="p-6 md:p-8">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E8DDC8] bg-[#F8F3E8] text-[#886524]"><ShieldCheck aria-hidden="true" className="h-5 w-5" /></span>
                <h3 className="mt-5 font-serif text-3xl font-light">Your vehicle. More possibility.</h3>
                <p className="mt-4 leading-7 text-[#625C50]">For rental companies, Turo hosts &amp; owners. List your one-way trip and a vetted driver moves it for you — usually for less than the cost of fuel.</p>
                <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                  <Link href={OWR.listYourVehicle} className={smallGold}>List your vehicle <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
                  <Link href={OWR.listYourVehicle} className={smallOutline}>Become a supplier <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Three steps */}
      <section aria-labelledby="owr-steps-title" className="bg-[#171717] px-5 py-16 text-white sm:px-8 sm:py-24">
        <div className="mx-auto max-w-7xl">
          <ScrollReveal preset="soft" className="text-center">
            <Eyebrow tone="dark" center>How it works</Eyebrow>
            <h2 id="owr-steps-title" className="font-serif text-3xl font-light leading-[1.12] sm:text-4xl">Three steps to your next road trip</h2>
          </ScrollReveal>
          <ol className="mt-12 grid gap-8 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="border-t border-white/20 pt-7">
                <div className="flex items-center justify-between">
                  <span aria-hidden="true" className="font-serif text-4xl text-[#E0C791]">0{i + 1}</span>
                  <step.icon aria-hidden="true" className="h-6 w-6 text-[#D3BC8D]" />
                </div>
                <h3 className="mt-6 font-serif text-3xl font-light">{step.title}</h3>
                <p className="mt-4 leading-7 text-white/70">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* FAQ and deal alerts */}
      <section className="bg-[#FBF9F4] px-5 py-16 sm:px-8 sm:py-24">
        <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[1.3fr_1fr]">
          <div id="faq" className="scroll-mt-28" data-testid="owr-faq">
            <Eyebrow>FAQ</Eyebrow>
            <h2 className="font-serif text-3xl font-light leading-[1.12] sm:text-4xl">Questions drivers ask</h2>
            <p className="mt-4 text-[#625C50]">Still curious? <Link href={OWR.contact} className="font-semibold text-[#242019] underline decoration-[#B08A45] underline-offset-4">Get in touch</Link>.</p>
            <Accordion type="single" collapsible className="mt-7 w-full">
              {FAQS.map(f => (
                <AccordionItem key={f.q} value={f.q} className="border-[#E3DACA]">
                  <AccordionTrigger className="min-h-11 gap-4 text-left text-lg font-semibold">{f.q}</AccordionTrigger>
                  <AccordionContent className="text-base leading-7 text-[#625C50]">{f.a}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
          <div id="deal-alerts" className="scroll-mt-28 lg:pl-8" data-testid="owr-deal-alerts">
            <Eyebrow>Deal alerts</Eyebrow>
            <h2 className="font-serif text-3xl font-light leading-[1.12] sm:text-4xl">Your route. Your next trip.</h2>
            <DealAlert key={JSON.stringify([alertFrom, alertTo])} initial={{ from: alertFrom, to: alertTo }} />
          </div>
        </div>
      </section>

      {/* Closing call to action */}
      <section aria-labelledby="owr-cta-title" className="bg-[#141414] px-5 py-16 text-center text-white sm:px-8 sm:py-24">
        <ScrollReveal preset="soft" className="mx-auto max-w-3xl">
          <Eyebrow tone="dark" center>Make your next move</Eyebrow>
          <h2 id="owr-cta-title" className="font-serif text-3xl font-light leading-[1.12] sm:text-4xl">Need a car moved?<br /><span className="text-[#E0C791]">Skip the transport truck.</span></h2>
          <p className="mx-auto mt-5 max-w-xl leading-7 text-white/70">List your one-way trip and a vetted driver moves it for you — usually for less than the cost of fuel.</p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href={OWR.trips} className={goldButton} data-testid="owr-cta-find">Find a trip <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
            <Link href={OWR.listYourVehicle} className={darkOutlineButton} data-testid="owr-cta-list">List your vehicle <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
          </div>
          <Link href={OWR.contact} className="mt-5 inline-flex min-h-11 items-center text-sm text-white/70 underline underline-offset-4 hover:text-[#E0C791]">Have a question? Talk with our team</Link>
        </ScrollReveal>
      </section>
    </OneWayPage>
  );
}
