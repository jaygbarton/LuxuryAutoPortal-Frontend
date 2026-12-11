import {organizeSidebar,activeSidebarItems,isSidebarPathActive as isPathActive,type SidebarItem} from "@/lib/sidebar-navigation";
import { useChartManagementAccess } from "@/hooks/use-chart-management-access";
import React, {
  useState,
  useMemo,
  useEffect,
  createContext,
  useContext,
  useRef,
} from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Users,
  Car,
  CalendarOff,
  DollarSign,
  Calculator,
  ClipboardList,
  Key,
  CalendarCheck,
  CarFront,
  Briefcase,
  CreditCard,
  Settings,
  BookOpen,
  GraduationCap,
  Star,
  LogOut,
  Menu,
  X,
  User,
  ChevronDown,
  FileText,
  Clock,
  MessageCircle,
  Cog,
  RefreshCw,
  Mail,
  MapPin,
  Navigation,
  Cpu,
  BarChart3,
  Route,
  ShieldAlert,
  Eye,
  TreePalm,
  Newspaper,
  ExternalLink,
  Megaphone,
  CalendarDays,
  Truck,
  Code2,
  Ellipsis,
  AlertTriangle,
} from "lucide-react";
import { NotificationBell } from "./NotificationBell";
import { ViewAsClientBanner } from "./ViewAsClientBanner";
import { EmployeeWaiverLoginPrompt } from "@/components/staff/ContractorPolicy";
import { cn } from "@/lib/utils";
import { apiRequest, queryClient, buildApiUrl, refreshAuthForSessionTransition, authMeQueryFn } from "@/lib/queryClient";
import { AuthGuard } from "./auth-guard";
import { UserAccountMenu } from "@/components/layout/user-account-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

interface AdminLayoutProps {
  children: React.ReactNode;
}


/**
 * The Operations page's twelve tabs, as sidebar sub-items.
 *
 * Requested 2026-08-26: the horizontal tab strips on Operations and Forms were
 * replaced by sidebar sub-categories, for every role that can reach the page.
 * Each child addresses a tab through the ?tab= param the page already reads,
 * so these are ordinary links — no new routes. Day Schedule is the default tab; its explicit link also supports saved URLs.
 *
 * `roles` is filled in per array below, since the same list is shared by the
 * admin and employee sidebars.
 */
const OPERATIONS_TABS: { href: string; label: string; icon: any }[] = [
  { href: "/admin/operations?tab=day-schedule", label: "Day Schedule", icon: CalendarDays },
  { href: "/admin/operations?tab=car-block-off", label: "Car Block Off", icon: CalendarOff },
  { href: "/admin/operations?tab=maintenance", label: "Maintenance", icon: Cog },
  { href: "/admin/operations?tab=service-due", label: "Service Due", icon: Clock },
  { href: "/admin/operations?tab=turo-inspection", label: "Turo Messages", icon: MessageCircle },
  { href: "/admin/operations?tab=inspections", label: "Car Issues", icon: ShieldAlert },
  { href: "/admin/operations?tab=claims", label: "Claims", icon: FileText },
  { href: "/admin/operations?tab=recall", label: "Recall", icon: AlertTriangle },
  { href: "/admin/operations?tab=ticket-violation", label: "Ticket Violation", icon: ShieldAlert },
  { href: "/admin/operations?tab=towing-impound", label: "Towing & Impound", icon: Truck },
  { href: "/admin/operations?tab=completed", label: "No Car Issues", icon: ClipboardList },
  { href: "/admin/operations?tab=car-repaired", label: "Car Repaired", icon: Key },
  { href: "/admin/operations?tab=chart-management", label: "Chart Management", icon: BarChart3 },
];

/** Same idea for the admin Forms page's tabs, via its ?section= param. */
const ADMIN_FORM_TABS: { href: string; label: string; icon: any }[] = [
  { href: "/admin/forms?section=client-onboarding", label: "Client Onboarding Form", icon: ClipboardList },
  { href: "/admin/forms?section=employee-onboarding-process", label: "Employee Onboarding Process", icon: Users },
  { href: "/admin/forms?section=employee-forms", label: "Income & Expenses Form", icon: DollarSign },
  { href: "/admin/forms?section=commissions-forms", label: "Commissions Form", icon: DollarSign },
  { href: "/admin/forms?section=referral-forms", label: "Referral Form", icon: Megaphone },
  { href: "/admin/forms?section=document-updates", label: "License & Registration or Insurance Updates", icon: FileText },
  { href: "/admin/forms?section=car-issue-forms", label: "Car Issue Form", icon: ShieldAlert },
  { href: "/admin/forms?section=car-block-off-forms", label: "Car Block Off Form", icon: CalendarOff },
  { href: "/admin/forms?section=car-repaired-forms", label: "Car Repaired Form", icon: Key },
  { href: "/admin/forms?section=parking-ticket-forms", label: "Client Parking Ticket", icon: FileText },
  { href: "/admin/forms?section=ticket-violation-forms", label: "Ticket Violation Form", icon: ShieldAlert },
  { href: "/admin/forms?section=towing-impound-forms", label: "Towing & Impound Form", icon: Truck },
];

/** Client Forms page tabs — the same six sections the page used to show as a
 *  horizontal strip. Each child uses ?section= so a sidebar click lands on
 *  that form without a new route. */
const CLIENT_FORM_TABS: { href: string; label: string; icon: any }[] = [
  { href: "/lyc/status", label: "My LYC applications", icon: ClipboardList },
  { href: "/admin/forms?section=client-onboarding&item=lyc", label: "Client Onboarding Form", icon: ClipboardList },
  { href: "/admin/forms?section=client-onboarding&item=car-on", label: "Car On-boarding", icon: Car },
  { href: "/admin/forms?section=client-onboarding&item=car-off", label: "Car Off-boarding", icon: LogOut },
  { href: "/admin/forms?section=car-block-off-forms", label: "Car Block Off Form", icon: CalendarOff },
  { href: "/admin/forms?section=parking-ticket-forms", label: "Parking Ticket", icon: FileText },
  { href: "/admin/forms?section=ticket-violation-forms", label: "Ticket Violation Form", icon: ShieldAlert },
  { href: "/admin/forms?section=towing-impound-forms", label: "Towing & Impound Form", icon: Truck },
  { href: "/admin/forms?section=referral-forms", label: "Referral Form", icon: Megaphone },
  { href: "/admin/forms?section=document-updates", label: "License & Registration or Insurance Updates", icon: FileText },
];

