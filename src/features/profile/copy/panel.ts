// The Copy outfit window: what every item of a look costs, what you own of it, and wearing or buying it. Thinking: lines.ts, asking: load.ts, paying: run.ts.
import { h, type Ctx } from "../../../core";
import { again, back, passes } from "../../../core/again";
import { many, robux } from "../../../core/format";
import { thumb } from "../../../core/lookups";
import { ApiError, freshViewer, read, whoIs } from "../../../core/net";
import { button, enter, icon, mask, type ButtonState, type Handle } from "../../../ui";
import { failed, rollingNumber, skeleton } from "../../../ui/flow.shared";
import { checkbox, textField } from "../../../ui/forms.shared";
import { iCheck } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { colorList, offerLook } from "../../avatar/public";
import { payments, type BuyLine, type LineState, type PageKind } from "../../catalog-buying/public";
import { plusQuote, plusTier, type Tier } from "../../trades-money/public";
import { parseWorn, wornRuns } from "../looks";
import type { CopyTarget } from "../public";
import { wornUrl } from "../urls";
import { BUNDLE_TYPES, buyPlan, GROUPS, overCap, ownedLook, planRobux, totals, type Group, type Line, type PlusFn, type Status } from "./lines";
import { balance, lines as readLines, wanted, wearing, type Wanted } from "./load";
import { buyRun, type Ended } from "./run";
import { CSS } from "./style";

const NAME = "profile.copyOutfit", GREY_ROWS = 8, NAMED = 3, SUGGESTED = 60, END_MS = 12_000;
const NONE: ReadonlySet<string> = new Set(), EMOTE = 61;
/** States after which nothing more happens to a line. */
const OVER: ReadonlySet<string> = new Set(["bought", "skipped", "failed", "notsent", "unknown"]);

const PLAIN: Readonly<Record<Exclude<Status, "onsale" | "limited">, string>> = { owned: "Owned", free: "Free", offsale: "Off sale", unavailable: "Not available", inbundle: "In a bundle below", unknown: "Price unknown" };
const money = (n: number): string => n ? robux(n) : "Free";
const names = (all: readonly { name: string }[]): string => all.map((x) => x.name).join(", ");
/** An error's own words when they are a sentence for people, not a line for programmers. */
const words = (e: unknown): string => e instanceof Error && e.message.length < 200 && /^[A-Z][^{}<>]* [^{}<>]*[.!?]$/.test(e.message) ? e.message : "Roblox gave no answer. Try again.";
/** How this line could be bought, if at all. */
const offer = (l: Line): BuyLine | undefined => buyPlan([l], NONE, new Set([l.key]))[0];
/** The way this line would be bought now. Another way has another payment record, which has to be read first. */
const way = (l: Line): string => [l.key, l.status === "limited", l.item].join(" ");
/** Wearing never touches emotes. */
const wearable = (l: Line): boolean => l.kind === "Asset" && l.typeId !== EMOTE;
/** Exactly these children in this order. What stays is not moved, so it keeps the focus. */
function fill(box: Element, kids: readonly Element[]): void {
  for (const old of [...box.children]) if (!kids.includes(old)) old.remove();
  kids.forEach((k, i) => { if (box.children[i] !== k) box.insertBefore(k, box.children[i] ?? null); });
}

type Row = { el: HTMLElement; link: HTMLElement; name: HTMLElement; tick: HTMLElement; small: HTMLElement; st: HTMLElement; kind: "" | "shop" | "limited" };
let shown = false, paying = false; // one window and one purchase a page

