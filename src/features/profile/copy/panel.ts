// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant.
// The Copy outfit window: every item of a look with what it costs and whether you own it. Buying goes through the one payment gate and wearing
// through the avatar area; both ask first. Everything is in a closed root, and only real presses count (the kit checks).
import { h, type Ctx } from "../../../core";
import { again } from "../../../core/again";
import { many, robux } from "../../../core/format";
import { freshViewer, read, whoIs } from "../../../core/net";
import { thumb } from "../../../core/lookups";
import { button, enter, icon, mask } from "../../../ui";
import { failed, rollingNumber, skeleton } from "../../../ui/flow.shared";
import { checkbox, textField } from "../../../ui/forms.shared";
import { iCheck } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { colorList, offerLook } from "../../avatar/public";
import { payments } from "../../catalog-buying/public";
import { plusQuote, plusTier, type Tier } from "../../trades-money/public";
import { parseWorn, wornRuns } from "../looks";
import type { CopyTarget } from "../public";
import { wornUrl } from "../urls";
import { BUNDLE_TYPES, buyPlan, GROUPS, overCap, ownedLook, planRobux, totals, type Line } from "./lines";
import { balance as readBalance, lines as loadLines, wanted, wearing, type Wanted } from "./load";
import { buyRun, type Ended } from "./run";
import { CSS } from "./style";

const R = (n: number) => n === 0 ? "Free" : robux(n);
const names = (list: readonly { name: string }[]) => list.map((x) => x.name).join(", ");

let now: Panel | null = null;
export function openCopy(ctx: Ctx, t: CopyTarget): void {
  if (now?.busy()) toast({ text: now.open ? "One purchase at a time. Wait for this one to end." : "The last purchase is still ending. Try again in a moment." });
  else if (!now?.open) now = panel(ctx, t);
}

type Panel = { readonly open: boolean; busy(): boolean };
type Row = { el: HTMLElement; chip: HTMLElement; tick: HTMLElement; said: string; buys: "" | "shop" | "resale" };

