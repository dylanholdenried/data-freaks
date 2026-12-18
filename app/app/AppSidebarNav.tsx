"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType } from "react";
import {
  ArrowLeftRight,
  CalendarRange,
  LayoutDashboard,
  ListChecks,
  ListOrdered,
  Settings2,
  CircleDollarSign,
  Package,
  Trophy,
  Lock,
  Crosshair,
  ShoppingBag,
  BarChart3,
  Calculator,
  Gauge,
  CreditCard,
  Disc3,
  Tag,
  Scale,
  Truck,
} from "lucide-react";
import { navAccessState, requiredProductForHref, type PlanTier } from "@/lib/plan-access";
import { isAdminOnlyNavHref, isViewerNavHref } from "@/lib/roles";
import { IS_DEMO } from "@/lib/demo";
import { cn } from "@/lib/utils";

const navLink =
  "flex items-center gap-2 rounded-lg px-3 py-2 text-[var(--da-muted)] hover:bg-[var(--da-panel-2)] hover:text-[var(--da-text)]";
const navLinkActive = `${navLink} bg-[color-mix(in_srgb,var(--da-blue)_25%,transparent)] font-medium text-[var(--da-text)]`;
const navLinkLocked =
  "flex items-center gap-2 rounded-lg px-3 py-2 text-[var(--da-muted)]/70 hover:bg-[var(--da-panel-2)] hover:text-[var(--da-muted)]";

type NavItem = {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  match: (p: string) => boolean;
};

const LOG_LINKS: NavItem[] = [
  {
    href: "/app/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    match: (p) => p.startsWith("/app/dashboard"),
  },
  {
    href: "/app/deals",
    label: "Sales Registry",
    icon: ListOrdered,
    match: (p) => p === "/app/deals" || p.startsWith("/app/deals/"),
  },
  {
    href: "/app/calendar",
    label: "Calendar",
    icon: CalendarRange,
    match: (p) => p.startsWith("/app/calendar"),
  },
  {
    href: "/app/salesperson-leaderboard",
    label: "Salesperson Leaderboard",
    icon: Trophy,
    match: (p) => p.startsWith("/app/salesperson-leaderboard"),
  },
  {
    href: "/app/brake-plus",
    label: "Brake Plus",
    icon: Disc3,
    match: (p) => p.startsWith("/app/brake-plus"),
  },
];

const ANALYZE_LINKS: NavItem[] = [
  {
    href: "/app/profit-center",
    label: "Profit Center",
    icon: CircleDollarSign,
    match: (p) => p.startsWith("/app/profit-center"),
  },
  {
    href: "/app/pricing-discipline",
    label: "Pricing Discipline",
    icon: Tag,
    match: (p) => p.startsWith("/app/pricing-discipline"),
  },
  {
    href: "/app/trades",
    label: "Trades",
    icon: ArrowLeftRight,
    match: (p) => p.startsWith("/app/trades"),
  },
  {
    href: "/app/inventory-command",
    label: "Inventory Command",
    icon: Package,
    match: (p) => p.startsWith("/app/inventory-command"),
  },
  {
    href: "/app/sold-vs-stock",
    label: "Sold vs Stock",
    icon: Scale,
    match: (p) => p.startsWith("/app/sold-vs-stock"),
  },
];

const ACQUIRE_LINKS: NavItem[] = [
  {
    href: "/app/acquire/purchases",
    label: "Purchases",
    icon: ShoppingBag,
    match: (p) => p.startsWith("/app/acquire/purchases"),
  },
  {
    href: "/app/acquire/buy-sheet",
    label: "Buy Sheet",
    icon: ListChecks,
    match: (p) => p.startsWith("/app/acquire/buy-sheet"),
  },
  {
    href: "/app/buy-box",
    label: "Buy-Box",
    icon: Crosshair,
    match: (p) => p.startsWith("/app/buy-box"),
  },
  {
    href: "/app/acquire/performance",
    label: "Performance",
    icon: BarChart3,
    match: (p) => p.startsWith("/app/acquire/performance"),
  },
];

/** Demo site only: sales tools for walking a prospect through DealerACQ. */
const DEMO_LINKS: NavItem[] = [
  {
    href: "/app/profit-simulator",
    label: "Profit Simulator",
    icon: Calculator,
    match: (p) => p.startsWith("/app/profit-simulator"),
  },
  {
    href: "/app/software-value",
    label: "Software Value",
    icon: Gauge,
    match: (p) => p.startsWith("/app/software-value"),
  },
  // Buyer vs DealerACQ is hidden for now (Dylan, 12/18); it stays on the roadmap.
];

