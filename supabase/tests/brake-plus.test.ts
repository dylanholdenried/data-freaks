import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error -- plain .mjs helper shared with `npm run db:verify`
import { buildScratchDb } from "../../scripts/db/scratch-db.mjs";

type Db = Awaited<ReturnType<typeof buildScratchDb>>;

const GROUP = "00000000-0000-0000-0000-0000000000a1";
const ON = "00000000-0000-0000-0000-0000000000a2"; // sells Brake Plus since Dec 14
const OFF = "00000000-0000-0000-0000-0000000000a4"; // does not
const USER = "00000000-0000-0000-0000-0000000000a3";
const DEAL = "00000000-0000-0000-0000-0000000000d1";

let db: Db;

beforeAll(async () => {
  db = await buildScratchDb();
  await db.exec(`
    insert into dealer_groups (id, name, status) values ('${GROUP}', 'G', 'active');
    insert into stores (id, dealer_group_id, name, brake_plus_start) values
      ('${ON}', '${GROUP}', 'On', '2026-12-14'), ('${OFF}', '${GROUP}', 'Off', null);
    insert into auth.users (id) values ('${USER}');
    insert into profiles (id, user_id, role, status, dealer_group_id)
      values ('${USER}', '${USER}', 'group_admin', 'active', '${GROUP}');
  `);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

/** Every statement runs as a signed-in manager, like the app does. */
async function asManager(sql: string) {
  const claims = JSON.stringify({ sub: USER, role: "authenticated" });
  await db.exec("begin;");
  try {
    await db.exec(`set local role authenticated;`);
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
    await db.exec(sql);
    await db.exec("commit;");
  } catch (err) {
    await db.exec("rollback;");
    throw err;
  }
}

async function addDeal(store: string, saleDate: string) {
  await asManager(`insert into deals (id, store_id, stock_number, status, sale_date)
    values ('${DEAL}', '${store}', 'T1', 'pending', '${saleDate}')`);
}

const set = (sql: string) => asManager(`update deals set ${sql} where id = '${DEAL}'`);

async function deal() {
  const res = await db.query(
    `select status::text, brake_plus, closed_on::text,
            (now() at time zone 'America/Chicago')::date::text as today
     from deals where id = '${DEAL}'`
  );
  return res.rows[0] as { status: string; brake_plus: boolean | null; closed_on: string | null; today: string };
}

/** Pretend the deal was closed on an earlier day. */
const backdate = (date: string) =>
  db.exec(`update deals set closed_on = '${date}',
    brake_plus_closed_on = case when brake_plus then '${date}'::date end where id = '${DEAL}'`);

beforeEach(async () => {
  await db.exec("delete from deal_events; delete from deals;");
});

describe("closing a deal at a Brake Plus store", () => {
  it("saving without an answer is allowed, at any step before closing", async () => {
    await addDeal(ON, "2026-12-15");
    await set("customer_last_name = 'Smith'");
    await set("status = 'delivered'");
    expect((await deal()).brake_plus).toBeNull();
  });

  it("is blocked until Yes or No is chosen", async () => {
    await addDeal(ON, "2026-12-15");
    await expect(set("status = 'closed'")).rejects.toThrow(/Brake Plus/);
    expect((await deal()).status).toBe("pending");
  });

  it.each(["true", "false"])("works once answered (%s) and stamps today", async (answer) => {
    await addDeal(ON, "2026-12-15");
    await set(`status = 'closed', brake_plus = ${answer}`);
    const d = await deal();
    expect(d.status).toBe("closed");
    expect(d.closed_on).toBe(d.today);
  });

  it("also asks about cars sold before the store started that are still open", async () => {
    await addDeal(ON, "2026-10-01");
    await expect(set("status = 'closed'")).rejects.toThrow(/Choose Yes or No for Brake Plus/);
    await set("status = 'closed', brake_plus = false");
    expect((await deal()).status).toBe("closed");
  });

  it("does not ask again about a deal that first closed before the store started", async () => {
    await addDeal(ON, "2026-10-01");
    await set("status = 'closed', brake_plus = false");
    await db.exec(`alter table deals disable trigger user;
      update deals set closed_on = '2026-10-05', brake_plus = null where id = '${DEAL}';
      alter table deals enable trigger user;`);
    await set("status = 'pending'");
    await set("status = 'closed'");
    expect((await deal()).closed_on).toBe("2026-10-05");
  });

  it("does not let a closed deal's answer be erased", async () => {
    await addDeal(ON, "2026-12-15");
    await set("status = 'closed', brake_plus = true");
    await expect(set("brake_plus = null")).rejects.toThrow(/Brake Plus/);
  });
});

it("a store without Brake Plus closes deals as before, with a closed date", async () => {
  await addDeal(OFF, "2026-12-15");
  await set("status = 'closed'");
  const d = await deal();
  expect(d.closed_on).toBe(d.today);
});

describe("closed date after a reopen", () => {
  beforeEach(async () => {
    await addDeal(ON, "2026-12-15");
  });

  it("keeps the first date, so a car is not paid twice", async () => {
    await set("status = 'closed', brake_plus = true");
    await backdate("2026-12-16");
    await set("status = 'pending'");
    await set("status = 'closed', brake_plus = true");
    expect((await deal()).closed_on).toBe("2026-12-16");
  });

  it("starts over when Brake Plus is added after the first close", async () => {
    await set("status = 'closed', brake_plus = false");
    await backdate("2026-12-16");
    await set("status = 'pending'");
    await set("status = 'closed', brake_plus = true");
    const d = await deal();
    expect(d.closed_on).toBe(d.today);
  });

  it("starts over when a sale without Brake Plus was lost and came back", async () => {
    await set("status = 'closed', brake_plus = false");
    await backdate("2026-12-16");
    await set("status = 'pending'");
    await set("status = 'dead'");
    expect((await deal()).closed_on).toBeNull();
    await set("status = 'closed'");
    const d = await deal();
    expect(d.closed_on).toBe(d.today);
  });

  // Every way a paid car could come back around must return to its first pay week.
  it.each([
    ["reopened and closed", ["status = 'pending'"]],
    ["reopened and closed twice", ["status = 'pending'", "status = 'closed'", "status = 'delivered'"]],
    ["lost, then brought back", ["status = 'pending'", "status = 'dead'", "status = 'pending'"]],
    ["unwound, then brought back", ["status = 'unwound'", "status = 'pending'"]],
    ["switched to No and back to Yes", ["status = 'pending'", "brake_plus = false", "brake_plus = true"]],
    ["closed as No, then back to Yes", ["status = 'pending'", "status = 'closed', brake_plus = false", "status = 'pending'"]],
    ["sold again under a new date", ["status = 'pending'", "sale_date = '2027-02-01'"]],
  ])("is never payable twice: %s", async (_name, steps) => {
    await set("status = 'closed', brake_plus = true");
    await backdate("2026-12-16");
    for (const step of steps) await set(step);
    await set("status = 'closed', brake_plus = true");
    expect((await deal()).closed_on).toBe("2026-12-16");
  });

  it("the first payable date cannot be erased by a signed-in user", async () => {
    await set("status = 'closed', brake_plus = true");
    await backdate("2026-12-16");
    await set("status = 'dead', brake_plus_closed_on = null");
    await set("status = 'closed'");
    expect((await deal()).closed_on).toBe("2026-12-16");
  });

  it("ignores a closed date sent by a signed-in user", async () => {
    await set("closed_on = '2020-01-01'");
    expect((await deal()).closed_on).toBeNull();
  });
});
