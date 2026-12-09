/**
 * For vehicle owners and fleets: what One-Way Rentals does for them, and the
 * application to become a supplier. Applying needs a signed-in person, and our
 * staff approve each application before the owner can post trips.
 */
import { useState, type ChangeEvent, type FormEvent } from "react";
import { Link } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Eyebrow, Loading, OneWayPage, PageHeader, StatusBadge, card, fieldClass, goldButton, outlineButton, smallGold } from "@/components/one-way-rentals/layout";
import { cn } from "@/lib/utils";
import { BRAND, OWR, owr, owrKeys, signInHref, signUpHref, useOwrMe, type AccountStatus } from "@/lib/oneWayRentals/api";

type MyApplication = { id: number; companyName: string; status: AccountStatus; createdAt: string | null };
const EMPTY = { companyName: "", contactName: "", phone: "", website: "", city: "", fleetSize: "", message: "" };

function ApplicationForm() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof EMPTY) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [key]: event.target.value });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await owr("/owner-applications", "POST", Object.fromEntries(Object.entries(f).map(([key, value]) => [key, value.trim()])));
      toast({ title: "Application sent!" });
      // The page now shows the application's status in place of the form.
      await queryClient.invalidateQueries({ queryKey: owrKeys.application });
      void queryClient.invalidateQueries({ queryKey: owrKeys.me });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Something went wrong. Please try again.";
      toast({ title: message, variant: "destructive" });
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  const input = cn(fieldClass, "mt-1");
  return (
    <form className="space-y-4" onSubmit={submit} data-testid="owr-application-form">
      <label className="block text-sm font-medium">Company / host name
        <Input required maxLength={120} autoComplete="organization" value={f.companyName} onChange={set("companyName")} className={input} data-testid="owr-application-company" />
      </label>
      <label className="block text-sm font-medium">Contact name
        <Input required maxLength={100} autoComplete="name" value={f.contactName} onChange={set("contactName")} className={input} data-testid="owr-application-contact" />
      </label>
      <label className="block text-sm font-medium">Phone
        <Input required type="tel" minLength={7} maxLength={30} autoComplete="tel" value={f.phone} onChange={set("phone")} className={input} data-testid="owr-application-phone" />
      </label>
      <label className="block text-sm font-medium">Website or Turo profile
        <Input maxLength={200} value={f.website} onChange={set("website")} className={input} data-testid="owr-application-website" />
      </label>
      <label className="block text-sm font-medium">Home city
        <Input maxLength={100} value={f.city} onChange={set("city")} className={input} data-testid="owr-application-city" />
      </label>
      <label className="block text-sm font-medium">Fleet size
        <Input maxLength={40} value={f.fleetSize} onChange={set("fleetSize")} className={input} data-testid="owr-application-fleet" />
      </label>
      <label className="block text-sm font-medium">Typical routes you need moved
        <Textarea maxLength={2000} value={f.message} onChange={set("message")} className="mt-1 border-[#D9CEB8] bg-white text-[#171717]" data-testid="owr-application-message" />
      </label>
      {error && <p role="alert" className="text-sm font-medium text-red-700" data-testid="owr-application-error">{error}</p>}
      <button type="submit" disabled={busy} className={smallGold} data-testid="owr-application-submit">Apply</button>
    </form>
  );
}

/** What goes where the form is: the form, the application's status, or a prompt to sign in. */
function Apply() {
  const { data: me, isLoading: checkingAccount } = useOwrMe();
  const { data: application, isLoading: checkingApplication, isError, refetch } = useQuery({
    queryKey: [...owrKeys.application, "status"],
    enabled: !!me && !me.roles.owner,
    queryFn: async () => (await owr<{ application: MyApplication | null }>("/owner-applications/mine")).application,
  });

  if (checkingAccount) return <Loading />;
  if (!me) return (
    <div data-testid="owr-application-sign-in">
      <p className="text-[#625C50]">Use your Golden Luxury Auto account, or create a free guest account. One sign-in works across the site.</p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <a href={signInHref(OWR.listYourVehicle)} className={goldButton} data-testid="owr-application-sign-in-link">Sign in to apply</a>
        <a href={signUpHref(OWR.listYourVehicle)} className={outlineButton} data-testid="owr-application-sign-up-link">Create a guest account</a>
      </div>
    </div>
  );
  if (me.roles.owner) return <Link href={OWR.supplier} className={goldButton} data-testid="owr-application-dashboard">Open supplier dashboard</Link>;
  if (checkingApplication) return <Loading />;
  if (isError) return (
    <div role="alert" className="space-y-4" data-testid="owr-application-load-error">
      <p className="text-[#625C50]">We couldn't check your application. Please try again in a moment.</p>
      <button type="button" className={smallGold} onClick={() => { void refetch(); }}>Retry</button>
    </div>
  );
  if (application) return (
    <div role="status" data-testid="owr-application-status">
      <p>Your application for <b>{application.companyName}</b> is <StatusBadge status={application.status} /></p>
      {application.status === "pending" && <p className="mt-3 text-sm text-[#625C50]">It's with our team for review.</p>}
      {application.status === "approved" && <Link href={OWR.supplier} className={cn(goldButton, "mt-6")} data-testid="owr-application-dashboard">Open supplier dashboard</Link>}
    </div>
  );
  return <ApplicationForm />;
}

export default function ListYourVehicle() {
  return (
    <OneWayPage testId="page-owr-list-your-vehicle" title={`List your vehicle | ${BRAND.name}`} description="Rental companies, Turo hosts and owners: get vehicles moved one-way by vetted drivers.">
      <PageHeader eyebrow="For owners & fleets" title="Get your vehicles moved for less">List one-way trips, approve vetted drivers, and track every pickup and drop-off.</PageHeader>
      <div className="mx-auto grid max-w-5xl gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14">
        <div>
          <Eyebrow>For owners</Eyebrow>
          <p className="font-serif text-2xl font-light leading-snug">For rental companies, Turo hosts &amp; owners. List your one-way trip and a vetted driver moves it for you — usually for less than the cost of fuel.</p>
          <p className="mt-5 leading-7 text-[#625C50]">Apply as a supplier, post trips, approve paid driver requests, and mark pickup and drop-off complete.</p>
        </div>
        <div className={cn(card, "p-5 sm:p-7")}><Apply /></div>
      </div>
    </OneWayPage>
  );
}
