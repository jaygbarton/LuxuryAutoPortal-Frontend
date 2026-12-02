import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, BatteryCharging, Building2, Check, Clock, Gauge, HardHat, Loader2, Mail, MapPin, Phone, PlugZap, ShieldAlert, Zap } from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ScrollReveal, StaggeredReveal, StaggeredRevealItem } from "@/components/animations/ScrollReveal";
import { buildApiUrl } from "@/lib/queryClient";
import { EXAMPLE_INPUTS, USE_CASES, chargingReturns, type ChargingInputs } from "@/lib/evChargingReturns";

/*
 * EV charging stations with EMC³ Corp, listed under Pages. Facts about EMC³ come
 * from emc3corp.com (home, services, contact pages, read December 2, 2026):
 * construction, remodeling and maintenance of infrastructure, 30 years of
 * experience, headquartered in Washington, Utah, with companies in Colombia and
 * Venezuela. Their site does not yet describe the charging line, so this page
 * makes no claims about station counts, prices or returns: the return section
 * is a calculator with example inputs that visitors can change.
 */

const PAGE_TITLE = "EV Charging Stations | Golden Luxury Auto × EMC³";
const PAGE_DESCRIPTION = "Invest in electric-vehicle charging stations with EMC³ Corp and Golden Luxury Auto. See how a station earns and estimate your own return.";

const EMC3 = {
  site: "https://emc3corp.com",
  email: "info@emc3corp.com",
  phone: "+1 435 229 6541",
  phoneHref: "tel:+14352296541",
  address: "37 W 1965 S, Washington, Utah 84780",
};

const HOW_IT_EARNS = [
  { icon: Zap, title: "Every charge is a sale", text: "Drivers pay for the energy they use, by the kWh. The difference between that price and the site's electricity cost is the station's margin." },
  { icon: Clock, title: "Use is what matters", text: "A charger earns while a car is plugged in. Location, visibility and nearby demand decide how many hours a day it works." },
  { icon: BatteryCharging, title: "Fast charging earns most", text: "DC fast chargers deliver far more energy per hour than home-style chargers, so each visit is worth more." },
  { icon: Building2, title: "More than energy", text: "Stations can also earn from screen advertising, idle fees for cars left plugged in, memberships and arrangements with the property owner." },
];

const PARTNERS = [
  { icon: HardHat, name: "EMC³ Corp", text: "A construction and infrastructure company with 30 years of experience building, remodeling and maintaining spaces, headquartered in Washington, Utah, with companies in Colombia and Venezuela. EMC³ brings the site work: design, construction and upkeep." },
  { icon: PlugZap, name: "Golden Luxury Auto", text: "A Utah vehicle rental and management company with 25,000+ trips completed. GLA brings the driver side: what renters and owners need from a charge, and where they need it." },
];

const KNOW_BEFORE = [
  { title: "Use builds over time", text: "A new site usually starts slowly while drivers find it. The calculator assumes steady use from day one." },
  { title: "Electricity costs vary", text: "Rates and demand charges depend on the utility and the site, and they can change." },
  { title: "Sites need approvals", text: "Each location needs the property owner's agreement, permits and enough electrical capacity." },
  { title: "Equipment needs care", text: "Chargers need maintenance and, eventually, replacement. Uptime is what keeps drivers coming back." },
];

const AMOUNTS = ["Under $50,000", "$50,000 – $150,000", "$150,000 – $500,000", "$500,000+", "Not sure yet"] as const;

