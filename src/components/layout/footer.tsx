import { Link } from "wouter";
import { useLocation } from "wouter";
import { Mail, Phone, MapPin, Clock, Facebook, Instagram, Linkedin } from "lucide-react";
import { FaGoogle, FaPinterestP, FaYoutube } from "react-icons/fa";
import { SITE_CONTACT, SITE_TAGLINE, LEGAL_LINKS, SOCIAL_LINKS, CO_HOST_PROGRAM_PATH } from "@/lib/site-config";
import { SiteStatsStrip } from "@/components/layout/site-stats-strip";
import { getPreferredPublicLocation, withLocationPath } from "@/lib/location-config";
import { usePublicPageStatus } from "@/components/public-page-gate";

const quickLinks = [
  { href: "/fleet", label: "Our Fleet" },
  { href: "/pick-up-and-drop-off", label: "Pick Up/Drop Off" },
  { href: "/detail-shop", label: "Detail Shop" },
  { href: "/extras", label: "Extras" },
  { href: "/deals", label: "Deals" },
  { href: "/testimonials", label: "Testimonials" },
  { href: "/jobs", label: "Jobs" },
  { href: "/onboarding", label: "List Your Car" },
  { href: CO_HOST_PROGRAM_PATH, label: "Co-Host Program" },
  { href: "/suggested-cars", label: "Suggested Cars" },
  { href: "/cars-for-sale", label: "Cars for Sale" },
  { href: "/ev-charging", label: "EV Charging" },
  { href: "/contact", label: "Contact Us" },
];

const legalLinks = [
  { href: LEGAL_LINKS.privacy, label: "Privacy Policy" },
  { href: LEGAL_LINKS.terms, label: "Terms of Service" },
];

const SOCIAL_ICONS: Record<string, typeof Facebook> = {
  Facebook,
  Instagram,
  LinkedIn: Linkedin,
};

const socialIconFor = (social: { name: string; href: string }) => {
  if (social.href.toLowerCase().includes("linkedin.com")) return Linkedin;
  if (social.name === "YouTube") return FaYoutube;
  if (social.name === "Pinterest") return FaPinterestP;
  if (social.name === "Google") return FaGoogle;
  return SOCIAL_ICONS[social.name];
};

