"use client";

import { useEffect, useId, useMemo, useState, type ComponentType } from "react";
import {
  ArrowLeftRight,
  BarChart3,
  CalendarRange,
  CircleDollarSign,
  Crosshair,
  LayoutDashboard,
  ListChecks,
  ListOrdered,
  Lock,
  Menu,
  Package,
  Scale,
  ShoppingBag,
  Trophy,
  X,
} from "lucide-react";
import { archivo, ibmPlexMono, inter } from "@/lib/da-fonts";
import DealerAcqLogo from "@/components/brand/DealerAcqLogo";
import { DaAppThemeProvider } from "@/components/theme/theme-context";
import ThemeToggle from "@/components/theme/ThemeToggle";
import { cn } from "@/lib/utils";
import { getAcqAutoGroupFixture } from "@/lib/demo/acq-auto-group";
import { DemoDashboard } from "./DemoDashboard";
import { DemoRegistry, type RegistryInit } from "./DemoRegistry";
import { DemoProfitCenter } from "./DemoProfitCenter";

type View = "dashboard" | "registry" | "profit";

type NavItem = {
  label: string;
  icon: ComponentType<{ className?: string }>;
  /** A page the demo shows. Items without one are in the full app only. */
  view?: View;
};

// Same sections, order and icons as the live sidebar (app/app/AppSidebarNav.tsx),
// as a group user sees it. Pages the demo doesn't have point to sign-up.
const SECTIONS: { title: string; links: NavItem[] }[] = [
  {
    title: "Log",
    links: [
      { label: "Dashboard", icon: LayoutDashboard, view: "dashboard" },
      { label: "Sales Registry", icon: ListOrdered, view: "registry" },
      { label: "Calendar", icon: CalendarRange },
      { label: "Salesperson Leaderboard", icon: Trophy },
    ],
  },
  {
    title: "Analyze",
    links: [
      { label: "Profit Center", icon: CircleDollarSign, view: "profit" },
      { label: "Trades", icon: ArrowLeftRight },
      { label: "Inventory Command", icon: Package },
      { label: "Sold vs Stock", icon: Scale },
    ],
  },
  {
    title: "Acquire",
    links: [
      { label: "Purchases", icon: ShoppingBag },
      { label: "Buy Sheet", icon: ListChecks },
      { label: "Buy-Box", icon: Crosshair },
    ],
  },
];

const TICKER = [
  ["2024 SILVERADO 1500", "+$4,820", true],
  ["2023 TELLURIDE", "+$4,110", true],
  ["2019 MALIBU", "−$640", false],
  ["2025 SPORTAGE", "+$3,240", true],
  ["2018 CRUZE", "−$1,080", false],
  ["2022 EQUINOX", "+$3,760", true],
] as const;

const navLink =
  "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[var(--da-muted)] hover:bg-[var(--da-panel-2)] hover:text-[var(--da-text)]";
const navLinkActive = `${navLink} bg-[color-mix(in_srgb,var(--da-blue)_25%,transparent)] font-medium text-[var(--da-text)]`;
const navLinkLocked =
  "flex items-center gap-2 rounded-lg px-3 py-2 text-[var(--da-muted)]/70 hover:bg-[var(--da-panel-2)] hover:text-[var(--da-muted)]";

const FULL_APP_TITLE = "In the full app. Start free to see it with your own deals.";