// Whole dollars: these are estimates, and cents suggest precision they do not have.
const usd = (n: number) => `${Math.round(n) < 0 ? "-" : ""}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;
const whole = (n: number) => Math.round(n).toLocaleString("en-US");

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

function Eyebrow({ children, tone = "light" }: { children: ReactNode; tone?: "light" | "dark" }) {
  return (
    <p className={`mb-4 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.18em] ${tone === "dark" ? "text-[#E0C791]" : "text-[#795B26]"}`}>
      <span aria-hidden="true" className={`h-px w-9 ${tone === "dark" ? "bg-[#D3BC8D]" : "bg-[#B19052]"}`} />{children}
    </p>
  );
}

const FIELDS: { key: keyof ChargingInputs; label: string; hint: string; step: number; min: number; max: number; prefix?: string; suffix?: string }[] = [
  { key: "chargers", label: "Chargers", hint: "Number of charging units", step: 1, min: 1, max: 50 },
  { key: "costPerCharger", label: "Cost per charger", hint: "Equipment and installation", step: 1000, min: 0, max: 500_000, prefix: "$" },
  { key: "hoursPerDay", label: "Hours of use a day", hint: "Per charger, on average", step: 0.5, min: 0, max: 24, suffix: "h" },
  { key: "averageKw", label: "Average charging power", hint: "kW delivered while in use", step: 5, min: 1, max: 400, suffix: "kW" },
  { key: "pricePerKwh", label: "Price to drivers", hint: "Per kWh", step: 0.01, min: 0, max: 5, prefix: "$" },
  { key: "electricityPerKwh", label: "Electricity cost", hint: "Per kWh, paid by the site", step: 0.01, min: 0, max: 5, prefix: "$" },
  { key: "monthlyCostPerCharger", label: "Monthly costs per charger", hint: "Network, upkeep, insurance, demand charges", step: 50, min: 0, max: 20_000, prefix: "$" },
];

function ReturnsCalculator() {
  const [inputs, setInputs] = useState<ChargingInputs>(EXAMPLE_INPUTS);
  const r = useMemo(() => chargingReturns(inputs), [inputs]);
  const set = (key: keyof ChargingInputs, value: string) => setInputs((current) => ({ ...current, [key]: value === "" ? 0 : Number(value) }));
  const stats = [
    { label: "Investment", value: usd(r.investment), note: `${inputs.chargers} × ${usd(inputs.costPerCharger)}` },
    { label: "Profit a month", value: usd(r.profitPerMonth), note: `${whole(r.kwhPerMonth)} kWh sold` },
    { label: "Profit a year", value: usd(r.profitPerYear), note: "Before taxes" },
    { label: "Earned back in", value: r.paybackYears == null ? "Not at these numbers" : `${r.paybackYears.toFixed(1)} years`, note: "Investment ÷ yearly profit" },
    { label: "5-year return", value: `${Math.round(r.fiveYearReturn * 100)}%`, note: "Five years' profit, less the investment" },
  ];
  return (
    <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr]">
      <div>
        <fieldset className="mb-5">
          <legend className="mb-2 text-sm text-white/70">How busy is the site?</legend>
          <div className="flex flex-wrap gap-2">
            {USE_CASES.map((c) => (
              <button key={c.id} type="button" aria-pressed={inputs.hoursPerDay === c.hoursPerDay}
                onClick={() => setInputs((current) => ({ ...current, hoursPerDay: c.hoursPerDay }))}
                className={`min-h-11 rounded-full border px-4 text-sm font-medium transition ${inputs.hoursPerDay === c.hoursPerDay ? "border-[#D3BC8D] bg-[#D3BC8D] text-[#201B12]" : "border-white/25 text-white hover:bg-white/10"}`}>
                {c.label} · {c.hoursPerDay} h/day
              </button>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map((f) => (
            <label key={f.key} className="text-sm text-white/80">
              <span className="font-medium text-white">{f.label}</span>
              <span className="mt-1 flex items-center rounded-md border border-white/20 bg-white focus-within:ring-2 focus-within:ring-[#D3BC8D]">
                {f.prefix && <span aria-hidden="true" className="pl-3 text-[#625C50]">{f.prefix}</span>}
                <Input type="number" inputMode="decimal" min={f.min} max={f.max} step={f.step} value={Number.isFinite(inputs[f.key]) ? inputs[f.key] : 0}
                  onChange={(e) => set(f.key, e.target.value)} aria-describedby={`hint-${f.key}`}
                  className="h-11 border-0 bg-transparent text-[#171717] shadow-none focus-visible:ring-0" data-testid={`input-${f.key}`} />
                {f.suffix && <span aria-hidden="true" className="pr-3 text-[#625C50]">{f.suffix}</span>}
              </span>
              <span id={`hint-${f.key}`} className="mt-1 block text-xs text-white/55">{f.hint}</span>
            </label>
          ))}
        </div>
        <button type="button" onClick={() => setInputs(EXAMPLE_INPUTS)} className="mt-4 text-sm text-[#E0C791] underline underline-offset-4">Reset to the example</button>
      </div>
      <div className="rounded-2xl border border-white/15 bg-white/[0.06] p-5 sm:p-6" aria-live="polite" data-testid="charging-returns">
        <h3 className="font-serif text-2xl font-light">Your example</h3>
        <dl className="mt-5 grid gap-4 sm:grid-cols-2">
          {stats.map((s, i) => (
            <div key={s.label} className={`border-l-2 border-[#D3BC8D] pl-4 ${i === 0 ? "sm:col-span-2" : ""}`}>
              <dt className="text-xs uppercase tracking-[0.14em] text-white/60">{s.label}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums" data-testid={`result-${s.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>{s.value}</dd>
              <dd className="text-xs text-white/55">{s.note}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-6 overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full min-w-[300px] text-sm">
            <caption className="sr-only">One month at these numbers</caption>
            <tbody>
              {[
                ["Charging sales", r.revenuePerMonth],
                ["Electricity", -r.electricityPerMonth],
                ["Monthly costs", -r.operatingPerMonth],
                ["Profit a month", r.profitPerMonth],
              ].map(([label, value], i) => (
                <tr key={label as string} className={`border-t border-white/10 first:border-t-0 ${i === 3 ? "bg-[#D3BC8D]/12 font-semibold" : ""}`}>
                  <th scope="row" className="p-3 text-left font-normal">{label}</th>
                  <td className="p-3 text-right tabular-nums">{usd(value as number)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-xs leading-5 text-white/55">
          An example to explore, not a quote, projection or promise. It leaves out taxes, incentives, financing, ramp-up time and
          equipment replacement. Real figures depend on the site and come from a project proposal.
        </p>
      </div>
    </div>
  );
}

type FormState = { name: string; email: string; phone: string; amount: (typeof AMOUNTS)[number]; message: string };
const emptyForm: FormState = { name: "", email: "", phone: "", amount: "Not sure yet", message: "" };

function InterestForm() {
  const [form, setForm] = useState<FormState>(emptyForm);
  const [status, setStatus] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setStatus("sending");
    try {
      const message = [`Interested in investing in EV charging stations (EMC³ partnership).`, `Amount considered: ${form.amount}`, form.message.trim() && `\n${form.message.trim()}`]
        .filter(Boolean).join("\n");
      const response = await fetch(buildApiUrl("/api/contact"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.name.trim(), email: form.email.trim(), ...(form.phone.trim() ? { phone: form.phone.trim() } : {}), subject: "EV charging investment inquiry", message }),
      });
      if (!response.ok) throw new Error("Your message could not be sent. Please try again, or email us.");
      setStatus("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Your message could not be sent. Please try again.");
      setStatus("idle");
    }
  }

  if (status === "done") {
    return (
      <div role="status" className="rounded-2xl border border-[#D3BC8D]/50 bg-white/[0.06] p-6">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-[#D3BC8D] text-[#15110A]"><Check className="h-5 w-5" /></div>
        <h3 className="text-xl font-semibold text-white">Thank you, {form.name.trim().split(/\s+/)[0]}</h3>
        <p className="mt-2 text-sm leading-6 text-white/75">We've received your interest and will contact you at {form.email} to talk through the opportunity.</p>
      </div>
    );
  }

  const field = "h-11 bg-white text-[#171717]";
  return (
    <form onSubmit={submit} className="grid gap-4 rounded-2xl border border-white/15 bg-white/[0.06] p-5 sm:grid-cols-2 sm:p-6" data-testid="form-ev-charging">
      <label className="text-sm text-white/80 sm:col-span-2">Full name
        <Input required minLength={2} maxLength={100} autoComplete="name" value={form.name} onChange={(e) => set("name", e.target.value)} className={`mt-1 ${field}`} />
      </label>
      <label className="text-sm text-white/80">Email
        <Input required type="email" maxLength={255} autoComplete="email" value={form.email} onChange={(e) => set("email", e.target.value)} className={`mt-1 ${field}`} />
      </label>
      <label className="text-sm text-white/80">Phone (optional)
        <Input type="tel" maxLength={20} autoComplete="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} className={`mt-1 ${field}`} />
      </label>
      <label className="text-sm text-white/80 sm:col-span-2">Amount you're considering
        <select value={form.amount} onChange={(e) => set("amount", e.target.value as FormState["amount"])} className={`mt-1 w-full rounded-md border px-3 ${field}`}>
          {AMOUNTS.map((a) => <option key={a}>{a}</option>)}
        </select>
      </label>
      <label className="text-sm text-white/80 sm:col-span-2">Questions or notes (optional)
        <Textarea maxLength={1500} value={form.message} onChange={(e) => set("message", e.target.value)} className="mt-1 min-h-24 bg-white text-[#171717]" />
      </label>
      {error && <p role="alert" className="text-sm text-red-300 sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2">
        <button type="submit" disabled={status === "sending"} className="gla-public-button w-full bg-[#D3BC8D] text-[#211B11] hover:bg-[#E3CCA0] disabled:opacity-70 sm:w-auto" data-testid="button-ev-charging-submit">
          {status === "sending" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Talk to us about investing <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </button>
        <p className="mt-3 text-xs leading-5 text-white/55">This only starts a conversation. Nothing is offered, sold or committed on this page.</p>
      </div>
    </form>
  );
}

export default function EvChargingPage() {
  usePageMeta(PAGE_TITLE, PAGE_DESCRIPTION);
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="public-page" data-testid="page-ev-charging">
        {/* Hero */}
        <section className="relative isolate overflow-hidden bg-[#141414] text-white">
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_75%_40%,#2a241a_0%,#17140f_55%,#0d0c0a_100%)]" />
          <div className="mx-auto grid max-w-7xl gap-10 px-5 pb-16 pt-28 sm:px-8 sm:pb-20 sm:pt-32 lg:grid-cols-[1fr_1fr] lg:items-center lg:pt-36">
            <ScrollReveal preset="hero">
              <Eyebrow tone="dark">EV charging · with EMC³ Corp</Eyebrow>
              <h1 className="font-serif text-[clamp(2.2rem,8vw,3rem)] font-light leading-[1.05] tracking-tight sm:text-[clamp(2.6rem,4.6vw,4.4rem)]">
                The future moves<br />with energy.<br /><span className="text-[#E0C791]">Own the infrastructure behind it.</span>
              </h1>
              <p className="mt-7 max-w-xl text-base leading-8 text-white/80 sm:text-lg">
                Golden Luxury Auto is working with EMC³ Corp to bring electric-vehicle charging stations to market, and we're talking
                with investors who want to own part of that infrastructure. Every electric car needs a charge, and every charge is a sale.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <a href="#invest" className="gla-public-button bg-[#D3BC8D] text-[#201B12] hover:bg-[#E3CCA0]" data-testid="button-ev-invest">
                  Talk to us about investing <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </a>
                <a href="#returns" className="gla-public-button border border-white/40 text-white hover:bg-white/10" data-testid="button-ev-returns">
                  Estimate your return
                </a>
              </div>
            </ScrollReveal>
            <ScrollReveal preset="soft" delay={0.08}>
              <figure className="m-0">
                <img src="/emc3-charging-hub.webp" alt="Concept of an EMC³ charging station: two dual-cable fast chargers under a canopy with four charging bays" width={1448} height={1086}
                  fetchPriority="high" className="w-full rounded-2xl border border-white/10 shadow-[0_30px_80px_rgba(0,0,0,0.45)]" />
                <figcaption className="mt-3 text-xs text-white/50">Concept design by EMC³ Corp.</figcaption>
              </figure>
            </ScrollReveal>
          </div>
        </section>

        {/* How a station earns */}
        <section aria-labelledby="ev-earn-title" className="bg-[#FBF9F4] px-5 py-16 text-[#242019] sm:px-8 sm:py-24">
          <div className="mx-auto max-w-7xl">
            <ScrollReveal preset="soft" className="mb-10 max-w-3xl">
              <Eyebrow>How a station earns</Eyebrow>
              <h2 id="ev-earn-title" className="font-serif text-4xl font-light leading-[1.12] sm:text-5xl">Drivers plug in.<br /><span className="text-[#96712D]">The station gets paid.</span></h2>
            </ScrollReveal>
            <StaggeredReveal className="grid gap-4 sm:grid-cols-2">
              {HOW_IT_EARNS.map(({ icon: Icon, title, text }) => (
                <StaggeredRevealItem key={title} className="flex gap-4 rounded-2xl border border-[#E3DACA] bg-white p-5 sm:p-6">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E8DDC8] bg-[#F8F3E8] text-[#886524]"><Icon aria-hidden="true" className="h-5 w-5" /></div>
                  <div><h3 className="font-semibold">{title}</h3><p className="mt-1 text-sm leading-6 text-[#625C50]">{text}</p></div>
                </StaggeredRevealItem>
              ))}
            </StaggeredReveal>
          </div>
        </section>

        {/* Return calculator */}
        <section id="returns" aria-labelledby="ev-returns-title" className="scroll-mt-20 bg-[#171717] px-5 py-16 text-white sm:px-8 sm:py-24">
          <div className="mx-auto max-w-7xl">
            <ScrollReveal preset="soft" className="mb-10 max-w-3xl">
              <Eyebrow tone="dark">Return on investment</Eyebrow>
              <h2 id="ev-returns-title" className="font-serif text-4xl font-light leading-[1.12] sm:text-5xl">Estimate your return.<br /><span className="text-[#E0C791]">Change any number.</span></h2>
              <p className="mt-5 text-base leading-8 text-white/70">
                The example starts with two DC fast chargers. How many hours a day they're in use matters most, so try a slow, typical and
                busy site, then adjust the costs and prices to match a location you have in mind.
              </p>
            </ScrollReveal>
            <ReturnsCalculator />
          </div>
        </section>

        {/* Partners */}
        <section aria-labelledby="ev-partners-title" className="bg-white px-5 py-16 text-[#242019] sm:px-8 sm:py-24">
          <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
            <div>
              <ScrollReveal preset="soft">
                <Eyebrow>Who's behind it</Eyebrow>
                <h2 id="ev-partners-title" className="font-serif text-4xl font-light leading-[1.12] sm:text-5xl">Builders and operators,<br /><span className="text-[#96712D]">working together.</span></h2>
              </ScrollReveal>
              <div className="mt-8 grid gap-4">
                {PARTNERS.map(({ icon: Icon, name, text }) => (
                  <div key={name} className="flex gap-4 rounded-2xl border border-[#E3DACA] bg-[#FBF9F4] p-5 sm:p-6">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E8DDC8] bg-white text-[#886524]"><Icon aria-hidden="true" className="h-5 w-5" /></div>
                    <div><h3 className="font-semibold">{name}</h3><p className="mt-1 text-sm leading-7 text-[#625C50]">{text}</p></div>
                  </div>
                ))}
              </div>
            </div>
            <ScrollReveal preset="soft" delay={0.08}>
              <figure className="m-0">
                <img src="/emc3-chargers.jpg" alt="Concept of two EMC³ fast chargers with large screens, one blue and one white" width={1672} height={941} loading="lazy"
                  className="w-full rounded-2xl border border-[#E3DACA] shadow-[0_20px_60px_rgba(65,48,19,0.12)]" />
                <figcaption className="mt-3 text-xs text-[#9A8F7A]">Concept design by EMC³ Corp, prepared for investors.</figcaption>
              </figure>
            </ScrollReveal>
          </div>
        </section>

        {/* Know before you invest */}
        <section aria-labelledby="ev-know-title" className="bg-[#FAF8F2] px-5 py-16 text-[#242019] sm:px-8 sm:py-24">
          <div className="mx-auto max-w-7xl">
            <ScrollReveal preset="soft" className="mb-10 max-w-3xl">
              <Eyebrow>Know before you invest</Eyebrow>
              <h2 id="ev-know-title" className="font-serif text-4xl font-light leading-[1.12] sm:text-5xl">What decides the return.</h2>
            </ScrollReveal>
            <ol className="grid gap-8 border-t border-[#E3DACA] pt-10 sm:grid-cols-2 lg:grid-cols-4">
              {KNOW_BEFORE.map((k, i) => (
                <li key={k.title}>
                  <span aria-hidden="true" className="font-serif text-4xl text-[#B19052]">0{i + 1}</span>
                  <h3 className="mb-3 mt-5 text-xl font-medium">{k.title}</h3>
                  <p className="text-sm leading-7 text-[#625C50]">{k.text}</p>
                </li>
              ))}
            </ol>
            <p className="mt-8 flex items-start gap-2 text-sm text-[#625C50]"><ShieldAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#96712D]" />Returns aren't guaranteed. Speak with your own financial and tax advisers before investing.</p>
          </div>
        </section>

        {/* Interest form and contacts */}
        <section id="invest" aria-labelledby="ev-invest-title" className="scroll-mt-20 bg-[#171717] px-5 py-16 text-white sm:px-8 sm:py-24">
          <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
            <ScrollReveal preset="soft">
              <Eyebrow tone="dark">Invest</Eyebrow>
              <h2 id="ev-invest-title" className="font-serif text-4xl font-light leading-[1.12] sm:text-5xl">Be part of the infrastructure<br /><span className="text-[#E0C791]">that powers it.</span></h2>
              <p className="mt-6 text-base leading-8 text-white/75">
                Tell us what you're considering and we'll walk you through the opportunity: sites, equipment, costs and how returns are shared.
              </p>
              <div className="mt-8 rounded-2xl border border-white/15 p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#E0C791]">EMC³ Corp</p>
                <ul className="mt-3 grid gap-3 text-sm text-white/80">
                  <li className="flex items-center gap-3"><Gauge aria-hidden="true" className="h-4 w-4 text-[#D3BC8D]" /><a className="underline underline-offset-4" href={EMC3.site} target="_blank" rel="noopener noreferrer">emc3corp.com</a></li>
                  <li className="flex items-center gap-3"><Mail aria-hidden="true" className="h-4 w-4 text-[#D3BC8D]" /><a className="underline underline-offset-4" href={`mailto:${EMC3.email}`}>{EMC3.email}</a></li>
                  <li className="flex items-center gap-3"><Phone aria-hidden="true" className="h-4 w-4 text-[#D3BC8D]" /><a className="underline underline-offset-4" href={EMC3.phoneHref}>{EMC3.phone}</a></li>
                  <li className="flex items-center gap-3"><MapPin aria-hidden="true" className="h-4 w-4 text-[#D3BC8D]" />{EMC3.address}</li>
                </ul>
              </div>
            </ScrollReveal>
            <ScrollReveal preset="soft" delay={0.08}><InterestForm /></ScrollReveal>
          </div>
          <p className="mx-auto mt-12 max-w-7xl text-xs leading-5 text-white/45">
            Golden Luxury Auto and EMC³ Corp are independent companies. This page is general information, not an offer to sell or a
            solicitation to buy any security or investment. Figures are examples, not projections or promises of returns. Images are
            concept designs.
          </p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