function panel(page: Ctx, t: CopyTarget): Panel {
  const view = new AbortController(), ctx: Ctx = { ...page, signal: AbortSignal.any([page.signal, view.signal]) }; // closing cancels every read, never a payment
  let me: number | null = null, want: Wanted | null = null, all: Line[] = [], cash: number | null = null, tier: Tier | null = null;
  let checking = true, open = true, doing: "buy" | "wear" | null = null, stop: AbortController | null = null;
  const left = new Set<string>(), resale = new Set<string>(), rows = new Map<string, Row>();
  const ends = new Map<string, [state: string, text: string]>(); // how the last run ended for each line, until the next run
  const had = new Map<string, unknown>(); // the answers so far

  // ── the window ──
  const list = h("div", { class: "cp-list" }, skeleton("text", { count: 8, height: 40 })), pic = h("img", { class: "cp-pic", alt: "" }), look = h("p", { class: "cp-look" }), sizes = h("p", { class: "cp-hint", "data-rx": "co-sizes" });
  const what = h("p", { class: "cp-what" }, "Loading the outfit…"), sums = h("dl", { class: "cp-sum", "data-rx": "co-totals", hidden: true });
  const cant = h("p", { class: "cp-hint", "data-rx": "co-cant" }), hint = h("p", { class: "cp-hint" }), said = h("span", { class: "cp-said", role: "status" });
  const wear = button({ label: "Wear what I own", disabled: true, onPress: () => void act("wear", tryOn) });
  const both = button({ label: "Buy, then wear", disabled: true, onPress: () => void act("buy", () => buy(true)) });
  const pay = button({ label: "Buy missing", kind: "primary", disabled: true, onPress: () => void act("buy", () => buy(false)) });
  const halt = button({ label: "Stop", onPress: () => { stop?.abort(); halt.set({ label: "Stopping after this item", disabled: true }); } });
  for (const [b, name] of [[wear, "co-wear"], [both, "co-buywear"], [pay, "co-buy"], [halt, "co-stop"]] as const) b.el.setAttribute("data-rx", name);
  halt.el.hidden = true;
  const name = textField({ label: "Name of the new outfit", hideLabel: true, maxLength: 100 }), save = checkbox({ label: "Also save as a new outfit", checked: false, onChange: (on) => { name.el.hidden = !on; if (on) void enter(name.el, { from: "up" }); } });
  save.el.setAttribute("data-rx", "co-save"); name.el.setAttribute("data-rx", "co-save-name"); name.el.hidden = true;
  const keep = h("div", { class: "cp-save", hidden: true }, save.el, name.el);
  const win = openDialog({
    title: "Copy outfit", size: "l", closed: true, css: CSS, signal: page.signal, actions: [said, halt.el, wear.el, both.el, pay.el],
    body: h("div", { class: "cp" }, h("div", { class: "cp-side" }, pic, what, look, sizes, sums, cant, hint, keep), list),
    onClose() {
      open = false; view.abort();
      if (!stop) return;
      stop.abort(); // the item being bought right now can't be called back; nothing after it is sent
      last = toast({ text: "Stopping after this item", ms: 0 });
    },
  });
  win.el.setAttribute("data-rx", "copy-window");
  let last: ReturnType<typeof toast> | null = null;

  // ── one line per item ──
  function status(l: Line): [state: string, text: string] {
    if (l.locked) return ["unknown", "Check your inventory"];
    const end = ends.get(l.key);
    if (end) return end;
    if (l.status === "owned") return ["owned", "You own it"];
    const q = l.status === "onsale" && tier ? plusQuote({ price: l.price, tier }) : null;
    const price = { free: "Free", onsale: R(l.price ?? 0) + (q ? ` · ${tier?.assumed ? "~" : ""}${R(q.plus)} Plus` : ""), limited: l.price ? `Resale ${R(l.price)}` : "Limited, no listing",
      offsale: "Off sale", unavailable: "Not available", inbundle: "In the bundle below", unknown: "Price unknown" }[l.status];
    return [l.status, me && !checking && l.owned === null ? `${price} · can't tell if you own it` : price];
  }
  function row(l: Line): Row {
    const img = h("img", { alt: "", loading: "lazy" }), tick = h("span", { class: "cp-tick" }), chip = h("span", { class: "rx-co-st" });
    void thumb(ctx, l.kind === "Asset" ? "assets" : "bundles/thumbnails", l.id).then((u) => { if (u) img.src = u; }, () => {});
    return { tick, chip, said: "", buys: "", el: h("li", { class: "rx-co-row", "data-key": l.key }, tick, img,
      h("a", { href: `https://www.roblox.com/${l.kind === "Bundle" ? "bundles" : "catalog"}/${l.id}`, target: "_blank", rel: "noopener", title: l.name }, l.name, l.covers ? h("small", null, `Bundle with ${many(l.covers, "part")} of this look`) : null), chip) };
  }
  function say(key: string, state: string, text: string): void {
    const r = rows.get(key);
    if (!r || r.said === state + text) return;
    const first = !r.said;
    r.said = state + text; r.chip.dataset["s"] = state;
    r.chip.replaceChildren(...(state === "owned" || state === "bought" ? [icon(iCheck, 16)] : []), text);
    if (!first) void enter(r.chip, { from: "scale" });
  }
  /** A box where there is something to choose: shop items start ticked, a Limited never does. Prices read again can change which of the two it is: what was not ticked stays so. */
  function choice(l: Line): void {
    const r = rows.get(l.key), shop = buyPlan([l], new Set(), new Set()).length > 0, buys = shop ? "shop" : buyPlan([l], new Set(), new Set([l.key])).length ? "resale" : "";
    if (!r || buys === r.buys) return;
    if (r.buys === "resale" && !resale.has(l.key)) left.add(l.key);
    if (buys === "resale") left.delete(l.key);
    resale.delete(l.key); r.buys = buys; r.tick.replaceChildren();
    if (!buys) return;
    const box = checkbox({ label: shop ? `Buy ${l.name}` : `Buy ${l.name} from the cheapest reseller`, hideLabel: true, checked: shop && !left.has(l.key), onChange: (on) => {
      if (doing) return Promise.reject(new Error("busy")); // the list is fixed while it is being bought
      if (shop) { if (on) left.delete(l.key); else left.add(l.key); } else if (on) resale.add(l.key); else resale.delete(l.key);
      count();
    } });
    r.tick.append(box.el); void enter(box.el, { from: "scale" });
  }
  function draw(): void {
    list.replaceChildren(...GROUPS.flatMap((g) => {
      const mine = all.filter((l) => l.group === g);
      return mine.length ? [h("h3", null, g, h("small", null, String(mine.length))), h("ul", { "data-rx": "co-items" }, mine.map((l) => { let r = rows.get(l.key); if (!r) rows.set(l.key, r = row(l)); return r.el; }))] : [];
    }));
    paint();
  }
  function paint(): void { for (const l of all) { say(l.key, ...status(l)); choice(l); } count(); }

  // ── what it adds up to ──
  const part = (label: string, value: HTMLElement) => { const at = h("div", null, h("dt", null, label), h("dd", null, value)); sums.append(at); return at; };
  const n = { own: h("span"), cost: rollingNumber(0, robux), resale: h("span"), plus: h("span"), cash: h("span"), after: h("span") };
  part("You own", n.own); part("Chosen to buy", n.cost.el);
  const atResale = part("Limiteds, only by resale", n.resale), atPlus = part("With Plus", n.plus), atCash = part("Your balance", mask(n.cash, "robux")), atAfter = part("Balance after", mask(n.after, "robux"));
  const plan = () => buyPlan(all, left, resale);
  /** Items no money buys here. */
  const never = () => { const no = totals(all, null).cantBuy.filter((l) => l.status !== "unknown"); return no.length ? `Can't be bought (${no.length}): ${names(no)}` : ""; };
  function count(): void {
    const buying = plan(), sum = planRobux(buying), shop = totals(all.filter((l) => !left.has(l.key)), cash, (price) => { const q = tier && plusQuote({ price, tier }); return q ? { plus: q.plus, assumed: tier?.assumed ?? false } : null; });
    const sure = !!me && !checking; keep.hidden = !sure;
    const parts = all.filter((l) => l.kind === "Asset"), blind = parts.filter((l) => l.owned === null), rest = cash === null ? null : cash - sum;
    n.own.textContent = sure ? `${parts.filter((l) => l.status === "owned").length} of ${parts.length}${blind.length ? "+" : ""}` : me ? "Checking…" : "Log in to see";
    n.cost.set({ value: sum });
    n.plus.textContent = shop.plusRobux === null ? "" : `${shop.plusAssumed ? "~" : ""}${R(shop.plusRobux + sum - shop.missingRobux)}`; atPlus.hidden = shop.plusRobux === null; atPlus.querySelector("dt")!.textContent = shop.plusAssumed ? "With Plus (estimate)" : "With Plus";
    n.resale.textContent = String(shop.limiteds.length); atResale.hidden = !sure || !shop.limiteds.length;
    cant.textContent = sure ? never() : "";
    n.cash.textContent = cash === null ? "Can't be read" : robux(cash); atCash.hidden = !sure;
    n.after.textContent = rest === null ? "" : rest >= 0 ? robux(rest) : `${robux(-rest)} short`; n.after.classList.toggle("cp-bad", rest !== null && rest < 0); atAfter.hidden = !sure || rest === null || !buying.length;
    const buyable = sure && !doing && buying.length > 0 && rest !== null && rest >= 0, own = new Set(parts.filter((l) => l.status === "owned").map((l) => l.id));
    pay.set({ label: buying.length ? `Buy ${buying.length} for ${R(sum)}` : "Buy missing", disabled: !buyable });
    both.set({ disabled: !buyable });
    wear.set({ disabled: !sure || !!doing || !!blind.length || !own.size });
    const out = want && sure ? ownedLook(want.look, own, { ...want.look, assets: [] }).left : [], slots = out.filter((a) => BUNDLE_TYPES.has(a.assetType.id));
    hint.textContent = !me && !checking ? "Log in to Roblox to see what you own, and to wear or buy it." : !sure ? ""
      : blind.length ? `ROXTRA can't tell yet if you own ${names(blind.slice(0, 3))}${blind.length > 3 ? " and more" : ""}, so it won't buy or wear them.`
      : out.length ? `Wearing it leaves out ${names(out)}.${slots.length ? " Your own body parts, head and animations stay where theirs are missing." : ""}` : "";
  }

  // ── wearing and buying ──
  async function act(kind: "buy" | "wear", run: () => Promise<void>): Promise<void> {
    if (doing || !open) return;
    doing = kind; said.textContent = ""; said.classList.remove("cp-bad"); count();
    try { await run(); } catch (e) { if (open) tell(e instanceof Error && e.message.length < 200 && e.message.includes(" ") ? e.message : "Roblox did not answer. Try again in a minute.", true); }
    doing = null; if (open) count();
  }
  /** What happened. The window is closed by now: a message in the corner says it. */
  function tell(text: string, bad = false): void { if (!open) { toast({ text, kind: bad ? "bad" : "info", ms: 10_000 }); return; } said.textContent = text; said.classList.toggle("cp-bad", bad); void enter(said, { from: "up" }); }

  async function tryOn(): Promise<void> {
    if (!want) return;
    const viewer = await freshViewer(ctx);
    if (viewer !== me) throw new Error(viewer === undefined ? "Couldn't check who is logged in. Nothing was changed. Try again." : "Your Roblox account changed. Nothing was changed. Close this and open it again.");
    const own = new Set(all.filter((l) => l.kind === "Asset" && l.status === "owned").map((l) => l.id)), { look: next, left: out, kept } = ownedLook(want.look, own, await wearing(ctx));
    const note = [out.length && `Left out, you don't own them (${out.length}): ${names(out)}.`, kept.length && `Kept from your avatar for those slots: ${names(kept)}.`].filter(Boolean).join(" ");
    let saved: { ok: boolean; text: string } | null = null as { ok: boolean; text: string } | null;
    const end = await offerLook(ctx, next, { title: "Wear what you own of this look?", ...(note ? { note } : {}), ...(name.el.hidden ? {} : { saveAs: name.input.value, onSaved: (ok: boolean, text: string) => { saved = { ok, text }; } }) });
    if (end.state === "cancelled" && !end.text) return;
    void read(page, wornUrl(viewer!), { parse: parseWorn, maxAge: 0 }).then(() => { for (const run of wornRuns) run(); }, () => {});
    if (end.state !== "done") return tell(end.text, end.state !== "cancelled");
    tell(["Done. Your avatar now wears what you own of this look.", saved?.text].filter(Boolean).join(" "), saved?.ok === false);
  }

  /** These are yours now, and so is what came in a bundle. */
  const owned = (list: Line[], got: ReadonlySet<string>): Line[] => list.map((l) => got.has(l.key) || (l.via && got.has(l.via)) ? { ...l, owned: true, status: "owned" } : l);
  async function buy(thenWear: boolean): Promise<void> {
    const buying = plan(), sum = planRobux(buying), who = me;
    if (!who || cash === null) return;
    const line = (a: string, b: HTMLElement | string) => h("div", null, h("dt", null, a), h("dd", null, b));
    const list = (some: typeof buying, name: string) => h("ul", { "data-rx": name, style: { listStyle: "none", margin: "12px 0", padding: "0" } }, some.map((l) => h("li", { style: { display: "flex", justifyContent: "space-between", gap: "12px", padding: "4px 0" } }, h("span", null, l.name), h("b", { style: { whiteSpace: "nowrap" } }, R(l.expected)))));
    const shop = buying.filter((l) => !l.resale), limited = buying.filter((l) => l.resale);
    if (!await confirm({ title: `Buy ${many(buying.length, "item")}?`, confirm: `Buy ${buying.length} for ${R(sum)}`, signal: view.signal, body: [
      shop.length ? list(shop, "co-pick") : null, limited.length ? [h("p", null, "Limiteds, from the cheapest reseller:"), list(limited, "co-pick-limited")] : null,
      never() ? h("p", null, `${never()}.`) : null,
      h("dl", { style: { margin: "12px 0" } }, line("Balance after: ", mask(h("b", null, robux(cash - sum)), "robux"))),
      h("p", null, "They are bought one by one. ROXTRA checks each price again first, and stops at the first problem."),
    ] }) || !open) return;
    const why = overCap(buying, page.get("profile.copyOutfitCap"));
    if (why.length && (!await confirm({ title: "That is a big purchase", danger: true, signal: view.signal, confirm: `Yes, buy ${buying.length} for ${R(sum)}`, body: `${why.join(", and ")}.` }) || !open)) return;

    stop = new AbortController();
    running(true); ends.clear();
    let end: Ended;
    try { end = await buyRun(page, buying, { viewer: who, signal: stop.signal, say: (key, state, text) => { ends.set(key, [state, text]); say(key, state, text); } }); }
    finally { stop = null; running(false); }
    const got = new Set([...end.bought, ...end.skipped]);
    all = owned(all, got).map((l) => l.key === end.unknown ? { ...l, locked: true } : l);
    for (const l of all) if (l.status === "owned") had.set(l.key, true); // Roblox may still say no for a moment
    if (end.bought.length || end.unknown) window.dispatchEvent(new Event("navigation-update-user-currency")); // Roblox's top bar reads the balance again
    if (open) cash = await readBalance(ctx, who);
    if (!open) { last?.close(); return tell(`${end.text}${thenWear ? " Nothing was put on." : ""}`, end.bad); }
    if (cash === null) void again(ctx, "profile.copyOutfit", async () => { if ((cash ??= await readBalance(ctx, who)) === null) throw new Error("The balance got no answer"); if (open) count(); });
    if (want && end.failed) { for (const k of had.keys()) if (k.startsWith("prices")) had.delete(k); void ask(want.items); } // it may cost something else by now
    paint(); tell(end.text, end.bad);
    if (thenWear && !end.failed && !end.unknown && !end.stoppedByUser && !end.notSent.length) await tryOn();
  }
  function running(on: boolean): void {
    if (!open) return;
    halt.set({ label: "Stop", disabled: false });
    halt.el.hidden = !on; for (const b of [wear, both, pay]) b.el.hidden = on;
    for (const b of on ? [halt] : [wear, both, pay]) void enter(b.el, { from: "fade" });
  }

  // ── loading ──
  async function load(): Promise<void> {
    me = await whoIs(ctx);
    want = await wanted(ctx, t, me);
    what.textContent = want.title; name.set({ value: want.title.replace(/^What (.+) wears now$/, "$1's look").replace(/^What they wear now$/, "Copied look").slice(0, 60) });
    void want.picture.then((u) => { if (u) { pic.src = u; void enter(pic, { from: "fade" }); } }, () => {});
    look.replaceChildren(want.look.type ?? "", ...(want.look.colors ? colorList(want.look.colors) : []).map((c) => h("i", { role: "img", "aria-label": `${c.label} ${c.hex}`, title: `${c.label} ${c.hex}`, style: { background: c.hex } })));
    const s = want.look.scales, pct = (v: number) => `${Math.round(v * 100)}%`;
    sizes.textContent = s ? `Height ${pct(s.height)} · Width ${pct(s.width)} · Head ${pct(s.head)} · Proportions ${pct(s.proportion)} · Body type ${pct(s.bodyType)}` : "";
    if (!want.items.length) { list.replaceChildren(h("p", null, "This look has no items.")); checking = false; return count(); }
    sums.hidden = false;
    await ask(want.items);
  }
  /** Prices, what you own and your balance. What got no answer is asked for again. */
  function ask(items: Wanted["items"]): Promise<void> {
    return again(ctx, "profile.copyOutfit", async () => {
      const money = Promise.all([cash ?? (me ? readBalance(ctx, me) : null), tier ?? (page.get("buy.plusPrice") ? plusTier(ctx).catch(() => null) : null)]);
      const lost = await loadLines(ctx, items, me, (l, more) => {
        if (doing) throw new Error("Later: the list is fixed while it is being bought");
        if (more && all.length) return; // no way back to "Checking…"
        const held = new Set(all.filter((x) => x.locked).map((x) => x.key));
        all = l.map((x) => held.has(x.key) ? { ...x, locked: true } : x); checking = more; draw();
      }, had);
      const [robux, plus] = await money;
      cash ??= robux; tier ??= plus;
      paint();
      if (me) await locks(me);
      if (me && cash === null) throw new Error("The balance got no answer"); // first: an item with a clear no must not end the asking
      if (lost) throw lost;
    });
  }
  /** Items with a payment that never got a clear answer are not offered again, and those bought a moment ago count as owned. The gate checks this too, right before it pays. */
  async function locks(who: number): Promise<void> {
    const gate = await payments(page), held = new Set<string>(), got = new Set<string>();
    for (const l of all) if (buyPlan([l], new Set(), new Set([l.key])).length) for (const [kind, target] of [["buy", l.key], ["buy_resale", l.item]] as const) {
      if (!target) continue;
      if (await gate.open(who, kind, target)) held.add(l.key); else if (await gate.paid(who, kind, target)) got.add(l.key);
    }
    if (open && held.size + got.size && !doing) { all = owned(all, got).map((l) => held.has(l.key) ? { ...l, locked: true } : l); paint(); }
  }
  const begin = () => void load().catch((e) => {
    if (!open || all.length) return;
    what.textContent = "";
    list.replaceChildren(failed("Couldn't load this outfit.", e, () => { list.replaceChildren(skeleton("text", { count: 8, height: 40 })); begin(); }));
  });
  begin();
  return { get open() { return open; }, busy: () => doing === "buy" };
}
