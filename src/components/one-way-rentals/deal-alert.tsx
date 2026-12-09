/**
 * Saves the route someone would like to drive, with their email. Email alerts
 * are not sent yet (the form says so); staff see saved routes in the admin inbox.
 */
import { useState, type FormEvent } from "react";
import { BellRing, ShieldCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { fieldClass, smallGold } from "@/components/one-way-rentals/layout";
import { cn } from "@/lib/utils";
import { owr } from "@/lib/oneWayRentals/api";

/** The same height at every width, so a field lines up with the button beside it. */
const field = cn(fieldClass, "sm:h-11");
const SAVED = "Your route preference has been saved. Email alerts aren't active yet.";
const FAILED = "Couldn't save your alert. Check your email and try again.";

export function DealAlert({ compact, initial }: { compact?: boolean; initial?: { from?: string; to?: string } }) {
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [from, setFrom] = useState(initial?.from ?? "");
  const [to, setTo] = useState(initial?.to ?? "");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"saved" | "failed" | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      await owr("/alerts", "POST", { email: email.trim(), fromCity: from.trim(), toCity: to.trim() });
      toast({ title: SAVED });
      setResult("saved");
      setEmail(""); setFrom(""); setTo("");
    } catch {
      toast({ title: FAILED, variant: "destructive" });
      setResult("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} data-testid="owr-deal-alert-form"
      className={cn("space-y-3 text-left", !compact && "mt-10 rounded-2xl border border-[#D9C79C] bg-[#F8F3E8] p-5 sm:p-6")}>
      <div className="flex items-center gap-2 font-semibold text-[#242019]"><BellRing aria-hidden="true" className="h-4 w-4 shrink-0 text-[#96712D]" /> Get deal alerts for your route</div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input aria-label="From city" placeholder="From city" value={from} onChange={event => setFrom(event.target.value)} maxLength={80} className={field} data-testid="owr-deal-alert-from" />
        <Input aria-label="To city" placeholder="To city" value={to} onChange={event => setTo(event.target.value)} maxLength={80} className={field} data-testid="owr-deal-alert-to" />
      </div>
      {/* One column on a phone and in the narrow filter column; side by side where there is room. */}
      <div className={cn("flex flex-col gap-2", !compact && "sm:flex-row")}>
        <Input type="email" required aria-label="Email" autoComplete="email" placeholder="you@email.com" value={email} onChange={event => setEmail(event.target.value)} maxLength={255} className={field} data-testid="owr-deal-alert-email" />
        <button type="submit" className={cn(smallGold, "shrink-0")} disabled={busy} data-testid="owr-deal-alert-submit">Notify me</button>
      </div>
      {result === "saved" && <p role="status" className="text-sm font-medium text-emerald-800" data-testid="owr-deal-alert-saved">{SAVED}</p>}
      {result === "failed" && <p role="alert" className="text-sm font-medium text-red-700" data-testid="owr-deal-alert-error">{FAILED}</p>}
      {!compact && <p className="flex items-center gap-1 text-xs text-[#625C50]"><ShieldCheck aria-hidden="true" className="h-3 w-3" /> Email alerts aren't active yet.</p>}
    </form>
  );
}
