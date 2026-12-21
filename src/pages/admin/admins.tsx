import { optionKeywords } from "@/lib/select-search";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AdminLayout } from "@/components/admin/admin-layout";
import { AdminPageLinks } from "@/components/admin/AdminPageLinks";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, authMeQueryFn, buildApiUrl } from "@/lib/queryClient";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SwitchableRolesSection } from "@/components/admin/SwitchableRolesSection";
import { cn } from "@/lib/utils";
import {
  Plus,
  Pencil,
  Mail,
  Loader2,
  Trash2,
  ExternalLink,
  Search,
  X,
} from "lucide-react";
import { format } from "date-fns";
import { CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";

interface AdminUser {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  roleId: number;
  isActive: boolean;
  /** True when this user is a co-host (no dedicated role; flagged by the API
   *  via email match against co_hosts). Display-only — the role stays Admin. */
  isCoHost: boolean;
  /** Name of the co-host whose team this user belongs to (null if none). */
  coHostName: string | null;
  /** True when this user is a super admin (can edit Time Sheet + Admins panel). */
  isSuperAdmin: boolean;
  createdAt: string;
}

interface Role {
  id: number;
  name: string;
  isAdmin: boolean;
  isEmployee: boolean;
}

interface QuickLink {
  id: number;
  category: string;
  title: string;
  url: string;
  visibleToAdmins: boolean;
  visibleToClients: boolean;
  visibleToEmployees: boolean;
  createdAt: string;
}

/**
 * Normalize API responses that may come wrapped ({ success, <key>: [...] })
 * or as plain arrays. Also normalizes legacy field names between the two
 * backend implementations so the UI has a single canonical shape.
 */
function unwrapList<T>(data: any, key: string): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && Array.isArray(data[key])) return data[key] as T[];
  return [];
}

function normalizeUser(raw: any): AdminUser {
  return {
    id: Number(raw.id),
    firstName: raw.firstName ?? "",
    lastName: raw.lastName ?? "",
    email: raw.email ?? "",
    role: raw.role ?? raw.roleName ?? "",
    roleId: Number(raw.roleId ?? 0),
    isActive: Boolean(raw.isActive),
    isCoHost: Boolean(raw.isCoHost),
    coHostName: raw.coHostName ? String(raw.coHostName).trim() || null : null,
    isSuperAdmin: Boolean(raw.isSuperAdmin),
    createdAt: raw.createdAt
      ? typeof raw.createdAt === "string"
        ? raw.createdAt
        : new Date(raw.createdAt).toISOString()
      : "",
  };
}

function normalizeRole(raw: any): Role {
  return {
    id: Number(raw.id),
    name: raw.name ?? "",
    isAdmin: Boolean(raw.isAdmin),
    isEmployee: Boolean(raw.isEmployee),
  };
}

function normalizeQuickLink(raw: any): QuickLink {
  return {
    id: Number(raw.id),
    category: raw.category ?? "",
    title: raw.title ?? "",
    url: raw.url ?? "",
    visibleToAdmins: Boolean(raw.visibleToAdmins ?? raw.isVisibleToAdmins),
    visibleToClients: Boolean(raw.visibleToClients ?? raw.isVisibleToClients),
    visibleToEmployees: Boolean(
      raw.visibleToEmployees ?? raw.isVisibleToEmployees
    ),
    createdAt: raw.createdAt ?? "",
  };
}

