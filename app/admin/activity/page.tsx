import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdminContext } from "@/app/admin/admin-data";
import { formatProfileName } from "@/lib/profile-display";
import {
  SOURCE_LABELS,
  describeActivity,
  sourceLabel,
  summarizeChanges,
} from "@/lib/admin-activity-format";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 100;

type PageProps = {
  searchParams: { group?: string; actor?: string; source?: string; staffOnly?: string; before?: string };
};

type LogRow = {
  id: number;
  occurred_at: string;
  source: string;
  actor_profile_id: string | null;
  actor_is_staff: boolean;
  action: string;
  table_name: string | null;
  record_id: string | null;
  dealer_group_id: string | null;
  store_id: string | null;
  row_count: number | null;
  changes: Record<string, unknown> | null;
  detail: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const timeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  month: "numeric",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export default async function AdminActivityPage({ searchParams }: PageProps) {
  const { supabase } = await requireAdminContext();

  const group = UUID.test(searchParams.group ?? "") ? searchParams.group! : "";
  const actor = UUID.test(searchParams.actor ?? "") ? searchParams.actor! : "";
  const source = searchParams.source && searchParams.source in SOURCE_LABELS ? searchParams.source : "";
  // Default view: DealerACQ staff, the admin panel and direct database work. "all" adds
  // dealers' own changes to their user and store settings (logged for completeness).
  const staffOnly = searchParams.staffOnly !== "all";
  const before = /^\d+$/.test(searchParams.before ?? "") ? Number(searchParams.before) : null;

  let query = supabase
    .from("admin_activity_log")
    .select(
      "id, occurred_at, source, actor_profile_id, actor_is_staff, action, table_name, record_id, dealer_group_id, store_id, row_count, changes, detail"
    )
    .order("id", { ascending: false })
    .limit(PAGE_SIZE);
  if (group) query = query.eq("dealer_group_id", group);
  if (actor) query = query.eq("actor_profile_id", actor);
  if (source) query = query.eq("source", source);
  if (staffOnly) query = query.or("actor_is_staff.eq.true,source.in.(admin_panel,database,system,auth)");
  if (before) query = query.lt("id", before);

  const [{ data: rows, error }, { data: groups }, { data: staff }, { data: stores }] = await Promise.all([
    query,
    supabase.from("dealer_groups").select("id, name").order("name", { ascending: true }),
    supabase
      .from("profiles")
      .select("id, first_name, last_name, email")
      .in("role", ["owner_admin", "platform_admin"]),
    supabase.from("stores").select("id, name"),
  ]);

  const log = (rows ?? []) as LogRow[];
  const groupName = new Map((groups ?? []).map((g) => [g.id as string, g.name as string]));
  const storeName = new Map((stores ?? []).map((s) => [s.id as string, s.name as string]));
  const staffName = new Map(
    (staff ?? []).map((p) => [p.id as string, formatProfileName(p.first_name, p.last_name) || p.email])
  );

  // Names of non-staff actors on this page (dealer users), looked up in one query.
  const otherActorIds = Array.from(
    new Set(log.map((r) => r.actor_profile_id).filter((id): id is string => !!id && !staffName.has(id)))
  );
  const actorName = new Map(staffName);
  if (otherActorIds.length > 0) {
    const { data: others } = await supabase
      .from("profiles")
      .select("id, first_name, last_name, email")
      .in("id", otherActorIds);
    for (const p of others ?? []) {
      actorName.set(p.id, formatProfileName(p.first_name, p.last_name) || p.email);
    }
  }

  const params = new URLSearchParams();
  if (group) params.set("group", group);
  if (actor) params.set("actor", actor);
  if (source) params.set("source", source);
  if (!staffOnly) params.set("staffOnly", "all");
  const olderParams = new URLSearchParams(params);
  if (log.length === PAGE_SIZE) olderParams.set("before", String(log[log.length - 1].id));

  const selectClass =
    "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Activity log</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Every time DealerACQ staff open a dealer group&apos;s data or change something, plus every
          change to groups, stores, users and store access. Entries can&apos;t be edited or deleted.
          Times are Central.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">Filter</CardTitle>
        </CardHeader>
        <CardContent>
          <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor="group">
                Auto group
              </label>
              <select id="group" name="group" defaultValue={group} className={selectClass}>
                <option value="">All groups</option>
                {(groups ?? []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor="actor">
                Staff member
              </label>
              <select id="actor" name="actor" defaultValue={actor} className={selectClass}>
                <option value="">Anyone</option>
                {Array.from(staffName.entries()).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor="source">
                Where
              </label>
              <select id="source" name="source" defaultValue={source} className={selectClass}>
                <option value="">Anywhere</option>
                {Object.entries(SOURCE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor="staffOnly">
                Show
              </label>
              <select
                id="staffOnly"
                name="staffOnly"
                defaultValue={staffOnly ? "staff" : "all"}
                className={selectClass}
              >
                <option value="staff">DealerACQ staff and system</option>
                <option value="all">Also dealers&apos; own user/store changes</option>
              </select>
            </div>
            <div className="flex items-end gap-2">
              <Button type="submit">Apply</Button>
              <Link href="/admin/activity" className="text-xs text-muted-foreground underline">
                Clear
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Who</TableHead>
                <TableHead>What</TableHead>
                <TableHead>Group / store</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {error ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-sm text-red-600">
                    Could not load the activity log: {error.message}
                  </TableCell>
                </TableRow>
              ) : null}
              {!error && log.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-sm text-muted-foreground">
                    Nothing logged for these filters.
                  </TableCell>
                </TableRow>
              ) : null}
              {log.map((r) => {
                const who = r.actor_profile_id
                  ? actorName.get(r.actor_profile_id) ?? "Unknown user"
                  : sourceLabel(r.source);
                const changeText = summarizeChanges(r.action, r.changes);
                return (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap text-xs">
                      {timeFormat.format(new Date(r.occurred_at))}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium">{who}</div>
                      <Badge variant="outline" className="mt-1">
                        {sourceLabel(r.source)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">{describeActivity(r)}</TableCell>
                    <TableCell className="text-xs">
                      {r.dealer_group_id ? (
                        <Link href={`/admin/groups/${r.dealer_group_id}`} className="underline">
                          {groupName.get(r.dealer_group_id) ?? "Deleted group"}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                      {r.store_id ? (
                        <div className="text-muted-foreground">
                          {storeName.get(r.store_id) ?? "Deleted store"}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="max-w-md break-words text-xs text-muted-foreground">
                      {r.detail ? <div>{r.detail}</div> : null}
                      {changeText ? <div>{changeText}</div> : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="flex gap-3 text-xs">
        {before ? (
          <Link href={`/admin/activity?${params.toString()}`} className="underline">
            Newest
          </Link>
        ) : null}
        {log.length === PAGE_SIZE ? (
          <Link href={`/admin/activity?${olderParams.toString()}`} className="underline">
            Older entries
          </Link>
        ) : null}
      </div>
    </div>
  );
}