/** The employee Forms page's six tabs, via a ?tab= param added to that page. */
const STAFF_FORM_TABS: { href: string; label: string; icon: any }[] = [
  { href: "/staff/forms", label: "I&E Submission", icon: DollarSign },
  { href: "/staff/forms?tab=expense-my", label: "My I&E Submissions", icon: ClipboardList },
  { href: "/staff/forms?tab=commission", label: "Commission Form", icon: DollarSign },
  { href: "/staff/forms?tab=commission-my", label: "My Commissions", icon: ClipboardList },
  { href: "/staff/forms?tab=car-issue", label: "Car Issue Report", icon: ShieldAlert },
  { href: "/staff/forms?tab=car-repaired", label: "Car Repaired", icon: Key },
];

/**
 * Settings page sections, via its ?section= param (Cathy, 2026-11: Settings
 * became a dropdown). Timezone is the default section and also carries Home
 * location. The last three are GLA-admin only — the page hides them from
 * anyone else, so they are listed only in the admin sidebar.
 */
const SETTINGS_TABS: { href: string; label: string; icon: any }[] = [
  { href: "/admin/settings?section=timezone", label: "Timezone", icon: Clock },
  { href: "/admin/settings?section=security", label: "Account Security", icon: Key },
];
const ADMIN_SETTINGS_TABS: { href: string; label: string; icon: any }[] = [
  ...SETTINGS_TABS,
  { href: "/admin/settings?section=sales-reps", label: "Sales Representative", icon: Users },
  { href: "/admin/settings?section=contracts", label: "Contracts Template", icon: FileText },
  { href: "/admin/settings?section=slack", label: "Slack Channel Configuration", icon: MessageCircle },
];

/** Stamps a role onto a shared tab list so one definition serves every sidebar. */
const withRoles = (
  tabs: { href: string; label: string; icon: any }[],
  roles: SidebarItem["roles"],
): SidebarItem[] => tabs.map((t) => ({ ...t, roles }));