const ACCOUNT_LINKS: NavItem[] = [
  {
    href: "/app/setup",
    label: "Setup & Config",
    icon: Settings2,
    match: (p) => p.startsWith("/app/setup"),
  },
  {
    href: "/app/billing",
    label: "Billing",
    icon: CreditCard,
    match: (p) => p.startsWith("/app/billing"),
  },
];

const SECTIONS: { title: string; links: NavItem[] }[] = [
  { title: "Log", links: LOG_LINKS },
  { title: "Analyze", links: ANALYZE_LINKS },
  { title: "Acquire", links: ACQUIRE_LINKS },
  // The Demo section never shows on the live site.
  ...(IS_DEMO ? [{ title: "Demo", links: DEMO_LINKS }] : []),
];

const LOGISTICS_PORTAL_URL = "https://www.314logistics.net/portal/signin";

function lockTitle(href: string): string {
  const product = requiredProductForHref(href);
  if (product === "acquire") return "Requires Acquire addon";
  if (product === "analyze") return "Requires Analyze plan";
  return "Locked";
}

function NavLinkRow({
  href,
  label,
  icon: Icon,
  match,
  plan,
  acquireEnabled,
}: NavItem & {
  plan?: PlanTier | string | null;
  acquireEnabled?: boolean;
}) {
  const pathname = usePathname();
  const locked = navAccessState(plan, href, { acquireEnabled }) === "locked";
  const active = !locked && match(pathname);
  return (
    <Link
      href={href}
      className={cn(locked ? navLinkLocked : active ? navLinkActive : navLink)}
      aria-current={active ? "page" : undefined}
      title={locked ? lockTitle(href) : undefined}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {locked ? <Lock className="h-3 w-3 shrink-0 opacity-80" /> : null}
    </Link>
  );
}

export default function AppSidebarNav({
  plan = "log",
  acquireEnabled = false,
  brakePlusEnabled = false,
  viewOnly = false,
  isPlatformAdmin = false,
  showBilling = false,
}: {
  plan?: PlanTier | string | null;
  acquireEnabled?: boolean;
  /** Only stores that sell Brake Plus see its page. */
  brakePlusEnabled?: boolean;
  viewOnly?: boolean;
  /** Unfinished pages (Performance, Pricing Discipline) — only platform admins see the nav link. */
  isPlatformAdmin?: boolean;
  showBilling?: boolean;
}) {
  return (
    <nav className="flex flex-1 flex-col px-3 py-4 text-xs">
      <div className="space-y-5">
        {SECTIONS.map(({ title, links }) => {
          let visibleLinks = viewOnly
            ? links.filter((link) => isViewerNavHref(link.href))
            : links;
          if (!isPlatformAdmin) {
            visibleLinks = visibleLinks.filter(
              (link) => !isAdminOnlyNavHref(link.href)
            );
          }
          if (!brakePlusEnabled) {
            visibleLinks = visibleLinks.filter((link) => link.href !== "/app/brake-plus");
          }
          if (visibleLinks.length === 0) return null;
          return (
            <div key={title} className="space-y-1.5">
              <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--da-muted)]">
                {title}
              </p>
              <div className="space-y-1">
                {visibleLinks.map((item) => (
                  <NavLinkRow
                    key={item.href}
                    {...item}
                    plan={plan}
                    acquireEnabled={acquireEnabled}
                  />
                ))}
              </div>
            </div>
          );
        })}

        {/* The demo site hides the link to 314 Logistics, a separate product. */}
        {IS_DEMO ? null : (
        <div className="space-y-1.5">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--da-muted)]">
            Transport
          </p>
          <div className="space-y-1">
            <a
              href={LOGISTICS_PORTAL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={navLink}
            >
              <Truck className="h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate">314 Logistics Portal</span>
            </a>
          </div>
        </div>
        )}
      </div>

      {!viewOnly ? (
        <div className="mt-auto space-y-1.5 border-t border-[var(--da-line)] pt-4">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--da-muted)]">
            Account
          </p>
          <div className="space-y-1">
            {ACCOUNT_LINKS.filter(
              (link) => link.href !== "/app/billing" || showBilling
            ).map((item) => (
              <NavLinkRow
                key={item.href}
                {...item}
                plan={plan}
                acquireEnabled={acquireEnabled}
              />
            ))}
          </div>
        </div>
      ) : null}
    </nav>
  );
}
