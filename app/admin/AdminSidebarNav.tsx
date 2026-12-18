"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, ClipboardList, History, Package, Upload, Users } from "lucide-react";

const navLink =
  "flex items-center gap-2 rounded-lg px-3 py-2 text-[var(--da-muted)] hover:bg-[var(--da-panel-2)] hover:text-[var(--da-text)]";
const navLinkActive = `${navLink} bg-[color-mix(in_srgb,var(--da-blue)_25%,transparent)] font-medium text-[var(--da-text)]`;

const links = [
  {
    href: "/admin/requests",
    label: "Requests",
    icon: ClipboardList,
    match: (p: string) => p.startsWith("/admin/requests"),
  },
  {
    href: "/admin/groups",
    label: "Auto Groups",
    icon: Building2,
    match: (p: string) => p.startsWith("/admin/groups"),
  },
  {
    href: "/admin/users",
    label: "Users",
    icon: Users,
    match: (p: string) => p.startsWith("/admin/users"),
  },
  {
    href: "/admin/bulk-upload",
    label: "Bulk upload",
    icon: Upload,
    match: (p: string) => p.startsWith("/admin/bulk-upload"),
  },
  {
    href: "/admin/inventory-upload",
    label: "Inventory upload",
    icon: Package,
    match: (p: string) => p.startsWith("/admin/inventory-upload"),
  },
  {
    href: "/admin/activity",
    label: "Activity log",
    icon: History,
    match: (p: string) => p.startsWith("/admin/activity"),
  },
] as const;

export default function AdminSidebarNav() {
  const pathname = usePathname();

  return (
    <nav className="space-y-2 px-3 py-4 text-xs">
      {links.map(({ href, label, icon: Icon, match }) => {
        const active = match(pathname);
        return (
          <Link
            key={href}
            href={href}
            prefetch
            className={active ? navLinkActive : navLink}
            aria-current={active ? "page" : undefined}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