const allSidebarItems: SidebarItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  // Client-only profile link for logged-in clients
  { href: "/profile", label: "Profile", icon: User, roles: ["client"] },
  {
    href: "/client/trip-calendar",
    label: "Booking Calendar",
    icon: CalendarDays,
    roles: ["client"],
  },
  { href: "/admin/admins", label: "Admins", icon: Users, roles: ["admin"] },
  {
    href: "/admin/co-hosts",
    label: "Co-Hosts",
    icon: Users,
    roles: ["admin"],
    children: [
      { href: "/admin/co-hosts", label: "Co-Hosts", icon: Users, roles: ["admin"] },
      { href: "/admin/my-co-host-cars", label: "My Co-Host Cars", icon: Car, roles: ["admin"] },
    ],
  },
  { href: "/admin/applicants", label: "Applicants", icon: Users, roles: ["admin"] },
  { href: "/admin/clients", label: "Clients", icon: Users, roles: ["admin"] },
  { href: "/cars", label: "Cars", icon: Car, roles: ["admin"] },
  // Client "Cars" is a dropdown: the car list plus the per-car pages (Jay, 2026-11).
  {
    href: "/cars",
    label: "Cars",
    icon: Car,
    roles: ["client"],
    children: [
      { href: "/cars", label: "My Cars", icon: Car, roles: ["client"] },
      { href: "/client/my-car-tracking", label: "Track My Car", icon: Navigation, roles: ["client"] },
      { href: "/client/trip-history", label: "Trip History", icon: Route, roles: ["client"] },
      { href: "/client/view-stats", label: "View Stats", icon: BarChart3, roles: ["client"] },
    ],
  },
  {
    href: "/admin/income-expenses",
    label: "Income and Expenses",
    icon: DollarSign,
    roles: ["admin"],
    children: [
      { href: "/admin/income-expenses", label: "Income and Expenses", icon: DollarSign, roles: ["admin"] },
      { href: "/admin/totals", label: "Totals", icon: Calculator, roles: ["admin"] },
    ],
  },
  {
    href: "/admin/payments",
    label: "Payments",
    icon: CreditCard,
    roles: ["admin"],
    children: [
      {
        href: "/admin/payments",
        label: "Client Payments",
        icon: CreditCard,
        roles: ["admin"],
      },
      {
        href: "/admin/co-host-payments",
        label: "Co-Host Payments",
        icon: CreditCard,
        roles: ["admin"],
      },
      {
        href: "/admin/payment-status",
        label: "Status",
        icon: ClipboardList,
        roles: ["admin"],
      },
      // Payroll moved here from its own top-level group (Cathy, 2026-11).
      { href: "/admin/payroll", label: "Payroll", icon: DollarSign, roles: ["admin"] },
      { href: "/admin/payroll/commissions", label: "Commissions", icon: DollarSign, roles: ["admin"] },
    ],
  },
  { href: "/admin/ai-hub", label: "AI Hub", icon: Cpu, roles: ["admin"] },
  {
    href: "/admin/turo-trips",
    label: "Turo Trips",
    icon: Mail,
    roles: ["admin"],
  },
  {
    href: "/admin/internal-calendar",
    label: "Master Calendar",
    icon: CalendarDays,
    roles: ["admin"],
    children: [
      { href: "/admin/internal-calendar", label: "Master Calendar", icon: CalendarDays, roles: ["admin"] },
      { href: "/admin/trip-calendar", label: "Vehicle Trips Calendar", icon: CalendarDays, roles: ["admin"] },
      { href: "/admin/service-calendar", label: "Service Calendar", icon: CalendarDays, roles: ["admin"] },
    ],
  },
  {
    href: "/admin/bouncie",
    label: "BOUNCIE",
    icon: MapPin,
    roles: ["admin"],
    children: [
      {
        href: "/admin/bouncie",
        label: "Fleet Tracking",
        icon: Navigation,
        roles: ["admin"],
      },
      {
        href: "/admin/bouncie-devices",
        label: "Devices",
        icon: Cpu,
        roles: ["admin"],
      },
      {
        href: "/admin/bouncie-trips",
        label: "Trip History",
        icon: Route,
        roles: ["admin"],
      },
      {
        href: "/admin/bouncie-behavior",
        label: "Driving Behavior",
        icon: ShieldAlert,
        roles: ["admin"],
      },
      {
        href: "/admin/bouncie-geofence",
        label: "Geofence",
        icon: MapPin,
        roles: ["admin"],
      },
      {
        href: "/admin/bouncie-analytics",
        label: "Analytics",
        icon: BarChart3,
        roles: ["admin"],
      },
    ],
  },
  {
    href: "/admin/operations",
    label: "Operations",
    icon: Cog,
    roles: ["admin"],
    // Bookings made on our own website sit with the rest of Operations, for administrators only.
    // Fifth here, so that once organizeSidebar puts Turo Trips in fifth place it follows the five
    // everyday links (Day Schedule … Turo Trips) whose order staff rely on.
    children: [...withRoles(OPERATIONS_TABS.slice(0, 4), ["admin"]), { href: "/admin/operations?tab=direct-bookings", label: "Direct Bookings", icon: CalendarCheck, roles: ["admin"] },
      { href: "/admin/operations?tab=one-way-rentals", label: "One-Way Rentals", icon: Route, roles: ["admin"] },
      // Used cars sold to the public; what is marked "For sale" there shows on the website's Cars for Sale page.
      { href: "/admin/operations?tab=cars-for-sale", label: "Cars for Sale", icon: CarFront, roles: ["admin"] }, ...withRoles(OPERATIONS_TABS.slice(4), ["admin"])],
  },
  {
    href: "/admin/forms",
    label: "Forms",
    icon: ClipboardList,
    roles: ["admin", "client"],
    // Role-filtered: admins get the full Forms tab list, clients get the six
    // client-facing sections that used to live in the page's horizontal strip.
    children: [
      ...withRoles(ADMIN_FORM_TABS, ["admin"]),
      ...withRoles(CLIENT_FORM_TABS, ["client"]),
    ],
  },
  {
    // External link to the GLA Turo host page. Turo blocks iframe embedding
    // (X-Frame-Options: SAMEORIGIN), so the only useful action is to open it
    // in a new tab. The previous /admin/car-rental route was an
    // Under Development placeholder serving no purpose.
    href: "https://turo.com/us/en/host/4325673",
    label: "Car Rental",
    icon: Key,
    roles: ["admin"],
    external: true,
  },
  {
    href: "/admin/marketing",
    label: "Marketing",
    icon: Megaphone,
    roles: ["admin"],
    children: [
      {
        href: "/admin/marketing/guest-database",
        label: "Guest Database",
        icon: Users,
        roles: ["admin"],
      },
    ],
  },
  {
    href: "/admin/hr",
    label: "Human Resources",
    icon: Briefcase,
    roles: ["admin"],
    children: [
      {
        href: "/admin/hr/applications",
        label: "Applications",
        icon: FileText,
        roles: ["admin"],
      },
      {
        href: "/admin/hr/employees",
        label: "Employees",
        icon: Users,
        roles: ["admin"],
      },
      {
        href: "/admin/hr/work-schedule",
        label: "Work Schedule",
        icon: Clock,
        roles: ["admin"],
      },
      {
        href: "/admin/hr/schedule-timeline",
        label: "Schedule Overview",
        icon: CalendarDays,
        roles: ["admin"],
      },
      {
        href: "/admin/hr/task-management",
        label: "Task Management",
        icon: Briefcase,
        roles: ["admin"],
      },
      { href: "/admin/hr/time", label: "Time", icon: Clock, roles: ["admin"] },
      {
        href: "/admin/hr/time-off",
        label: "Time Off",
        icon: Clock,
        roles: ["admin"],
      },
      {
        href: "/admin/hr/report",
        label: "Report",
        icon: ClipboardList,
        roles: ["admin"],
      },
      // Your own commissions and how the month is going (Payments → Commissions is everyone's).
      { href: "/admin/hr/commissions", label: "My Commissions", icon: DollarSign, roles: ["admin"] },
    ],
  },
  {
    href: "/admin/settings",
    label: "Settings",
    icon: Settings,
    roles: ["admin", "client"],
    children: [
      ...withRoles(ADMIN_SETTINGS_TABS, ["admin"]),
      ...withRoles(SETTINGS_TABS, ["client"]),
    ],
  },
  {
    href: "/admin/turo-guide",
    label: "Turo Guide",
    icon: BookOpen,
    roles: ["admin", "client"],
  },
  {
    href: "/admin/training-manual",
    label: "System Tutorial",
    icon: GraduationCap,
    roles: ["admin"],
  },
  {
    href: "/tutorial",
    label: "System Tutorial",
    icon: GraduationCap,
    roles: ["client"],
  },
  {
    href: "/admin/testimonials",
    label: "Client Testimonials",
    icon: Star,
    roles: ["admin", "client"],
  },
  {
    href: "/admin/news-media",
    label: "News & Media",
    icon: Newspaper,
    roles: ["admin", "client"],
  },
  {
    href: "/admin/notice-board",
    label: "Notice Board",
    icon: ClipboardList,
    roles: ["admin"],
  },
  {
    // Grouped under one collapsible parent: the three impersonation entries are
    // the same action against a different role, and as siblings they took three
    // slots at the very bottom of an already-long sidebar.
    href: "/admin/view-as",
    label: "View As",
    icon: Eye,
    roles: ["admin"],
    children: [
      {
        href: "/admin/view-as-employee",
        label: "View as Employee",
        icon: Eye,
        roles: ["admin"],
      },
      {
        href: "/admin/view-as-client",
        label: "View as Client",
        icon: Eye,
        roles: ["admin"],
      },
      {
        href: "/admin/view-as-co-host",
        label: "View as Co-Host",
        icon: Eye,
        roles: ["admin"],
      },
      {
        href: "/admin/view-as-applicant",
        label: "View as Applicant",
        icon: Eye,
        roles: ["admin"],
      },
    ],
  },
  {
    href: "/admin/developer",
    label: "Developer",
    icon: Code2,
    roles: ["admin"],
    superAdminOnly: true,
  },
];

