import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Mail, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { rentalApi } from "@/lib/directRental";
import { ROOT, SELECT, when, type TuroConflict, type TuroJob } from "./shared";

interface EmailRecord { id: number; kind: string; label: string; audience: "renter" | "staff"; recipient: string; subject: string; lines: string[]; status: "sent" | "failed"; error: string | null; sentBy: string | null; createdAt: string }
interface Preview { to: string; subject: string; lines: string[]; link?: { label: string; url: string } }
/** `conflicts`: Turo trips that hold this booking's car at the same time, or too close to it. Neither side is ever cancelled for it. */
export interface BookingEmailsData { emails: EmailRecord[]; sendable: { kind: string; label: string }[]; turo: TuroJob[]; conflicts?: TuroConflict[] }
export const emailsKey = (id: number) => [ROOT, "emails", id];
// Read again each time the booking is opened: a Turo trip may have arrived, moved or been cancelled since the last look.
export const useBookingEmails = (id: number) => useQuery({ queryKey: emailsKey(id), queryFn: () => rentalApi<BookingEmailsData>(`${ROOT}/${id}/emails`), refetchOnMount: "always" });

const NEEDS_REASON = ["insurance_rejected", "license_rejected"];

/** Every email sent about one booking, and a form to send the renter another. */
export function BookingEmails({ id, renterEmail }: { id: number; renterEmail: string }) {
  const { toast } = useToast();
  const client = useQueryClient();
  const data = useBookingEmails(id);
  const [kind, setKind] = useState("message");
  const [reason, setReason] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const input = () => ({ kind, ...(NEEDS_REASON.includes(kind) && reason.trim() ? { reason: reason.trim() } : {}), ...(kind === "message" ? { subject: subject.trim() || undefined, body: body.trim() } : {}) });
  const edited = () => setPreview(null);
  const look = useMutation({
    mutationFn: () => rentalApi<Preview>(`${ROOT}/${id}/emails/preview`, "POST", input()),
    onSuccess: setPreview,
    onError: (error: Error) => toast({ title: "Could not preview", description: error.message, variant: "destructive" }),
  });
  const send = useMutation({
    mutationFn: () => rentalApi<{ emails: EmailRecord[] }>(`${ROOT}/${id}/emails`, "POST", input()),
    onSuccess: result => {
      client.setQueryData<BookingEmailsData>(emailsKey(id), current => (current ? { ...current, emails: result.emails } : current));
      toast({ title: "Email sent", description: `To ${renterEmail}` }); setPreview(null); setReason(""); setSubject(""); setBody("");
    },
    onError: (error: Error) => { toast({ title: "Email not sent", description: error.message, variant: "destructive" }); void data.refetch(); },
  });
  const ready = !!renterEmail && (kind !== "message" || body.trim().length > 0);

  return (
    <div className="space-y-6" data-booking-emails>
      <section className="rounded-md border p-4">
        <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold"><Mail className="h-4 w-4" />Email the renter</h3>
        <p className="mb-3 text-xs text-muted-foreground">{renterEmail ? `Goes to ${renterEmail}, with a button back to their booking.` : "This booking has no email address for the renter yet."}</p>
        <div className="grid gap-3">
          <label className="text-xs text-muted-foreground">Email
            <select aria-label="Email to send" className={`${SELECT} mt-1 block w-full text-foreground`} value={kind} onChange={e => { setKind(e.target.value); edited(); }}>
              {(data.data?.sendable ?? [{ kind: "message", label: "Message from staff" }]).map(option => <option key={option.kind} value={option.kind}>{option.label}</option>)}
            </select></label>
          {NEEDS_REASON.includes(kind) && (
            <label className="text-xs text-muted-foreground">What was wrong (the renter reads this)
              <Input aria-label="What was wrong" value={reason} maxLength={500} placeholder="For example: the policy expired on Dec 1." onChange={e => { setReason(e.target.value); edited(); }} className="mt-1 text-foreground" /></label>
          )}
          {kind === "message" && (
            <>
              <label className="text-xs text-muted-foreground">Subject
                <Input aria-label="Subject" value={subject} maxLength={150} placeholder="A message about your rental" onChange={e => { setSubject(e.target.value); edited(); }} className="mt-1 text-foreground" /></label>
              <label className="text-xs text-muted-foreground">Message
                <Textarea aria-label="Message" value={body} maxLength={4000} onChange={e => { setBody(e.target.value); edited(); }} className="mt-1 min-h-28 text-foreground" /></label>
            </>
          )}
        </div>
        {preview && (
          <div className="mt-3 rounded-md border bg-muted/40 p-3 text-sm" data-email-preview>
            <p className="text-xs text-muted-foreground">To {preview.to || "—"}</p>
            <p className="mt-1 font-medium">{preview.subject}</p>
            <div className="mt-2 space-y-1.5">{preview.lines.map((line, i) => <p key={i}>{line}</p>)}</div>
            {preview.link && <p className="mt-2 text-xs text-muted-foreground">Button: {preview.link.label}</p>}
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" disabled={!ready || look.isPending} onClick={() => look.mutate()}>{look.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Preview</Button>
          <Button disabled={!ready || !preview || send.isPending} onClick={() => send.mutate()}>{send.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Send email</Button>
          {!preview && ready && <span className="self-center text-xs text-muted-foreground">Preview it first.</span>}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold">Emails sent about this booking</h3>
        {data.isLoading ? <p className="flex items-center text-sm text-muted-foreground" role="status"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading…</p>
          : data.isError ? <p role="alert" className="text-sm text-destructive">{(data.error as Error).message} <button type="button" className="underline" onClick={() => void data.refetch()}>Retry</button></p>
          : !data.data?.emails.length ? <p className="text-sm text-muted-foreground">Nothing has been sent yet.</p> : (
            <ul className="space-y-2" data-email-list>
              {data.data.emails.map(email => (
                <li key={email.id} className="rounded-md border p-3">
                  <details>
                    <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      <span className="font-medium">{email.label}</span>
                      <Badge variant="outline" className={email.status === "failed" ? "border-red-400 text-red-500" : "border-emerald-500 text-emerald-600"}>{email.status === "failed" ? "Not sent" : "Sent"}</Badge>
                      <span className="text-xs text-muted-foreground">{email.audience === "staff" ? "To staff" : `To ${email.recipient}`} · {when(email.createdAt)} · {email.sentBy ? `by ${email.sentBy}` : "automatic"}</span>
                    </summary>
                    <div className="mt-2 space-y-1.5 border-t pt-2 text-sm">
                      {email.error && <p role="alert" className="text-destructive">Could not be sent: {email.error}</p>}
                      <p className="font-medium">{email.subject}</p>
                      {email.lines.map((line, i) => <p key={i} className="break-words text-muted-foreground">{line}</p>)}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}
