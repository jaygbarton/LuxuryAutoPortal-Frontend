/**
 * The frame every One-Way Rentals page sits in: the main site's header and
 * footer, a slim menu for the section, and the shared pieces pages reuse
 * (headings, status labels, the sign-in prompt).
 */
import { useEffect, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { Bell, Loader2 } from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { cn } from "@/lib/utils";
import { OWR, signInHref, signUpHref, useOwrMe, type Me } from "@/lib/oneWayRentals/api";

/** Buttons in the main site's public style. */
export const goldButton = "gla-public-button bg-[#D3BC8D] text-[#201B12] hover:bg-[#E3CCA0] disabled:cursor-not-allowed disabled:opacity-60";
export const outlineButton = "gla-public-button border border-[#CDBE9F] bg-white text-[#242019] hover:bg-[#F6F0E2] disabled:cursor-not-allowed disabled:opacity-60";
export const darkOutlineButton = "gla-public-button border border-white/40 text-white hover:bg-white/10";
/** Smaller buttons for forms, lists and dashboards. */
export const smallGold = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-[#D3BC8D] px-4 text-sm font-semibold text-[#201B12] transition hover:bg-[#E3CCA0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B08A45] disabled:cursor-not-allowed disabled:opacity-60";
export const smallOutline = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-[#CDBE9F] bg-white px-4 text-sm font-semibold text-[#242019] transition hover:bg-[#F6F0E2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B08A45] disabled:cursor-not-allowed disabled:opacity-60";
export const smallDanger = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 transition hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400 disabled:cursor-not-allowed disabled:opacity-60";
/** A white card on the cream page background. */
export const card = "rounded-2xl border border-[#E3DACA] bg-white";
export const fieldClass = "h-11 border-[#D9CEB8] bg-white text-[#171717]";

export function usePageMeta(title: string, description: string) {
  useEffect(() => {
    const previousTitle = document.title;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const previousDescription = meta?.content;
    document.title = title;
    if (meta) meta.content = description;
    return () => { document.title = previousTitle; if (meta && previousDescription !== undefined) meta.content = previousDescription; };
  }, [title, description]);
}

export function Eyebrow({ children, tone = "light", center = false }: { children: ReactNode; tone?: "light" | "dark"; center?: boolean }) {
  return (
    <p className={cn("mb-4 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.18em]", tone === "dark" ? "text-[#E0C791]" : "text-[#795B26]", center && "justify-center")}>
      <span aria-hidden="true" className={cn("h-px w-9", tone === "dark" ? "bg-[#D3BC8D]" : "bg-[#B19052]")} />{children}
    </p>
  );
}

const PUBLIC_LINKS = [
  { href: OWR.home, label: "Overview" },
  { href: OWR.trips, label: "Find a Trip" },
  { href: OWR.howItWorks, label: "How It Works" },
  { href: OWR.listYourVehicle, label: "List Your Vehicle" },
  { href: OWR.faq, label: "FAQ" },
  { href: OWR.dealAlerts, label: "Deal Alerts" },
  { href: OWR.terms, label: "Terms" },
];

/** The section's own menu, under the main site header. Scrolls sideways on a phone. */
function SectionNav({ me }: { me: Me | null | undefined }) {
  const [location] = useLocation();
  const active = (href: string) => !href.includes("#") && (href === OWR.home ? location === OWR.home : location === href || location.startsWith(`${href}/`));
  const link = (href: string, label: ReactNode, key: string) => {
    const className = cn("flex min-h-11 shrink-0 items-center whitespace-nowrap border-b-2 px-1 text-sm font-medium transition-colors", active(href) ? "border-[#B08A45] text-[#795B26]" : "border-transparent text-[#4A4A4A] hover:text-[#795B26]");
    // A link to part of a page (#faq), or to the site's sign-in pages, is a plain link so the browser handles it.
    return href.includes("#") || !href.startsWith(OWR.home)
      ? <a key={key} href={href} className={className} data-testid={`owr-nav-${key}`}>{label}</a>
      : <Link key={key} href={href} aria-current={active(href) ? "page" : undefined} className={className} data-testid={`owr-nav-${key}`}>{label}</Link>;
  };
  const next = location.startsWith(OWR.home) ? location : OWR.myTrips;
  return (
    <nav aria-label="One-Way Rentals" className="mt-[68px] border-b border-[#E8DDC8] bg-[#FBF9F4]" data-testid="owr-section-nav">
      <div className="mx-auto flex max-w-7xl items-center gap-5 overflow-x-auto px-5 sm:px-8 [scrollbar-width:thin]">
        <span className="hidden shrink-0 font-serif text-base text-[#242019] lg:block">One-Way Rentals</span>
        <span aria-hidden="true" className="hidden h-5 w-px shrink-0 bg-[#D9CEB8] lg:block" />
        {PUBLIC_LINKS.map(l => link(l.href, l.label, l.label.toLowerCase().replace(/[^a-z]+/g, "-")))}
        <span aria-hidden="true" className="h-5 w-px shrink-0 bg-[#D9CEB8] lg:ml-auto" />
        {me ? <>
          {link(OWR.myTrips, "My trips", "my-trips")}
          {link(OWR.account, "Driver profile", "account")}
          {me.roles.owner && link(OWR.supplier, "Supplier dashboard", "supplier")}
          {me.roles.admin && link(OWR.admin, "Admin", "admin")}
          {link(OWR.notifications, <span className="relative flex items-center gap-1.5"><Bell aria-hidden="true" className="h-4 w-4" />Notifications
            {me.unread > 0 && <span className="rounded-full bg-[#B08A45] px-1.5 text-[11px] font-semibold leading-5 text-white" data-testid="owr-unread">{me.unread}</span>}</span>, "notifications")}
        </> : me === null ? <>
          {link(signInHref(next), "Sign in", "sign-in")}
          {link(signUpHref(next), "Create account", "sign-up")}
        </> : null}
      </div>
    </nav>
  );
}

/** A One-Way Rentals page: site header, section menu, the page, site footer. */
export function OneWayPage({ title, description, children, testId }: { title: string; description: string; children: ReactNode; testId?: string }) {
  usePageMeta(title, description);
  const { data: me } = useOwrMe();
  return (
    <div className="min-h-screen bg-[#FBF9F4]">
      <Navbar />
      <SectionNav me={me} />
      <main className="text-[#242019]" data-testid={testId}>{children}</main>
      <Footer />
    </div>
  );
}

/** The heading band at the top of an inner page. */
export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <div className="border-b border-[#E8DDC8] bg-[#F6F1E6]">
      <div className="mx-auto max-w-7xl px-5 py-12 text-center sm:px-8 sm:py-16">
        {eyebrow && <Eyebrow center>{eyebrow}</Eyebrow>}
        <h1 className="font-serif text-4xl font-light leading-[1.1] text-[#242019] sm:text-5xl">{title}</h1>
        {children && <div className="mx-auto mt-4 max-w-2xl text-base leading-7 text-[#625C50]">{children}</div>}
      </div>
    </div>
  );
}

/** Long-form text: terms, privacy, about. */
export function Prose({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-3xl space-y-5 px-5 py-12 leading-relaxed text-[#3D382F] sm:px-8 [&_a]:text-[#795B26] [&_a]:underline [&_h2]:mt-10 [&_h2]:font-serif [&_h2]:text-2xl [&_h2]:text-[#242019]">{children}</div>;
}

const STATUS_STYLES: Record<string, string> = {
  pending: "border-amber-300 bg-amber-50 text-amber-900",
  approved: "border-emerald-300 bg-emerald-50 text-emerald-800",
  declined: "border-red-200 bg-red-50 text-red-700",
  cancelled: "border-[#DDD6C8] bg-[#F1EDE4] text-[#625C50]",
  suspended: "border-red-200 bg-red-50 text-red-700",
  in_progress: "border-sky-300 bg-sky-50 text-sky-800",
  completed: "border-[#242019] bg-[#242019] text-white",
  open: "border-[#D9C79C] bg-[#F8F3E8] text-[#6B501F]",
  booked: "border-[#242019] bg-[#242019] text-white",
  closed: "border-[#DDD6C8] bg-[#F1EDE4] text-[#625C50]",
  unpaid: "border-[#DDD6C8] bg-[#F1EDE4] text-[#625C50]",
  awaiting_payment: "border-amber-300 bg-amber-50 text-amber-900",
  paid: "border-emerald-300 bg-emerald-50 text-emerald-800",
};
export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize", STATUS_STYLES[status] ?? STATUS_STYLES.closed)} data-status={status}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <div className="flex items-center justify-center gap-3 px-5 py-20 text-sm text-[#625C50]" role="status"><Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-[#B08A45]" />{label}</div>;
}

/** Shown when one trip can't be shown: it failed to load, or it is no longer offered. */
export function TripLoadState({ error, retry }: { error: boolean; retry: () => void }) {
  return (
    <div className="mx-auto max-w-xl space-y-4 px-5 py-20 text-center">
      <h1 className="font-serif text-3xl font-light">{error ? "This trip couldn't load" : "This deal is no longer available"}</h1>
      <p className="text-[#625C50]">{error ? "Please try again in a moment." : "Browse the latest trips to find another drive."}</p>
      <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
        {error && <button type="button" className={smallGold} onClick={retry}>Retry</button>}
        <Link href={OWR.trips} className={smallOutline}>Browse other deals</Link>
      </div>
    </div>
  );
}

/**
 * Wraps a page that needs a signed-in person. Sign-in and sign-up are the
 * website's own pages; both come straight back here afterwards.
 */
export function RequireSignIn({ children, need }: { children: (me: Me) => ReactNode; need?: "owner" | "admin" }) {
  const { data: me, isLoading, isError, refetch } = useOwrMe();
  const [location] = useLocation();
  if (isLoading) return <Loading />;
  if (isError) return (
    <div className="mx-auto max-w-xl space-y-4 px-5 py-20 text-center">
      <h1 className="font-serif text-3xl font-light">We couldn't check your account</h1>
      <p className="text-[#625C50]">Please try again in a moment.</p>
      <button type="button" className={smallGold} onClick={() => refetch()}>Retry</button>
    </div>
  );
  if (!me) return (
    <div className="mx-auto max-w-xl px-5 py-20 text-center" data-testid="owr-sign-in-needed">
      <Eyebrow center>One-Way Rentals</Eyebrow>
      <h1 className="font-serif text-3xl font-light sm:text-4xl">Sign in to continue</h1>
      <p className="mt-4 text-[#625C50]">Use your Golden Luxury Auto account, or create a free guest account. One sign-in works across the site.</p>
      <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <a href={signInHref(location)} className={goldButton} data-testid="owr-sign-in">Sign in</a>
        <a href={signUpHref(location)} className={outlineButton} data-testid="owr-sign-up">Create a guest account</a>
      </div>
    </div>
  );
  if ((need === "owner" && !me.roles.owner) || (need === "admin" && !me.roles.admin)) return (
    <div className="mx-auto max-w-xl px-5 py-20 text-center" data-testid="owr-no-access">
      <h1 className="font-serif text-3xl font-light">{need === "admin" ? "This page is for Golden Luxury Auto staff" : "This page is for approved vehicle owners"}</h1>
      <p className="mt-4 text-[#625C50]">{need === "admin" ? "Your account doesn't have access to it." : "Apply to list your vehicle and we'll review your application."}</p>
      <div className="mt-7 flex justify-center"><Link href={need === "admin" ? OWR.home : OWR.listYourVehicle} className={goldButton}>{need === "admin" ? "Back to One-Way Rentals" : "List your vehicle"}</Link></div>
    </div>
  );
  return <>{children(me)}</>;
}