// Staff/employee sidebar: Dashboard, My Info, Forms, Task Management, Turo Guide, System Tutorial, Client Testimonials, Car Rental
const employeeSidebarItems: SidebarItem[] = [
  {
    href: "/staff/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    roles: ["employee"],
  },
  {
    href: "/staff/time",
    label: "Time Sheet",
    icon: Clock,
    roles: ["employee"],
  },
  {
    href: "/staff/time-off",
    label: "Time Off",
    icon: TreePalm,
    roles: ["employee"],
  },
  // Same page admins find under Human Resources: your commissions and how the month is going.
  { href: "/admin/hr/commissions", label: "Commissions", icon: DollarSign, roles: ["employee"] },
  { href: "/staff/my-info", label: "My Info", icon: User, roles: ["employee"] },
  {
    href: "/staff/forms",
    label: "Forms",
    icon: FileText,
    roles: ["employee"],
    children: withRoles(STAFF_FORM_TABS, ["employee"]),
  },
  {
    // Employees see a restricted, read-only Income & Expenses table (only the
    // whitelisted expense rows); admins see the full version. Filtering lives
    // in IncomeExpenseTable via useIsEmployeeView.
    href: "/admin/income-expenses",
    label: "Income and Expenses",
    icon: DollarSign,
    roles: ["employee"],
  },
  {
    href: "/staff/task-management",
    label: "Task Management",
    icon: Briefcase,
    roles: ["employee"],
  },
  { href: "/admin/ai-hub", label: "AI Hub", icon: Cpu, roles: ["employee"] },
  {
    href: "/admin/operations",
    label: "Operations",
    icon: Briefcase,
    roles: ["employee"],
    children: withRoles(OPERATIONS_TABS, ["employee"]),
  },
  {
    href: "/admin/internal-calendar",
    label: "Master Calendar",
    icon: CalendarDays,
    roles: ["employee"],
    children: [
      { href: "/admin/internal-calendar", label: "Master Calendar", icon: CalendarDays, roles: ["employee"] },
      { href: "/admin/trip-calendar", label: "Vehicle Trips Calendar", icon: CalendarDays, roles: ["employee"] },
      { href: "/admin/service-calendar", label: "Service Calendar", icon: CalendarDays, roles: ["employee"] },
    ],
  },
  {
    href: "/admin/bouncie",
    label: "BOUNCIE",
    icon: Navigation,
    roles: ["employee"],
    children: [
      {
        href: "/admin/bouncie",
        label: "Fleet Tracking",
        icon: Navigation,
        roles: ["employee"],
      },
      {
        href: "/admin/bouncie-trips",
        label: "Trip History",
        icon: Route,
        roles: ["employee"],
      },
    ],
  },
  {
    href: "/admin/settings",
    label: "Settings",
    icon: Settings,
    roles: ["employee"],
    children: withRoles(SETTINGS_TABS, ["employee"]),
  },
  {
    href: "/staff/turo-guide",
    label: "Turo Guide",
    icon: BookOpen,
    roles: ["employee"],
  },
  {
    href: "/staff/training-manual",
    label: "System Tutorial",
    icon: GraduationCap,
    roles: ["employee"],
  },
  {
    href: "/staff/client-testimonials",
    label: "Client Testimonials",
    icon: MessageCircle,
    roles: ["employee"],
  },
  {
    href: "/staff/car-rental",
    label: "Car Rental",
    icon: Car,
    roles: ["employee"],
    children: [
      {
        href: "/staff/car-rental/trips",
        label: "Trips",
        icon: Car,
        roles: ["employee"],
      },
      {
        href: "/staff/car-rental/forms",
        label: "Forms",
        icon: FileText,
        roles: ["employee"],
      },
    ],
  },
];

// Co-host sidebar: same as admin but scoped — no Co-Hosts mgmt, no GLA-only admin items
/**
 * The co-host's Operations sub-categories: the same twelve tabs every other
 * role navigates by. No `roles` field — the co-host branch returns
 * `coHostSidebarItems` verbatim without role filtering, so a `roles` value
 * here would be ignored rather than honoured.
 */
const COHOST_OPERATIONS_TABS: SidebarItem[] = OPERATIONS_TABS.map((t) => ({ ...t }));

/**
 * The co-host's Forms sub-categories.
 *
 * A co-host logs in with isAdmin=true, so the Forms page itself renders the
 * full admin section list. These sidebar entries deliberately cover only the
 * vehicle- and client-facing sections: Employee Onboarding, Commissions and
 * Income & Expenses are GLA payroll/HR forms that a co-host has no business
 * navigating to. Narrowing what the page renders for a co-host is a separate
 * change in forms.tsx — this list governs the sidebar only.
 */
const COHOST_FORM_TABS: SidebarItem[] = [
  { href: "/admin/forms?section=client-onboarding&item=lyc", label: "Client Onboarding Form", icon: ClipboardList },
  { href: "/admin/forms?section=client-onboarding&item=car-on", label: "Car On-boarding", icon: Car },
  { href: "/admin/forms?section=client-onboarding&item=car-off", label: "Car Off-boarding", icon: LogOut },
  { href: "/admin/forms?section=car-issue-forms", label: "Car Issue Form", icon: ShieldAlert },
  { href: "/admin/forms?section=car-block-off-forms", label: "Car Block Off Form", icon: CalendarOff },
  { href: "/admin/forms?section=car-repaired-forms", label: "Car Repaired Form", icon: Key },
  { href: "/admin/forms?section=parking-ticket-forms", label: "Client Parking Ticket", icon: FileText },
  { href: "/admin/forms?section=ticket-violation-forms", label: "Ticket Violation Form", icon: ShieldAlert },
  { href: "/admin/forms?section=towing-impound-forms", label: "Towing & Impound Form", icon: Truck },
  { href: "/admin/forms?section=referral-forms", label: "Referral Form", icon: Megaphone },
  { href: "/admin/forms?section=document-updates", label: "License & Registration or Insurance Updates", icon: FileText },
];

