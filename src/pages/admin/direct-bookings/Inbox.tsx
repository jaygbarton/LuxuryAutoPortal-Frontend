import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { rentalApi, wallLabel } from "@/lib/directRental";
import { Failed, Loading, openItems, PageHead, StatusBadge, TestBadge, useBookings } from "./model";
import { carFirst } from "./Trips";
import { ROOT, SELECT, when } from "./shared";

interface Message { id: number; bookingId: number | null; reference: string | null; renter: string; car: string; kind: string; label: string; audience: "renter" | "staff"; recipient: string; subject: string; lines: string[];
  status: "sent" | "failed"; error: string | null; sentBy: string | null; createdAt: string }

/** Inbox > Messages: every email sent about a direct booking, to renters and to staff, newest first. */
export function MessagesView({ tests, onOpen }: { tests: boolean; onOpen: (id: number) => void }) {
  const data = useQuery({ queryKey: [ROOT, "messages", tests], staleTime: 20_000, queryFn: () => rentalApi<{ messages: Message[] }>(`${ROOT}/host/messages${tests ? "?tests=include" : ""}`) });
  const [search, setSearch] = useState("");
  const [to, setTo] = useState("");
  const text = search.trim().toLowerCase();
  const rows = (data.data?.messages ?? []).filter(m => (!to || (to === "failed" ? m.status === "failed" : m.audience === to))
    && (!text || `${m.subject} ${m.renter} ${m.reference ?? ""} ${m.recipient} ${m.label} ${m.car}`.toLowerCase().includes(text)));
  return (
    <div className="space-y-4" data-messages>
      <PageHead title="Messages">Every email sent about a direct booking, newest first. To write to a renter, open their trip and use "Send email".</PageHead>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[12rem] flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search messages" placeholder="Search by renter, reference or subject" className="pl-9" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <select aria-label="Which messages" className={SELECT} value={to} onChange={e => setTo(e.target.value)}>
          <option value="">All messages</option><option value="renter">To renters</option><option value="staff">To staff</option><option value="failed">Not sent</option>
        </select>
      </div>
      {data.isLoading ? <Loading what="messages" /> : data.isError ? <Failed error={data.error} retry={() => void data.refetch()} />
        : rows.length === 0 ? <p className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">{data.data?.messages.length ? "No messages match." : "No emails have been sent yet."}</p> : (
          <ul className="space-y-2" data-message-list>
            {rows.map(m => (
              <li key={m.id} className="rounded-lg border bg-card p-3">
                <details>
                  <summary className="cursor-pointer text-sm">
                    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 align-top">
                      <span className="font-medium">{m.label}</span>
                      <Badge variant="outline" className={m.status === "failed" ? "border-red-400 text-red-500" : "border-emerald-500 text-emerald-600"}>{m.status === "failed" ? "Not sent" : "Sent"}</Badge>
                      <span className="text-xs text-muted-foreground">{when(m.createdAt)} · {m.audience === "staff" ? "to staff" : `to ${m.recipient}`} · {m.sentBy ? `by ${m.sentBy}` : "automatic"}</span>
                    </span>
                    <span className="mt-1 block break-words">{m.subject}</span>
                    {m.reference && <span className="block text-xs text-muted-foreground">{[m.renter, m.reference, m.car].filter(Boolean).join(" · ")}</span>}
                  </summary>
                  <div className="mt-2 space-y-1.5 border-t pt-2 text-sm">
                    {m.error && <p role="alert" className="text-destructive">Could not be sent: {m.error}</p>}
                    {m.lines.map((line, i) => <p key={i} className="break-words text-muted-foreground">{line}</p>)}
                    {m.bookingId != null && <Button size="sm" variant="outline" className="min-h-10" onClick={() => onOpen(m.bookingId!)}>Open trip {m.reference}</Button>}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

/** Inbox > Notifications: booked rentals with something still for staff to do, soonest pick-up first. */
export function NotificationsView({ tests, onOpen }: { tests: boolean; onOpen: (id: number) => void }) {
  const list = useBookings(tests);
  const rows = (list.data?.bookings ?? []).filter(row => openItems(row).length > 0).sort((a, b) => a.start.localeCompare(b.start));
  return (
    <div className="space-y-4" data-notifications>
      <PageHead title="Notifications">Booked rentals with something still open, soonest pick-up first. Staff are also emailed two days before a pick-up that still has open checks.</PageHead>
      {list.isLoading ? <Loading what="notifications" /> : list.isError ? <Failed error={list.error} retry={() => void list.refetch()} />
        : rows.length === 0 ? <p className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">Nothing to do. Every booked rental has its checks, payment and agreement in order.</p> : (
          <ul className="space-y-2" data-rental-list>
            {rows.map(row => (
              <li key={row.id}>
                <button type="button" onClick={() => onOpen(row.id)} className="grid w-full gap-x-6 gap-y-2 rounded-lg border bg-card p-4 text-left hover:border-primary md:grid-cols-[1.2fr_1.3fr_1.6fr_auto] md:items-center">
                  <span className="min-w-0"><span className="block truncate font-medium">{row.customer || "No name yet"}</span><span className="block truncate text-xs text-muted-foreground">{row.reference}{row.phone ? ` · ${row.phone}` : ""}</span></span>
                  <span className="min-w-0 text-sm"><span className="block truncate">{carFirst(row.car)}</span><span className="block text-xs text-muted-foreground">{wallLabel(row.start)} → {wallLabel(row.end)}</span></span>
                  <span className="flex flex-wrap gap-1.5">{openItems(row).map(item => <span key={item} className="rounded-full border border-amber-500/60 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400">{item}</span>)}</span>
                  <span className="flex items-center gap-2">{row.isTest && <TestBadge />}<StatusBadge status={row.status} /></span>
                </button>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
