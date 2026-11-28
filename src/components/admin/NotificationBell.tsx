/**
 * Notification Bell - System notifications dropdown
 * Real-time alerts for expense form, approvals, and other activities
 */

import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { buildApiUrl } from "@/lib/queryClient";
import { normalizeNotificationLink } from "@/lib/notificationLinks";
import { api } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { Bell, Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface Notification {
  id: number;
  type: string;
  title: string;
  message: string | null;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const prevUnreadRef = useRef<number | undefined>(undefined);
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const { data, isLoading } = useQuery<{
    success: boolean;
    data: Notification[];
    unreadCount: number;
  }>({
    queryKey: ["/api/notifications"],
    queryFn: async () => {
      return api.get("/api/notifications?limit=10", {
        fallbackMessage: "Failed to fetch",
      });
    },
    // On every staff page: twice a minute while the tab is visible, and at once on return to it.
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });

  // Toast when new notifications arrive (unread count increased)
  useEffect(() => {
    if (data?.unreadCount == null) return;
    const count = data.unreadCount;
    if (prevUnreadRef.current !== undefined && count > prevUnreadRef.current) {
      toast({
        title: "New notifications",
        description: "You have new notifications. Click the bell to view.",
      });
    }
    prevUnreadRef.current = count;
  }, [data?.unreadCount, toast]);

  const markReadMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(buildApiUrl(`/api/notifications/${id}/read`), {
        method: "PATCH",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      return api.post("/api/notifications/read-all", undefined, {
        fallbackMessage: "Failed",
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
    },
  });

  const unreadCount = data?.unreadCount ?? 0;
  const notifications = data?.data ?? [];

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleNotificationClick = (n: Notification) => {
    if (!n.isRead) markReadMutation.mutate(n.id);
    if (n.link) {
      const link = normalizeNotificationLink(n.link, window.location.origin);
      try {
        const url = new URL(link);
        if (url.origin === window.location.origin) {
          setLocation(url.pathname + url.search);
        } else {
          window.location.href = link;
        }
      } catch {
        setLocation(link.startsWith("/") ? link : "/admin/forms");
      }
    }
    setOpen(false);
  };

  const formatTime = (d: string) => {
    const date = new Date(d);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    if (diff < 60000) return "Just now";
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return date.toLocaleDateString();
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setOpen(!open)}
        className="relative flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-[#D3BC8D] transition-colors rounded-lg hover:bg-card sm:h-9 sm:w-9"
        aria-label="Notifications"
        aria-expanded={open}
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 flex items-center justify-center text-[10px] font-bold bg-primary text-black rounded-full">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <div className="fixed left-2 right-2 top-14 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-1 sm:w-80 max-h-[80vh] sm:max-h-96 overflow-hidden bg-card border border-border rounded-lg shadow-xl z-[60]">
          <div className="flex items-center justify-between px-4 py-2 border-b border-border">
            <span className="text-sm font-medium text-foreground">Notifications</span>
            {unreadCount > 0 && (
              <button
                onClick={() => markAllReadMutation.mutate()}
                disabled={markAllReadMutation.isPending}
                className="min-h-11 px-2 text-sm text-[#D3BC8D] hover:underline flex items-center gap-1 sm:min-h-8 sm:text-xs"
              >
                {markAllReadMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-[calc(80vh-3rem)] sm:max-h-80 overflow-y-auto">
            {isLoading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-[#D3BC8D]" />
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-8 text-center text-sm text-muted-foreground">No notifications</div>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  onClick={() => handleNotificationClick(n)}
                  className={cn(
                    "w-full text-left px-4 py-3 border-b border-border hover:bg-card transition-colors",
                    !n.isRead && "bg-card/50"
                  )}
                >
                  <div className="flex items-start gap-2">
                    {!n.isRead && <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary shrink-0" />}
                    <div className={cn("flex-1 min-w-0", !n.isRead && "ml-0")}>
                      <p className="text-sm font-medium text-foreground truncate">{n.title}</p>
                      {n.message && <p className="text-xs text-muted-foreground truncate mt-0.5">{n.message}</p>}
                      <p className="text-[10px] text-muted-foreground mt-1">{formatTime(n.createdAt)}</p>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
          <button
            onClick={() => {
              setOpen(false);
              setLocation("/admin/notifications");
            }}
            className="min-h-11 w-full text-center px-4 py-2.5 border-t border-border text-sm text-[#D3BC8D] hover:bg-card transition-colors"
          >
            View all notifications
          </button>
        </div>
      )}
    </div>
  );
}
