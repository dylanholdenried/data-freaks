import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error -- plain .mjs helper shared with `npm run db:verify`
import { buildScratchDb, fingerprint } from "../../scripts/db/scratch-db.mjs";

type Db = Awaited<ReturnType<typeof buildScratchDb>>;
type Fingerprint = Record<string, { n: number; hash: string }>;

const recorded = JSON.parse(
  readFileSync(join(__dirname, "..", "schema-fingerprint.json"), "utf8")
).fingerprint as Fingerprint;

let db: Db;

beforeAll(async () => {
  db = await buildScratchDb();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("supabase/migrations rebuilds production", () => {
  it("every migration applies cleanly to a brand-new database", () => {
    expect(db).toBeDefined();
  });

  it("matches the recorded production schema fingerprint, kind by kind", async () => {
    const built = (await fingerprint(db)) as Fingerprint;
    // Compared per kind so a failure names what drifted (policies, columns, ...).
    expect(built).toEqual(recorded);
  });
});

describe("row-level security works in the rebuilt database", () => {
  async function asUser(sub: string | null, sql: string) {
    const claims = sub ? JSON.stringify({ sub, role: "authenticated" }) : "";
    const results = await db.exec(`
      begin;
      set local role authenticated;
      select set_config('request.jwt.claims', '${claims}', true);
      ${sql};
    `);
    await db.exec("rollback;");
    return results[results.length - 1].rows;
  }

  beforeAll(async () => {
    await db.exec(`
      insert into dealer_groups (id, name, status) values
        ('00000000-0000-0000-0000-0000000000a1', 'Group A', 'active'),
        ('00000000-0000-0000-0000-0000000000b1', 'Group B', 'active');
      insert into stores (id, dealer_group_id, name) values
        ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1', 'Store A'),
        ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b1', 'Store B');
      insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000a3');
      insert into profiles (id, user_id, role, status, dealer_group_id) values
        ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000a3',
         'group_admin', 'active', '00000000-0000-0000-0000-0000000000a1');
    `);
  });

  it("a signed-in dealer sees only their own group's stores", async () => {
    const rows = await asUser("00000000-0000-0000-0000-0000000000a3", "select name from stores order by name");
    expect(rows).toEqual([{ name: "Store A" }]);
  });

  it("a signed-in user with no profile sees nothing", async () => {
    const rows = await asUser("00000000-0000-0000-0000-0000000000ff", "select name from stores");
    expect(rows).toEqual([]);
  });
});
