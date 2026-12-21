// "Apply an order": a saved list of keys becomes CSS for tagged elements. Roblox's own nodes are never moved.
export type Plan = {
  readonly order: readonly string[];
  readonly hidden: readonly string[];
};
export type OrderOptions = {
  /** The attribute that carries each child's key. */
  readonly tag?: string;
  /** Make the box a flex column. Leave it out when Roblox's box is flex already. */
  readonly column?: boolean;
  /** Keys that stay on top until the user places them. */
  readonly top?: readonly string[];
};

export const quoted = (s: string): string => `"${s.replace(/["\\\n\r]/g, (c) => "\\" + c.charCodeAt(0).toString(16) + " ")}"`;

/** `box`: selector of the parent. Placed keys come first, new things Roblox adds come after them in Roblox's order. "" = leave the page alone.
 *  Only tags are matched, never :has(): that once froze a Home page with 300 tiles. */
export function orderCss(plan: Plan | null, box: string, { tag = "data-rx-key", column = false, top = [] }: OrderOptions = {}): string {
  if (!plan) return "";
  const out: string[] = [], at = (k: string) => `${box}>[${tag}=${quoted(k)}]`;
  if (plan.order.length) {
    out.push(`${column ? `${box}{display:flex;flex-direction:column}` : ""}${box}>*{order:${plan.order.length + 1}}`);
    top.forEach((k, i) => { if (!plan.order.includes(k)) out.push(`${at(k)}{order:${i - top.length}}`); });
    plan.order.forEach((k, i) => out.push(`${at(k)}{order:${i + 1}}`));
  }
  if (plan.hidden.length) out.push(plan.hidden.map(at).join(",") + "{display:none!important}");
  return out.join("\n");
}

/** The list to save after an edit. `shown` is what the editor listed. A key that is not on the page right now stays right behind the one it
 *  followed, and stays hidden if it was: a row Roblox loads later must not come back or lose its place. */
export function keepUnseen(before: Plan, shown: readonly { readonly key: string; readonly hidden: boolean }[]): { order: string[]; hidden: string[] } {
  const listed = new Set(shown.map((s) => s.key)), order = shown.map((s) => s.key);
  before.order.forEach((key, i) => {
    if (listed.has(key) || order.includes(key)) return;
    let at = 0;
    for (let j = i - 1; j >= 0; j--) { const k = order.indexOf(before.order[j]!); if (k >= 0) { at = k + 1; break; } }
    order.splice(at, 0, key);
  });
  return { order, hidden: [...shown.filter((s) => s.hidden).map((s) => s.key), ...before.hidden.filter((k) => !listed.has(k))] };
}

/** "/plus", "/plus#2": a repeated key gets a number, so each copy can be placed on its own. null stays null. */
export function numberKeys(keys: readonly (string | null)[]): (string | null)[] {
  const seen = new Map<string, number>();
  return keys.map((k) => {
    if (!k) return null;
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return n === 1 ? k : `${k}#${n}`;
  });
}
