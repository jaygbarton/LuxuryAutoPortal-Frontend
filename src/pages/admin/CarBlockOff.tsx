import { OperationsFleetProvider, useOperationsFleet, useOperationFleetRows } from "./operations/OperationsFleetFilter";
import { optionKeywords } from "@/lib/select-search";
import React, { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AdminLayout } from "@/components/admin/admin-layout";
import { AdminPageLinks } from "@/components/admin/AdminPageLinks";
import { ClientPageLinks } from "@/components/client/ClientPageLinks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import CopyTabLinkButton from "@/components/common/CopyTabLinkButton";
import { authMeQueryFn, buildApiUrl } from "@/lib/queryClient";
import { BlockOffDatePicker } from "./BlockOffDatePicker";
import { api } from "@/lib/api";
import { CalendarOff, Car, Search, Trash2, ChevronLeft, ChevronRight, Pencil, Ban } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

// ── Types ─────────────────────────────────────────────────────────────────────

interface CarOption {
  id: number;
  makeModel: string;
  licensePlate: string | null;
  plateNumber?: string | null;
  year: number | null;
  vin: string | null;
  owner?: { firstName: string; lastName: string } | null;
  ownerNameOverride?: string | null;
  ownerFirstName?: string | null;
  ownerLastName?: string | null;
}

interface CarBlockOff {
  id: number;
  car_id: number | null;
  car_name: string;
  plate_number: string | null;
  owner_name: string;
  owner_user_id: number | null;
  reason: "personal_use" | "maintenance" | "others";
  reason_other: string | null;
  pickup_date: string;
  pickup_location: string;
  pickup_submitted_at: string | null;
  block_off_end_date: string | null;
  dropoff_date: string | null;
  dropoff_location: string | null;
  dropoff_submitted_at: string | null;
  assigned_to: string | null;
  status: "new" | "car_not_available" | "car_blocked_off" | "update_requested" | "cancellation_requested" | "cancellation_approved";
  notes: string | null;
  created_at: string;
}