// Exported for the sidebar regression test: it asserts against THIS array, so
// flattening Operations/Forms back to childless links fails CI instead of
// silently stranding co-hosts on the default tab again.
export const coHostSidebarItems: SidebarItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/co-host-profile", label: "My Profile", icon: User },
  { href: "/admin/admins", label: "Admins", icon: Users },
  { href: "/admin/my-co-host-cars", label: "My Co-Host Cars", icon: Car },
  { href: "/cars", label: "Cars", icon: Car },
  { href: "/admin/clients", label: "Clients", icon: Users },
  {
    href: "/admin/income-expenses",
    label: "Income and Expenses",
    icon: DollarSign,
    children: [
      { href: "/admin/income-expenses", label: "Income and Expenses", icon: DollarSign },
      { href: "/admin/totals", label: "Totals", icon: Calculator },
    ],
  },
  {
    href: "/admin/payments",
    label: "Payments",
    icon: CreditCard,
    children: [
      { href: "/admin/payments", label: "Client Payments", icon: CreditCard },
      { href: "/admin/co-host-payments", label: "Co-Host Payments", icon: CreditCard },
      { href: "/admin/payment-status", label: "Status", icon: ClipboardList },
      { href: "/admin/payroll", label: "Payroll", icon: DollarSign },
      { href: "/admin/payroll/commissions", label: "Commissions", icon: DollarSign },
    ],
  },
  { href: "/admin/turo-trips", label: "Turo Trips", icon: Mail },
  { href: "/admin/trip-calendar", label: "Trips Calendar", icon: CalendarDays },
  {
    href: "/admin/bouncie",
    label: "BOUNCIE",
    icon: MapPin,
    children: [
      { href: "/admin/bouncie", label: "Fleet Tracking", icon: Navigation },
      { href: "/admin/bouncie-trips", label: "Trip History", icon: Navigation },
      { href: "/admin/bouncie-geofence", label: "Geofence", icon: MapPin },
    ],
  },
  {
    href: "/admin/operations",
    label: "Operations",
    icon: Cog,
    // Same sub-categories every other role gets. The page's horizontal tab
    // strip was removed for ALL roles, but the co-host sidebar kept a flat
    // link — leaving co-hosts stranded on the default tab with no way to
    // reach the other eleven. Every tab is scoped to the co-host's own cars
    // server-side (operations, carRepaired, carPendingIssues,
    // ticketViolations all resolve getCoHostCarIds), so exposing the
    // navigation does not widen what they can see.
    children: COHOST_OPERATIONS_TABS,
  },
  {
    href: "/admin/forms",
    label: "Forms",
    icon: ClipboardList,
    children: COHOST_FORM_TABS,
  },
  {
    href: "https://turo.com/us/en/host/4325673",
    label: "Car Rental",
    icon: Key,
    external: true,
  },
  {
    href: "/admin/hr",
    label: "Human Resources",
    icon: Briefcase,
    children: [
      { href: "/admin/hr/applications", label: "Applications", icon: FileText },
      { href: "/admin/hr/employees", label: "Employees", icon: Users },
      { href: "/admin/hr/work-schedule", label: "Work Schedule", icon: Clock },
      { href: "/admin/hr/schedule-timeline", label: "Schedule Overview", icon: CalendarDays },
      { href: "/admin/hr/task-management", label: "Task Management", icon: Briefcase },
      { href: "/admin/hr/time", label: "Time", icon: Clock },
      { href: "/admin/hr/time-off", label: "Time Off", icon: Clock },
      { href: "/admin/hr/report", label: "Report", icon: ClipboardList },
    ],
  },
  // Co-hosts carry isAdmin but the page hides GLA-only sections from them.
  { href: "/admin/settings", label: "Settings", icon: Settings, children: SETTINGS_TABS.map((t) => ({ ...t })) },
  { href: "/admin/turo-guide", label: "Turo Guide", icon: BookOpen },
  { href: "/cohost/training-manual", label: "System Tutorial", icon: GraduationCap },
  { href: "/admin/testimonials", label: "Client Testimonials", icon: Star },
  { href: "/admin/news-media", label: "News & Media", icon: Newspaper },
  { href: "/admin/notice-board", label: "Notice Board", icon: ClipboardList },
];

interface RoleOption {
  id: number;
  name: string;
  isAdmin: boolean;
  isEmployee: boolean;
  isClient: boolean;
}

