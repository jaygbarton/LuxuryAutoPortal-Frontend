/**
 * One-Way Rentals: cars that need moving between cities, offered to drivers
 * from $1 a day. This file is the section's own router.
 *
 * The whole section follows one switch, Developer > Public Pages >
 * "One-Way Rentals" (/one-way-rentals). While it is off, visitors see the
 * site's usual "under maintenance" page and the server answers nobody but a
 * super admin, who can look around by opening /one-way-rentals?devPreview=1
 * once (the preview then stays on for that browser tab).
 */
import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { Link, Redirect, Route, Switch, useLocation } from "wouter";
import { PublicPageGate, usePublicPageStatus } from "@/components/public-page-gate";
import { Loading, OneWayPage, goldButton } from "@/components/one-way-rentals/layout";
import { OWR } from "@/lib/oneWayRentals/api";

const Home = lazy(() => import("./home"));
const Trips = lazy(() => import("./trips"));
const TripDetail = lazy(() => import("./trip-detail"));
const Book = lazy(() => import("./book"));
const ListYourVehicle = lazy(() => import("./list-your-vehicle"));
const HowItWorks = lazy(() => import("./how-it-works"));
const Terms = lazy(() => import("./terms"));
const Privacy = lazy(() => import("./privacy"));
const About = lazy(() => import("./about"));
const Contact = lazy(() => import("./contact"));
const MyTrips = lazy(() => import("./my-trips"));
const Account = lazy(() => import("./account"));
const Supplier = lazy(() => import("./supplier"));
const Notifications = lazy(() => import("./notifications"));

export const ONE_WAY_RENTALS_PATH = "/one-way-rentals";
const PREVIEW_KEY = "owr-preview";
const previewing = () => {
  try {
    if (new URLSearchParams(window.location.search).get("devPreview") === "1") window.sessionStorage.setItem(PREVIEW_KEY, "1");
    return window.sessionStorage.getItem(PREVIEW_KEY) === "1";
  } catch { return false; }
};

function Gate({ children }: { children: ReactNode }) {
  const { data } = usePublicPageStatus(ONE_WAY_RENTALS_PATH);
  // A super admin who asked for the preview keeps it while moving between the section's pages.
  if (data && !data.isPublic && data.canPreview && previewing()) return <>{children}</>;
  return <PublicPageGate path={ONE_WAY_RENTALS_PATH}>{children}</PublicPageGate>;
}

function NotFound() {
  return (
    <OneWayPage title="Page not found | Golden Luxury Auto" description="One-way vehicle relocations from Golden Luxury Auto.">
      <div className="mx-auto max-w-xl px-5 py-24 text-center">
        <h1 className="font-serif text-4xl font-light">Page not found</h1>
        <p className="mt-4 text-[#625C50]">That page isn't part of One-Way Rentals.</p>
        <div className="mt-7 flex justify-center"><Link href={OWR.trips} className={goldButton}>Find a trip</Link></div>
      </div>
    </OneWayPage>
  );
}

/** Each page starts at the top; a link to a part of a page (#faq) is left to that page. */
function ScrollToTop() {
  const [location] = useLocation();
  useEffect(() => { if (!window.location.hash) window.scrollTo(0, 0); }, [location]);
  return null;
}

export default function OneWayRentalsSection() {
  const [location] = useLocation();
  // The staff screen used to live here. It is now in the staff portal under Operations; old links still land there.
  if (location === "/one-way-rentals/admin") return <Redirect to={OWR.admin} replace />;
  return (
    <Gate>
      <ScrollToTop />
      <Suspense fallback={<div className="min-h-screen bg-[#FBF9F4] pt-24"><Loading /></div>}>
        <Switch>
          <Route path={OWR.home} component={Home} />
          <Route path={OWR.trips} component={Trips} />
          <Route path="/one-way-rentals/trips/:id" component={TripDetail} />
          <Route path="/one-way-rentals/book/:id" component={Book} />
          <Route path={OWR.listYourVehicle} component={ListYourVehicle} />
          <Route path={OWR.howItWorks} component={HowItWorks} />
          <Route path={OWR.terms} component={Terms} />
          <Route path={OWR.privacy} component={Privacy} />
          <Route path={OWR.about} component={About} />
          <Route path={OWR.contact} component={Contact} />
          <Route path={OWR.myTrips} component={MyTrips} />
          <Route path={OWR.account} component={Account} />
          <Route path={OWR.supplier} component={Supplier} />
          <Route path={OWR.notifications} component={Notifications} />
          <Route component={NotFound} />
        </Switch>
      </Suspense>
    </Gate>
  );
}