export function openCopy(ctx: Ctx, target: CopyTarget): void {
  if (paying) { toast({ text: "Your last purchase is still ending. Wait a moment, then open this again." }); return; }
  if (shown || ctx.signal.aborted) return;

  const life = new AbortController(), view: Ctx = { ...ctx, signal: life.signal }, closed = () => life.signal.aborted;
  let me: number | null | undefined, want: Wanted | null = null, starting = false;
  let raw: Line[] = [], lines: Line[] = [], drawn = false, ready = false, stale = false; // ready: ownership was asked. stale: prices are being read again
  let cash: number | null | undefined, tier: Tier | null = null, noRecord = false;
  let had = new Map<string, unknown>(), asking: AbortController | null = null, late = false; // late: an answer came while the list was fixed
  const skip = new Set<string>(), resale = new Set<string>(), mine = new Set<string>(), locked = new Set<string>(), cleared = new Set<string>(); // cleared: ways, not keys
  const from = new Map<string, string>(); // part: the bundle that brings it, one that is locked or that Roblox says is yours
  const ends = new Map<string, { state: LineState; text: string }>();
  let busy: Handle<ButtonState> | null = null; // the pressed button, from the press to the end
  let stop: AbortController | null = null, stopping: ReturnType<typeof toast> | null = null, untold: Ended | null = null;

  // ── the parts of the window ──
  const pic = h("img", { class: "cp-pic", alt: "" }), what = h("p", { class: "cp-what" }), looks = h("div", { class: "cp-look" }), sizes = h("p", { class: "cp-hint", "data-rx": "co-sizes" });
  const hint = (mark?: string) => h("p", { class: "cp-hint", ...(mark ? { "data-rx": mark } : {}) });
  const cant = hint("co-cant"), leaves = hint(), unsure = hint(), login = hint(), record = hint();
  const total = (key: string, label: string) => { const dd = h("dd", { "data-sum": key }), el = h("div", { hidden: true }, h("dt", null, label), dd); return { el, dd, say(text: string | null) { el.hidden = text === null; if (text !== null && dd.textContent !== text) dd.textContent = text; } }; };
  const own = total("own", "You own"), sumRow = total("buy", "Chosen to buy"), limited = total("resale", "Limiteds, resale only"), plus = total("plus", "With Plus"), purse = total("cash", "Your balance"), after = total("after", "Balance after");
  mask(purse.dd, "robux"); mask(after.dd, "robux");
  const sums = h("dl", { class: "cp-sum", "data-rx": "co-totals", hidden: true }, [own, sumRow, limited, plus, purse, after].map((t) => t.el));
  let roll: ReturnType<typeof rollingNumber> | null = null;

  let saving = false;
  const field = textField({ label: "Outfit name", maxLength: 100, onInput: () => field.set({ error: null }) });
  field.input.dataset["rx"] = "co-save-name"; field.el.hidden = true;
  const save = checkbox({ label: "Save as an outfit", onChange: (on) => { saving = on; field.el.hidden = !on; if (on) void enter(field.el, { from: "up" }); } });
  save.el.dataset["rx"] = "co-save";
  const saveBox = h("div", { class: "cp-save", hidden: true }, save.el, field.el);

  const list = h("div", { class: "cp-list" }), said = h("p", { class: "cp-said", role: "status" });
  const act = (mark: string, b: Handle<ButtonState>) => { b.el.dataset["rx"] = mark; return b; };
  const stopB = act("co-stop", button({ label: "Stop", onPress: () => { stop?.abort(); stopB.set({ label: "Finishing this item", disabled: true }); } }));
  const wearB = act("co-wear", button({ label: "Wear what I own", disabled: true, onPress: () => void once(wearB, wear) }));
  const bothB = act("co-buywear", button({ label: "Buy, then wear", disabled: true, onPress: () => void once(bothB, () => buy(true)) }));
  const buyB = act("co-buy", button({ label: "Buy missing", kind: "primary", disabled: true, onPress: () => void once(buyB, () => buy(false)) }));
  stopB.el.hidden = true;

  const tell = (text: string, bad = false): void => { said.textContent = text; said.classList.toggle("cp-bad", bad); };

  // ── drawing ──
  const plusOf: PlusFn = (price) => {
    if (!tier) return null;
    const quote = plusQuote({ price, tier });
    return quote && { plus: quote.plus, assumed: tier.assumed };
  };
  const plan = () => buyPlan(lines, skip, resale);
  // Only the lines of this moment say what a bundle brings: built again, they may not need it any more. So its parts are noted one by one.
  const partsOf = (bundle: string): string[] => raw.filter((l) => l.via === bundle || from.get(l.key) === bundle).map((l) => l.key);
  const got = (key: string): void => { for (const k of [key, ...partsOf(key)]) { mine.add(k); had.set(k, true); } };
  const keep = (bundle: string): void => { for (const k of partsOf(bundle)) from.set(k, bundle); };
  const lock = (key: string): void => { locked.add(key); keep(key); };
  /** New lines in. A bundle that is yours or locked stays in the list, also when no part needs it any more. Only a bundle that was just paid makes its parts yours:
   *  Roblox can say yes to a bundle and no to a part of it, and refuses a look with a part you lack. */
  function take(fresh: readonly Line[]): void {
    const now = new Set(fresh.map((l) => l.key));
    raw = [...fresh, ...raw.filter((l) => l.kind === "Bundle" && !now.has(l.key) && (l.owned || mine.has(l.key) || locked.has(l.key)))];
    for (const l of fresh) if (l.kind === "Bundle") { if (mine.has(l.key)) got(l.key); if (l.owned || locked.has(l.key)) keep(l.key); }
  }
  /** What Roblox said, and over it what we know better: its own answers are behind for minutes after a purchase. */
  function dress(l: Line): Line {
    if (locked.has(l.key)) return { ...l, locked: true };
    if (l.owned) return l;
    if (mine.has(l.key)) return { ...l, status: "owned", owned: true };
    const via = from.get(l.key);
    if (via) { const part: Line = { ...l, status: "inbundle", price: null, via }; delete part.item; return part; }
    // another bundle would bring such a part a second time
    return l.owned === false && raw.some((part) => part.via === l.key && from.has(part.key)) ? { ...l, owned: null } : l;
  }

  function costs({ status, price }: Line): string {
    if (status === "limited") return price === null ? "Limited, nobody sells one" : `Limited, ${robux(price)} resale`;
    if (status !== "onsale") return PLAIN[status];
    const cheaper = price === null ? null : plusOf(price);
    return robux(price) + (cheaper ? `, ${cheaper.assumed ? "about " : ""}${robux(cheaper.plus)} with Plus` : "");
  }
  function state(l: Line): [state: string, text: string] {
    const end = l.locked ? { state: "unknown", text: "Check your inventory" } : ends.get(l.key);
    if (end) return [end.state, end.text];
    return [l.status, costs(l) + (me && ready && l.owned === null ? ", can't tell if you own it" : "")];
  }

  const rowOf = new Map<string, Row>(), groupOf = new Map<Group, { head: HTMLElement; count: HTMLElement; ul: HTMLElement }>();
  function makeRow({ key, kind, id }: Line): Row {
    const [page, pics] = kind === "Bundle" ? ["bundles", "bundles/thumbnails"] as const : ["catalog", "assets"] as const;
    const face = h("img", { loading: "lazy", alt: "" }), link = h("a", { target: "_blank", rel: "noopener", href: `https://www.roblox.com/${page}/${id}` });
    const r: Row = { kind: "", el: h("li", { "data-key": key, class: "rx-co-row" }), link, name: h("span"), small: h("small"), tick: h("span", { class: "cp-tick" }), st: h("span", { class: "rx-co-st" }) };
    link.append(r.name, r.small); r.el.append(r.tick, face, link, r.st);
    void thumb(view, pics, id).then((src) => { if (src) face.src = src; }, () => {}); // decoration; its room is kept
    return r;
  }
  function drawBox(l: Line, r: Row): void {
    const o = me && ready ? offer(l) : undefined, kind = !o ? "" : o.resale ? "limited" : "shop", key = l.key;
    if (kind === r.kind) return;
    // another kind of offer than the one that was ticked: a Limited starts unticked, and what was not ticked stays so
    if (r.kind === "limited" && !resale.has(key)) skip.add(key);
    resale.delete(key); r.kind = kind;
    r.tick.replaceChildren(...(kind ? [checkbox({ label: kind === "limited" ? `Buy ${l.name} from a reseller` : `Buy ${l.name}`, hideLabel: true, checked: kind === "shop" && !skip.has(key), onChange: (on) => {
      if (busy) return Promise.reject(new Error("The list is fixed")); // the box jumps back
      if (on) skip.delete(key); else skip.add(key);
      if (on && kind === "limited") resale.add(key); else resale.delete(key);
      paint();
    } }).el] : []));
  }
  function drawRow(l: Line): HTMLElement {
    let r = rowOf.get(l.key);
    const isNew = !r;
    if (!r) rowOf.set(l.key, r = makeRow(l));
    drawBox(l, r);
    const brings = l.covers ? `Brings ${many(l.covers, "part")} of this look` : "", [s, text] = state(l), st = r.st;
    if (r.name.textContent !== l.name) r.name.textContent = r.link.title = l.name; // the catalog's name can come later; a long one is cut, so it is the title too
    if (r.small.textContent !== brings) r.small.textContent = brings;
    if (st.dataset["s"] !== s || st.textContent !== text) {
      st.dataset["s"] = s; st.replaceChildren(...(s === "owned" || s === "bought" ? [icon(iCheck, 16)] : []), text);
      if (!isNew) void enter(st, { from: "fade" });
    }
    return r.el;
  }
  function drawList(): void {
    const kids: HTMLElement[] = [];
    for (const g of GROUPS) {
      const of = lines.filter((l) => l.group === g);
      if (!of.length) continue;
      let box = groupOf.get(g);
      if (!box) { const count = h("small"); groupOf.set(g, box = { count, head: h("h3", null, g, count), ul: h("ul", { "data-rx": "co-items", "aria-label": g }) }); }
      box.count.textContent = String(of.length);
      fill(box.ul, of.map(drawRow));
      kids.push(box.head, box.ul);
    }
    fill(list, kids);
  }

  /** For sale, but its earlier payments were not read yet. */
  const unread = (l: Line): boolean => !!offer(l) && !cleared.has(way(l));
  /** Its record is still to be read. For a bundle always, whatever Roblox says of it: just paid, its parts are yours too. */
  const unchecked = (l: Line): boolean => unread(l) || l.kind === "Bundle" && !mine.has(l.key) && !cleared.has(way(l));
  /** Roblox says no to parts of a bundle that may be paid for: worn now, the look would lack them. */
  const partsOpen = (): boolean => lines.some((b) => b.kind === "Bundle" && unchecked(b) && lines.some((l) => l.via === b.key && l.owned === false && wearable(l)));
  const chosenOk = (p: readonly BuyLine[]): boolean => !!me && ready && !stale && !!p.length && typeof cash === "number" && cash >= planRobux(p) && !lines.some(unread);
  /** `soon`: keys that will be yours by then. */
  const canWear = (soon = NONE): boolean => {
    const all = lines.filter(wearable), will = (l: Line) => l.owned === true || soon.has(l.key) || (!!l.via && soon.has(l.via));
    return !!me && ready && !partsOpen() && all.some(will) && all.every((l) => l.owned !== null || will(l));
  };

  function paint(): void {
    if (closed() || !drawn) return;
    lines = raw.map(dress);
    drawList(); // first: a box that is made anew can change what is chosen
    const known = !!me && ready, all = totals(lines, null), p = plan(), sum = planRobux(p), keys = new Set(p.map((l) => l.key));
    const vague = lines.filter((l) => l.owned === null), left = lines.filter((l) => wearable(l) && l.owned === false);
    const shop = totals(lines.filter((l) => keys.has(l.key)), null, plusOf), ownPlus = shop.plusRobux; // Plus takes nothing off resales
    sums.hidden = false;
    own.say(!me ? "Log in to see" : !ready ? "Checking…" : `${all.owned}${vague.some((l) => l.kind === "Asset") ? "+" : ""} of ${all.items}`);
    sumRow.el.hidden = !known;
    if (known) { if (roll) roll.set({ value: sum }); else sumRow.dd.append((roll = rollingNumber(sum, robux)).el); }
    limited.say(known && all.limiteds.length ? String(all.limiteds.length) : null);
    plus.say(known && ownPlus !== null ? `${shop.plusAssumed ? "About " : ""}${robux(ownPlus + sum - shop.missingRobux)}` : null);
    purse.say(!known ? null : cash === undefined ? "Reading…" : cash === null ? "Couldn't be read, asking again" : robux(cash));
    const rest = known && p.length && typeof cash === "number" ? cash - sum : null;
    after.say(rest === null ? null : rest < 0 ? `${robux(-rest)} missing` : robux(rest)); after.dd.classList.toggle("cp-bad", rest !== null && rest < 0);

    // before bundles were looked up, and signed out they never are, a part that comes with one would be named here
    const gone = all.cantBuy.filter((l) => l.status !== "unknown");
    cant.textContent = known && gone.length ? `${many(gone.length, "item")} can't be bought: ${names(gone)}.` : "";
    leaves.textContent = left.length && canWear() ? `Not yours, so not put on: ${names(left)}.${left.some((l) => BUNDLE_TYPES.has(l.typeId)) ? " For a missing body part, head or animation, you keep the one you wear today." : ""}` : "";
    unsure.textContent = known && vague.length ? `Roblox didn't say if you own ${names(vague.slice(0, NAMED))}${vague.length > NAMED ? " and more" : ""}. Until it does, ${vague.some(wearable) ? "you can't buy what is unclear or wear this look" : "you can't buy what is unclear"}.` : "";
    login.textContent = me ? "" : "You are logged out. After logging in to Roblox, this window shows what is yours and lets you wear or buy it.";
    const off = known && noRecord ? [lines.some(unread) ? "Buying" : "", partsOpen() ? "Wearing" : ""].filter(Boolean) : [];
    record.textContent = off.length ? `${off.length > 1 ? "Buying and wearing are" : `${off[0]} is`} off: your earlier payments couldn't be checked. ROXTRA asks again by itself.` : "";
    saveBox.hidden = !known;

    const buying = !!stop, pay = chosenOk(p);
    for (const [b, can] of [[wearB, canWear()], [bothB, pay && canWear(keys)], [buyB, pay]] as const) { b.el.hidden = buying; b.set({ busy: busy === b, disabled: busy ? busy !== b : !can }); }
    buyB.set({ label: known && p.length ? `Buy missing: ${many(p.length, "item")}, ${money(sum)}` : "Buy missing" });
    stopB.el.hidden = !buying;
  }

  // ── loading ──
  async function start(): Promise<void> {
    if (starting || want || closed()) return;
    starting = true;
    list.replaceChildren(h("p", { class: "cp-hint", role: "status" }, "Loading this look…"), skeleton("box", { height: 44, count: GREY_ROWS }));
    try {
      if (me === undefined) me = await whoIs(view);
      const got = await wanted(view, target, me);
      if (closed()) return;
      want = got;
    } catch (e) {
      if (closed()) return;
      list.replaceChildren(failed(words(e), e, () => void start()));
      if (passes(e)) back(() => void start(), life.signal);
      return;
    } finally { starting = false; }
    intro(want);
    if (!want.items.length) { list.replaceChildren(h("p", null, "There is nothing to copy: the look is empty.")); return; }
    if (ctx.get("buy.plusPrice")) void plusTier(view).then((t) => { tier = t; if (!busy) paint(); }, () => {}); // no tier: no row about Plus
    ask();
  }
  function intro({ title, look, picture }: Wanted): void {
    what.textContent = title;
    picture.then((src) => { if (src && !closed()) pic.src = src; }, () => {});
    if (look.type) looks.append(h("span", null, look.type));
    for (const { label, hex } of look.colors ? colorList(look.colors) : []) {
      const dot = h("i", { role: "img", title: `${label} ${hex}`, "aria-label": `${label} ${hex}` });
      dot.style.background = hex; looks.append(dot);
    }
    const s = look.scales, part = (label: string, v: number | undefined) => typeof v === "number" ? [`${label} ${Math.round(v * 100)}%`] : [];
    sizes.textContent = s ? [part("Height", s.height), part("Width", s.width), part("Head", s.head), part("Proportions", s.proportion), part("Body type", s.bodyType)].flat().join(" · ") : "";
    const who = /^What (.+) wears now$/.exec(title)?.[1];
    field.set({ value: [...(target.outfit ? title : who ? `Look of ${who}` : "Copied look")].slice(0, SUGGESTED).join("") });
  }

  /** Asks for whatever is missing. One at a time: a newer one ends the older, so an old answer never comes after a new one. */
  function ask(reprice = false): void {
    if (!want || closed()) return;
    const { items } = want;
    if (reprice) stale = true;
    had = new Map([...had].filter(([k]) => !(reprice && k.startsWith("prices")))); // a new store: an answer to the older asking lands in the old one
    late = false; asking?.abort(); asking = new AbortController();
    const store = had, v: Ctx = { ...ctx, signal: AbortSignal.any([life.signal, asking.signal]) }, dead = () => v.signal.aborted;
    const fixed = () => { if (busy) late = true; return !!busy; };
    void again(v, NAME, async () => {
      const uid = me, till = uid && typeof cash !== "number" ? balance(v, uid).then((n) => { if (dead() || fixed()) return; cash = n; untold = null; paint(); }) : null;
      const lost = await readLines(v, items, uid ?? null, (l, checking) => {
        if (dead() || (checking && ready) || fixed()) return;
        take(l);
        drawn = true;
        if (!checking) { ready = true; stale = false; }
        paint();
      }, store);
      if (uid && !dead() && !late) await look(v, uid, dead, fixed);
      await till;
      if (dead() || late) return; // late: asked again once the list is free
      // first, because a clear no about another answer would end the asking
      if (uid && (typeof cash !== "number" || noRecord)) throw new ApiError(0, "No answer about the balance or earlier payments");
      if (lost) throw lost;
    });
  }
  /** Earlier payments for what could be bought. Nothing is for sale here before this was read. */
  async function look(v: Ctx, uid: number, dead: () => boolean, fixed: () => boolean): Promise<void> {
    const open = lines.filter(unchecked);
    try {
      const gate = open.length ? await payments(v) : null;
      const found = gate ? await Promise.all(open.map(async (l) => {
        const as: [PageKind, string][] = [["buy", l.key]];
        if (l.item) as.push(["buy_resale", l.item]);
        const all = await Promise.all(as.map(async ([kind, of]) => ({ open: await gate.open(uid, kind, of), paid: await gate.paid(uid, kind, of) })));
        return { key: l.key, way: way(l), open: !l.owned && all.some((x) => x.open), paid: all.some((x) => x.paid) };
      })) : [];
      if (dead() || fixed()) return;
      for (const f of found) { cleared.add(f.way); if (f.open) lock(f.key); else if (f.paid) got(f.key); }
      noRecord = false;
    } catch { if (dead() || fixed()) return; noRecord = true; }
    paint();
  }

  // ── what the buttons do ──
  /** One press at a time. The list is fixed until it is over. */
  async function once(b: Handle<ButtonState>, job: () => Promise<void>): Promise<void> {
    if (busy || closed()) return;
    busy = b; paint();
    try { await job(); } catch (e) { if (!closed()) tell(words(e), true); }
    busy = null; paint();
    if (late) ask();
  }

  async function buy(thenWear: boolean): Promise<void> {
    const p = plan(), uid = me;
    if (!uid || !chosenOk(p)) return;
    tell("");
    if (!await agreed(p) || closed()) return;
    const end = await pay(p, uid);
    if (closed()) {
      stopping?.close(); stopping = null;
      toast({ text: `${end.text}${thenWear ? " Your avatar stays as it was." : ""}`, kind: end.bad ? "bad" : "info", ms: END_MS });
      return;
    }
    untold = end; tell(end.text, end.bad);
    ask(!!end.failed);
    const short = end.bad || end.stoppedByUser || [end.failed, end.unknown, ...end.notSent].some(Boolean);
    if (thenWear && !short) await wear();
  }
  /** Shows exactly `p`. A second question when it is a big one. */
  async function agreed(p: readonly BuyLine[]): Promise<boolean> {
    const sum = planRobux(p), yes = `${sum ? "Buy" : "Get"} ${many(p.length, "item")} for ${sum ? robux(sum) : "free"}`, resold = p.filter((l) => l.resale), shop = p.filter((l) => !l.resale);
    const ul = (mark: string, of: readonly BuyLine[]) => h("ul", { "data-rx": mark }, of.map((l) => h("li", null, `${l.name} `, h("b", null, money(l.expected)))));
    const gone = totals(lines, null).cantBuy.filter((l) => l.status !== "unknown");
    const first = await confirm({ title: "Buy what is missing?", confirm: yes, signal: life.signal, body: h("div", null,
      shop.length ? ul("co-pick", shop) : null,
      resold.length ? [h("p", null, "Limited items. Each comes from its cheapest reseller:"), ul("co-pick-limited", resold)] : null,
      gone.length ? h("p", null, `Can't be bought: ${names(gone)}.`) : null,
      h("p", null, "Balance after: ", mask(h("b", null, robux((cash ?? 0) - sum)), "robux")),
      h("p", null, "Items are bought one by one. Each is checked again first, and buying stops at the first problem.")) });
    if (!first || closed()) return false;
    const why = overCap(p, ctx.get("profile.copyOutfitCap"));
    return !why.length || confirm({ title: "Buy this much at once?", danger: true, confirm: yes, signal: life.signal, body: h("div", { "data-rx": "co-big" }, why.map((w) => h("p", null, w))) });
  }
  /** Never rejects: every end is told, also an error in the middle. */
  async function pay(p: readonly BuyLine[], uid: number): Promise<Ended> {
    const halt = stop = new AbortController();
    paying = true; ends.clear(); stopB.set({ label: "Stop", disabled: false }); paint();
    let end: Ended;
    try {
      end = await buyRun(ctx, p, { viewer: uid, signal: halt.signal, say(key, state, text) { ends.set(key, { state, text }); paint(); } });
    } catch (e) {
      const at = (s: string) => p.filter((l) => ends.get(l.key)?.state === s).map((l) => l.key), bought = at("bought");
      const unclear = p.find((l) => { const s = ends.get(l.key)?.state; return s === "unknown" || (s && !OVER.has(s)); })?.key ?? null;
      end = { bought, skipped: at("skipped"), failed: at("failed")[0] ?? null, unknown: unclear, notSent: p.filter((l) => !ends.has(l.key)).map((l) => l.key), reason: null, stoppedByUser: halt.signal.aborted, bad: true,
        text: unclear ? `Bought ${bought.length} of ${p.length}. Then something went wrong, and it isn't clear if one more was bought. Look at your inventory.` : bought.length ? `Bought ${bought.length} of ${p.length}. Then something went wrong.` : `Nothing was bought. ${words(e)}` };
    }
    paying = false; stop = null;
    for (const k of [...end.bought, ...end.skipped]) got(k);
    if (end.unknown) lock(end.unknown);
    cash = undefined;
    if (end.bought.length || end.unknown) window.dispatchEvent(new CustomEvent("navigation-update-user-currency")); // Roblox's top bar reads the balance again
    paint();
    return end;
  }

  async function wear(): Promise<void> {
    const uid = me;
    if (!want || !uid || !canWear()) return;
    if (busy === wearB) tell(""); // after buying, what was bought stays until there is more to say
    const name = saving ? field.input.value.trim() : null;
    if (name === "") { field.set({ error: "Type a name to save it under." }); field.input.focus(); return; }
    const who = await freshViewer(view).catch(() => undefined);
    if (closed()) return;
    if (who === undefined) { tell("Couldn't check who is logged in. Nothing was changed.", true); return; }
    if (who !== uid) { tell(who === null ? "You are logged out of Roblox. Nothing was changed." : "Another account is logged in now. Nothing was changed. Reload the page.", true); return; }
    const now = await wearing(view);
    if (closed()) return;
    const { look: next, left, kept } = ownedLook(want.look, new Set(lines.filter((l) => l.kind === "Asset" && l.owned === true).map((l) => l.id)), now);
    const note = [left.length ? `Left out, because you don't own it: ${names(left)}.` : "", kept.length ? `Stays from your avatar: ${names(kept)}.` : ""].filter(Boolean).join(" ");
    const saved: { ok: boolean; text: string }[] = [];
    const r = await offerLook(view, next, { title: "Put on the items you have?", ...(note ? { note } : {}), ...(name === null ? {} : { saveAs: name, onSaved: (ok: boolean, text: string) => { saved.push({ ok, text }); } }) });
    const also = saved[0], text = [r.text, also?.text].filter(Boolean).join(" "), bad = r.state === "refused" || r.state === "unknown" || also?.ok === false;
    if (r.state === "cancelled" && !text) return;
    if (!closed()) tell(text, bad); else if (text) toast({ text, kind: bad ? "bad" : "info", ms: END_MS }); // agreed to, then closed
    void refreshWorn(uid);
  }

  /** Currently Wearing reads the same address: the new answer replaces the kept one, then it draws. */
  async function refreshWorn(uid: number): Promise<void> {
    try { await read(ctx, wornUrl(uid), { maxAge: 0, parse: parseWorn }); } catch { return; }
    wornRuns.forEach((run) => run());
  }

  const d = openDialog({ title: "Copy outfit", size: "l", closed: true, css: CSS, signal: ctx.signal, actions: [said, stopB.el, wearB.el, bothB.el, buyB.el],
    body: h("div", { class: "cp" }, h("div", { class: "cp-side" }, pic, what, looks, sizes, sums, cant, leaves, unsure, login, record, saveBox), list),
    onClose() {
      shown = false; life.abort(); stop?.abort();
      if (stop) stopping = toast({ text: "Copy outfit is stopping. An item that is on its way still ends.", ms: 0 });
      else if (untold) toast({ text: untold.text, kind: untold.bad ? "bad" : "info", ms: END_MS }); // it had only just been said
    } });
  shown = true;
  d.el.dataset["rx"] = "copy-window";
  void start();
}
