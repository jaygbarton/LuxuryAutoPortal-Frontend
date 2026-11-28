/**
 * DashboardRouter
 *
 * Smart router for /dashboard — shows:
 *   - Admin dashboard  (isAdmin === true)
 *   - Client dashboard (isClient === true)
 *   - Redirects to /admin/login if unauthenticated
 */

import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Loader2 } from "lucide-react";
import { lazyWithRecovery as lazy } from "@/lib/lazyWithRecovery";
import { authMeQueryFn } from "@/lib/queryClient";

// Each role downloads only its own dashboard. The surrounding route supplies
// the Suspense fallback.
const AdminDashboard = lazy(() => import("@/pages/admin/dashboard"));
const ClientDashboardPage = lazy(() => import("@/pages/client/dashboard"));

interface AuthMe {
  user?: {
    id?: number;
    email?: string;
    isAdmin?: boolean;
    isClient?: boolean;
    isEmployee?: boolean;
    viewAsClient?: {
      clientId: number;
      clientEmail: string;
      clientName: string;
      startedAt: string;
    };
    viewAsEmployee?: {
      employeeId: number;
      employeeEmail: string;
      employeeName: string;
      startedAt: string;
    };
  };
}

export default function DashboardRouter() {
  const [, setLocation] = useLocation();

  const { data, isLoading } = useQuery<AuthMe>({
    queryKey: ["/api/auth/me"],
    queryFn: authMeQueryFn,
    retry: false,
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-card flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#D3BC8D]" />
      </div>
    );
  }

  const user = data?.user;

  if (!user) {
    setLocation("/admin/login");
    return null;
  }

  // Admin "View as ..." impersonation: render the impersonated user's home.
  // Note: backend flips isAdmin to false during impersonation, so the
  // explicit viewAsClient/viewAsEmployee checks fire on user.isClient /
  // user.isEmployee paths below — but we keep these explicit branches
  // first as a defensive guard in case the flag flip ever changes.
  if (user.viewAsClient?.clientId) {
    return <ClientDashboardPage />;
  }
  if (user.viewAsEmployee?.employeeId) {
    setLocation("/staff/dashboard");
    return null;
  }

  if (user.isAdmin) {
    return <AdminDashboard />;
  }

  if (user.isClient) {
    return <ClientDashboardPage />;
  }

  // Staff/employee — send to staff dashboard
  setLocation("/staff/dashboard");
  return null;
}
