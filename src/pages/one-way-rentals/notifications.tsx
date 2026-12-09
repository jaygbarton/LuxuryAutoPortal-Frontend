/**
 * Notifications: updates on a person's requests and listings. Unread ones are
 * marked; opening one (or "Mark all read") clears it and the count in the
 * section menu.
 */
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Loading, OneWayPage, PageHeader, RequireSignIn, smallGold, smallOutline } from "@/components/one-way-rentals/layout";
import { owr, owrKeys, type Notice } from "@/lib/oneWayRentals/api";

export default function NotificationsPage() {
  return (
    <OneWayPage title="Notifications | Golden Luxury Auto" description="Updates on your relocation requests." testId="owr-notifications-page">
      <RequireSignIn>{() => <Notifications />}</RequireSignIn>
    </OneWayPage>
  );
}

function Notifications() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data = [], isLoading, isError, refetch } = useQuery({
    queryKey: owrKeys.notifications,
    queryFn: async () => (await owr<{ notifications: Notice[] }>("/notifications")).notifications,
  });
  /** No id marks every notice read. */
  const markRead = useMutation({
    mutationFn: (id?: number) => owr("/notifications/read", "POST", id === undefined ? {} : { id }),
    onSuccess: (_result, id) => {
      queryClient.setQueryData<Notice[]>(owrKeys.notifications, old => old?.map(notice => (id === undefined || notice.id === id ? { ...notice, read: true } : notice)));
      void queryClient.invalidateQueries({ queryKey: owrKeys.me }); // the unread count in the section menu
    },
    onError: (error: Error) => toast({ title: error.message, variant: "destructive" }),
  });
  const unread = data.filter(notice => !notice.read).length;

  return (
    <>
      <PageHeader eyebrow="Inbox" title="Notifications" />
      <div className="mx-auto max-w-3xl space-y-3 px-5 py-10 sm:px-8 sm:py-14">
        {isLoading && <Loading />}
        {isError && <p role="alert">Notifications couldn't load. <button type="button" className="min-h-11 font-semibold text-[#795B26] underline underline-offset-4" onClick={() => { void refetch(); }}>Retry</button></p>}
        {!isLoading && !isError && data.length === 0 && <p className="text-[#625C50]" data-testid="owr-notifications-empty">Nothing yet.</p>}
        {unread > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[#625C50]" aria-live="polite">{unread} unread</p>
            <button type="button" className={smallOutline} disabled={markRead.isPending} onClick={() => markRead.mutate(undefined)} data-testid="owr-mark-all-read">Mark all read</button>
          </div>
        )}
        <ul className="space-y-3" data-testid="owr-notifications">
          {data.map(notice => (
            <li key={notice.id} className={cn("rounded-2xl border p-4", notice.read ? "border-[#E3DACA] bg-white" : "border-[#D3BC8D] bg-[#F8F3E8]")} data-read={notice.read} data-testid={`owr-notice-${notice.id}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 basis-[220px]">
                  <p className="font-semibold">
                    {notice.title}
                    {!notice.read && <span className="ml-2 inline-flex rounded-full bg-[#B08A45] px-2 py-0.5 align-middle text-[11px] font-semibold uppercase tracking-[0.08em] text-white">New</span>}
                  </p>
                  <p className="break-words text-sm text-[#625C50]">{notice.body}</p>
                  {notice.createdAt && <p className="mt-1 text-xs text-[#625C50]">{new Date(notice.createdAt).toLocaleString()}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {notice.link?.startsWith("/") && (
                    <Link href={notice.link} className={smallGold} onClick={() => { if (!notice.read) markRead.mutate(notice.id); }} data-testid={`owr-notice-open-${notice.id}`}>
                      View<span className="sr-only">: {notice.title}</span>
                    </Link>
                  )}
                  {!notice.read && (
                    <button type="button" className={smallOutline} disabled={markRead.isPending} onClick={() => markRead.mutate(notice.id)} data-testid={`owr-notice-read-${notice.id}`}>
                      Mark read<span className="sr-only">: {notice.title}</span>
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