export function Footer() {
  const [location] = useLocation();
  const publicLocation = getPreferredPublicLocation(location);
  // The Co-Host Program link appears only once that page is switched on.
  const coHostPageLive = usePublicPageStatus(CO_HOST_PROGRAM_PATH).data?.isPublic === true;
  const links = quickLinks.filter((link) => {
    if (link.href === CO_HOST_PROGRAM_PATH && !coHostPageLive) return false;
    if (!publicLocation) return link.href === "/contact";
    if (publicLocation.comingSoon) return false;
    if (link.href === "/detail-shop") return publicLocation.availablePages.detailShop;
    if (link.href === "/deals") return publicLocation.availablePages.deals;
    if (link.href === "/jobs") return publicLocation.availablePages.jobs;
    if (link.href === "/suggested-cars") return publicLocation.availablePages.suggestedCars;
    if (link.href === "/pick-up-and-drop-off") return publicLocation.availablePages.pickupDropoff;
    if (link.href === "/cars-for-sale") return publicLocation.availablePages.carsForSale;
    return true;
  });

  return (
    <footer
      style={{
        background: "#FFFDF8",
        borderTop: "3px solid #D4A017",
      }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-12">

          {/* Brand column */}
          <div className="lg:col-span-1">
            <Link href={publicLocation?.path ?? "/"} className="flex flex-col mb-4" data-testid="link-footer-logo">
              <span
                className="font-serif text-xl font-bold"
                style={{ color: "#1C1C1C" }}
              >
                <span style={{ color: "#C49000" }}>Golden</span> Luxury Auto
              </span>
              <span
                className="text-xs font-bold tracking-widest"
                style={{ color: "#D4A017", letterSpacing: "2.5px" }}
              >
                CAR RENTALS
              </span>
            </Link>
            <p className="text-sm leading-relaxed" style={{ color: "#4A4A4A" }}>
              {SITE_TAGLINE}
            </p>

            {/* Social media */}
            <div className="flex items-center gap-3 mt-5">
              {SOCIAL_LINKS.map((s) => {
                const Icon = socialIconFor(s);
                return (
                  <a
                    key={s.name}
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={s.name}
                    title={s.name}
                    className="inline-flex items-center justify-center w-9 h-9 rounded-full transition-colors"
                    style={{ border: "1px solid #E8D4A0", color: "#C49000" }}
                    onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.background = "#C49000"; (e.currentTarget as HTMLAnchorElement).style.color = "#FFFDF8"; }}
                    onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.background = "transparent"; (e.currentTarget as HTMLAnchorElement).style.color = "#C49000"; }}
                  >
                    {Icon ? (
                      <Icon className="w-4 h-4" />
                    ) : (
                      <span className="text-xs font-bold">{s.name.charAt(0)}</span>
                    )}
                  </a>
                );
              })}
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h3
              className="text-xs font-bold tracking-widest uppercase mb-4"
              style={{ color: "#C49000", letterSpacing: "2.5px" }}
            >
              Quick Links
            </h3>
            <ul className="grid grid-cols-2 gap-x-6 gap-y-3">
              {links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href === CO_HOST_PROGRAM_PATH ? link.href : withLocationPath(link.href, publicLocation)}
                    className="whitespace-nowrap text-xs transition-colors xl:text-sm"
                    style={{ color: "#4A4A4A", textDecoration: "none" }}
                    onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.color = "#C49000"; }}
                    onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.color = "#4A4A4A"; }}
                    data-testid={`link-footer-${link.label.toLowerCase().replace(/\s+/g, '-')}`}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h3
              className="text-xs font-bold tracking-widest uppercase mb-4"
              style={{ color: "#C49000", letterSpacing: "2.5px" }}
            >
              Contact
            </h3>
            <ul className="space-y-3">
              <li className="flex items-start gap-3">
                <MapPin className="w-4 h-4 mt-0.5 shrink-0" style={{ stroke: "#C49000" }} />
                <span className="text-sm" style={{ color: "#4A4A4A" }}>
                  {SITE_CONTACT.address[0]}<br />{SITE_CONTACT.address[1]}
                </span>
              </li>
              <li className="flex items-center gap-3">
                <Phone className="w-4 h-4 shrink-0" style={{ stroke: "#C49000" }} />
                <a
                  href={SITE_CONTACT.phoneHref}
                  className="text-sm transition-colors"
                  style={{ color: "#4A4A4A" }}
                  onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.color = "#C49000"; }}
                  onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.color = "#4A4A4A"; }}
                  data-testid="link-footer-phone"
                >
                  {SITE_CONTACT.phone}
                </a>
              </li>
              {SITE_CONTACT.emails.map((email) => (
                <li key={email} className="flex items-center gap-3">
                  <Mail className="w-4 h-4 shrink-0" style={{ stroke: "#C49000" }} />
                  <a
                    href={`mailto:${email}`}
                    className="whitespace-nowrap text-xs transition-colors xl:text-sm"
                    style={{ color: "#4A4A4A" }}
                    onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.color = "#C49000"; }}
                    onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.color = "#4A4A4A"; }}
                  >
                    {email}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Hours */}
          <div>
            <h3
              className="text-xs font-bold tracking-widest uppercase mb-4"
              style={{ color: "#C49000", letterSpacing: "2.5px" }}
            >
              Hours
            </h3>
            <div className="flex items-center gap-3 text-sm" style={{ color: "#4A4A4A" }}>
              <Clock className="w-4 h-4 shrink-0" style={{ stroke: "#C49000" }} />
              <span>{SITE_CONTACT.hours}</span>
            </div>
            <div className="mt-6">
              <h4 className="text-xs font-bold tracking-widest uppercase mb-2" style={{ color: "#C49000", letterSpacing: "2px" }}>
                Partnered With
              </h4>
              <p className="text-lg font-semibold" style={{ color: "#1C1C1C" }}>
                Turo
              </p>
            </div>
          </div>
        </div>

        <div className="mt-10">
          <SiteStatsStrip />
        </div>

        {/* Bottom bar */}
        <div
          className="mt-12 pt-6 flex flex-col md:flex-row justify-between items-center gap-4"
          style={{ borderTop: "1px solid #E8D4A0" }}
        >
          <p className="text-xs" style={{ color: "#808080" }}>
            &copy; {new Date().getFullYear()} Golden Luxury Auto. All rights reserved.
          </p>
          <div className="flex items-center gap-6">
            {legalLinks.map((link) => (
              <Link
                key={link.href}
                href={withLocationPath(link.href, publicLocation)}
                className="text-xs transition-colors"
                style={{ color: "#808080" }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.color = "#C49000"; }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.color = "#808080"; }}
                data-testid={`link-footer-${link.label.toLowerCase().replace(/\s+/g, '-')}`}
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
