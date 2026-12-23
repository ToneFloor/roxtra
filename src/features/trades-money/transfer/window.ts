// The "Send Robux" window. The receiver is the id in the page's address, the name is Roblox's own for that id.
// Adapted from RoValra (GPL-3.0) src/content/features/{profile/currencytransfer,plus/sendRobux}.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Ctx } from "../../../core";
import { person, thumb } from "../../../core/lookups";
import { button, mask } from "../../../ui";
import { avatar } from "../../../ui/flow.shared";
import { textField } from "../../../ui/forms.shared";
import { toast } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { payments } from "../../catalog-buying/public";
import { robux } from "../money/format";
import { dateTime } from "../../../core/format";
import { freshViewer } from "../net";
import { balance } from "../transactions/api";
import { begin, limits, sentSince, TRANSFER } from "./api";
import { settle, transfer, unsent, type IO, type Receiver, type Result } from "./flow";

const CSS = `.send{display:grid;gap:16px}.who{display:flex;align-items:center;gap:12px}.who b{display:block}.says:empty{display:none}.says{margin:0}`;
/** `life` ends with the window. A question asked after that, or still open then, is a no. */
const io = (ctx: Ctx, life: AbortSignal, sure: () => void): IO => ({
  viewer: () => freshViewer(ctx), balance: (uid) => balance(ctx, uid, 0), limits: () => limits(ctx, true), sent: (uid, since) => sentSince(ctx, uid, since, true),
  begin: (to, as) => begin(ctx, to, as), gate: () => payments(ctx), url: (id) => `${TRANSFER}/process-transfer/${id}`,
  confirm: async (n, to) => !life.aborted && await confirm({ signal: life, title: `Send ${robux(n)}?`, confirm: `Send ${robux(n)}`, danger: true, body: h("div", { style: { display: "grid", gap: "8px", overflowWrap: "anywhere" } },
    h("div", null, "To ", h("b", null, to.displayName), ` (@${to.name}), user ${to.id}.`), h("div", null, "Robux you send can't be taken back.")) }) && (sure(), true),
  confirmLost: async (p) => !life.aborted && await confirm({ signal: life, title: "It was not sent?", confirm: "It was not sent", danger: true, body: h("div", { style: { display: "grid", gap: "8px", overflowWrap: "anywhere" } },
    h("div", null, h("b", null, p.price === null ? "Robux" : robux(p.price)), ` to ${p.name ?? "somebody"}, ${dateTime(p.at)}.`), h("div", null, "Look at your Robux transactions first. If it did go out, sending again pays twice.")) }),
});

/** What happened, with the amount and receiver of an earlier transfer masked. */
const words = ({ text, about = "" }: Result) => {
  const [before, after] = about ? text.split(about) : [text], name = about.indexOf(" to ") + 4;
  return h("span", null, before, about && mask(h("span", null, about.slice(0, name), mask(h("span", null, about.slice(name)), "friends")), "amounts"), after);
};

let open = false;
export async function openTransfer(ctx: Ctx, uid: number, from: HTMLElement): Promise<void> {
  if (open) return;
  open = true;
  try {
    from.ariaBusy = "true";
    const [me, to] = await Promise.all([freshViewer(ctx), person(ctx, uid)]).finally(() => { from.ariaBusy = null; });
    if (!me || !to || ctx.signal.aborted) throw new Error("Not read");
    await show(ctx, me, to, from);
  } catch { if (!ctx.signal.aborted) toast({ text: "Couldn't read who this is. Nothing was sent.", kind: "bad" }); } finally { open = false; }
}

async function show(ctx: Ctx, me: number, to: Receiver, from: HTMLElement): Promise<void> {
  let sent = false; // the user said yes: from then on every answer is told, also when the window is closed
  const life = new AbortController(), net = io(ctx, life.signal, () => { sent = true; }), says = h("p", { class: "says", role: "status" }), have = mask(h("p", { class: "small muted num" }, "Reading your Robux…"), "robux"), face = h("div");
  const amount = textField({ label: "Robux to send", maxLength: 9, onInput: () => { says.textContent = ""; }, onSubmit: () => void go() }), review = button({ label: "Review", kind: "primary", onPress: () => void go() }), lost = button({ label: "It was not sent", onPress: () => void run(() => unsent(net, me)) });
  lost.el.hidden = true;
  amount.input.setAttribute("inputmode", "numeric");
  face.append(avatar({ name: to.displayName, src: null, size: 48 }));
  const win = openDialog({ title: "Send Robux", size: "s", closed: true, css: CSS, from, signal: ctx.signal, onClose: () => life.abort(), actions: [lost.el, review.el], body: h("div", { class: "send" }, h("div", { class: "who" }, face, h("div", null, h("b", null, to.displayName), h("span", { class: "muted" }, `@${to.name}`))), amount.el, have, says) });
  void thumb(ctx, "users/avatar-headshot", to.id).then((src) => { if (src) face.replaceChildren(avatar({ name: to.displayName, src, size: 48 })); }, () => {});
  const money = () => void Promise.all([balance(ctx, me, 0).catch(() => null), limits(ctx).catch(() => null)]).then(([n, max]) => { have.textContent = [n === null ? "Your Robux couldn't be read." : `You have ${robux(n)}.`, max?.once && `At most ${robux(max.once)} at a time.`].filter(Boolean).join(" "); });
  money();

  let busy = false;
  /** One thing at a time: a second press while it runs does nothing. */
  async function run(what: () => Promise<Result | null>): Promise<void> {
    if (busy) return;
    busy = true; sent = false; review.set({ busy: true }); amount.set({ disabled: true });
    const r = await what().catch((): Result => ({ state: "blocked", text: "Couldn't check your earlier transfers, so nothing can be sent now." }));
    busy = false; review.set({ busy: false });
    if (life.signal.aborted && !sent) return;
    const stuck = r?.state === "blocked" || r?.state === "unknown";
    amount.set({ disabled: stuck }); review.set({ label: stuck ? "Check again" : "Review" });
    check = stuck; lost.el.hidden = !r?.lost;
    if (r?.state === "done") { window.dispatchEvent(new CustomEvent("navigation-update-user-currency")); toast({ text: "Robux sent", body: words(r), kind: "good" }); win.close(); } else if (life.signal.aborted) { if (r) toast({ text: "Your Robux transfer", body: words(r), kind: "bad", ms: 0 }); } else { says.replaceChildren(...(r ? [words(r)] : [])); money(); }
  }
  let check = true;
  const go = () => run(() => (check ? settle(net, me) : transfer(net, me, to, () => amount.input.value)));
  await run(() => settle(net, me)); // an earlier transfer without an answer comes first
  await win.closed;
}
