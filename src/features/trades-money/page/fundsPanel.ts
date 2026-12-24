// The panel behind the funds button: the total, then each community with what is still pending.
import { h, type Ctx } from "../../../core";
import { robux } from "../../../core/format";
import { mask, use } from "../../../ui";
import { openPopover } from "../../../ui/float.shared";
import { failed, skeleton } from "../../../ui/flow.shared";
import { communityApi } from "../../communities/public";
import { balance } from "../transactions/api";
import { sumOf, type Fund } from "./fundsRead";

const CSS = `.fp{display:grid;gap:16px;width:min(300px,calc(100vw - 60px))}.fp h3,.fp p{margin:0}.fp-big{font:700 20px/26px var(--rx-font);color:var(--rx-text-strong)}.fp-list{display:grid;gap:12px;padding-top:16px;border-top:1px solid var(--rx-line)}
.fp-g{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 12px}.fp-g a{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rx-text-strong);text-decoration:none}.fp-g a:hover{text-decoration:underline}.fp-g>.small{grid-column:1/-1;min-height:16px}`;

/** `first`: the read that may still be running. `why`: the last read's error. `again`: reads them once more. */
export function openFunds(ctx: Ctx, by: HTMLElement, me: number, first: Promise<readonly Fund[] | null>, why: () => unknown, again: () => Promise<readonly Fund[] | null>): void {
  use(CSS);
  const life = new AbortController(), body = h("div", { class: "fp" }), title = () => h("h3", null, "Community funds");
  const show = (read: typeof first) => { body.replaceChildren(title(), skeleton("text", { count: 3 })); void read.catch(() => null).then((l) => { if (!life.signal.aborted) void fill(body, life, me, l, why, retry); }); }, retry = () => show(again());
  show(first);
  const pop = openPopover(by, { label: "Community funds", body });
  ctx.signal.addEventListener("abort", pop.close, { once: true });
  void pop.closed.then(() => { life.abort(); ctx.signal.removeEventListener("abort", pop.close); });
}
async function fill(body: HTMLElement, life: AbortController, me: number, list: readonly Fund[] | null, why: () => unknown, retry: () => void): Promise<void> {
  const { total, unread } = sumOf(list ?? []), all = !!list?.length, own = mask(h("p", { class: "small muted num" }, "Reading your own Robux…"), "robux");
  const lines = (list ?? []).map((g) => ({ g, more: mask(h("div", { class: "small muted num" }, g.robux === null ? "Your role can't see its funds" : g.robux === undefined ? "Couldn't be read now" : ""), "amounts") }));
  const broken = !list || (all && unread === list.length && list.some((g) => g.robux === undefined));
  body.replaceChildren(h("div", null, h("h3", null, "Community funds"),
    all && unread < list!.length ? [mask(h("p", { class: "fp-big num" }, `${unread ? "At least " : ""}${robux(total)}`), "robux"), own] : broken ? failed("Couldn't read your communities' funds.", why(), retry) : h("p", { class: "muted" }, all ? "None of them could be read." : "You own no community. Add community IDs in ROXTRA's settings.")),
  ...(all ? [h("div", { class: "fp-list" }, lines.map(({ g, more }) => h("div", { class: "fp-g" }, mask(h("a", { href: `/communities/${g.id}` }, g.name), "groups"), mask(h("b", { class: "num" }, typeof g.robux === "number" ? robux(g.robux) : "Unknown"), "robux"), more)))] : []));
  if (!all) return;
  void balance(life, me).then((n) => { own.textContent = `${unread ? "At least " : ""}${robux(total + n)} with your own ${robux(n)}`; }, () => { own.textContent = "Your own Robux couldn't be read"; });
  const api = await communityApi().catch(() => null);
  if (!api) { for (const { g, more } of lines) if (typeof g.robux === "number") more.textContent = "Pending: unknown"; return; }
  for (const { g, more } of lines) if (typeof g.robux === "number") { // one after another, and none once the panel is closed
    const r = await api.groupRevenue(life, g.id, "Day").catch(() => undefined);
    if (life.signal.aborted) return;
    more.textContent = r?.pending == null ? "Pending: unknown" : `${robux(r.pending)} pending`;
  }
}
