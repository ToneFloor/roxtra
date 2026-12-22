// The panel behind the funds button: the total, then each community with what is still pending.
import { h, type Ctx } from "../../../core";
import { mask, use } from "../../../ui";
import { openPopover } from "../../../ui/float.shared";
import { communityApi } from "../../communities/public";
import { robux } from "../money/format";
import { balance } from "../transactions/api";
import { sumOf, type Fund } from "./fundsRead";

const CSS = `.fp{display:grid;gap:16px;width:min(288px,calc(100vw - 64px))}.fp h3,.fp p{margin:0}.fp-big{font:700 24px/30px var(--rx-font);color:var(--rx-text-strong)}.fp-list{display:grid;gap:12px;padding-top:16px;border-top:1px solid var(--rx-line)}
.fp-g{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 12px}.fp-g a{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rx-text-strong);text-decoration:none}.fp-g a:hover{text-decoration:underline}.fp-g>.small{grid-column:1/-1;min-height:16px}`;

export async function openFunds(ctx: Ctx, by: HTMLElement, me: number, list: readonly Fund[] | null): Promise<void> {
  use(CSS);
  const { total, unread } = sumOf(list ?? []), all = !!list?.length, own = mask(h("p", { class: "small muted num" }, "Reading your own Robux…"), "robux");
  const lines = (list ?? []).map((g) => ({ g, more: mask(h("div", { class: "small muted num" }, g.robux === null ? "Your role can't see its funds" : g.robux === undefined ? "Could not be read now" : ""), "robux") }));
  const life = new AbortController(), body = h("div", { class: "fp" }, h("div", null, h("h3", null, "Community funds"),
    all && unread < list!.length ? [mask(h("p", { class: "fp-big num" }, `${unread ? "At least " : ""}${robux(total)}`), "robux"), own] : h("p", { class: "muted" }, all ? "None of them could be read." : list ? "You own no community. Add community IDs in ROXTRA's settings." : "Roblox did not answer. Reload the page to try again.")),
  all && h("div", { class: "fp-list" }, lines.map(({ g, more }) => h("div", { class: "fp-g" }, mask(h("a", { href: `/communities/${g.id}` }, g.name), "groups"), mask(h("b", { class: "num" }, typeof g.robux === "number" ? robux(g.robux) : "Unknown"), "robux"), more))));
  const pop = openPopover(by, { label: "Community funds", body });
  ctx.signal.addEventListener("abort", pop.close, { once: true });
  void pop.closed.then(() => { life.abort(); ctx.signal.removeEventListener("abort", pop.close); });
  if (!all) return;
  void balance(life, me).then((n) => { own.textContent = `${unread ? "At least " : ""}${robux(total + n)} with your own ${robux(n)}`; }, () => { own.textContent = "Your own Robux could not be read"; });
  const api = await communityApi();
  for (const { g, more } of lines) if (typeof g.robux === "number") { // one after another, and none once the panel is closed
    const r = await api.groupRevenue(life, g.id, "Day").catch(() => undefined);
    if (life.signal.aborted) return;
    more.textContent = r?.pending == null ? "Pending: unknown" : `${robux(r.pending)} pending`;
  }
}
