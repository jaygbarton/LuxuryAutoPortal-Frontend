import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { buildApiUrl } from "@/lib/queryClient";

interface StaffMember { userId: number; employeeId: number | null; name: string; email: string }
/** `adminActions`: a full-admin key. `createdHere`: made on this screen, so it can be deleted here. */
interface HubKey { name: string; scopes: string[]; adminRead: boolean; actionsEnabled: boolean; actsAs: StaffMember | null; adminActions?: boolean; createdHere?: boolean }
/** `canCreate` comes from a server that can make keys; an older one leaves it out and the form stays hidden. */
interface KeysResponse { keys: HubKey[]; staff: StaffMember[]; limits: { requestsPerMinute: number; actionsPerMinute: number }; canCreate?: boolean }
interface HubAction { id: number; key: string; actedAs: string | null; method: string; path: string; status: number; at: string }
type KeyChange = { adminRead?: boolean; actionsEnabled?: boolean; actsAsUserId?: number | null; adminActions?: boolean };

const KEYS = ["/api/ai-hub/keys"];
const ACTIONS = ["/api/ai-hub/actions"];

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(buildApiUrl(path), { credentials: "include", ...init });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "AI key settings could not be loaded.");
  return body as T;
}

/** What a key does with its switches as they stand, in one sentence. */
export function keySummary(key: Pick<HubKey, "adminRead" | "actionsEnabled" | "actsAs" | "adminActions">): string {
  const reads = key.adminRead ? "Reads everything an admin can see" : "Reads the AI Hub summaries only";
  if (!key.actionsEnabled) return `${reads}. Cannot change anything.`;
  if (!key.actsAs) return `${reads}. Cannot change anything until you choose who it acts as.`;
  return `${reads}. Acts as ${key.actsAs.name}, with ${key.adminActions ? "an admin's" : "an employee's"} permissions.`;
}

/** The name a key is stored under: what was typed, in lower case with dashes for spaces. */
export function keyName(typed: string): string {
  return typed.trim().toLowerCase().replace(/[\s.]+/g, "-").replace(/[^a-z0-9_-]/g, "").replace(/^[-_]+/, "").slice(0, 40);
}
const KINDS = [
  { admin: false, title: "Standard", text: "Sees what an admin can see. Acts with an employee's permissions, so admin-only actions are refused." },
  { admin: true, title: "Full admin", text: "Sees what an admin can see and does what an admin can do. Give it only to an assistant you fully trust." },
] as const;

