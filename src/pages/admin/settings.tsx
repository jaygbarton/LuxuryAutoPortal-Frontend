import { HomeLocationPreferenceCard } from "@/components/shared/HomeLocationPreferenceCard";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { AdminLayout } from "@/components/admin/admin-layout";
import { AdminPageLinks } from "@/components/admin/AdminPageLinks";
import { ClientPageLinks } from "@/components/client/ClientPageLinks";
import { TimezonePreferenceCard } from "@/components/shared/TimezonePreferenceCard";
import { ContractorPolicySettingsCard } from "@/components/admin/ContractorPolicySettingsCard";
import { AgreementTemplatesCard } from "@/components/admin/AgreementTemplatesCard";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useCoHost } from "@/hooks/use-co-host";
import { buildApiUrl } from "@/lib/queryClient";
import { api } from "@/lib/api";
import { Loader2, Save, Slack, Lock, Eye, EyeOff, AlertCircle, Users, Plus, X } from "lucide-react";
import { checkPasswordStrength, getPasswordStrengthColor, getPasswordStrengthLabel } from "@/lib/password-strength";

interface SlackChannelConfig {
  id: number;
  formType: "lyc" | "car_onboarding" | "car_offboarding" | "employee_onboarding" | "employee_time_in_out" | "expense_income" | "expense_direct_delivery" | "expense_cogs" | "expense_reimbursed_bills" | "expense_office_support" | "commission_form" | "lyc_client_car_block_off" | "parking_ticket" | "ticket_violation" | "towing_impound" | "car_repaired" | "turo_claims" | "car_recall" | "lyc_ring_the_bell" | "referral" | "lyc_agreement_signed";
  channelId: string;
  channelName: string | null;
  updatedAt: string;
}

const formTypeLabels: Record<string, string> = {
  lyc: "Client Onboarding Form (LYC)",
  car_onboarding: "Car On-boarding",
  car_offboarding: "Car Off-boarding",
  employee_onboarding: "Employee Onboarding",
  employee_time_in_out: "Employee Arrival/Departure",
  expense_income: "Income",
  expense_direct_delivery: "Expenses - Direct Delivery",
  expense_cogs: "Expenses - COGS",
  expense_reimbursed_bills: "Reimbursed & Non-Reimbursed Bills",
  expense_office_support: "Expenses - Office Support",
  commission_form: "Commission Forms",
  lyc_client_car_block_off: "Client Car Block Off",
  parking_ticket: "Parking Ticket (Car Owner)",
  ticket_violation: "Ticket Violation (Client)",
  towing_impound: "Towing & Impound (Client)",
  car_repaired: "Repaired Cars",
  turo_claims: "Turo Claims",
  car_recall: "Car Recalls",
  lyc_ring_the_bell: "LYC Ring the Bell (onboarding form completed)",
  lyc_agreement_signed: "LYC Agreement Signed (owner signed the agreement)",
  referral: "Referral Forms",
};

/** Keep in sync with the Settings children in admin-layout.tsx. */
const SETTINGS_SECTIONS = ["timezone", "security", "sales-reps", "contracts", "slack"] as const;
type SettingsSection = (typeof SETTINGS_SECTIONS)[number];
/** Old ?section= values still linked from bookmarks and emails. */
const SECTION_ALIASES: Record<string, SettingsSection> = { waiver: "contracts" };