function AdminLayoutContent({ children }: AdminLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [compactViewport, setCompactViewport] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [location, setLocation] = useLocation();
  // wouter's useLocation() drops the query string, but tab sub-items are
  // addressed by one (e.g. /admin/operations?tab=maintenance). Keep the full
  // path+query around so those children can match and highlight.
  const search = useSearch();
  const fullLocation = search ? `${location}?${search}` : location;
  const [switching, setSwitching] = useState(false);
  const { toast } = useToast();

  const [expandedParents,setExpandedParents]=useState<Record<string,boolean>>({});
  const toggleExpand=(href:string)=>setExpandedParents(previous=>({...previous,[href]:!previous[href]}));

  const { data } = useQuery<{ user?: any }>({
    queryKey: ["/api/auth/me"],
    // Same queryKey as AuthGuard, so the same shared queryFn (401-only logout, timeout).
    queryFn: authMeQueryFn,
    retry: false,
    staleTime: 5 * 60 * 1000, // Consider data fresh for 5 minutes to prevent unnecessary refetches
  });

  const user = data?.user;

  // Detect co-host: real co-host login (isCoHost=true from /api/auth/me)
  // OR admin impersonating a co-host via "View as Co-Host"
  const isViewingAsCoHost = !!(user as any)?.viewAsCoHost?.coHostId;
  const isRealCoHost = !!(user as any)?.isCoHost;
  const showCoHostSidebar = isRealCoHost || isViewingAsCoHost;
  const displayRoleName = showCoHostSidebar ? "Co-Host" : user?.roleName;

  // When on /staff path, show staff sidebar for both employees and admins (managers) so staff functions are available.
  // While impersonating an employee, the backend has already flipped
  // user.isEmployee to true on /api/auth/me, so the staff sidebar appears
  // automatically without the route-prefix fallback.
  const showStaffSidebar =
    !!(user as any)?.viewAsEmployee?.employeeId ||
    (location.startsWith("/staff") &&
      (user?.isEmployee === true || user?.isAdmin === true));

  // Filter sidebar items based on user role and path (employees see staff nav; on /staff path admins also see staff nav)
  const chartAccess = useChartManagementAccess();
  const chartVisible = (item: { href: string }) => item.href !== "/admin/operations?tab=chart-management" || chartAccess.data?.canManage === true;
  const authorizedSidebarItems = useMemo(() => {
    if (!user) return [];

    // Co-host sidebar — scoped view, no GLA admin data
    if (showCoHostSidebar) {
      return coHostSidebarItems.map(item => item.children ? { ...item, children: item.children.filter(chartVisible) } : item);
    }

    // Resolve the user's effective role for sidebar filtering.
    // We trust the boolean flags first, but fall back to the role name when
    // none of the flags are true (defensive against legacy `role` rows where
    // isClient/isEmployee may be missing). Without this fallback, a Client
    // user with `isClient=false` would yield userRole=null, which lets every
    // sidebar item that lacks an explicit `roles` restriction render — the
    // exact symptom of "admin menus still showing after switching to client."
    // If the admin is currently impersonating a client/employee via the
    // "View as ..." features, force the effective role accordingly so the
    // sidebar mirrors what that user would actually see (no admin-only
    // items). This is what makes the impersonation faithful — without it,
    // the banner says "viewing as ..." but the menu still exposes every
    // admin route, defeating the purpose of the feature.
    const isViewingAsClient = !!(user as any).viewAsClient?.clientId;
    const isViewingAsEmployee = !!(user as any).viewAsEmployee?.employeeId;
    const roleName = String((user as any).roleName || "").toLowerCase();
    const userRole: "admin" | "client" | "employee" | null = isViewingAsClient
      ? "client"
      : isViewingAsEmployee
        ? "employee"
        : user.isAdmin
          ? "admin"
          : user.isEmployee
            ? "employee"
            : user.isClient
              ? "client"
              : /admin|owner|developer|manager/.test(roleName)
                ? "admin"
                : /employee|staff/.test(roleName)
                  ? "employee"
                  : /client|customer/.test(roleName)
                    ? "client"
                    : null;
    const roleForStaffNav = showStaffSidebar ? "employee" : userRole;

    // Staff sidebar: when user is employee, or when on /staff path as admin (manager using staff view)
    if (user.isEmployee || showStaffSidebar) {
      return employeeSidebarItems
        .filter((item) => {
          const visible =
            !item.roles ||
            item.roles.length === 0 ||
            (roleForStaffNav && item.roles.includes(roleForStaffNav));
          if (item.superAdminOnly && !user.isSuperAdmin) return false;
          if (!visible) return false;
          if (item.children && item.children.length > 0) {
            const filteredChildren = item.children.filter(chartVisible).filter(
              (c) =>
                !c.roles ||
                c.roles.length === 0 ||
                (roleForStaffNav && c.roles.includes(roleForStaffNav)),
            );
            return filteredChildren.length > 0;
          }
          return true;
        })
        .map((item) => {
          if (item.children && item.children.length > 0) {
            const filteredChildren = item.children.filter(chartVisible).filter(
              (c) =>
                !c.roles ||
                c.roles.length === 0 ||
                (roleForStaffNav && c.roles.includes(roleForStaffNav)),
            );
            return { ...item, children: filteredChildren };
          }
          return item;
        }) as SidebarItem[];
    }

    return allSidebarItems
      .map((item) => {
        const visible =
          !item.roles ||
          item.roles.length === 0 ||
          (userRole && item.roles.includes(userRole));
        if (item.superAdminOnly && !user.isSuperAdmin) return null;
        if (!visible) return null;

        if (item.children && item.children.length > 0) {
          const filteredChildren = item.children.filter(chartVisible).filter(
            (c) =>
              !c.roles ||
              c.roles.length === 0 ||
              (userRole && c.roles.includes(userRole)),
          );
          return { ...item, children: filteredChildren };
        }

        return item;
      })
      .filter(Boolean) as SidebarItem[];
  }, [user, location, showStaffSidebar, showCoHostSidebar, chartAccess.data?.canManage]);

  const sidebarItems=useMemo(()=>organizeSidebar(authorizedSidebarItems),[authorizedSidebarItems]);
  const activeNavigation=useMemo(()=>activeSidebarItems(sidebarItems,location,search),[sidebarItems,location,search]);
  useEffect(()=>{
    setExpandedParents(previous=>{
      const missing=[...activeNavigation.groups].filter(href=>!previous[href]);
      return missing.length?{...previous,...Object.fromEntries(missing.map(href=>[href,true]))}:previous;
    });
  },[activeNavigation]);

  function renderSidebarItems(items:SidebarItem[],depth=0):React.ReactNode {
    return items.map(item=>{
      const Icon=item.icon;
      const testId=`link-admin-${item.label.toLowerCase().replace(/\s+/g,'-')}`;
      const inactive='border-transparent text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground';
      const active='border-[hsl(var(--sidebar-primary))] text-[hsl(var(--sidebar-primary))] font-semibold bg-[hsl(var(--sidebar-primary)/0.08)]';
      const leafActive='bg-gradient-to-r from-[hsl(40_55%_78%)] via-[hsl(var(--sidebar-primary))] to-[hsl(36_45%_60%)] text-[hsl(var(--sidebar-primary-foreground))] font-semibold border-[hsl(36_60%_50%)] shadow-[0_4px_14px_-4px_hsl(var(--sidebar-primary)/0.5)] ring-1 ring-[hsl(var(--sidebar-primary)/0.3)]';
      const row='flex min-h-11 w-full min-w-0 items-center gap-2 px-3 py-2 rounded-md text-sm text-left transition-colors border-l-2 lg:min-h-9 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
      const content=<><Icon className="h-4 w-4 shrink-0"/>{sidebarOpen&&<span className="min-w-0 flex-1 break-words">{item.label}</span>}</>;
      if(item.children?.length) {
        const expanded=expandedParents[item.href]??activeNavigation.groups.has(item.href);
        const id=`sidebar-${item.href.replace(/[^a-z0-9]+/gi,'-')}`;
        return <div key={item.href} className={depth===0?'mx-2':undefined} data-nav-group={item.label}>
          <button type="button" className={cn(row,activeNavigation.groups.has(item.href)?active:inactive)} aria-label={item.label} aria-expanded={expanded} aria-controls={id} onClick={()=>toggleExpand(item.href)} data-testid={testId}>
            {content}{sidebarOpen&&<ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform',expanded&&'rotate-180')}/>}
          </button>
          {expanded&&sidebarOpen&&<div id={id} className="mt-1 ml-3 border-l-2 border-[hsl(var(--sidebar-primary)/0.35)] pl-1">{renderSidebarItems(item.children,depth+1)}</div>}
        </div>;
      }
      const className=cn(row,depth===0&&'mx-2 w-auto',activeNavigation.leaves.has(item.href)?leafActive:inactive);
      const click=()=>setMobileMenuOpen(false);
      return item.external?<a key={item.href} href={item.href} target="_blank" rel="noopener noreferrer" className={className} onClick={click} data-testid={testId} aria-label={item.label}>{content}{sidebarOpen&&<ExternalLink className="h-3 w-3 shrink-0 opacity-60"/>}</a>:
        <Link key={item.href} href={item.href} className={className} onClick={click} data-testid={testId} aria-label={item.label} aria-current={activeNavigation.leaves.has(item.href)?'page':undefined}>{content}</Link>;
    });
  }

  // Derive shortcuts from the same authorized menu as desktop, including
  // impersonation. A client must never gain employee links through mobile UI.
  const hasStaffWorkspace = sidebarItems.some(item => item.href === "/admin/operations");
  const mobileDestinations = useMemo(() => {
    const home = sidebarItems.find(item => item.href === "/staff/dashboard" || item.href === "/dashboard");
    const schedule = sidebarItems.flatMap(item => item.children ?? []).find(item => item.href === "/admin/operations?tab=day-schedule");
    const timeClock = sidebarItems.flatMap(item => [item, ...(item.children ?? [])])
      .find(item => item.href === "/staff/time" || item.href === "/admin/hr/time");
    const forms = sidebarItems.find(item => item.href === "/staff/forms" || item.href === "/admin/forms");
    const expenseForm = forms?.children?.find(item => item.href === '/admin/forms?section=employee-forms' || item.href === '/staff/forms');
    return [
      home && { ...home, label: "Home", icon: LayoutDashboard },
      schedule && { ...schedule, label: "Schedule", icon: ClipboardList },
      timeClock && { ...timeClock, label: "Time Clock", icon: Clock },
      forms && { ...forms, href: expenseForm?.href ?? forms.href, label: "Forms", icon: FileText },
    ].filter(Boolean) as SidebarItem[];
  }, [sidebarItems]);
  const mobileDestinationActive = (item: SidebarItem) =>
    isPathActive(location, item.label === 'Forms' ? item.href.split('?')[0] : item.href, search);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 1023px)");
    const update = () => { setCompactViewport(media.matches); if (!media.matches) setMobileMenuOpen(false); };
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => { setMobileMenuOpen(false); }, [fullLocation]);

  useEffect(() => {
    if (hasStaffWorkspace) document.body.setAttribute("data-staff-workspace", "true");
    else document.body.removeAttribute("data-staff-workspace");
    return () => document.body.removeAttribute("data-staff-workspace");
  }, [hasStaffWorkspace]);

  useEffect(() => {
    const sidebar = sidebarRef.current;
    const workspace = workspaceRef.current;
    if (!sidebar || !workspace) return;
    sidebar.toggleAttribute("inert", compactViewport && !mobileMenuOpen);
    workspace.toggleAttribute("inert", compactViewport && mobileMenuOpen);
    if (!compactViewport || !mobileMenuOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () => Array.from(sidebar.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, select, [tabindex="0"]')).filter(el => el.getClientRects().length > 0);
    sidebar.querySelector<HTMLButtonElement>('[aria-label="Close navigation"]')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setMobileMenuOpen(false); }
      if (event.key !== "Tab") return;
      const targets = focusable(), first = targets[0], last = targets[targets.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      workspace.removeAttribute("inert");
      document.removeEventListener("keydown", onKeyDown);
      if (previous?.isConnected) previous.focus();
    };
  }, [compactViewport, mobileMenuOpen]);

  const handleLogout = async () => {
    try {
      await apiRequest("POST", "/api/auth/logout");

      // Clear ALL query caches to prevent showing previous user's data
      // This ensures when a new user logs in, they see fresh data, not cached data from previous user
      queryClient.clear();

      // Also invalidate auth query explicitly
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });

      setLocation("/admin/login");
    } catch (error) {
      console.error("Logout failed:", error);
      // Even if logout fails on server, clear cache to prevent data leakage
      queryClient.clear();
    }
  };

  const handleSwitchRole = async (roleId: number, role: RoleOption) => {
    if (roleId === user?.roleId) return;
    setSwitching(true);
    try {
      const res = await fetch(buildApiUrl("/api/auth/switch-role"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ roleId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "Failed to switch account");
      }

      await refreshAuthForSessionTransition(queryClient);
      const target = role.isAdmin
        ? "/dashboard"
        : role.isEmployee
          ? "/staff/dashboard"
          : "/dashboard";
      setLocation(target);
    } catch (e: any) {
      console.error("Switch role failed:", e);
      // Surface the error so the user understands why nothing happened
      // (e.g. backend returned 403 "You do not have access to this role"
      // because the admin who granted access hasn't actually saved it yet,
      // or the session's allowed-roles list is stale).
      toast({
        title: "Couldn't switch account",
        description:
          e?.message ||
          "Switching to that role failed. Ask an admin to confirm the role is granted under Switch account access.",
        variant: "destructive",
      });
    } finally {
      setSwitching(false);
    }
  };

  return (
    // Root shell:
    //   - `flex h-dvh`  — horizontal row, follows the visible viewport.
    //   - `overflow-hidden` — nothing is allowed to scroll the page itself.
    //     Vertical scrolling lives on <main>; horizontal scrolling lives on
    //     whatever inner widget needs it (e.g. the income/expense table).
    //     This stops the whole document from scrolling when a child is wider
    //     than the viewport, which used to visually "cut" the main content
    //     during browser resizes.
    <div className={cn("flex h-dvh bg-background overflow-hidden", hasStaffWorkspace && "staff-app-shell")}>
      <aside
        ref={sidebarRef}
        id="workspace-navigation"
        role={compactViewport && mobileMenuOpen ? "dialog" : undefined}
        aria-modal={compactViewport && mobileMenuOpen ? true : undefined}
        aria-label="Workspace navigation"
        className={cn(
          // Base: flex column chrome for the sidebar.
          "z-[3000] flex flex-col bg-sidebar border-r border-sidebar-border transition-all duration-300",
          // Mobile (< lg): fixed overlay that slides in from the left.
          "fixed inset-y-0 left-0",
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full",
          // Desktop (lg+): promote the sidebar to a normal flex child so it
          // naturally contributes its width to the row and <main> doesn't need
          // a hand-tuned margin. `lg:translate-x-0` cancels the mobile slide
          // transform; `lg:h-dvh` guarantees full height even when the flex
          // parent's stretch ever gets overridden.
          "lg:static lg:translate-x-0 lg:h-dvh lg:flex-shrink-0",
          "w-[min(320px,calc(100vw-40px))]",
          sidebarOpen ? "lg:w-64" : "lg:w-20",
        )}
      >
        <div className="flex shrink-0 items-center justify-between h-16 px-4 border-b border-sidebar-border">
          <Link href={mobileDestinations[0]?.href ?? "/dashboard"} className="flex items-center gap-2" onClick={() => setMobileMenuOpen(false)}>
            <img
              src={sidebarOpen ? "/logo.png" : "/favicon.png"}
              alt="Golden Luxury Auto"
              className={cn(
                "object-contain transition-all duration-300 drop-shadow-[0_0_8px_rgba(234,235,128,0.3)]",
                sidebarOpen ? "w-[180px] md:w-[200px]" : "w-[40px] rounded-md",
              )}
            />
          </Link>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md lg:hidden text-muted-foreground hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* select-none across the whole nav: every row here is a click target,
            and double-clicking one (e.g. collapsing then re-opening a group)
            otherwise starts a text selection that spans the sibling labels. */}
        <nav className="flex-1 overflow-y-auto py-2 select-none">
          {renderSidebarItems(sidebarItems)}
        </nav>

        <div className="p-4 border-t border-sidebar-border">
          <button
            onClick={handleLogout}
            className="flex min-h-11 items-center gap-3 w-full px-3 py-2 rounded text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground transition-colors lg:min-h-9"
            data-testid="button-logout"
          >
            <LogOut className="w-4 h-4" />
            {sidebarOpen && <span className="text-sm">Logout</span>}
          </button>
        </div>
      </aside>

      {/*
        Main column:
          - `flex-1` — consume the viewport width that the sidebar didn't take.
          - `min-w-0` — critical in a flex row; lets this column actually shrink
            below the intrinsic min-width of its content (tables, long headers,
            etc.) instead of being pushed wider and overflowing the shell.
          - `overflow-hidden` — clips any stray overflow at the column boundary
            so the page never develops a horizontal scrollbar; internal scroll
            containers (<main>'s overflow-y-auto and per-widget overflow-auto)
            own their own scrolling.
        We intentionally dropped the previous `lg:ml-64 / lg:ml-20` hack and
        the redundant `w-full` — the sidebar is now a real flex sibling on lg+,
        so it contributes its own width to the row and no manual margin or
        width declaration is needed. `flex-1 min-w-0` is the whole formula.
      */}
      <div ref={workspaceRef} className="flex-1 min-w-0 flex flex-col overflow-hidden transition-all duration-300">
        <header className="workspace-header relative z-[1500] h-14 shrink-0 bg-background border-b border-border flex items-center justify-between px-3 sm:px-4 lg:px-6">
          <button
            onClick={() => { setSidebarOpen(true); setMobileMenuOpen(true); }}
            className="flex h-11 w-11 items-center justify-center rounded-md lg:hidden text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Open navigation"
            aria-expanded={mobileMenuOpen}
            aria-controls="workspace-navigation"
          >
            <Menu className="w-6 h-6" />
          </button>
          {hasStaffWorkspace && <Link href={mobileDestinations[0]?.href ?? "/dashboard"} className="flex h-11 min-w-0 flex-1 items-center px-2 lg:hidden" aria-label="Golden Luxury Auto home">
            <span className="relative block h-8 w-[148px] max-w-full overflow-hidden min-[390px]:w-[164px]">
              <img src="/logo.png" alt="Golden Luxury Auto" width={1920} height={1080} className="absolute left-0 top-1/2 h-auto w-full -translate-y-1/2 drop-shadow-[0_0_0.6px_rgba(0,0,0,0.85)]" />
            </span>
          </Link>}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="hidden h-9 w-9 items-center justify-center rounded-md lg:flex text-muted-foreground hover:text-foreground"
            aria-label={sidebarOpen ? "Collapse navigation" : "Expand navigation"}
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 sm:gap-4">
            <NotificationBell />
            {user && (
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline text-xs sm:text-sm text-muted-foreground truncate max-w-[120px] sm:max-w-none">
                  {user.firstName} {user.lastName}{" "}
                  <span className="hidden sm:inline">({displayRoleName})</span>
                </span>
                {(user as any).roles?.length > 1 &&
                  !(user as any).impersonatorIsAdmin && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 text-muted-foreground"
                          disabled={switching}
                          title="Switch account (same login)"
                          aria-label="Switch account"
                        >
                          {switching ? (
                            <RefreshCw className="h-4 w-4 animate-spin" />
                          ) : (
                            <>
                              <RefreshCw className="h-4 w-4 sm:mr-1" />
                              <span className="hidden sm:inline">
                                Switch account
                              </span>
                            </>
                          )}
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuLabel>Switch to</DropdownMenuLabel>
                        {((user as any).roles as RoleOption[]).map((r) => (
                          <DropdownMenuItem
                            key={r.id}
                            onClick={() => handleSwitchRole(r.id, r)}
                            disabled={r.id === user.roleId || switching}
                          >
                            {r.name} {r.id === user.roleId ? "(current)" : ""}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
              </div>
            )}
            <UserAccountMenu context="app" />
          </div>
        </header>

        {/*
          Keying the page wrapper by the current `location` forces the
          routed content to remount on every navigation — even when the
          user clicks a link to the page they are already on. That way each
          menu selection guarantees a fresh mount: component state is reset,
          useQuery hooks re-run and their loading state is shown, and the
          scroll position resets to the top. The sidebar and header are
          outside this subtree, so they stay mounted and do NOT reload.
        */}
        <main className={cn("flex-1 min-w-0 flex flex-col overflow-y-auto overflow-x-hidden p-3 sm:p-4 md:p-6 bg-background", hasStaffWorkspace && "staff-app-content")}>
          <ViewAsClientBanner />
          {/* Server decides who must sign (non-admin employees with the waiver outstanding). */}
          <EmployeeWaiverLoginPrompt enabled={user?.isEmployee === true && !user?.isAdmin} userId={user?.id} />
          <div key={location} className="flex-1 min-h-0">
            {children}
          </div>
        </main>
        {hasStaffWorkspace && (
          <nav aria-label="Quick navigation" className="workspace-bottom-nav flex shrink-0 items-stretch border-t border-border bg-background px-1 lg:hidden">
            {mobileDestinations.map(item => {
              const Icon = item.icon;
              const active = !mobileMenuOpen && mobileDestinationActive(item);
              return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}
                className={cn("workspace-bottom-link flex min-h-[60px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[10px] font-medium leading-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", active ? "text-foreground" : "text-muted-foreground")}
                onClick={() => setMobileMenuOpen(false)}>
                <span className={cn("flex h-7 w-11 items-center justify-center rounded-full", active && "bg-primary/30")}><Icon aria-hidden="true" className="h-5 w-5" strokeWidth={active ? 2.2 : 1.7} /></span>
                {item.label}
              </Link>;
            })}
            <button type="button" aria-label="More navigation" aria-expanded={mobileMenuOpen} aria-controls="workspace-navigation"
              onClick={() => { setSidebarOpen(true); setMobileMenuOpen(true); }}
              className="workspace-bottom-link flex min-h-[60px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[10px] font-medium leading-3 text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className={cn("flex h-7 w-11 items-center justify-center rounded-full", !mobileDestinations.some(mobileDestinationActive) && "bg-primary/30 text-foreground")}><Ellipsis className="h-5 w-5" aria-hidden="true" /></span>
              More
            </button>
          </nav>
        )}
      </div>

      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-foreground/20 z-[2999] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}
    </div>
  );
}

// Tracks whether an ancestor AdminLayout has already rendered the shell
// (sidebar + header + auth guard). When true, nested <AdminLayout> usages
// inside individual pages become a pass-through. This lets the shell stay
// mounted across route changes so navigation only swaps the <main> content
// instead of unmounting/remounting the entire sidebar and header.
const AdminLayoutMountedContext = createContext<boolean>(false);

export function AdminLayout({ children }: AdminLayoutProps) {
  const alreadyMounted = useContext(AdminLayoutMountedContext);

  if (alreadyMounted) {
    return <>{children}</>;
  }

  return (
    <AdminLayoutMountedContext.Provider value={true}>
      <AuthGuard>
        <AdminLayoutContent>{children}</AdminLayoutContent>
      </AuthGuard>
    </AdminLayoutMountedContext.Provider>
  );
}
