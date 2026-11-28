import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { buildApiUrl } from "@/lib/queryClient";

interface StaffMember { userId: number; employeeId: number | null; name: string; email: string }
interface HubKey { name: string; scopes: string[]; adminRead: boolean; actionsEnabled: boolean; actsAs: StaffMember | null }
interface KeysResponse { keys: HubKey[]; staff: StaffMember[]; limits: { requestsPerMinute: number; actionsPerMinute: number } }
interface HubAction { id: number; key: string; actedAs: string | null; method: string; path: string; status: number; at: string }
type KeyChange = { adminRead?: boolean; actionsEnabled?: boolean; actsAsUserId?: number | null };

const KEYS = ["/api/ai-hub/keys"];
const ACTIONS = ["/api/ai-hub/actions"];

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(buildApiUrl(path), { credentials: "include", ...init });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "AI key settings could not be loaded.");
  return body as T;
}

/** What a key does with its switches as they stand, in one sentence. */
export function keySummary(key: Pick<HubKey, "adminRead" | "actionsEnabled" | "actsAs">): string {
  const reads = key.adminRead ? "Reads everything an admin can see" : "Reads the AI Hub summaries only";
  if (!key.actionsEnabled) return `${reads}. Cannot change anything.`;
  if (!key.actsAs) return `${reads}. Cannot change anything until you choose who it acts as.`;
  return `${reads}. Acts as ${key.actsAs.name}, with an employee's permissions.`;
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

  // Employees, and admins viewing as someone else, are not shown key settings.
  // An older server answers with something else: show nothing rather than break the page.
  if (keys.isPending || keys.isError || !Array.isArray(keys.data?.keys) || !Array.isArray(keys.data.staff) || !keys.data.keys.length) return null;
  return (
    <section aria-labelledby="assistant-keys-title" className="space-y-3 rounded-lg border p-3" data-assistant-keys>
      <h3 id="assistant-keys-title" className="font-semibold">What each key may do</h3>
      <p className="text-muted-foreground">
        A key reads what an admin can see and acts with an employee's permissions, as the staff member you choose. What it does is
        recorded under that person, so pick (or create) the staff member the assistant should work as. Sign-in and passwords, user
        and role administration, connection secrets, developer tools and staff pay records stay closed to every key.
      </p>
      <ul className="space-y-3">
        {keys.data.keys.map((key) => (
          <li key={key.name} className="space-y-2 rounded-lg border bg-muted/30 p-3" data-key={key.name}>
            <p className="font-mono text-sm font-semibold">{key.name}</p>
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
