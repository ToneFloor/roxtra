// The "Send Robux" window. It shows what flow.ts decides and asks its two questions; the payment gate sends. Nothing here sends by itself.
import { h, type Ctx } from "../../../core";
import { dateTime, robux } from "../../../core/format";
import { person, thumb } from "../../../core/lookups";
import { button, mask, type Child } from "../../../ui";
import { avatar } from "../../../ui/flow.shared";
import { textField } from "../../../ui/forms.shared";
import { toast } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { payments } from "../../catalog-buying/public";
import { freshViewer, type Life } from "../net";
import { balance } from "../transactions/api";
import { begin, limits, sentSince, TRANSFER } from "./api";
import { settle, transfer, unsent, type IO, type Receiver, type Result } from "./flow";

const CSS = `
.to{display:flex;align-items:center;gap:12px;margin-bottom:16px}.to>div{min-width:0}.to b,.to .muted{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.have{margin-top:8px}.say:not(:empty){margin-top:12px}`;

/** Which transfer a message is about shows without being asked for, so streamer mode hides that part, and only that. */
function words({ text, about }: Result): Child {
  const at = about ? text.indexOf(about) : -1;
  if (!about || at < 0) return text;
  const name = about.lastIndexOf(" ") + 1;
  return [text.slice(0, at), mask(h("span", null, about.slice(0, name), mask(h("span", null, about.slice(name)), "friends")), "amounts"), text.slice(at + about.length)];
}

let busy = false; // one window a page, also while it opens
/** Resolves when the window is closed, or could not open. Tells its own errors. */
export async function openTransfer(ctx: Ctx, uid: number, from: HTMLElement): Promise<void> {
  if (busy) return;
  busy = true; from.ariaBusy = "true";
  try {
    const [me, to] = await Promise.all([freshViewer(ctx).catch(() => undefined), person(ctx, uid).catch(() => null)]);
    if (ctx.signal.aborted) return;
    if (!me || !to) { toast({ text: `${me ? "Couldn't read who this is." : me === null ? "You are logged out of Roblox." : "Roblox couldn't say who is logged in."} Nothing was sent.`, kind: "bad" }); return; }
    from.ariaBusy = null;
    await show(ctx, me, to);
  } finally { busy = false; from.ariaBusy = null; }
}

function show(ctx: Ctx, me: number, to: Receiver): Promise<void> {
  const life = new AbortController(); // the window
  const whole: Life = { signal: new AbortController().signal }; // a payment that was agreed to is followed to its end, also when the window or the page part is gone
  let running = false, agreed = false, stuck = false, turn = 0;

  const ask = (o: { title: string; body: Child; confirm: string }) => (life.signal.aborted ? Promise.resolve(false) : confirm({ ...o, danger: true, signal: life.signal }));
  const io: IO = {
    viewer: () => freshViewer(whole), balance: (id) => balance(whole, id, 0), limits: () => limits(whole, true), sent: (id, since) => sentSince(whole, id, since, true),
    async confirm(amount, who) {
      return agreed = await ask({ title: `Send ${robux(amount)}?`, confirm: `Send ${robux(amount)}`, body: [h("p", null, "To ", h("b", null, who.displayName), ` (@${who.name}), user ${who.id}.`), h("p", null, "Robux you send can't be taken back.")] });
    },
    confirmLost: (p) => ask({ title: "It was not sent?", confirm: "It was not sent", body: [h("p", null, h("b", null, p.price === null ? "Robux" : robux(p.price)), ` to ${p.name ?? "somebody"}, ${dateTime(p.at)}.`), h("p", null, "Look at your Robux transactions first. If it did go out, sending again pays twice.")] }),
    // these two stop with the page part: what has not left by then never does
    begin: (id, as) => begin(ctx, id, as), gate: () => payments(ctx),
    url: (id) => `${TRANSFER}/process-transfer/${encodeURIComponent(id)}`,
  };

  const have = mask(h("p", { class: "have small muted num" }, "Reading your Robux…"), "robux"), say = h("div", { class: "say", role: "status" });
  const field = textField({ label: "Robux to send", maxLength: 9, onInput: () => { say.replaceChildren(); field.set({ error: null }); }, onSubmit: () => press() });
  field.input.inputMode = "numeric";
  const main = button({ label: "Review", kind: "primary", onPress: () => press() }), lost = button({ label: "It was not sent", onPress: () => act(() => unsent(io, me)) });
  const face = h("span", null, avatar({ name: to.displayName, size: 48 }));
  const draw = () => { main.set({ label: stuck ? "Check again" : "Review", busy: running }); field.set({ disabled: running || stuck }); };

  async function purse(): Promise<void> {
    const mine = ++turn, [cash, most] = await Promise.all([balance(life, me, 0).catch(() => null), limits(life).then((l) => l.once, () => null)]);
    if (mine === turn && !life.signal.aborted) have.textContent = cash === null ? "Your Robux couldn't be read." : `You have ${robux(cash)}.${most === null ? "" : ` At most ${robux(most)} at a time.`}`;
  }
  const look = () => act(() => settle(io, me)), press = () => { if (stuck) look(); else act(() => transfer(io, me, to, () => field.input.value)); };

  /** One at a time. `job` gives null when nothing is in the way. */
  function act(job: () => Promise<Result | null>): void {
    if (running || life.signal.aborted) return;
    running = true; agreed = false; draw();
    void job().catch((): Result => (agreed ? { state: "unknown", text: "No clear answer from Roblox. Look at your transactions before you send again." } : { state: "blocked", text: "Couldn't check your earlier transfers, so nothing can be sent now." })).then((r) => { running = false; tell(r); });
  }
  function tell(r: Result | null): void {
    const closed = life.signal.aborted;
    if (closed && !agreed) return; // nothing was sent
    if (r?.state === "done") {
      win.close();
      toast({ text: "Robux sent", body: h("div", null, words(r)), kind: "good" });
      window.dispatchEvent(new Event("navigation-update-user-currency")); // Roblox's top bar reads the balance again
      return;
    }
    if (closed) { if (r?.text) toast({ text: "Your Robux transfer", body: h("div", null, words(r)), kind: "bad", ms: 0 }); return; }
    stuck = r?.state === "blocked" || r?.state === "unknown";
    lost.el.hidden = !r?.lost;
    field.set({ error: r?.amount ? r.text : null });
    say.replaceChildren(...(r?.text && !r.amount ? [h("span", null, words(r))] : []));
    draw(); void purse();
    if (!stuck) field.input.focus({ preventScroll: true });
  }

  lost.el.hidden = true;
  const win = openDialog({ title: "Send Robux", size: "s", closed: true, css: CSS, signal: ctx.signal, onClose: () => life.abort(), actions: [lost.el, main.el],
    body: [h("div", { class: "to" }, face, h("div", null, h("b", null, to.displayName), h("span", { class: "muted" }, `@${to.name}`))), field.el, have, say] });
  look(); void purse();
  void thumb(life, "users/avatar-headshot", to.id).then((src) => { if (src) face.replaceChildren(avatar({ name: to.displayName, src, size: 48 })); }).catch(() => {}); // decoration
  return win.closed;
}