export default function SettingsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  // The sidebar's Settings sub-items address one section each via ?section=
  // (same pattern as Operations/Forms). No param, or an unknown one, opens
  // the first section so a bare /admin/settings link still lands somewhere.
  const rawSection = new URLSearchParams(useSearch()).get("section");
  const sectionParam = (rawSection && SECTION_ALIASES[rawSection]) || rawSection;
  const section = SETTINGS_SECTIONS.includes(sectionParam as SettingsSection)
    ? (sectionParam as SettingsSection)
    : "timezone";
  const [editingChannels, setEditingChannels] = useState<Record<string, string>>({});
  
  // Password change form state
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Get current user to check if admin
  const { data: userData } = useQuery<{
    user?: {
      isAdmin?: boolean;
    };
  }>({
    queryKey: ["/api/auth/me"],
    retry: false,
  });
  const isAdmin = userData?.user?.isAdmin === true;
  // A co-host session (real login or "View as Co-Host") carries isAdmin, but
  // GLA's sales reps and Slack configuration are not theirs to see.
  const { isCoHost } = useCoHost();
  const isGlaAdmin = isAdmin && !isCoHost;

  // Fetch Slack channel configurations and bot token status (only for admins)
  const { data: channelsData, isLoading } = useQuery<{
    success: boolean;
    data: SlackChannelConfig[];
    slackBotTokenConfigured?: boolean;
    slackBotToken?: string | null;
    slackBotTokenUpdatedAt?: string | null;
  }>({
    queryKey: ["/api/settings/slack-channels"],
    queryFn: async () => {
      return api.get("/api/settings/slack-channels", {
        fallbackMessage: "Failed to fetch Slack channel configurations",
      });
    },
    enabled: isGlaAdmin, // Only fetch for GLA admins (not co-hosts)
  });

  // Sales representatives (client onboarding form dropdown)
  const { data: salesRepsData } = useQuery<{ success: boolean; data: string[] }>({
    queryKey: ["/api/settings/sales-reps"],
    queryFn: async () => {
      return api.get("/api/settings/sales-reps", {
        fallbackMessage: "Failed to fetch sales representatives",
      });
    },
    enabled: isGlaAdmin,
  });
  const serverSalesReps = salesRepsData?.data || [];
  // null = no unsaved edits (mirror the server list)
  const [salesRepsDraft, setSalesRepsDraft] = useState<string[] | null>(null);
  const salesReps = salesRepsDraft ?? serverSalesReps;
  const [newRepName, setNewRepName] = useState("");

  const saveSalesRepsMutation = useMutation({
    mutationFn: async (reps: string[]) => {
      const response = await fetch(buildApiUrl("/api/settings/sales-reps"), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ reps }),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || "Failed to save sales representatives");
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/settings/sales-reps"] });
      setSalesRepsDraft(null);
      toast({
        title: "Success",
        description: "Sales representatives saved. The onboarding form dropdown is updated.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleAddRep = () => {
    const name = newRepName.trim();
    if (!name) return;
    if (salesReps.some((r) => r.toLowerCase() === name.toLowerCase())) {
      toast({
        title: "Already in the list",
        description: `"${name}" is already a sales representative.`,
        variant: "destructive",
      });
      return;
    }
    setSalesRepsDraft([...salesReps, name]);
    setNewRepName("");
  };

  const handleRemoveRep = (name: string) => {
    setSalesRepsDraft(salesReps.filter((r) => r !== name));
  };

  const slackBotTokenConfigured = channelsData?.slackBotTokenConfigured === true;
  const slackBotTokenValue = channelsData?.slackBotToken ?? "";
  const [editingBotToken, setEditingBotToken] = useState(false);
  const [slackBotToken, setSlackBotToken] = useState("");

  const saveSlackBotTokenMutation = useMutation({
    mutationFn: async (token: string) => {
      const response = await fetch(buildApiUrl("/api/settings/slack-bot-token"), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ botToken: token }),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || "Failed to save Slack bot token");
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/settings/slack-channels"] });
      setSlackBotToken("");
      setEditingBotToken(false);
      toast({
        title: "Success",
        description: "Slack bot token saved. All Slack notifications will use this token.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleCancelBotToken = () => {
    setEditingBotToken(false);
    setSlackBotToken("");
  };

  // Update channel mutation
  const updateMutation = useMutation({
    mutationFn: async (data: { formType: string; channelId: string; channelName?: string }) => {
      const response = await fetch(buildApiUrl("/api/settings/slack-channels"), {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify(data),
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to update Slack channel");
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/settings/slack-channels"] });
      toast({
        title: "Success",
        description: "Slack channel configuration updated successfully",
      });
      setEditingChannels({});
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update Slack channel configuration",
        variant: "destructive",
      });
    },
  });

  const testMutation = useMutation({
    mutationFn: async (formType: string) => {
      const response = await fetch(buildApiUrl("/api/settings/slack-channels/test"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ formType }),
      });
      const json = await response.json();
      if (!response.ok || !json.success) {
        throw new Error(json.error || json.message || "Test failed");
      }
      return json;
    },
    onSuccess: (_data, formType) => {
      toast({
        title: "Test sent",
        description: `Check the Slack channel for "${formTypeLabels[formType] || formType}" — a test message was just posted.`,
      });
    },
    onError: (error: any) => {
      toast({
        title: "Test failed",
        description: error.message || "Could not send test message. Make sure the bot is invited to the channel.",
        variant: "destructive",
      });
    },
  });

  const handleEdit = (formType: string, currentChannelId: string) => {
    setEditingChannels((prev) => ({
      ...prev,
      [formType]: currentChannelId,
    }));
  };

  const handleSave = (config: SlackChannelConfig) => {
    const newChannelId = editingChannels[config.formType] || config.channelId;
    if (newChannelId === config.channelId) {
      setEditingChannels((prev) => {
        const updated = { ...prev };
        delete updated[config.formType];
        return updated;
      });
      return;
    }
    updateMutation.mutate({
      formType: config.formType,
      channelId: newChannelId,
      channelName: config.channelName || undefined,
    });
  };

  const handleCancel = (formType: string) => {
    setEditingChannels((prev) => {
      const updated = { ...prev };
      delete updated[formType];
      return updated;
    });
  };

  // Password change mutation
  const passwordUpdateMutation = useMutation({
    mutationFn: async (data: { oldPassword: string; newPassword: string }) => {
      const response = await fetch(buildApiUrl("/api/auth/update-password"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify(data),
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to update password");
      }
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Success",
        description: "Password updated successfully. Please log in again.",
      });
      // Reset form
      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
      // Redirect to login after a delay
      setTimeout(() => {
        setLocation("/admin/login");
      }, 2000);
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update password",
        variant: "destructive",
      });
    },
  });

  const passwordStrength = checkPasswordStrength(newPassword);
  const passwordsMatch = newPassword === confirmPassword && confirmPassword.length > 0;
  const canSubmitPassword = 
    oldPassword.length > 0 &&
    passwordStrength.isValid &&
    passwordsMatch &&
    !passwordUpdateMutation.isPending;

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmitPassword) return;

    if (newPassword !== confirmPassword) {
      toast({
        title: "Error",
        description: "Passwords do not match",
        variant: "destructive",
      });
      return;
    }

    passwordUpdateMutation.mutate({
      oldPassword,
      newPassword,
    });
  };

  if (isLoading && isGlaAdmin) {
    return (
      <AdminLayout>
        <div className="flex items-center justify-center min-h-[400px]">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </AdminLayout>
    );
  }

  const channels = channelsData?.data || [];

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl sm:text-3xl font-bold text-foreground mb-2 leading-tight">Settings</h1>
          <p className="text-muted-foreground">Manage your account settings and preferences</p>
        </div>

        {/* Timezone preference (Home location is the other "where/when" preference) */}
        {section === "timezone" && (
          <>
            <TimezonePreferenceCard />
            <HomeLocationPreferenceCard />
          </>
        )}

        {/* Account Security - Password Change */}
        {section === "security" && (
        <Card className="bg-card border-primary/20">
          <CardHeader>
            <CardTitle className="text-primary flex items-center gap-2">
              <Lock className="w-5 h-5" />
              Account Security
            </CardTitle>
            <CardDescription className="text-muted-foreground">
              Update your password to keep your account secure
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="old-password" className="text-muted-foreground">
                  Current Password *
                </Label>
                <div className="relative">
                  <Input
                    id="old-password"
                    type={showOldPassword ? "text" : "password"}
                    value={oldPassword}
                    onChange={(e) => setOldPassword(e.target.value)}
                    className="bg-background border-border text-foreground focus:border-primary pr-10"
                    placeholder="Enter your current password"
                    required
                  />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-muted-foreground hover:text-foreground transition-colors"
                    onClick={() => setShowOldPassword(!showOldPassword)}
                  >
                    {showOldPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="new-password" className="text-muted-foreground">
                  New Password *
                </Label>
                <div className="relative">
                  <Input
                    id="new-password"
                    type={showNewPassword ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="bg-background border-border text-foreground focus:border-primary pr-10"
                    placeholder="Enter your new password (min 8 characters)"
                    required
                    minLength={8}
                  />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-muted-foreground hover:text-foreground transition-colors"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {newPassword.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 bg-muted rounded-full h-2">
                        <div
                          className={`h-2 rounded-full transition-all ${getPasswordStrengthColor(
                            passwordStrength.score
                          )}`}
                          style={{ width: `${(passwordStrength.score / 4) * 100}%` }}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {getPasswordStrengthLabel(passwordStrength.score)}
                      </span>
                    </div>
                    {passwordStrength.feedback.length > 0 && (
                      <div className="text-xs space-y-1">
                        {passwordStrength.feedback.map((feedback, idx) => (
                          <div
                            key={idx}
                            className={`flex items-center gap-1 ${
                              passwordStrength.isValid ? "text-green-700" : "text-yellow-700"
                            }`}
                          >
                            <AlertCircle className="w-3 h-3" />
                            {feedback}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirm-password" className="text-muted-foreground">
                  Confirm New Password *
                </Label>
                <div className="relative">
                  <Input
                    id="confirm-password"
                    type={showConfirmPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="bg-background border-border text-foreground focus:border-primary pr-10"
                    placeholder="Confirm your new password"
                    required
                  />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-muted-foreground hover:text-foreground transition-colors"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {confirmPassword.length > 0 && (
                  <div className="text-xs flex items-center gap-1">
                    {passwordsMatch ? (
                      <span className="text-green-700">✓ Passwords match</span>
                    ) : (
                      <span className="text-red-700">✗ Passwords do not match</span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pt-2">
                <Button
                  type="submit"
                  disabled={!canSubmitPassword}
                  className="bg-primary text-primary-foreground hover:bg-primary/80 disabled:opacity-50 disabled:cursor-not-allowed w-full sm:w-auto"
                >
                  {passwordUpdateMutation.isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Updating...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4 mr-2" />
                      Update Password
                    </>
                  )}
                </Button>
                <a
                  href="/reset-password"
                  className="text-sm text-blue-700 hover:underline"
                >
                  Forgot your password?
                </a>
              </div>
            </form>
          </CardContent>
        </Card>
        )}

        {/* Sales Representatives - GLA Admin Only */}
        {isGlaAdmin && section === "sales-reps" && (
          <Card className="bg-card border-primary/20">
            <CardHeader>
              <CardTitle className="text-primary flex items-center gap-2">
                <Users className="w-5 h-5" />
                Sales Representatives
              </CardTitle>
              <CardDescription className="text-muted-foreground">
                Names shown in the &quot;Golden Luxury Auto Representative&quot; dropdown on the client
                onboarding form. &quot;Other&quot; is always included automatically.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                {salesReps.map((rep) => (
                  <div
                    key={rep}
                    className="flex items-center justify-between p-3 border border-border rounded-lg bg-background"
                  >
                    <span className="text-foreground">{rep}</span>
                    <Button
                      onClick={() => handleRemoveRep(rep)}
                      variant="ghost"
                      size="sm"
                      className="text-muted-foreground hover:text-red-600"
                      title={`Remove ${rep}`}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
                {salesReps.length === 0 && (
                  <p className="text-sm text-muted-foreground py-2">
                    No representatives in the list. Add at least one below before saving.
                  </p>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  value={newRepName}
                  onChange={(e) => setNewRepName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddRep();
                    }
                  }}
                  placeholder="Add representative name (e.g. Jane Smith)"
                  className="w-full sm:max-w-md bg-background border-border text-foreground focus:border-primary"
                />
                <Button
                  onClick={handleAddRep}
                  disabled={!newRepName.trim()}
                  variant="outline"
                  size="sm"
                  className="border-border text-muted-foreground hover:bg-muted sm:self-center"
                >
                  <Plus className="w-4 h-4 mr-1" />
                  Add
                </Button>
              </div>

              {salesRepsDraft !== null && (
                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                  <Button
                    onClick={() => saveSalesRepsMutation.mutate(salesRepsDraft)}
                    disabled={saveSalesRepsMutation.isPending || salesRepsDraft.length === 0}
                    className="bg-primary text-primary-foreground hover:bg-primary/80"
                    size="sm"
                  >
                    {saveSalesRepsMutation.isPending ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4 mr-2" />
                    )}
                    Save Changes
                  </Button>
                  <Button
                    onClick={() => {
                      setSalesRepsDraft(null);
                      setNewRepName("");
                    }}
                    variant="outline"
                    size="sm"
                    className="border-border text-muted-foreground hover:bg-muted"
                  >
                    Cancel
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Contracts Template: the current copy of every GLA agreement, grouped by who signs it - GLA Admin Only */}
        {isGlaAdmin && section === "contracts" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-xl font-semibold text-foreground">Contracts Template</h2>
              <p className="text-sm text-muted-foreground mt-1">
                The current copy of every GLA agreement. Upload a new file to replace one; earlier versions are kept
                and can be restored.
              </p>
            </div>
            <AgreementTemplatesCard
              types={["client"]}
              title="Clients"
              description="The agreement car owners sign. New client signing links use the current file."
            />
            <AgreementTemplatesCard
              types={["employee"]}
              title="Employees"
              description="Reference copy of the employee agreement. The waiver employees sign is edited below."
            />
            <ContractorPolicySettingsCard />
            <AgreementTemplatesCard
              types={["co_host"]}
              title="Co-Hosts"
              description="Reference copy of the co-host agreement."
            />
          </div>
        )}

        {/* Slack Channel Configuration - GLA Admin Only */}
        {isGlaAdmin && section === "slack" && (
          <>
            <Card className="bg-card border-primary/20">
            <CardHeader>
              <CardTitle className="text-primary flex items-center gap-2">
                <Slack className="w-5 h-5" />
                Slack Channel Configuration
              </CardTitle>
              <CardDescription className="text-muted-foreground">
                Configure which Slack channels receive notifications for each form type. Each form type can have its own dedicated channel.
              </CardDescription>
              <p className="text-sm text-amber-700 dark:text-amber-400 mt-2 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span><strong>Income &amp; Expense Receipts:</strong> For Slack notifications to appear when an employee submits an Income &amp; Expense Receipt, set the <strong>Slack Bot Token</strong> below and a <strong>Slack Channel ID</strong> for each category (Income, Direct Delivery, COGS, Reimbursed Bills, Office Support). Invite the bot to those channels in Slack.</span>
              </p>
            </CardHeader>
            <CardContent className="space-y-6">
            {(!slackBotTokenConfigured || channels.some((c) => ["expense_income", "expense_direct_delivery", "expense_cogs", "expense_reimbursed_bills", "expense_office_support"].includes(c.formType) && !(c.channelId && c.channelId.trim()))) && (
              <div className="p-3 rounded-lg border border-amber-500/50 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-sm flex items-start gap-2">
                <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
                <div>
                  {!slackBotTokenConfigured && <p className="font-medium">Slack Bot Token is not set.</p>}
                  {channels.some((c) => ["expense_income", "expense_direct_delivery", "expense_cogs", "expense_reimbursed_bills", "expense_office_support"].includes(c.formType) && !(c.channelId && c.channelId.trim())) && (
                    <p className={slackBotTokenConfigured ? "mt-1" : "mt-1"}>One or more Income &amp; Expense channel IDs are missing. Set a Channel ID for each category so receipts post to the correct channel.</p>
                  )}
                  <p className="mt-1">Retest after saving: submit an Income &amp; Expense Receipt from an employee account and confirm the notification appears in the configured Slack channel(s).</p>
                </div>
              </div>
            )}
            {/* Slack Bot Token - same edit pattern as Slack Channel ID */}
            <div className="p-4 border border-border rounded-lg bg-card">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <Label className="text-foreground font-medium text-lg flex items-center gap-2">
                    <Lock className="h-4 w-4 text-primary" />
                    Slack Bot Token
                  </Label>
                  <p className="text-sm text-muted-foreground mt-1">
                    All Slack notifications use this token. Get a Bot User OAuth Token from your Slack app (starts with <code className="bg-muted px-1 rounded">xoxb-</code>).
                  </p>
                </div>
              </div>
              <div className="space-y-3">
                <div>
                  <Label htmlFor="slack-bot-token" className="text-muted-foreground text-sm">
                    Bot Token
                  </Label>
                  {editingBotToken ? (
                    <div className="flex flex-col sm:flex-row gap-2 mt-2">
                      <Input
                        id="slack-bot-token"
                        type="password"
                        value={slackBotToken}
                        onChange={(e) => setSlackBotToken(e.target.value)}
                        placeholder="e.g. xoxb-..."
                        className="w-full sm:max-w-md bg-background border-border text-foreground focus:border-primary font-mono text-sm"
                        autoComplete="off"
                      />
                      <Button
                        onClick={() => {
                          const t = slackBotToken.trim();
                          if (!t) {
                            toast({
                              title: "Error",
                              description: "Enter a Slack bot token to save",
                              variant: "destructive",
                            });
                            return;
                          }
                          saveSlackBotTokenMutation.mutate(t);
                        }}
                        disabled={saveSlackBotTokenMutation.isPending || !slackBotToken.trim()}
                        className="bg-primary text-primary-foreground hover:bg-primary/80"
                        size="sm"
                      >
                        {saveSlackBotTokenMutation.isPending ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Save className="w-4 h-4" />
                        )}
                      </Button>
                      <Button
                        onClick={handleCancelBotToken}
                        variant="outline"
                        size="sm"
                        className="border-border text-muted-foreground hover:bg-muted"
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 mt-2">
                      <Input
                        id="slack-bot-token"
                        type="text"
                        value={slackBotTokenValue}
                        readOnly
                        placeholder="Not set"
                        className="w-full sm:max-w-md bg-background border-border text-foreground font-mono text-sm"
                        title="Slack bot token (exact value)"
                      />
                      <Button
                        onClick={() => setEditingBotToken(true)}
                        variant="outline"
                        size="sm"
                        className="border-border text-muted-foreground hover:bg-muted"
                      >
                        Edit
                      </Button>
                      <Button
                        onClick={async () => {
                          try {
                            const res = await fetch(buildApiUrl("/api/settings/slack-bot-token/debug"), { credentials: "include" });
                            const data = await res.json();
                            toast({
                              title: `Active source: ${data.activeSource}`,
                              description: `Using: ${data.willUse}${data.dbToken !== data.willUse ? ` | DB: ${data.dbToken} | Env: ${data.envToken}` : ""}`,
                            });
                          } catch {
                            toast({ title: "Debug failed", variant: "destructive" });
                          }
                        }}
                        variant="outline"
                        size="sm"
                        className="border-border text-muted-foreground hover:bg-muted"
                        title="Show which bot token is active (DB vs env)"
                      >
                        Which token?
                      </Button>
                    </div>
                  )}
                </div>
                {slackBotTokenConfigured && channelsData?.slackBotTokenUpdatedAt && (
                  <p className="text-xs text-muted-foreground mt-2">
                    Last updated: {new Date(channelsData.slackBotTokenUpdatedAt).toLocaleString()}
                  </p>
                )}
              </div>
            </div>

            {channels
              .filter((config) => typeof config.formType === "string" && config.formType.length > 0)
              .map((config) => {
              const isEditing = editingChannels.hasOwnProperty(config.formType);
              const editingValue = editingChannels[config.formType] || config.channelId;

              return (
                <div
                  key={config.formType}
                  className="p-4 border border-border rounded-lg bg-card"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <Label className="text-foreground font-medium text-lg">
                        {formTypeLabels[config.formType] || config.formType}
                      </Label>
                      {config.channelName && (
                        <p className="text-sm text-muted-foreground mt-1">{config.channelName}</p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <Label htmlFor={`channel-${config.formType}`} className="text-muted-foreground text-sm">
                        Slack Channel ID
                      </Label>
                      {isEditing ? (
                        <div className="flex flex-col sm:flex-row gap-2 mt-2">
                          <Input
                            id={`channel-${config.formType}`}
                            value={editingValue}
                            onChange={(e) =>
                              setEditingChannels((prev) => ({
                                ...prev,
                                [config.formType]: e.target.value,
                              }))
                            }
                            className="bg-background border-border text-foreground focus:border-primary"
                            placeholder="C08N5U77HSS or paste full Slack channel URL"
                          />
                          <Button
                            onClick={() => handleSave(config)}
                            disabled={updateMutation.isPending}
                            className="bg-primary text-primary-foreground hover:bg-primary/80"
                            size="sm"
                          >
                            {updateMutation.isPending ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Save className="w-4 h-4" />
                            )}
                          </Button>
                          <Button
                            onClick={() => handleCancel(config.formType)}
                            variant="outline"
                            size="sm"
                            className="border-border text-muted-foreground hover:bg-muted"
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 mt-2">
                          <Input
                            value={config.channelId}
                            readOnly
                            className="w-full bg-background border-border text-muted-foreground"
                          />
                          <Button
                            onClick={() => handleEdit(config.formType, config.channelId)}
                            variant="outline"
                            size="sm"
                            className="border-border text-muted-foreground hover:bg-muted"
                          >
                            Edit
                          </Button>
                          <Button
                            onClick={() => testMutation.mutate(config.formType)}
                            disabled={testMutation.isPending || !config.channelId}
                            variant="outline"
                            size="sm"
                            className="border-border text-muted-foreground hover:bg-muted"
                            title="Send a test message to this Slack channel"
                          >
                            {testMutation.isPending ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Slack className="w-4 h-4" />
                            )}
                            <span className="ml-1">Test</span>
                          </Button>
                        </div>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Last updated: {new Date(config.updatedAt).toLocaleString()}
                    </p>
                  </div>
                </div>
              );
            })}

            {channels.length === 0 && (
              <div className="text-center py-8 text-muted-foreground">
                <p>No Slack channel configurations found.</p>
                <p className="text-sm mt-2">Channels will be initialized on first use.</p>
              </div>
            )}
            </CardContent>
          </Card>

          <Card className="bg-card border-primary/20">
            <CardHeader>
              <CardTitle className="text-primary">How to Get Slack Channel ID</CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground space-y-2">
              <ol className="list-decimal list-inside space-y-2">
                <li>Open Slack and navigate to the channel you want to use</li>
                <li>Click on the channel name at the top</li>
                <li>Scroll down to find the &quot;Channel ID&quot; (starts with &quot;C&quot;) or copy the channel URL from the browser</li>
                <li>Paste the Channel ID (e.g. C08N5U77HSS) or the full URL in the field above—both work</li>
              </ol>
              <p className="text-sm text-muted-foreground mt-4">
                Note: Make sure your Slack bot has been invited to the channel before notifications can be sent.
              </p>
            </CardContent>
          </Card>
          </>
        )}

        <ClientPageLinks />
      </div>
      <AdminPageLinks />
    </AdminLayout>
  );
}