interface SubmissionsResponse {
  success: boolean;
  data: CarBlockOff[];
  total: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const STATUS_META: Record<string, { label: string; className: string }> = {
  new: { label: "New", className: "bg-gray-100 text-gray-700 border-gray-200" },
  car_blocked_off: { label: "Car Blocked Off", className: "bg-amber-100 text-amber-700 border-amber-200" },
  car_not_available: { label: "Car Not Available", className: "bg-red-100 text-red-700 border-red-200" },
  update_requested: { label: "Update Requested", className: "bg-blue-100 text-blue-700 border-blue-200" },
  cancellation_requested: { label: "Block-Off Cancellation Requested", className: "bg-orange-100 text-orange-700 border-orange-200" },
  cancellation_approved: { label: "Cancellation Approved", className: "bg-purple-100 text-purple-700 border-purple-200" },
  // Legacy statuses (pre-merge) still rendered for any historical rows.
  block_off_started: { label: "Car Blocked Off", className: "bg-amber-100 text-amber-700 border-amber-200" },
  blocked_off_ended: { label: "Car Blocked Off", className: "bg-amber-100 text-amber-700 border-amber-200" },
};

// Statuses an admin can actually set (matches the backend's validStatuses in
// routes/carBlockOff.ts). Excludes the legacy pre-merge keys above, which
// exist only so old rows still render a label — offering them in the
// dropdown showed "Car Blocked Off" three times.
const SELECTABLE_STATUSES = ["new", "car_blocked_off", "car_not_available", "update_requested", "cancellation_requested", "cancellation_approved"] as const;

// Once a cancellation is requested or approved, the owner can no longer edit
// the block-off (an edit would flip it back to "Update Requested").
const CANCELLATION_STATUSES = new Set(["cancellation_requested", "cancellation_approved"]);

/** The owner may ask to cancel a block-off that is still active and not yet returned. */
function canRequestCancellation(s: { status: string; dropoff_date: string | null }): boolean {
  return !CANCELLATION_STATUSES.has(s.status) && s.status !== "car_not_available" && !s.dropoff_date;
}

const REASON_LABELS: Record<string, string> = {
  personal_use: "Personal Use",
  maintenance: "Maintenance",
  others: "Others",
};

function statusBadge(status: string) {
  const m = STATUS_META[status] ?? { label: status, className: "bg-gray-100 text-gray-700 border-gray-200" };
  return <Badge variant="outline" className={`text-xs ${m.className}`}>{m.label}</Badge>;
}

function fmtDateTime(v: string | null | undefined) {
  if (!v) return "—";
  try {
    // DB stores datetime-local value as-is (Mountain time) — parse without UTC conversion
    const normalized = String(v).replace(" ", "T").replace(/Z$/, "");
    const d = new Date(normalized);
    return d.toLocaleString("en-US", {
      month: "2-digit",
      day: "2-digit",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return v;
  }
}

/** DB datetime (stored as-entered Mountain time) → datetime-local input value. */
function toInputValue(v: string | null | undefined) {
  if (!v) return "";
  return String(v).replace(" ", "T").replace(/Z$/, "").slice(0, 16);
}

// ── Car selector ──────────────────────────────────────────────────────────────

function CarSelect({ value, onChange, isAdmin: _isAdmin }: { value: string; onChange: (v: string, car: CarOption | null) => void; isAdmin: boolean }) {
  const { data } = useQuery<{ success: boolean; data: CarOption[] }>({
    queryKey: ["/api/car-block-off/my-cars"],
    queryFn: async () => {
      return api.get("/api/car-block-off/my-cars", {
        fallbackMessage: "Failed to fetch cars",
      });
    },
    staleTime: 1000 * 60 * 5,
  });

  const cars = useOperationFleetRows(data?.data ?? [], car => ({ carId: car.id }));

  return (
    <Select
      value={value}
      onValueChange={(v) => {
        const car = cars.find((c) => String(c.id) === v) ?? null;
        onChange(v, car);
      }}
    >
      <SelectTrigger className="bg-card border-border text-foreground">
        <SelectValue placeholder="Select a car..." />
      </SelectTrigger>
      <SelectContent className="bg-card border-border text-foreground">
        {cars.map((c) => {
          // Admin-requested standard label: "Car Name Model Year - Plate # - Vin #".
          const name = [c.makeModel, c.year].filter(Boolean).join(" ").trim();
          const label =
            [name, (c.licensePlate ?? c.plateNumber)?.trim(), c.vin?.trim()]
              .filter((s) => s && String(s).length > 0)
              .join(" - ") || `Car #${c.id}`;
          return (
            <SelectItem searchKeywords={optionKeywords(c)} key={c.id} value={String(c.id)}>
              {label}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}

// ── Existing block-off lookup for drop-off form ───────────────────────────────

function BlockOffSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data } = useQuery<SubmissionsResponse>({
    queryKey: ["/api/car-block-off/submissions", "dropoff-picker"],
    queryFn: async () => {
      return api.get("/api/car-block-off/submissions?limit=100", {
        fallbackMessage: "Failed to fetch block-offs",
      });
    },
  });

  // Exclude block-offs whose car has already been returned (drop-off submitted);
  // those are done and shouldn't appear in the "Car Block Off End" picker.
  const records = (data?.data ?? []).filter((r) => !r.dropoff_submitted_at);

  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="bg-card border-border text-foreground">
        <SelectValue placeholder="Select a car block-off..." />
      </SelectTrigger>
      <SelectContent className="bg-card border-border text-foreground">
        {records.length === 0 && (
          <SelectItem value="_none" disabled>No active block-offs found</SelectItem>
        )}
        {records.map((r) => (
          <SelectItem searchKeywords={optionKeywords(r)} key={r.id} value={String(r.id)}>
            {r.car_name} — {r.owner_name} (picked up {fmtDateTime(r.pickup_date)})
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export function CarBlockOffContent({ includePageLinks = false }: { includePageLinks?: boolean }) {
  const { fleet } = useOperationsFleet();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // Keep this page dedicated to owner rentals / car block-offs. Car onboarding
  // and offboarding already live on their own form pages.
  const TAB_IDS = ["block-off"] as const;
  type TabId = (typeof TAB_IDS)[number];
  const TAB_LABELS: Record<TabId, string> = {
    "block-off": "Car Block Off",
  };
  const readTabFromUrl = (): TabId => {
    const t = new URLSearchParams(window.location.search).get("tab");
    return TAB_IDS.includes(t as TabId) ? (t as TabId) : "block-off";
  };
  const [activeTab, setActiveTab] = useState<TabId>(readTabFromUrl);

  const changeTab = (next: TabId) => {
    setActiveTab(next);
    const params = new URLSearchParams(window.location.search);
    params.set("tab", next);
    window.history.pushState({}, "", `${window.location.pathname}?${params}`);
  };

  // Keep the tab in sync with the browser's back / forward buttons, which
  // change the URL without re-mounting this page.
  useEffect(() => {
    const onPopState = () => setActiveTab(readTabFromUrl());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Toggle between Start (pickup) and End (drop-off), within the Block Off tab
  const [mode, setMode] = useState<"start" | "end">("start");

  // Pickup form state
  const [carIdStr, setCarIdStr] = useState("");
  const [carName, setCarName] = useState("");
  const [plateNumber, setPlateNumber] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [reason, setReason] = useState<"personal_use" | "maintenance" | "others">("personal_use");
  const [reasonOther, setReasonOther] = useState("");
  const [pickupDate, setPickupDate] = useState("");
  const [blockOffEndDate, setBlockOffEndDate] = useState("");
  const [pickupLocation, setPickupLocation] = useState("");
  // Planned drop-off location — captured up front alongside Block Off End Date
  // so both date/location pairs are required on the Start form. The later
  // "Car Block Off End" submission can still correct this once the car is
  // actually returned.
  const [plannedDropoffLocation, setPlannedDropoffLocation] = useState("");

  // Drop-off form state
  const [blockOffId, setBlockOffId] = useState("");
  const [dropoffDate, setDropoffDate] = useState("");
  const [dropoffLocation, setDropoffLocation] = useState("");

  // Table state
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [pickupFrom, setPickupFrom] = useState("");
  const [pickupTo, setPickupTo] = useState("");
  const [endFrom, setEndFrom] = useState("");
  const [endTo, setEndTo] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [fleet]);
  const limit = 20;
  const [showAll, setShowAll] = useState<boolean>(() => {
    try { return localStorage.getItem("carBlockOff.showAll") === "true"; } catch { return false; }
  });
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [cancelRecord, setCancelRecord] = useState<CarBlockOff | null>(null);

  // Edit-details modal state (admin edits in place; client edit → "Update Requested")
  const [editRecord, setEditRecord] = useState<CarBlockOff | null>(null);
  const [editPickupDate, setEditPickupDate] = useState("");
  const [editBlockOffEnd, setEditBlockOffEnd] = useState("");
  const [editPickupLocation, setEditPickupLocation] = useState("");
  const [editDropoffLocation, setEditDropoffLocation] = useState("");

  const openEdit = (s: CarBlockOff) => {
    setEditRecord(s);
    setEditPickupDate(toInputValue(s.pickup_date));
    setEditBlockOffEnd(toInputValue(s.block_off_end_date));
    setEditPickupLocation(s.pickup_location ?? "");
    setEditDropoffLocation(s.dropoff_location ?? "");
  };

  // Pre-fill owner name from session
  const { data: meData } = useQuery<{ user?: { firstName?: string; lastName?: string; isAdmin?: boolean } }>({
    queryKey: ["/api/auth/me"],
    queryFn: authMeQueryFn,
    retry: false,
  });

  const isAdmin = Boolean(meData?.user?.isAdmin);

  useEffect(() => {
    if (!isAdmin && meData?.user) {
      const name = `${meData.user.firstName ?? ""} ${meData.user.lastName ?? ""}`.trim();
      if (name) setOwnerName(name);
    }
  }, [meData, isAdmin]);

  // Submissions list query
  const { data: submissionsData, isLoading } = useQuery<SubmissionsResponse>({
    queryKey: [
      "/api/car-block-off/submissions", fleet,
      search,
      statusFilter,
      pickupFrom,
      pickupTo,
      endFrom,
      endTo,
      page,
      limit,
      showAll,
    ],
    queryFn: async () => {
      const params = new URLSearchParams({
        fleet, search,
        status: statusFilter,
        page: String(page),
        limit: String(limit),
        all: String(showAll),
        pickupFrom,
        pickupTo,
        endFrom,
        endTo,
      });
      return api.get(`/api/car-block-off/submissions?${params}`, {
        fallbackMessage: "Failed to fetch submissions",
      });
    },
    staleTime: 30_000,
  });

  const submissions = submissionsData?.data ?? [];
  const total = submissionsData?.total ?? 0;
  const totalPages = showAll ? 1 : Math.max(1, Math.ceil(total / limit));

  // Pickup submission mutation
  const submitPickup = useMutation({
    mutationFn: async () => {
      const res = await fetch(buildApiUrl("/api/car-block-off/submit-pickup"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          carId: carIdStr ? Number(carIdStr) : null,
          carName,
          plateNumber: plateNumber || null,
          ownerName,
          reason,
          reasonOther: reason === "others" ? reasonOther : null,
          pickupDate,
          pickupLocation,
          blockOffEndDate,
          dropoffLocation: plannedDropoffLocation,
          notes: null,
        }),
      });
      const body = await res.json();
      if (!body.success) throw new Error(body.error || "Failed to submit");
      return body;
    },
    onSuccess: () => {
      toast({ title: "Submitted", description: "Car block-off pick-up request submitted." });
      queryClient.invalidateQueries({ queryKey: ["/api/car-block-off/submissions"] });
      setCarIdStr(""); setCarName(""); setPlateNumber(""); setReason("personal_use");
      setReasonOther(""); setPickupDate(""); setBlockOffEndDate(""); setPickupLocation("");
      setPlannedDropoffLocation("");
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  // Drop-off submission mutation
  const submitDropoff = useMutation({
    mutationFn: async () => {
      const res = await fetch(buildApiUrl(`/api/car-block-off/submit-dropoff/${blockOffId}`), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dropoffDate, dropoffLocation }),
      });
      const body = await res.json();
      if (!body.success) throw new Error(body.error || "Failed to submit");
      return body;
    },
    onSuccess: () => {
      toast({ title: "Submitted", description: "Car block-off drop-off recorded." });
      queryClient.invalidateQueries({ queryKey: ["/api/car-block-off/submissions"] });
      setBlockOffId(""); setDropoffDate(""); setDropoffLocation("");
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(buildApiUrl(`/api/car-block-off/submissions/${id}`), {
        method: "DELETE",
        credentials: "include",
      });
      const body = await res.json();
      if (!body.success) throw new Error(body.error || "Failed to delete");
    },
    onSuccess: () => {
      toast({ title: "Deleted", description: "Record deleted." });
      queryClient.invalidateQueries({ queryKey: ["/api/car-block-off/submissions"] });
      setDeleteId(null);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
      setDeleteId(null);
    },
  });

  // Edit-details mutation. Admin edits apply in place; a client edit flips the
  // status to "Update Requested" server-side and notifies the GLA team.
  const editMutation = useMutation({
    mutationFn: async () => {
      if (!editRecord) throw new Error("No record selected");
      const res = await fetch(buildApiUrl(`/api/car-block-off/submissions/${editRecord.id}/details`), {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pickupDate: editPickupDate,
          blockOffEndDate: editBlockOffEnd || null,
          pickupLocation: editPickupLocation,
          dropoffLocation: editDropoffLocation || null,
        }),
      });
      const body = await res.json();
      if (!body.success) throw new Error(body.error || "Failed to update");
    },
    onSuccess: () => {
      toast({
        title: isAdmin ? "Updated" : "Update requested",
        description: isAdmin
          ? "Block-off details updated."
          : 'Your changes were saved and the status was set to "Update Requested". The GLA team has been notified.',
      });
      queryClient.invalidateQueries({ queryKey: ["/api/car-block-off/submissions"] });
      setEditRecord(null);
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPickupDate || !editPickupLocation) {
      toast({ title: "Missing fields", description: "Pick Up date and location are required.", variant: "destructive" });
      return;
    }
    if (editBlockOffEnd && new Date(editBlockOffEnd) <= new Date(editPickupDate)) {
      toast({ title: "Invalid dates", description: "Block Off End must be after the Pick Up date/time.", variant: "destructive" });
      return;
    }
    editMutation.mutate();
  };

  // Client asks to cancel a block-off: status becomes "Block-Off Cancellation
  // Requested" server-side and the client, GLA team and Slack are notified.
  const cancelRequestMutation = useMutation({
    mutationFn: (id: number) =>
      api.post(`/api/car-block-off/submissions/${id}/request-cancellation`, {}, {
        fallbackMessage: "Failed to request cancellation",
      }),
    onSuccess: () => {
      toast({
        title: "Cancellation requested",
        description: 'The status was set to "Block-Off Cancellation Requested". You and the GLA team will receive a confirmation email.',
      });
      queryClient.invalidateQueries({ queryKey: ["/api/car-block-off/submissions"] });
      setCancelRecord(null);
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
      setCancelRecord(null);
    },
  });

  // Status-change mutation (admin edits the block-off status inline).
  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      const res = await fetch(buildApiUrl(`/api/car-block-off/submissions/${id}/status`), {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const body = await res.json();
      if (!body.success) throw new Error(body.error || "Failed to update status");
    },
    onSuccess: () => {
      toast({ title: "Status updated" });
      queryClient.invalidateQueries({ queryKey: ["/api/car-block-off/submissions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/turo-trips/calendar"] });
      queryClient.invalidateQueries({ queryKey: ["/api/operations/day-schedule"] });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const handlePickupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !carName || !ownerName || !reason || !pickupDate || !blockOffEndDate ||
      !pickupLocation || !plannedDropoffLocation
    ) {
      toast({ title: "Missing fields", description: "Please fill in all required fields.", variant: "destructive" });
      return;
    }
    if (new Date(blockOffEndDate) <= new Date(pickupDate)) {
      toast({ title: "Invalid dates", description: "Block Off End must be after the Pick Up date/time.", variant: "destructive" });
      return;
    }
    submitPickup.mutate();
  };

  const handleDropoffSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockOffId || blockOffId === "_none" || !dropoffDate || !dropoffLocation) {
      toast({ title: "Missing fields", description: "Please fill in all required fields.", variant: "destructive" });
      return;
    }
    submitDropoff.mutate();
  };

  return (
    <>
      <div className="flex flex-col gap-6">
        {/* Header */}
        <div>
          <div className="flex items-center gap-2 mb-1">
            <CalendarOff className="w-6 h-6 text-primary" />
            <h1 className="text-2xl font-bold text-primary">Car Block Off Form</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            Submit a car block-off request when the car owner needs the vehicle for personal use, maintenance, or other reasons.
          </p>
        </div>

        {/* Shareable link for the dedicated Car Block Off / owner-rental form */}
        <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg border border-border overflow-hidden w-fit">
          <button
            type="button"
            onClick={() => changeTab("block-off")}
            className={`px-6 py-3 text-sm font-medium transition-colors ${
              activeTab === "block-off"
                ? "bg-primary text-primary-foreground"
                : "bg-card text-muted-foreground hover:text-foreground hover:bg-muted"
            }`}
          >
            <CalendarOff className="w-4 h-4 inline mr-2" />
            Car Block Off
          </button>
        </div>
          <CopyTabLinkButton
            search={`?tab=${activeTab}`}
            label={TAB_LABELS[activeTab]}
          />
        </div>

        {activeTab === "block-off" && (
        <>
        {/* Toggle — admin keeps the separate Start/End workflow; clients and
            co-hosts only submit the pick-up (start) form. */}
        {isAdmin && (
          <div className="flex rounded-lg border border-border overflow-hidden w-fit">
            <button
              type="button"
              onClick={() => setMode("start")}
              className={`px-6 py-3 text-sm font-medium transition-colors ${
                mode === "start"
                  ? "bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              <Car className="w-4 h-4 inline mr-2" />
              Car Block Off Start — Car Owner Pick Up
            </button>
            <button
              type="button"
              onClick={() => setMode("end")}
              className={`px-6 py-3 text-sm font-medium transition-colors border-l border-border ${
                mode === "end"
                  ? "bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              <CalendarOff className="w-4 h-4 inline mr-2" />
              Car Block Off End — Car Owner Drop Off
            </button>
          </div>
        )}

        {/* Pickup Form */}
        {(!isAdmin || mode === "start") && (
          <Card className="bg-card border-border">
            <CardHeader>
              <CardTitle className="text-foreground text-lg">Car Block Off</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handlePickupSubmit} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label className="text-muted-foreground text-sm">Car *</Label>
                    <CarSelect
                      isAdmin={isAdmin}
                      value={carIdStr}
                      onChange={(v, car) => {
                        setCarIdStr(v);
                        if (car) {
                          setCarName(`${car.makeModel}${car.year ? ` (${car.year})` : ""}`);
                          setPlateNumber(car.licensePlate ?? car.plateNumber ?? "");
                          const ownerFromCar = car.owner
                            ? `${car.owner.firstName} ${car.owner.lastName}`.trim()
                            : car.ownerFirstName
                            ? `${car.ownerFirstName} ${car.ownerLastName ?? ""}`.trim()
                            : (car.ownerNameOverride ?? "");
                          if (ownerFromCar) setOwnerName(ownerFromCar);
                        }
                      }}
                    />
                  </div>
                  <div>
                    <Label className="text-muted-foreground text-sm">Car Owner Name *</Label>
                    <Input value={ownerName} onChange={(e) => setOwnerName(e.target.value)}
                      className="bg-card border-border text-foreground" placeholder="Full name" />
                  </div>
                </div>

                {carIdStr && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <Label className="text-muted-foreground text-sm">Car Name</Label>
                      <Input value={carName} onChange={(e) => setCarName(e.target.value)}
                        className="bg-card border-border text-foreground" />
                    </div>
                    <div>
                      <Label className="text-muted-foreground text-sm">Plate #</Label>
                      <Input value={plateNumber} onChange={(e) => setPlateNumber(e.target.value)}
                        className="bg-card border-border text-foreground" />
                    </div>
                  </div>
                )}

                <div>
                  <Label className="text-muted-foreground text-sm">Block Off Dates (Pick Up to Drop Off) *</Label>
                  <p className="text-xs text-muted-foreground mb-2">
                    Days the car is booked on Turo can't be blocked off. When the car becomes available again, so we know how long it's blocked off.
                  </p>
                  <BlockOffDatePicker carId={carIdStr} start={pickupDate} end={blockOffEndDate} allowPast={isAdmin}
                    onChange={(nextStart, nextEnd) => { setPickupDate(nextStart); setBlockOffEndDate(nextEnd); }} />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label className="text-muted-foreground text-sm">Pick Up Location *</Label>
                    <Input value={pickupLocation} onChange={(e) => setPickupLocation(e.target.value)}
                      className="bg-card border-border text-foreground" placeholder="Address or description" />
                  </div>
                  <div>
                    <Label className="text-muted-foreground text-sm">Drop Off Location *</Label>
                    <Input value={plannedDropoffLocation} onChange={(e) => setPlannedDropoffLocation(e.target.value)}
                      className="bg-card border-border text-foreground" placeholder="Address or description" />
                  </div>
                </div>

                <div>
                  <Label className="text-muted-foreground text-sm">Reason *</Label>
                  <div className="flex gap-2 mt-1 flex-wrap">
                    {(["personal_use", "maintenance", "others"] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setReason(r)}
                        className={`px-4 py-2 rounded-md text-sm font-medium border transition-colors ${
                          reason === r
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-card text-muted-foreground border-border hover:text-foreground hover:bg-muted"
                        }`}
                      >
                        {REASON_LABELS[r]}
                      </button>
                    ))}
                  </div>
                  {reason === "others" && (
                    <Input
                      value={reasonOther}
                      onChange={(e) => setReasonOther(e.target.value)}
                      className="bg-card border-border text-foreground mt-2"
                      placeholder="Please describe..."
                    />
                  )}
                </div>

                <Button type="submit" className="bg-primary text-primary-foreground hover:bg-primary/80"
                  disabled={submitPickup.isPending}>
                  {submitPickup.isPending ? "Submitting..." : "Submit Car Block Off"}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {/* Drop-off Form — admin only; clients/co-hosts don't end block-offs */}
        {isAdmin && mode === "end" && (
          <Card className="bg-card border-border">
            <CardHeader>
              <CardTitle className="text-foreground text-lg">Car Block Off End – Car Owner Drop Off</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleDropoffSubmit} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label className="text-muted-foreground text-sm">Select Active Block-Off *</Label>
                    <BlockOffSelect value={blockOffId} onChange={setBlockOffId} />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:col-span-1">
                    <div>
                      <Label className="text-muted-foreground text-sm">Drop Off Date & Time *</Label>
                      <Input type="datetime-local" value={dropoffDate} onChange={(e) => setDropoffDate(e.target.value)}
                        className="bg-card border-border text-foreground" />
                    </div>
                    <div>
                      <Label className="text-muted-foreground text-sm">Drop Off Location *</Label>
                      <Input value={dropoffLocation} onChange={(e) => setDropoffLocation(e.target.value)}
                        className="bg-card border-border text-foreground" placeholder="Address or description" />
                    </div>
                  </div>
                </div>

                <Button type="submit" className="bg-primary text-primary-foreground hover:bg-primary/80"
                  disabled={submitDropoff.isPending}>
                  {submitDropoff.isPending ? "Submitting..." : "Submit Car Block Off End"}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {/* Submissions Table */}
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <h2 className="text-lg font-semibold text-foreground">Submissions</h2>
            <div className="flex flex-wrap items-center justify-end gap-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="Search car, owner, location..."
                  className="pl-9 bg-card border-border text-foreground w-64"
                />
              </div>
              <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
                <SelectTrigger className="bg-card border-border text-foreground w-60">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-card border-border text-foreground">
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="new">New</SelectItem>
                  <SelectItem value="car_blocked_off">Car Blocked Off</SelectItem>
                  <SelectItem value="car_not_available">Car Not Available</SelectItem>
                  <SelectItem value="update_requested">Update Requested</SelectItem>
                  <SelectItem value="cancellation_requested">Block-Off Cancellation Requested</SelectItem>
                  <SelectItem value="cancellation_approved">Cancellation Approved</SelectItem>
                </SelectContent>
              </Select>
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted-foreground whitespace-nowrap">Pick Up</span>
                <Input
                  type="date"
                  value={pickupFrom}
                  onChange={(e) => { setPickupFrom(e.target.value); setPage(1); }}
                  className="bg-card border-border text-foreground h-9 w-[9.5rem]"
                  aria-label="Pick Up date from"
                />
                <span className="text-xs text-muted-foreground">to</span>
                <Input
                  type="date"
                  value={pickupTo}
                  min={pickupFrom || undefined}
                  onChange={(e) => { setPickupTo(e.target.value); setPage(1); }}
                  className="bg-card border-border text-foreground h-9 w-[9.5rem]"
                  aria-label="Pick Up date to"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted-foreground whitespace-nowrap">Block Off End</span>
                <Input
                  type="date"
                  value={endFrom}
                  onChange={(e) => { setEndFrom(e.target.value); setPage(1); }}
                  className="bg-card border-border text-foreground h-9 w-[9.5rem]"
                  aria-label="Block Off End date from"
                />
                <span className="text-xs text-muted-foreground">to</span>
                <Input
                  type="date"
                  value={endTo}
                  min={endFrom || undefined}
                  onChange={(e) => { setEndTo(e.target.value); setPage(1); }}
                  className="bg-card border-border text-foreground h-9 w-[9.5rem]"
                  aria-label="Block Off End date to"
                />
              </div>
              {(pickupFrom || pickupTo || endFrom || endTo) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 text-muted-foreground"
                  onClick={() => {
                    setPickupFrom("");
                    setPickupTo("");
                    setEndFrom("");
                    setEndTo("");
                    setPage(1);
                  }}
                >
                  Clear dates
                </Button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  {["Car", "Owner", "Reason", "Pick Up Date", "Block Off End", "Pick Up Location", "Drop Off Location", "Status", "Actions"].map((h) => (
                    <th key={h} className="px-3 py-2 text-left text-xs font-semibold text-muted-foreground whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr><td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">Loading...</td></tr>
                ) : submissions.length === 0 ? (
                  <tr><td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">No submissions found.</td></tr>
                ) : submissions.map((s) => (
                  <tr key={s.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="font-medium text-foreground">{s.car_name}</div>
                      {s.plate_number && <div className="text-xs text-muted-foreground">{s.plate_number}</div>}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-foreground">{s.owner_name}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-foreground">
                      {REASON_LABELS[s.reason] ?? s.reason}
                      {s.reason === "others" && s.reason_other && (
                        <div className="text-xs text-muted-foreground">{s.reason_other}</div>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-foreground text-xs">{fmtDateTime(s.pickup_date)}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-foreground text-xs">{s.block_off_end_date ? fmtDateTime(s.block_off_end_date) : "—"}</td>
                    <td className="px-3 py-2 text-foreground">{s.pickup_location}</td>
                    <td className="px-3 py-2 text-foreground">{s.dropoff_location ?? "—"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {isAdmin ? (
                        <Select
                          value={s.status}
                          onValueChange={(v) => {
                            if (v !== s.status) statusMutation.mutate({ id: s.id, status: v });
                          }}
                          disabled={statusMutation.isPending}
                        >
                          <SelectTrigger className="h-7 w-[232px] bg-card border-border text-foreground text-xs">
                            <SelectValue>{statusBadge(s.status)}</SelectValue>
                          </SelectTrigger>
                          <SelectContent className="bg-card border-border text-foreground">
                            {SELECTABLE_STATUSES.map((k) => (
                              <SelectItem searchKeywords={optionKeywords(k)} key={k} value={k} className="text-xs">
                                {STATUS_META[k].label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        statusBadge(s.status)
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {(isAdmin || !CANCELLATION_STATUSES.has(s.status)) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openEdit(s)}
                          className="text-muted-foreground hover:text-foreground h-7 w-7 p-0"
                          title="Edit dates & locations"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                      )}
                      {!isAdmin && canRequestCancellation(s) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setCancelRecord(s)}
                          className="text-orange-600 hover:text-orange-700 hover:bg-orange-50 h-7 w-7 p-0"
                          title="Request cancellation"
                          aria-label="Request cancellation"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </Button>
                      )}
                      {isAdmin && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeleteId(s.id)}
                          className="text-red-600 hover:text-red-700 hover:bg-red-50 h-7 w-7 p-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination and Show All */}
          {total > 0 && (
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-4">
                <span className="text-sm text-muted-foreground">
                  {showAll
                    ? `Showing all ${submissions.length} submissions`
                    : `Showing ${(page - 1) * limit + 1}–${Math.min(page * limit, total)} of ${total}`}
                </span>
                <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={showAll}
                    disabled={isLoading}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setShowAll(checked);
                      setPage(1);
                      try { localStorage.setItem("carBlockOff.showAll", String(checked)); } catch {}
                    }}
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  Show all results
                </label>
              </div>
              {!showAll && totalPages > 1 && (
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  <span className="text-sm text-foreground px-2">Page {page} of {totalPages}</span>
                  <Button variant="ghost" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
        </>
        )}
      </div>

      {/* Edit details modal */}
      <Dialog open={editRecord !== null} onOpenChange={(open) => !open && setEditRecord(null)}>
        <DialogContent className="bg-card border-border text-foreground sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Block-Off Details</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {editRecord && `${editRecord.car_name}${editRecord.plate_number ? ` (${editRecord.plate_number})` : ""} — ${editRecord.owner_name}`}
              {!isAdmin && (
                <span className="block mt-1">
                  Saving will set the status to <strong>Update Requested</strong> and notify the GLA team.
                </span>
              )}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditSubmit} className="space-y-4">
            {editRecord?.car_id ? (
              <div>
                <Label className="text-muted-foreground text-sm">Block Off Dates (Pick Up to Drop Off) *</Label>
                <BlockOffDatePicker carId={String(editRecord.car_id)} start={editPickupDate} end={editBlockOffEnd}
                  allowPast={isAdmin} excludeBlockOffId={editRecord.id}
                  onChange={(nextStart, nextEnd) => { setEditPickupDate(nextStart); setEditBlockOffEnd(nextEnd); }} />
              </div>
            ) : (
              // Older records without a linked car keep the typed fields.
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label className="text-muted-foreground text-sm">Pick Up Date & Time *</Label>
                  <Input type="datetime-local" value={editPickupDate}
                    onChange={(e) => setEditPickupDate(e.target.value)}
                    className="bg-card border-border text-foreground" />
                </div>
                <div>
                  <Label className="text-muted-foreground text-sm">Block Off End Date & Time</Label>
                  <Input type="datetime-local" value={editBlockOffEnd} min={editPickupDate || undefined}
                    onChange={(e) => setEditBlockOffEnd(e.target.value)}
                    className="bg-card border-border text-foreground" />
                </div>
              </div>
            )}
            <div>
              <Label className="text-muted-foreground text-sm">Pick Up Location *</Label>
              <Input value={editPickupLocation}
                onChange={(e) => setEditPickupLocation(e.target.value)}
                className="bg-card border-border text-foreground" placeholder="Address or description" />
            </div>
            {/* Block Off End date/time above IS the drop-off time — a separate
                "Drop Off Date & Time" field here was a duplicate of it. Only the
                drop-off LOCATION is distinct, so that is all we ask for. */}
            <div>
              <Label className="text-muted-foreground text-sm">Block Off End (Drop Off) Location</Label>
              <Input value={editDropoffLocation}
                onChange={(e) => setEditDropoffLocation(e.target.value)}
                className="bg-card border-border text-foreground" placeholder="Address or description" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditRecord(null)}>
                Cancel
              </Button>
              <Button type="submit" className="bg-primary text-primary-foreground hover:bg-primary/80"
                disabled={editMutation.isPending}>
                {editMutation.isPending ? "Saving..." : isAdmin ? "Save Changes" : "Request Update"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Client cancellation-request confirmation */}
      <AlertDialog open={cancelRecord !== null} onOpenChange={(open) => !open && setCancelRecord(null)}>
        <AlertDialogContent className="bg-card border-border text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>Request Block-Off Cancellation</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              {cancelRecord && `${cancelRecord.car_name}${cancelRecord.plate_number ? ` (${cancelRecord.plate_number})` : ""}, ${fmtDateTime(cancelRecord.pickup_date)}${cancelRecord.block_off_end_date ? ` to ${fmtDateTime(cancelRecord.block_off_end_date)}` : ""}.`}
              <span className="block mt-2">
                The GLA team will remove the block-off from the Turo calendar and mark it <strong>Cancellation Approved</strong>. Until then, the car stays blocked off.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Block-Off</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                if (cancelRecord) cancelRequestMutation.mutate(cancelRecord.id);
              }}
              disabled={cancelRequestMutation.isPending}
              className="bg-orange-600 text-white hover:bg-orange-700"
            >
              {cancelRequestMutation.isPending ? "Submitting..." : "Request Cancellation"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete confirmation */}
      <AlertDialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent className="bg-card border-border text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Record</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              Are you sure you want to delete this block-off record? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteId !== null && deleteMutation.mutate(deleteId)}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {includePageLinks && (
        <>
          <ClientPageLinks />
          <AdminPageLinks />
        </>
      )}
    </>
  );
}

export default function CarBlockOffPage() {
  return (
    <AdminLayout>
      <OperationsFleetProvider><CarBlockOffContent includePageLinks /></OperationsFleetProvider>
    </AdminLayout>
  );
}