function DemoNav({
  view,
  onOpen,
  mobile = false,
}: {
  view: View;
  onOpen: (v: View) => void;
  mobile?: boolean;
}) {
  return (
    <nav
      className={cn(
        "flex flex-1 flex-col",
        mobile ? "overflow-y-auto p-3 text-sm" : "px-3 py-4 text-xs"
      )}
      aria-label="Demo pages"
    >
      <div className="space-y-5">
        {SECTIONS.map(({ title, links }) => (
          <div key={title} className="space-y-1.5">
            <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--da-muted)]">
              {title}
            </p>
            <div className="space-y-1">
              {links.map(({ label, icon: Icon, view: target }) => {
                if (!target) {
                  return (
                    <a key={label} href="/signup" className={navLinkLocked} title={FULL_APP_TITLE}>
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{label}</span>
                      <Lock className="h-3 w-3 shrink-0 opacity-80" />
                    </a>
                  );
                }
                const active = view === target;
                return (
                  <button
                    key={label}
                    type="button"
                    className={active ? navLinkActive : navLink}
                    aria-current={active ? "page" : undefined}
                    onClick={() => onOpen(target)}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </nav>
  );
}

/** The live app's "Menu" button and drawer (app/app/AppMobileMenu.tsx), below 1280px. */
function DemoMobileMenu({ view, onOpen }: { view: View; onOpen: (v: View) => void }) {
  const [open, setOpen] = useState(false);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="xl:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? titleId : undefined}
        onClick={() => setOpen(true)}
        className="flex cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground shadow-sm"
      >
        <Menu className="h-3.5 w-3.5" />
        Menu
      </button>

      {open ? (
        // Above the sticky marketing nav (z-50).
        <div className="fixed inset-0 z-[60] xl:hidden" role="presentation">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-black/50"
            onClick={() => setOpen(false)}
          />
          <aside
            id={titleId}
            role="dialog"
            aria-modal="true"
            aria-label="Demo navigation"
            className="absolute inset-y-0 left-0 flex w-[min(100%,18rem)] max-w-full flex-col border-r border-border bg-card shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <p className="text-sm font-semibold text-foreground">Menu</p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close menu"
                className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <DemoNav
              view={view}
              mobile
              onOpen={(v) => {
                onOpen(v);
                setOpen(false);
              }}
            />
            <div className="space-y-3 border-t border-border p-3">
              <ThemeToggle variant="sidebar" />
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}

export default function DemoApp() {
  const fixture = useMemo(() => getAcqAutoGroupFixture(), []);
  const [view, setView] = useState<View>("dashboard");
  // Dashboard links ("View all deals", "Awaiting Delivery") open the Registry
  // filtered, the way the live links do. The key remounts it with those filters.
  const [registryInit, setRegistryInit] = useState<RegistryInit>({});
  const [registryKey, setRegistryKey] = useState(0);

  function show(next: View, init: RegistryInit = {}) {
    if (next === "registry") {
      setRegistryInit(init);
      setRegistryKey((k) => k + 1);
    }
    setView(next);
    window.scrollTo({ top: 0 });
  }

  return (
    <div
      className={`da-demo-page ${archivo.variable} ${inter.variable} ${ibmPlexMono.variable}`}
    >
      <div className="da-landing">
        <div className="da-tape" aria-hidden="true">
          <div className="da-tape-inner">
            {[...TICKER, ...TICKER].map(([vehicle, gross, up], i) => (
              <span className="da-tape-item" key={`${vehicle}-${i}`}>
                {vehicle} · <b className={up ? "da-up" : "da-dn"}>{gross}</b> · DEMO DATA
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Its own wrapper, so the marketing nav stays stuck to the top of the whole page. */}
      <div className="da-landing sticky top-0 z-50">
        <nav className="da-nav">
          <div className="da-wrap da-nav-in">
            <DealerAcqLogo href="/" responsive={false} />
            <div className="da-nav-actions">
              <a className="da-nav-text da-nav-current" href="/demo" aria-current="page">
                View Demo
              </a>
              <a className="da-nav-text da-nav-login" href="/login">
                Log in
              </a>
              <a className="da-btn da-btn-green" href="/signup">
                Sign up
              </a>
            </div>
          </div>
        </nav>
      </div>

      {/* The app shell from app/app/layout.tsx. It sits outside .da-landing, whose
          h1 / h2 / section / a rules would restyle the app pages. */}
      <DaAppThemeProvider>
        <div className="app-canvas flex">
          <aside className="sticky top-16 z-30 hidden h-[calc(100vh-4rem)] w-[248px] shrink-0 overflow-y-auto border-r border-[var(--da-line)] bg-[var(--da-panel)] text-[var(--da-text)] xl:flex xl:flex-col">
            <div className="border-b border-[var(--da-line)] px-5 py-5">
              <p className="text-[10px] uppercase tracking-[0.2em] text-[var(--da-muted)]">
                Store Analytics · {fixture.groupName}
              </p>
              <span className="mt-2 inline-block rounded bg-[var(--da-amber-dim)] px-2 py-1 font-[family-name:var(--da-mono)] text-[10px] font-semibold tracking-[0.08em] text-[var(--da-amber)]">
                DEMO · SAMPLE DATA
              </span>
            </div>
            <DemoNav view={view} onOpen={(v) => show(v)} />
            <div className="mt-auto space-y-3 p-3">
              <ThemeToggle variant="sidebar" />
              <a
                href="/signup"
                className="flex items-center justify-center rounded-xl bg-[var(--da-blue)] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-black/25"
              >
                Start for Free
              </a>
              <div className="rounded-xl bg-[var(--da-panel-2)] px-3 py-2 text-[11px] text-[var(--da-muted)]">
                <div className="font-medium text-[var(--da-text)]">Demo visitor</div>
                <div>View only · sample data</div>
              </div>
            </div>
          </aside>

          <div className="flex min-h-screen min-w-0 flex-1 flex-col">
            <header className="border-b border-[var(--da-line)] bg-[var(--da-panel)]">
              <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-5 py-2 lg:h-14 lg:px-8 lg:py-0">
                <div className="flex min-w-0 flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="h-4 w-4 shrink-0 text-[var(--da-blue)]" />
                    <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[var(--da-muted)]">
                      Dealer Command
                    </p>
                  </div>
                  <DemoMobileMenu view={view} onOpen={(v) => show(v)} />
                </div>
                <div className="flex items-center gap-3 text-xs text-[var(--da-muted)]">
                  <span className="hidden sm:inline">{fixture.groupName} · Demo visitor</span>
                </div>
              </div>
            </header>
            <div className="w-full min-w-0 flex-1 px-5 py-6 lg:px-8">
              {view === "dashboard" && (
                <DemoDashboard
                  fixture={fixture}
                  onOpenRegistry={(init) => show("registry", init)}
                />
              )}
              {view === "registry" && (
                <DemoRegistry key={registryKey} fixture={fixture} init={registryInit} />
              )}
              {view === "profit" && <DemoProfitCenter fixture={fixture} />}
            </div>
          </div>
        </div>
      </DaAppThemeProvider>

      <div className="da-landing">
        <footer className="da-footer">
          <div className="da-wrap da-foot-in">
            <span>© 2026 DealerACQ · Demo data is fictional</span>
            <span>
              <a href="/signup">Start for Free →</a>
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