const userSchema = z.object({
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
  email: z.string().email("Invalid email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .optional()
    .or(z.literal("")),
  roleId: z.number().int().positive("Role is required"),
  isSuperAdmin: z.boolean().optional(),
});

const quickLinkSchema = z.object({
  category: z.string().min(1, "Category is required"),
  title: z.string().min(1, "Title is required"),
  url: z.string().url("Valid URL is required"),
  visibleToAdmins: z.boolean().default(true),
  visibleToClients: z.boolean().default(true),
  visibleToEmployees: z.boolean().default(true),
});

type UserFormData = z.infer<typeof userSchema>;
type QuickLinkFormData = z.infer<typeof quickLinkSchema>;

export default function AdminsPage() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [isQuickLinkModalOpen, setIsQuickLinkModalOpen] = useState(false);
  const [editingQuickLink, setEditingQuickLink] = useState<QuickLink | null>(
    null
  );
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: allUsers, isLoading } = useQuery<AdminUser[]>({
    queryKey: ["/api/admin/users"],
    queryFn: async () => {
      const response = await fetch(buildApiUrl("/api/admin/users"), {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch users");
      const json = await response.json();
      return unwrapList<any>(json, "users").map(normalizeUser);
    },
    retry: false,
  });

  // Current session admin — used to prevent self-deletion from the UI and to
  // gate edits to super admins (Cathy/Jay/Jin) only.
  const { data: currentSession } = useQuery<{ user?: { id?: number; isSuperAdmin?: boolean } }>({
    queryKey: ["/api/auth/me"],
    queryFn: authMeQueryFn,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  const currentUserId = Number(currentSession?.user?.id ?? 0);
  // Only super admins may add/edit/delete admins or change roles. Others get a
  // read-only panel and a "contact super admin" notice if they try.
  const isSuperAdmin = Boolean(currentSession?.user?.isSuperAdmin);
  const notifyNoAdminAccess = () =>
    toast({
      title: "No access",
      description: "Please contact the super admin to update the Admins panel.",
      variant: "destructive",
    });

  const { data: roles } = useQuery<Role[]>({
    queryKey: ["/api/admin/roles"],
    queryFn: async () => {
      const response = await fetch(buildApiUrl("/api/admin/roles"), {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch roles");
      const json = await response.json();
      return unwrapList<any>(json, "roles").map(normalizeRole);
    },
    retry: false,
  });

  // Filter to only Admin/Employee users on the frontend. Some backend routes
  // return all users (including clients). The admin page should only show
  // portal administrators and staff.
  const adminRoleIds = new Set(
    (roles ?? [])
      .filter((r) => r.isAdmin || r.isEmployee)
      .map((r) => r.id)
  );
  const users = (allUsers ?? []).filter((u) => {
    if (adminRoleIds.size > 0) return adminRoleIds.has(u.roleId);
    // Fallback when roles haven't loaded yet: match on role name
    const name = (u.role || "").toLowerCase();
    return name.includes("admin") || name.includes("employee") || name.includes("staff");
  });

  // Filter bar: search (name/email) + role + status. `displayRole` resolves the
  // shown role (Admin / Employee / Co-Host), so the role filter matches it.
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const filteredUsers = users.filter((u) => {
    const q = searchTerm.trim().toLowerCase();
    if (q) {
      const hay = `${u.firstName ?? ""} ${u.lastName ?? ""} ${u.email ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (roleFilter !== "all") {
      if (roleFilter === "co-host") {
        if (!u.isCoHost) return false;
      } else {
        // Admin / Employee: exclude co-hosts (shown as their own role) and
        // match the underlying role name.
        if (u.isCoHost) return false;
        if (!(u.role || "").toLowerCase().includes(roleFilter)) return false;
      }
    }
    if (statusFilter !== "all") {
      if (statusFilter === "active" && !u.isActive) return false;
      if (statusFilter === "inactive" && u.isActive) return false;
    }
    return true;
  });
  const isFiltered = searchTerm.trim() !== "" || roleFilter !== "all" || statusFilter !== "all";

  const { data: quickLinks } = useQuery<QuickLink[]>({
    queryKey: ["/api/admin/quick-links"],
    queryFn: async () => {
      const response = await fetch(buildApiUrl("/api/admin/quick-links"), {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch quick links");
      const json = await response.json();
      return unwrapList<any>(json, "quickLinks").map(normalizeQuickLink);
    },
    retry: false,
  });

  const form = useForm<UserFormData>({
    resolver: zodResolver(userSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      email: "",
      password: "",
      roleId: 0,
      isSuperAdmin: false,
    },
  });

  const quickLinkForm = useForm<QuickLinkFormData>({
    resolver: zodResolver(quickLinkSchema),
    defaultValues: {
      category: "Reports Center",
      title: "",
      url: "",
      visibleToAdmins: true,
      visibleToClients: true,
      visibleToEmployees: true,
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: UserFormData) => {
      const { password, ...userData } = data;
      const payload = password ? { ...userData, password } : userData;
      const response = await apiRequest("POST", "/api/admin/users", payload);
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to create user");
      }
      return response.json();
    },
    onSuccess: (result: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      // When the email already existed, the backend adds the role to the
      // user's switch-account access instead of creating a new row. Show the
      // server's explanation so the admin knows what happened.
      if (result?.promoted) {
        toast({
          title: "Existing user promoted",
          description:
            result.message ||
            "This email already has an account. The selected role was added to their switch-account access.",
        });
      } else {
        toast({
          title: "Success",
          description: "User created successfully",
        });
      }
      setIsModalOpen(false);
      form.reset();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to create user",
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({
      id,
      data,
      isActive,
    }: {
      id: number;
      data: UserFormData;
      isActive: boolean;
    }) => {
      const { password, ...userData } = data;
      const payload: any = { ...userData, isActive };
      if (password && password.length > 0) {
        payload.password = password;
      }
      const response = await apiRequest(
        "PUT",
        `/api/admin/users/${id}`,
        payload
      );
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to update user");
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      toast({
        title: "Success",
        description: "User updated successfully",
      });
      setIsModalOpen(false);
      setEditingUser(null);
      form.reset();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update user",
        variant: "destructive",
      });
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async (user: AdminUser) => {
      const payload = {
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        roleId: user.roleId,
        isActive: !user.isActive,
      };
      const response = await apiRequest(
        "PUT",
        `/api/admin/users/${user.id}`,
        payload
      );
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to update user");
      }
      return response.json();
    },
    onSuccess: (_data, user) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      toast({
        title: "Success",
        description: `User ${user.isActive ? "deactivated" : "activated"} successfully`,
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update status",
        variant: "destructive",
      });
    },
  });

  // Permanently remove an admin/employee from the portal. The backend
  // anonymizes the user row rather than hard-deleting it so every record
  // they added to the system (payments recorded, income/expense entries,
  // cars onboarded, etc.) is preserved via its foreign key.
  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const response = await apiRequest("DELETE", `/api/admin/users/${id}`);
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || "Failed to delete user");
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      toast({
        title: "User deleted",
        description:
          "The account is permanently removed. Their historical data is preserved.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to delete user",
        variant: "destructive",
      });
    },
  });

  const handleAddClick = () => {
    if (!isSuperAdmin) return notifyNoAdminAccess();
    setEditingUser(null);
    form.reset({
      firstName: "",
      lastName: "",
      email: "",
      password: "",
      roleId: 0,
      isSuperAdmin: false,
    });
    setIsModalOpen(true);
  };

  const handleEditClick = (user: AdminUser) => {
    if (!isSuperAdmin) return notifyNoAdminAccess();
    setEditingUser(user);
    form.reset({
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      password: "",
      roleId: user.roleId,
      isSuperAdmin: user.isSuperAdmin,
    });
    setIsModalOpen(true);
  };

  const onSubmit = (data: UserFormData) => {
    if (editingUser) {
      updateMutation.mutate({
        id: editingUser.id,
        data,
        isActive: editingUser.isActive,
      });
    } else {
      if (!data.password || data.password.length === 0) {
        toast({
          title: "Error",
          description: "Password is required for new users",
          variant: "destructive",
        });
        return;
      }
      createMutation.mutate(data);
    }
  };


  const quickLinkCreateMutation = useMutation({
    mutationFn: async (data: QuickLinkFormData) => {
      const payload = {
        ...data,
        isVisibleToAdmins: data.visibleToAdmins,
        isVisibleToClients: data.visibleToClients,
        isVisibleToEmployees: data.visibleToEmployees,
        isVisibleToStaff: data.visibleToEmployees,
      };
      const response = await apiRequest(
        "POST",
        "/api/admin/quick-links",
        payload
      );
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to create quick link");
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/quick-links"] });
      queryClient.invalidateQueries({ queryKey: ["/api/quick-links"] });
      toast({
        title: "Success",
        description: "Quick link created successfully",
      });
      setIsQuickLinkModalOpen(false);
      quickLinkForm.reset();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to create quick link",
        variant: "destructive",
      });
    },
  });

  const quickLinkUpdateMutation = useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: number;
      data: QuickLinkFormData;
    }) => {
      const payload = {
        ...data,
        isVisibleToAdmins: data.visibleToAdmins,
        isVisibleToClients: data.visibleToClients,
        isVisibleToEmployees: data.visibleToEmployees,
        isVisibleToStaff: data.visibleToEmployees,
      };
      const response = await apiRequest(
        "PUT",
        `/api/admin/quick-links/${id}`,
        payload
      );
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to update quick link");
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/quick-links"] });
      queryClient.invalidateQueries({ queryKey: ["/api/quick-links"] });
      toast({
        title: "Success",
        description: "Quick link updated successfully",
      });
      setIsQuickLinkModalOpen(false);
      setEditingQuickLink(null);
      quickLinkForm.reset();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update quick link",
        variant: "destructive",
      });
    },
  });

  const quickLinkDeleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const response = await apiRequest(
        "DELETE",
        `/api/admin/quick-links/${id}`
      );
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to delete quick link");
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/quick-links"] });
      queryClient.invalidateQueries({ queryKey: ["/api/quick-links"] });
      toast({
        title: "Success",
        description: "Quick link deleted successfully",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to delete quick link",
        variant: "destructive",
      });
    },
  });

  const handleAddQuickLink = () => {
    setEditingQuickLink(null);
    quickLinkForm.reset({
      category: "Reports Center",
      title: "",
      url: "",
      visibleToAdmins: true,
      visibleToClients: true,
      visibleToEmployees: true,
    });
    setIsQuickLinkModalOpen(true);
  };

  const handleEditQuickLink = (link: QuickLink) => {
    setEditingQuickLink(link);
    quickLinkForm.reset({
      category: link.category,
      title: link.title,
      url: link.url,
      visibleToAdmins: link.visibleToAdmins,
      visibleToClients: link.visibleToClients,
      visibleToEmployees: link.visibleToEmployees,
    });
    setIsQuickLinkModalOpen(true);
  };

  const handleDeleteQuickLink = (id: number) => {
    quickLinkDeleteMutation.mutate(id);
  };

  const onQuickLinkSubmit = (data: QuickLinkFormData) => {
    if (editingQuickLink) {
      quickLinkUpdateMutation.mutate({ id: editingQuickLink.id, data });
    } else {
      quickLinkCreateMutation.mutate(data);
    }
  };

  const getInitials = (firstName: string, lastName: string) => {
    return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
  };

  // Co-hosts share the Admin role (no dedicated role exists), so show their
  // role as "Co-Host" in the UI. The underlying role/permissions are unchanged.
  // Team members added under a co-host show as "Co-Host Employee" / "Co-Host Admin".
  const displayRole = (user: AdminUser) =>
    user.isCoHost ? "Co-Host" : user.coHostName ? `Co-Host ${user.role}` : user.role;

  const getRoleBadgeColor = (role: string) => {
    if (role.toLowerCase().includes("co-host") || role.toLowerCase().includes("co_host")) {
      return "bg-purple-500/20 text-purple-700 border-purple-500/30 font-semibold";
    }
    if (role.toLowerCase().includes("admin")) {
      return "bg-[#D3BC8D]/40 text-black border-[#D3BC8D]/60 font-semibold";
    }
    if (role.toLowerCase().includes("employee")) {
      return "bg-blue-500/20 text-blue-700 border-blue-500/30 font-medium";
    }
    return "bg-gray-500/20 text-gray-700 border-gray-500/30 font-medium";
  };

  return (
    <AdminLayout>
      <div className="space-y-4 sm:space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
          <div>
            <h1 className="text-2xl font-bold text-primary">Admins</h1>
            <p className="text-muted-foreground text-xs sm:text-sm">
              Manage portal administrators
            </p>
          </div>
          <Button
            onClick={handleAddClick}
            className="bg-primary text-primary-foreground hover:bg-primary/80 font-medium w-full sm:w-auto"
            data-testid="button-add-admin"
          >
            <Plus className="w-4 h-4 sm:mr-2" />
            <span className="hidden sm:inline">Add New Admin</span>
            <span className="sm:hidden">Add Admin</span>
          </Button>
        </div>

        {/* Filter bar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] max-w-xs flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search name or email…"
              className="pl-8 h-9 bg-card border-border text-sm"
            />
          </div>
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="w-[140px] h-9 bg-card border-border text-sm"><SelectValue placeholder="Role" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Roles</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="employee">Employee</SelectItem>
              <SelectItem value="co-host">Co-Host</SelectItem>
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[140px] h-9 bg-card border-border text-sm"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>
          {isFiltered && (
            <Button variant="ghost" size="sm" onClick={() => { setSearchTerm(""); setRoleFilter("all"); setStatusFilter("all"); }} className="text-xs text-[#B8860B]">
              <X className="w-3.5 h-3.5 mr-1" /> Clear
            </Button>
          )}
        </div>

        <Card className="bg-card border-border overflow-hidden">
          <CardContent className="p-0">
            <div className="w-full max-w-full overflow-x-auto">
              <table className="w-full min-w-[640px]">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left text-[10px] sm:text-xs font-medium text-foreground uppercase tracking-wider px-3 sm:px-6 py-3 sm:py-4">
                      Name
                    </th>
                    <th className="text-left text-[10px] sm:text-xs font-medium text-muted-foreground uppercase tracking-wider px-3 sm:px-6 py-3 sm:py-4 hidden md:table-cell">
                      Email
                    </th>
                    <th className="text-left text-[10px] sm:text-xs font-medium text-foreground uppercase tracking-wider px-3 sm:px-6 py-3 sm:py-4">
                      Role
                    </th>
                    <th className="text-left text-[10px] sm:text-xs font-medium text-foreground uppercase tracking-wider px-3 sm:px-6 py-3 sm:py-4">
                      Co-Host
                    </th>
                    <th className="text-left text-[10px] sm:text-xs font-medium text-foreground uppercase tracking-wider px-3 sm:px-6 py-3 sm:py-4">
                      Status
                    </th>
                    <th className="text-left text-[10px] sm:text-xs font-medium text-muted-foreground uppercase tracking-wider px-3 sm:px-6 py-3 sm:py-4 hidden lg:table-cell">
                      Created
                    </th>
                    <th className="text-right text-[10px] sm:text-xs font-medium text-foreground uppercase tracking-wider px-3 sm:px-6 py-3 sm:py-4">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {isLoading ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-6 py-8 text-center text-muted-foreground"
                      >
                        Loading administrators...
                      </td>
                    </tr>
                  ) : filteredUsers && filteredUsers.length > 0 ? (
                    filteredUsers.map((user) => (
                      <tr
                        key={user.id}
                        className="hover:bg-muted/50 transition-colors"
                        data-testid={`row-admin-${user.id}`}
                      >
                        <td className="px-3 sm:px-6 py-3 sm:py-4">
                          <div className="flex items-center gap-2 sm:gap-3">
                            <Avatar className="w-8 h-8 sm:w-10 sm:h-10 bg-[#D3BC8D]/20">
                              <AvatarFallback className="bg-[#D3BC8D]/20 text-primary text-xs sm:text-sm font-medium">
                                {getInitials(user.firstName, user.lastName)}
                              </AvatarFallback>
                            </Avatar>
                            <div className="flex flex-col">
                              <span className="text-foreground font-medium text-xs sm:text-sm">
                              {user.firstName} {user.lastName}
                            </span>
                              <span className="text-muted-foreground text-[10px] sm:text-xs md:hidden">
                                {user.email}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 sm:px-6 py-3 sm:py-4 hidden md:table-cell">
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <Mail className="w-4 h-4" />
                            <span className="text-xs sm:text-sm">{user.email}</span>
                          </div>
                        </td>
                        <td className="px-3 sm:px-6 py-3 sm:py-4">
                          <div className="flex flex-wrap items-center gap-1">
                            <Badge
                              variant="outline"
                              className={cn(getRoleBadgeColor(displayRole(user)), "text-[10px] sm:text-xs")}
                            >
                              {displayRole(user)}
                            </Badge>
                            {user.isSuperAdmin && (
                              <Badge
                                variant="outline"
                                className="text-[10px] sm:text-xs bg-amber-100 text-amber-800 border-amber-300"
                              >
                                Super Admin
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="px-3 sm:px-6 py-3 sm:py-4 text-xs sm:text-sm text-muted-foreground">
                          {user.isCoHost ? `${user.firstName} ${user.lastName}` : user.coHostName ?? "—"}
                        </td>
                        <td className="px-3 sm:px-6 py-3 sm:py-4">
                          <Badge
                            variant="outline"
                            className={cn(
                              user.isActive
                                ? "bg-green-500/20 text-green-700 border-green-500/30"
                                : "bg-red-500/20 text-red-700 border-red-500/30",
                              "text-[10px] sm:text-xs"
                            )}
                          >
                            {user.isActive ? "Active" : "Inactive"}
                          </Badge>
                        </td>
                        <td className="px-3 sm:px-6 py-3 sm:py-4 text-muted-foreground text-xs sm:text-sm hidden lg:table-cell">
                          {format(new Date(user.createdAt), "MM/dd/yyyy")}
                        </td>
                        <td className="px-3 sm:px-6 py-3 sm:py-4 text-right">
                          <div className="flex items-center justify-end gap-1 sm:gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-muted-foreground hover:text-foreground text-xs sm:text-sm px-2 sm:px-3"
                              onClick={() => handleEditClick(user)}
                              data-testid={`button-edit-admin-${user.id}`}
                            >
                              <Pencil className="w-3 h-3 sm:w-4 sm:h-4 sm:mr-1" />
                              <span className="hidden sm:inline">Edit</span>
                            </Button>
                            <ConfirmDialog
                              trigger={
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className={cn(
                                    "text-xs sm:text-sm px-2 sm:px-3",
                                    user.isActive
                                      ? "text-red-600 hover:text-red-700"
                                      : "text-green-600 hover:text-green-700"
                                  )}
                                  disabled={toggleActiveMutation.isPending || !isSuperAdmin}
                                  title={!isSuperAdmin ? "Only the super admin can change this" : undefined}
                                  data-testid={`button-toggle-admin-${user.id}`}
                                >
                                  <span className="hidden sm:inline">
                                    {user.isActive ? "Deactivate" : "Activate"}
                                  </span>
                                  <span className="sm:hidden">
                                    {user.isActive ? "Off" : "On"}
                                  </span>
                                </Button>
                              }
                              title={
                                user.isActive
                                  ? "Deactivate Admin"
                                  : "Activate Admin"
                              }
                              description={
                                user.isActive
                                  ? `Deactivate ${user.firstName} ${user.lastName}? They will no longer be able to sign in.`
                                  : `Reactivate ${user.firstName} ${user.lastName}? They will be able to sign in again.`
                              }
                              confirmText={
                                user.isActive ? "Deactivate" : "Activate"
                              }
                              cancelText="Cancel"
                              variant={
                                user.isActive ? "destructive" : "default"
                              }
                              onConfirm={() => {
                                if (!isSuperAdmin) return notifyNoAdminAccess();
                                toggleActiveMutation.mutate(user);
                              }}
                            />
                            <ConfirmDialog
                              trigger={
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-red-600 hover:text-red-700 hover:bg-red-500/10 px-2 sm:px-3"
                                  disabled={
                                    deleteMutation.isPending ||
                                    currentUserId === user.id ||
                                    !isSuperAdmin
                                  }
                                  title={
                                    !isSuperAdmin
                                      ? "Only the super admin can delete users"
                                      : currentUserId === user.id
                                      ? "You cannot delete your own account"
                                      : "Permanently delete user"
                                  }
                                  data-testid={`button-delete-admin-${user.id}`}
                                >
                                  <Trash2 className="w-3 h-3 sm:w-4 sm:h-4" />
                                  <span className="sr-only">Delete</span>
                                </Button>
                              }
                              title="Permanently delete admin"
                              description={`Permanently delete ${user.firstName} ${user.lastName}? Their login will be removed and cannot be recovered. Records they've added to the system (payments, income/expense entries, cars, contracts, etc.) will be preserved and stay linked in the history.`}
                              confirmText="Delete permanently"
                              cancelText="Cancel"
                              variant="destructive"
                              onConfirm={() => {
                                if (!isSuperAdmin) return notifyNoAdminAccess();
                                deleteMutation.mutate(user.id);
                              }}
                            />
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-6 py-8 text-center text-muted-foreground"
                      >
                        {isFiltered ? "No administrators match your filters." : "No administrators found"}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Add/Edit User Modal */}
        <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
          <DialogContent className="bg-card border-border text-foreground max-w-[95vw] sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="text-lg sm:text-xl font-semibold">
                {editingUser
                  ? editingUser.isCoHost
                    ? "Edit Co-Host"
                    : "Edit Admin"
                  : "Add New Admin"}
              </DialogTitle>
              <DialogDescription className="text-muted-foreground">
                {editingUser
                  ? editingUser.isCoHost
                    ? "Update co-host user information"
                    : "Update admin user information"
                  : "Create a new administrator account"}
              </DialogDescription>
            </DialogHeader>

            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(onSubmit)}
                className="space-y-4 mt-4"
              >
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="firstName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-muted-foreground">
                          First Name
                        </FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            className="bg-card border-border text-foreground focus:border-primary"
                            placeholder="John"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="lastName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-muted-foreground">
                          Last Name
                        </FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            className="bg-card border-border text-foreground focus:border-primary"
                            placeholder="Doe"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-muted-foreground">Email</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          type="email"
                          className="bg-card border-border text-foreground focus:border-primary"
                          placeholder="john.doe@example.com"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-muted-foreground">
                        Password{" "}
                        {editingUser && "(leave blank to keep current)"}
                      </FormLabel>
                      <FormControl>
                        <PasswordInput
                          {...field}
                          className="bg-card border-border text-foreground focus:border-primary"
                          placeholder="••••••••"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {editingUser?.isCoHost ? (
                  // Co-hosts share the Admin role under the hood; show the role
                  // read-only as "Co-Host" so it isn't accidentally re-assigned
                  // (which would break their fleet scoping) and isn't mislabeled.
                  <FormItem>
                    <FormLabel className="text-muted-foreground">Role</FormLabel>
                    <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
                      Co-Host
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Co-hosts are managed from the Co-Hosts page.
                    </p>
                  </FormItem>
                ) : (
                  <FormField
                    control={form.control}
                    name="roleId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-muted-foreground">Role</FormLabel>
                        <Select
                          onValueChange={(value) =>
                            field.onChange(parseInt(value, 10))
                          }
                          value={field.value?.toString() || ""}
                        >
                          <FormControl>
                            <SelectTrigger className="bg-card border-border text-foreground focus:border-primary">
                              <SelectValue placeholder="Select a role" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent className="bg-card border-border text-foreground">
                            {roles
                              ?.filter((role) => role.isAdmin || role.isEmployee)
                              .map((role) => (
                                <SelectItem searchKeywords={optionKeywords(role)}
                                  key={role.id}
                                  value={role.id.toString()}
                                >
                                  {role.name}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                {/* Super Admin grant — only super admins can grant/revoke this.
                    Super admins alone may edit the Time Sheet + Admins panel. */}
                <FormField
                  control={form.control}
                  name="isSuperAdmin"
                  render={({ field }) => (
                    <FormItem className="rounded-lg border border-border p-3 space-y-2">
                      <div className="flex items-start gap-3">
                        <FormControl>
                          <Checkbox
                            checked={!!field.value}
                            onCheckedChange={(v) => field.onChange(Boolean(v))}
                            className="mt-0.5"
                          />
                        </FormControl>
                        <div className="space-y-0.5">
                          <FormLabel className="text-foreground font-medium">
                            Super Admin
                          </FormLabel>
                          <p className="text-xs text-muted-foreground">
                            Super admins are the only users who can edit the Time
                            Sheet and the Admins panel.
                          </p>
                        </div>
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {editingUser && (
                  <SwitchableRolesSection
                    userId={editingUser.id}
                    roles={roles ?? []}
                    onSaved={() => queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] })}
                  />
                )}

                <div className="flex justify-end gap-3 pt-4">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setIsModalOpen(false);
                      setEditingUser(null);
                      form.reset();
                    }}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-primary text-primary-foreground hover:bg-primary/80 font-medium"
                    disabled={
                      createMutation.isPending || updateMutation.isPending
                    }
                  >
                    {(createMutation.isPending || updateMutation.isPending) && (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    )}
                    {editingUser ? "Update" : "Create"}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>

        {/* Quick Links Management Section — hidden per request; the modal and
            state below remain so it can be re-enabled by flipping this guard. */}
        {false && (
        <div className="mt-12 space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold text-foreground">
                Quick Links Management
              </h2>
              <p className="text-muted-foreground text-sm">
                Manage quick links for Reports, Support, and Forms centers
              </p>
            </div>
            <Button
              onClick={handleAddQuickLink}
              className="bg-primary text-primary-foreground hover:bg-primary/80 font-medium"
            >
              <Plus className="w-4 h-4 mr-2" />
              Add Quick Link
            </Button>
          </div>

          <Card className="bg-card border-border">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left text-xs font-medium text-foreground uppercase tracking-wider px-6 py-4">
                        Category
                      </th>
                      <th className="text-left text-xs font-medium text-foreground uppercase tracking-wider px-6 py-4">
                        Title
                      </th>
                      <th className="text-left text-xs font-medium text-foreground uppercase tracking-wider px-6 py-4">
                        URL
                      </th>
                      <th className="text-left text-xs font-medium text-foreground uppercase tracking-wider px-6 py-4">
                        Visibility
                      </th>
                      <th className="text-right text-xs font-medium text-foreground uppercase tracking-wider px-6 py-4">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {quickLinks && (quickLinks?.length ?? 0) > 0 ? (
                      quickLinks?.map((link) => (
                        <tr
                          key={link.id}
                          className="hover:bg-muted/50 transition-colors"
                        >
                          <td className="px-6 py-4">
                            <Badge
                              variant="outline"
                              className="bg-blue-500/20 text-blue-700 border-blue-500/30"
                            >
                              {link.category}
                            </Badge>
                          </td>
                          <td className="px-6 py-4 text-foreground font-medium">
                            {link.title}
                          </td>
                          <td className="px-6 py-4">
                            <a
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-muted-foreground hover:text-blue-700 flex items-center gap-1 text-sm"
                            >
                              {link.url.length > 40
                                ? `${link.url.substring(0, 40)}...`
                                : link.url}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex flex-wrap gap-2">
                              {link.visibleToAdmins && (
                                <Badge
                                  variant="outline"
                                  className="bg-[#D3BC8D]/40 text-black border-[#D3BC8D]/60 text-xs font-semibold"
                                >
                                  Admin
                                </Badge>
                              )}
                              {link.visibleToClients && (
                                <Badge
                                  variant="outline"
                                  className="bg-green-500/20 text-green-700 border-green-500/30 text-xs font-semibold"
                                >
                                  Client
                                </Badge>
                              )}
                              {link.visibleToEmployees && (
                                <Badge
                                  variant="outline"
                                  className="bg-blue-500/20 text-blue-700 border-blue-500/30 text-xs font-semibold"
                                >
                                  Employee
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-muted-foreground hover:text-foreground"
                                onClick={() => handleEditQuickLink(link)}
                              >
                                <Pencil className="w-4 h-4" />
                              </Button>
                              <ConfirmDialog
                                trigger={
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="text-muted-foreground hover:text-red-700"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </Button>
                                }
                                title="Delete Quick Link"
                                description="Are you sure you want to delete this quick link?"
                                confirmText="Delete"
                                cancelText="Cancel"
                                variant="destructive"
                                onConfirm={() => handleDeleteQuickLink(link.id)}
                              />
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-6 py-8 text-center text-muted-foreground"
                        >
                          No quick links found. Add one to get started.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
        )}

        {/* Quick Link Modal */}
        <Dialog
          open={isQuickLinkModalOpen}
          onOpenChange={setIsQuickLinkModalOpen}
        >
          <DialogContent className="bg-card border-border text-foreground max-w-[95vw] sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="text-lg sm:text-xl font-semibold">
                {editingQuickLink ? "Edit Quick Link" : "Add Quick Link"}
              </DialogTitle>
              <DialogDescription className="text-muted-foreground">
                {editingQuickLink
                  ? "Update quick link information"
                  : "Create a new quick link for users"}
              </DialogDescription>
            </DialogHeader>

            <Form {...quickLinkForm}>
              <form
                onSubmit={quickLinkForm.handleSubmit(onQuickLinkSubmit)}
                className="space-y-4 mt-4"
              >
                <FormField
                  control={quickLinkForm.control}
                  name="category"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-muted-foreground">Category</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value}
                      >
                        <FormControl>
                          <SelectTrigger className="bg-card border-border text-foreground focus:border-primary">
                            <SelectValue placeholder="Select category" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent className="bg-card border-border text-foreground">
                          <SelectItem value="Reports Center">
                            Reports Center
                          </SelectItem>
                          <SelectItem value="Support Center">
                            Support Center
                          </SelectItem>
                          <SelectItem value="Forms Center">
                            Forms Center
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={quickLinkForm.control}
                  name="title"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-muted-foreground">Title</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          className="bg-card border-border text-foreground focus:border-primary"
                          placeholder="Link title"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={quickLinkForm.control}
                  name="url"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-muted-foreground">URL</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          type="url"
                          className="bg-card border-border text-foreground focus:border-primary"
                          placeholder="https://example.com"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="space-y-3">
                  <FormLabel className="text-muted-foreground">Visibility</FormLabel>
                  <FormField
                    control={quickLinkForm.control}
                    name="visibleToAdmins"
                    render={({ field }) => (
                      <FormItem className="flex items-center space-x-3 space-y-0">
                        <FormControl>
                          <Checkbox
                            checked={field.value}
                            onCheckedChange={field.onChange}
                            className="border-border data-[state=checked]:bg-[#D3BC8D] data-[state=checked]:border-primary"
                          />
                        </FormControl>
                        <FormLabel className="text-muted-foreground font-normal cursor-pointer">
                          Visible to Admins
                        </FormLabel>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={quickLinkForm.control}
                    name="visibleToClients"
                    render={({ field }) => (
                      <FormItem className="flex items-center space-x-3 space-y-0">
                        <FormControl>
                          <Checkbox
                            checked={field.value}
                            onCheckedChange={field.onChange}
                            className="border-border data-[state=checked]:bg-[#D3BC8D] data-[state=checked]:border-primary"
                          />
                        </FormControl>
                        <FormLabel className="text-muted-foreground font-normal cursor-pointer">
                          Visible to Clients
                        </FormLabel>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={quickLinkForm.control}
                    name="visibleToEmployees"
                    render={({ field }) => (
                      <FormItem className="flex items-center space-x-3 space-y-0">
                        <FormControl>
                          <Checkbox
                            checked={field.value}
                            onCheckedChange={field.onChange}
                            className="border-border data-[state=checked]:bg-[#D3BC8D] data-[state=checked]:border-primary"
                          />
                        </FormControl>
                        <FormLabel className="text-muted-foreground font-normal cursor-pointer">
                          Visible to Employees
                        </FormLabel>
                      </FormItem>
                    )}
                  />
                </div>

                <div className="flex justify-end gap-3 pt-4">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setIsQuickLinkModalOpen(false);
                      setEditingQuickLink(null);
                      quickLinkForm.reset();
                    }}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-primary text-primary-foreground hover:bg-primary/80 font-medium"
                    disabled={
                      quickLinkCreateMutation.isPending ||
                      quickLinkUpdateMutation.isPending
                    }
                  >
                    {(quickLinkCreateMutation.isPending ||
                      quickLinkUpdateMutation.isPending) && (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    )}
                    {editingQuickLink ? "Update" : "Create"}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>

      </div>
      <AdminPageLinks />
    </AdminLayout>
  );
}
