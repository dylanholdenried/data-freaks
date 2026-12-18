/**
 * Short store names for filters and labels.
 *
 * Rule: drop the words every store in the group starts with, so the group
 * name isn't repeated on every button ("Jim Butler Centralia" → "Centralia",
 * "Jim Butler Kia" → "Kia"). A group with one store keeps its full name, and
 * a name is never shortened to nothing.
 */

function words(name: string): string[] {
  return name.trim().split(/\s+/).filter(Boolean);
}

/** Number of leading words (case-insensitive) every name shares. */
function sharedPrefixWords(names: string[]): number {
  const lists = names.map(words).filter((w) => w.length > 0);
  if (lists.length < 2) return 0;
  // Always leave at least one word on every name.
  const max = Math.min(...lists.map((w) => w.length)) - 1;
  let n = 0;
  while (n < max) {
    const w = lists[0][n].toLowerCase();
    if (!lists.every((l) => l[n].toLowerCase() === w)) break;
    n += 1;
  }
  return n;
}

/** Map of full name → short name for one group's stores. */
export function storeShortNames(names: string[]): Map<string, string> {
  const unique = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
  const drop = sharedPrefixWords(unique);
  const out = new Map<string, string>();
  for (const name of unique) {
    out.set(name, drop > 0 ? words(name).slice(drop).join(" ") : name);
  }
  return out;
}

/** Short name of one store, given every store name shown alongside it. */
export function shortStoreName(name: string, allNames: string[]): string {
  return storeShortNames([...allNames, name]).get(name.trim()) ?? name.trim();
}

/** Groups with this many stores or fewer get buttons; more get a dropdown. */
export const STORE_PILL_MAX = 3;
