/**
 * Driver profile: the details an owner needs before handing over keys, and
 * the driver's license (front and back), which only the driver, our staff and
 * owners holding a paid request from that driver can open.
 */
import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Upload } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { OneWayPage, PageHeader, RequireSignIn, StatusBadge, fieldClass, smallGold } from "@/components/one-way-rentals/layout";
import { MAX_UPLOAD_BYTES, OwrError, fileToDataUrl, licenseUrl, owr, owrKeys, type Me, type Profile } from "@/lib/oneWayRentals/api";
import { todayInDenver } from "@/lib/oneWayRentals/pricing";

const LICENSE_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const SIDES = ["front", "back"] as const;
type Side = (typeof SIDES)[number];

export default function AccountPage() {
  return (
    <OneWayPage title="Driver profile | Golden Luxury Auto" description="Your driver profile and license." testId="owr-account-page">
      <RequireSignIn>{me => <Account me={me} />}</RequireSignIn>
    </OneWayPage>
  );
}

function Account({ me }: { me: Me }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { profile } = me;
  const [form, setForm] = useState({ fullName: profile.fullName ?? "", phone: profile.phone ?? "", dateOfBirth: profile.dateOfBirth ?? "" });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ message: string; field?: string } | null>(null);
  const [uploading, setUploading] = useState<Side | null>(null);
  // Bumped after an upload so the browser fetches the new photo instead of showing the one it kept.
  const [version, setVersion] = useState(0);
  const [noPreview, setNoPreview] = useState<Partial<Record<Side, boolean>>>({});
  const refreshMe = () => queryClient.invalidateQueries({ queryKey: owrKeys.me });

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFailure(null);
    try {
      await owr<{ profile: Profile }>("/me/profile", "PUT", { fullName: form.fullName.trim(), phone: form.phone.trim(), dateOfBirth: form.dateOfBirth });
      toast({ title: "Profile saved" });
      await refreshMe();
    } catch (error) {
      setFailure({ message: error instanceof Error ? error.message : "Something went wrong. Please try again.", field: error instanceof OwrError ? error.field : undefined });
    } finally { setBusy(false); }
  }

  async function upload(side: Side, file?: File) {
    if (!file) return;
    if (!LICENSE_TYPES.includes(file.type) || file.size > MAX_UPLOAD_BYTES) {
      toast({ title: "JPG or PNG, up to 10MB", variant: "destructive" });
      return;
    }
    setUploading(side);
    try {
      await owr<{ profile: Profile }>("/me/license", "POST", { side, file: await fileToDataUrl(file), fileName: file.name });
      toast({ title: `License ${side} uploaded` });
      setNoPreview(old => ({ ...old, [side]: false }));
      setVersion(old => old + 1);
      await refreshMe();
    } catch (error) {
      toast({ title: error instanceof Error ? error.message : "Something went wrong. Please try again.", variant: "destructive" });
    } finally { setUploading(null); }
  }

  const wrong = (field: string) => failure?.field === field;
  return (
    <>
      <PageHeader eyebrow="Driver profile" title={profile.fullName || "Your profile"}>
        <span className="flex items-center justify-center gap-2">Verification status: <StatusBadge status={profile.driverStatus ?? "pending"} /></span>
      </PageHeader>
      <div className="mx-auto grid max-w-5xl gap-10 px-5 py-12 sm:px-8 sm:py-14 md:grid-cols-2">
        <form onSubmit={save} className="space-y-4" data-testid="owr-profile-form">
          <h2 className="font-serif text-2xl font-light">Personal details</h2>
          <div className="space-y-1.5"><Label htmlFor="owr-profile-email">Email</Label><Input id="owr-profile-email" value={me.user.email} disabled readOnly className={fieldClass} /></div>
          <div className="space-y-1.5">
            <Label htmlFor="owr-profile-name">Full name (as on license)</Label>
            <Input id="owr-profile-name" required maxLength={100} autoComplete="name" value={form.fullName} aria-invalid={wrong("fullName") || undefined}
              onChange={event => setForm({ ...form, fullName: event.target.value })} className={cn(fieldClass, wrong("fullName") && "border-red-500")} data-testid="owr-profile-name" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="owr-profile-phone">Phone</Label>
            <Input id="owr-profile-phone" type="tel" required maxLength={30} autoComplete="tel" value={form.phone} aria-invalid={wrong("phone") || undefined}
              onChange={event => setForm({ ...form, phone: event.target.value })} className={cn(fieldClass, wrong("phone") && "border-red-500")} data-testid="owr-profile-phone" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="owr-profile-dob">Date of birth</Label>
            <Input id="owr-profile-dob" type="date" required max={todayInDenver()} autoComplete="bday" value={form.dateOfBirth} aria-invalid={wrong("dateOfBirth") || undefined}
              onChange={event => setForm({ ...form, dateOfBirth: event.target.value })} className={cn(fieldClass, wrong("dateOfBirth") && "border-red-500")} data-testid="owr-profile-dob" />
          </div>
          {failure && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-testid="owr-profile-error">{failure.message}</p>}
          <button type="submit" className={smallGold} disabled={busy} data-testid="owr-profile-save">Save profile</button>
        </form>
        <div className="space-y-4" data-testid="owr-license">
          <h2 className="font-serif text-2xl font-light">Driver's license</h2>
          <p className="text-sm text-[#625C50]">Stored privately. Only our staff and owners you request trips from can view it.</p>
          {SIDES.map(side => {
            const onFile = side === "front" ? profile.hasLicenseFront : profile.hasLicenseBack;
            const address = licenseUrl(me.user.id, side);
            return (
              <div key={side} className="space-y-1">
                <label className="flex min-h-[88px] cursor-pointer items-center gap-4 rounded-2xl border border-dashed border-[#CDBE9F] bg-white p-4 transition hover:border-[#B08A45] focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#B08A45]" data-testid={`owr-license-${side}`}>
                  {onFile && !noPreview[side]
                    ? <img src={`${address}?v=${version}`} alt={`License ${side}`} className="h-16 w-24 shrink-0 rounded object-cover" onError={() => setNoPreview(old => ({ ...old, [side]: true }))} />
                    : <div className="flex h-16 w-24 shrink-0 items-center justify-center rounded border border-[#E8DDC8] bg-[#F8F3E8] text-[#886524]">
                        {uploading === side ? <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" /> : onFile ? <CheckCircle2 aria-hidden="true" className="h-5 w-5" /> : <Upload aria-hidden="true" className="h-5 w-5" />}
                      </div>}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold capitalize">{side} of license</p>
                    <p className="text-xs text-[#625C50]">
                      {onFile ? <span className="flex items-center gap-1 text-emerald-700"><CheckCircle2 aria-hidden="true" className="h-3 w-3" /> Uploaded — click to replace</span> : "JPG or PNG, up to 10MB"}
                    </p>
                  </div>
                  <input type="file" accept={LICENSE_TYPES.join(",")} className="sr-only" disabled={uploading !== null}
                    onChange={event => { void upload(side, event.target.files?.[0]); event.target.value = ""; }} data-testid={`owr-license-input-${side}`} />
                </label>
                {onFile && (
                  <a href={address} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold text-[#795B26] underline underline-offset-4" data-testid={`owr-license-view-${side}`}>
                    View {side} of license
                  </a>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
