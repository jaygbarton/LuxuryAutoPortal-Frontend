/** Contact: our email and phone, and a message form that lands in the staff inbox. */
import { useState, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { OneWayPage, PageHeader, card, fieldClass, smallGold } from "@/components/one-way-rentals/layout";
import { cn } from "@/lib/utils";
import { BRAND, owr } from "@/lib/oneWayRentals/api";

const EMPTY = { name: "", email: "", message: "" };
const contactLink = "inline-flex min-h-11 items-center font-medium text-[#795B26] underline underline-offset-4";

export default function Contact() {
  const { toast } = useToast();
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ sent: boolean; reason?: string } | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      await owr("/messages", "POST", { name: f.name.trim(), email: f.email.trim(), message: f.message.trim() });
      toast({ title: "Message sent!" });
      setResult({ sent: true });
      setF(EMPTY);
    } catch (error) {
      const reason = error instanceof Error ? error.message : undefined;
      toast({ title: "Couldn't send", description: reason, variant: "destructive" });
      setResult({ sent: false, reason });
    } finally {
      setBusy(false);
    }
  }

  return (
    <OneWayPage testId="page-owr-contact" title={`Contact | ${BRAND.name}`} description={`Get in touch with ${BRAND.name}.`}>
      <PageHeader eyebrow="Contact" title="Talk to our team">
        <span className="flex flex-col items-center justify-center gap-x-3 sm:flex-row">
          <a href={`mailto:${BRAND.email}`} className={contactLink} data-testid="owr-contact-email">{BRAND.email}</a>
          <span aria-hidden="true" className="hidden sm:inline">·</span>
          <a href={BRAND.phoneHref} className={contactLink} data-testid="owr-contact-phone">{BRAND.phone}</a>
        </span>
      </PageHeader>
      <div className="mx-auto max-w-xl px-5 py-12 sm:px-8">
        <form onSubmit={submit} className={cn(card, "space-y-4 p-5 sm:p-6")} data-testid="owr-contact-form">
          <label className="block text-sm font-medium">Name
            <Input required maxLength={100} autoComplete="name" value={f.name} onChange={event => setF({ ...f, name: event.target.value })} className={cn(fieldClass, "mt-1")} data-testid="owr-contact-name" />
          </label>
          <label className="block text-sm font-medium">Email
            <Input required type="email" maxLength={255} autoComplete="email" value={f.email} onChange={event => setF({ ...f, email: event.target.value })} className={cn(fieldClass, "mt-1")} data-testid="owr-contact-email-input" />
          </label>
          <label className="block text-sm font-medium">Message
            <Textarea required maxLength={5000} rows={6} value={f.message} onChange={event => setF({ ...f, message: event.target.value })} className="mt-1 border-[#D9CEB8] bg-white text-[#171717]" data-testid="owr-contact-message" />
          </label>
          {result?.sent && <p role="status" className="text-sm font-medium text-emerald-800" data-testid="owr-contact-sent">Message sent!</p>}
          {result && !result.sent && <p role="alert" className="text-sm font-medium text-red-700" data-testid="owr-contact-error">Couldn't send{result.reason ? `. ${result.reason}` : ""}</p>}
          <button type="submit" disabled={busy} className={smallGold} data-testid="owr-contact-submit">Send message</button>
        </form>
      </div>
    </OneWayPage>
  );
}