/** Makes a key. The key is shown once, here, and is never stored on this device or shown again. */
function CreateKey({ staff, taken }: { staff: StaffMember[]; taken: string[] }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [typed, setTyped] = useState("");
  const [admin, setAdmin] = useState(false);
  const [actsAs, setActsAs] = useState("");
  const [made, setMade] = useState<{ name: string; key: string } | null>(null);
  const name = keyName(typed);
  const problem = !typed.trim() ? null : name.length < 2 ? "Use at least 2 letters or numbers." : taken.includes(name) ? "A key with that name already exists." : null;
  const create = useMutation({
    mutationFn: () => request<{ name: string; key: string }>("/api/ai-hub/keys", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, admin, actsAsUserId: actsAs ? Number(actsAs) : null }) }),
    onSuccess: (result) => {
      setMade(result); setTyped(""); setAdmin(false); setActsAs("");
      void queryClient.invalidateQueries({ queryKey: KEYS });
      void queryClient.invalidateQueries({ queryKey: ["/api/ai-hub"] });
    },
  });
  const copy = async () => {
    if (!made) return;
    try { await navigator.clipboard.writeText(made.key); toast({ title: "Key copied" }); }
    catch { toast({ title: "Copy failed", description: "Select the key and copy it yourself.", variant: "destructive" }); }
  };
  const submit = (event: FormEvent) => { event.preventDefault(); if (name.length >= 2 && !problem) create.mutate(); };

  if (made) return (
    <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3" data-new-key role="status">
      <p className="font-semibold text-amber-950">Copy the key for {made.name} now</p>
      <p className="text-amber-950">It is shown only this once. We keep no copy, so a lost key cannot be recovered: delete it and create a new one.</p>
      <input readOnly value={made.key} aria-label="The new key" onFocus={(event) => event.target.select()}
        className="min-h-11 w-full rounded-md border bg-white px-3 font-mono text-xs" data-testid="new-key-value" />
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-11" onClick={copy}><Copy className="mr-2 h-4 w-4" />Copy key</Button>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => setMade(null)}>I've saved it</Button>
      </div>
    </div>
  );
  return (
    <form className="space-y-3 rounded-lg border p-3" onSubmit={submit} data-create-key>
      <h4 className="flex items-center gap-2 font-semibold"><KeyRound className="h-4 w-4 shrink-0" />Create a key</h4>
      <label className="block space-y-1">
        <span className="block font-medium">Name for this key</span>
        <input className="min-h-11 w-full rounded-md border bg-white px-3" value={typed} onChange={(event) => setTyped(event.target.value)}
          placeholder="For example: Office Turo computer" maxLength={60} autoComplete="off" />
        {name && name !== typed.trim() && !problem && <span className="block text-xs text-muted-foreground">It will be saved as <span className="font-mono">{name}</span>.</span>}
        {problem && <span role="alert" className="block text-xs text-red-700">{problem}</span>}
      </label>
      <fieldset className="space-y-2">
        <legend className="font-medium">Kind of key</legend>
        {KINDS.map((kind) => (
          <label key={kind.title} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${admin === kind.admin ? "border-foreground bg-muted/40" : "bg-white"}`}>
            <input type="radio" name="hub-key-kind" className="mt-1 h-5 w-5 shrink-0" checked={admin === kind.admin} onChange={() => setAdmin(kind.admin)} />
            <span><span className="block font-medium">{kind.title}</span><span className="block text-muted-foreground">{kind.text}</span></span>
          </label>
        ))}
      </fieldset>
      <label className="block space-y-1">
        <span className="block font-medium">Acts as</span>
        <select className="min-h-11 w-full rounded-md border bg-white px-3" value={actsAs} onChange={(event) => setActsAs(event.target.value)}>
          <option value="">Choose later (the key can read but not act until you do)</option>
          {staff.map((member) => <option key={member.userId} value={member.userId}>{member.name} ({member.email})</option>)}
        </select>
        <span className="block text-xs text-muted-foreground">What the key does is recorded under this person.</span>
      </label>
      {create.isError && <p role="alert" className="text-red-700">{(create.error as Error).message}</p>}
      <Button type="submit" className="min-h-11" disabled={create.isPending || name.length < 2 || !!problem}>{create.isPending ? "Creating…" : "Create key"}</Button>
    </form>
  );
}

/** Admins only: what each assistant key may read and do, and what it has done. */
export function AssistantKeys() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const keys = useQuery<KeysResponse>({ queryKey: KEYS, queryFn: () => request<KeysResponse>("/api/ai-hub/keys"), retry: false, staleTime: 30_000 });
  const actions = useQuery<{ actions: HubAction[] }>({ queryKey: ACTIONS, queryFn: () => request("/api/ai-hub/actions?limit=30"), retry: false, staleTime: 30_000, enabled: keys.isSuccess });
  const save = useMutation({
    mutationFn: ({ name, change }: { name: string; change: KeyChange }) =>
      request<unknown>(`/api/ai-hub/keys/${encodeURIComponent(name)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) }),
    // Shown at once; put back if the save is refused.
    onMutate: async ({ name, change }) => {
      await queryClient.cancelQueries({ queryKey: KEYS });
      const before = queryClient.getQueryData<KeysResponse>(KEYS);
      queryClient.setQueryData<KeysResponse>(KEYS, (data) => data && {
        ...data,
        keys: data.keys.map((key) => key.name !== name ? key : {
          ...key,
          ...(change.adminRead === undefined ? {} : { adminRead: change.adminRead }),
          ...(change.actionsEnabled === undefined ? {} : { actionsEnabled: change.actionsEnabled }),
          ...(change.adminActions === undefined ? {} : { adminActions: change.adminActions }),
          ...(change.actsAsUserId === undefined ? {} : { actsAs: data.staff.find((member) => member.userId === change.actsAsUserId) ?? null }),
        }),
      });
      return { before };
    },
    onError: (error: Error, _change, context) => {
      if (context?.before) queryClient.setQueryData(KEYS, context.before);
      toast({ title: "The key was not changed", description: error.message, variant: "destructive" });
    },
    onSuccess: () => toast({ title: "Key updated" }),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: KEYS }),
  });
  const remove = useMutation({
    mutationFn: (name: string) => request<unknown>(`/api/ai-hub/keys/${encodeURIComponent(name)}`, { method: "DELETE" }),
    onSuccess: (_result, name) => toast({ title: `${name} was deleted`, description: "It stopped working straight away." }),
    onError: (error: Error) => toast({ title: "The key was not deleted", description: error.message, variant: "destructive" }),
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: KEYS }); void queryClient.invalidateQueries({ queryKey: ["/api/ai-hub"] }); },
  });
  const setKind = (key: HubKey, admin: boolean) => {
    if (admin === !!key.adminActions) return;
    if (admin && !window.confirm(`Make ${key.name} a full admin key? Whoever holds it will be able to do what an admin can do.`)) return;
    save.mutate({ name: key.name, change: { adminActions: admin } });
  };

  // Employees, and admins viewing as someone else, are not shown key settings.
  // An older server answers with something else: show nothing rather than break the page.
  if (keys.isPending || keys.isError || !Array.isArray(keys.data?.keys) || !Array.isArray(keys.data.staff)) return null;
  const canCreate = keys.data.canCreate === true;
  if (!keys.data.keys.length && !canCreate) return null;
  return (
    <section aria-labelledby="assistant-keys-title" className="space-y-3 rounded-lg border p-3" data-assistant-keys>
      <h3 id="assistant-keys-title" className="font-semibold">Keys</h3>
      <p className="text-muted-foreground">
        A key lets an assistant, or the office computer that works on Turo, use the software. Every key reads what an admin can see
        and acts as the staff member you choose, so what it does is recorded under that person. A standard key acts with an
        employee's permissions; a full admin key acts with an admin's. Sign-in and passwords, user and role administration,
        connection secrets, developer tools and staff pay records stay closed to every key of either kind.
      </p>
      {canCreate && <CreateKey staff={keys.data.staff} taken={keys.data.keys.map((key) => key.name)} />}
      {keys.data.keys.length > 0 && <h4 className="font-semibold">What each key may do</h4>}
      <ul className="space-y-3">
        {keys.data.keys.map((key) => (
          <li key={key.name} className="space-y-2 rounded-lg border bg-muted/30 p-3" data-key={key.name}>
            <p className="flex flex-wrap items-center gap-2 font-mono text-sm font-semibold">{key.name}
              {key.adminActions && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-sans text-xs font-medium text-amber-950">Full admin</span>}</p>
            <p data-key-summary>{keySummary(key)}</p>
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" className="h-5 w-5" checked={key.adminRead}
                onChange={(event) => save.mutate({ name: key.name, change: { adminRead: event.target.checked } })} />
              Read everything an admin can see
            </label>
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" className="h-5 w-5" checked={key.actionsEnabled}
                onChange={(event) => save.mutate({ name: key.name, change: { actionsEnabled: event.target.checked } })} />
              Take actions (complete tasks, submit forms, add notes)
            </label>
            <label className="block space-y-1">
              <span className="block font-medium">Acts as</span>
              <select className="min-h-11 w-full rounded-md border bg-white px-3" value={key.actsAs?.userId ?? ""} disabled={!key.actionsEnabled}
                onChange={(event) => save.mutate({ name: key.name, change: { actsAsUserId: event.target.value ? Number(event.target.value) : null } })}>
                <option value="">Nobody yet (the key cannot act)</option>
                {key.actsAs && !keys.data.staff.some((member) => member.userId === key.actsAs!.userId) && <option value={key.actsAs.userId}>{key.actsAs.name}</option>}
                {keys.data.staff.map((member) => <option key={member.userId} value={member.userId}>{member.name} ({member.email})</option>)}
              </select>
            </label>
            {canCreate && (
              <label className="block space-y-1">
                <span className="block font-medium">Kind of key</span>
                <select className="min-h-11 w-full rounded-md border bg-white px-3" value={key.adminActions ? "admin" : "standard"} disabled={!key.actionsEnabled}
                  onChange={(event) => setKind(key, event.target.value === "admin")}>
                  <option value="standard">Standard: acts with an employee's permissions</option>
                  <option value="admin">Full admin: does what an admin can do</option>
                </select>
              </label>
            )}
            {key.createdHere && (
              <Button type="button" variant="outline" className="min-h-11 text-red-700" disabled={remove.isPending}
                onClick={() => { if (window.confirm(`Delete ${key.name}? Anything using this key stops working straight away.`)) remove.mutate(key.name); }}>
                <Trash2 className="mr-2 h-4 w-4" />Delete key
              </Button>
            )}
          </li>
        ))}
      </ul>
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">Recent actions by assistants</summary>
        {actions.isPending ? <p role="status">Loading actions…</p>
          : actions.isError ? <p role="alert">The action log could not be loaded.</p>
          : !Array.isArray(actions.data?.actions) || !actions.data.actions.length ? <p className="text-muted-foreground">No assistant has changed anything yet.</p>
          : (
            <ul className="mt-2 divide-y rounded-lg border bg-white">
              {actions.data.actions.map((action) => (
                <li key={action.id} className="min-w-0 p-2 text-xs">
                  <p className="break-all font-mono">{action.method} {action.path}</p>
                  <p className="text-muted-foreground">
                    {action.key}{action.actedAs ? ` as ${action.actedAs}` : ""} · {new Date(action.at).toLocaleString()} · {action.status < 400 ? "done" : `refused (${action.status})`}
                  </p>
                </li>
              ))}
            </ul>
          )}
      </details>
      <p className="text-xs text-muted-foreground">
        Limits per key: {keys.data.limits?.requestsPerMinute ?? 120} requests and {keys.data.limits?.actionsPerMinute ?? 30} actions a minute.
      </p>
    </section>
  );
}
