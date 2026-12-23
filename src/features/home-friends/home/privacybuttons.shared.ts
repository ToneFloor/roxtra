// CHANGES THE ACCOUNT, after a yes: "Who can join me" and "Who sees me online". Home and the top bar can both show them, so what is known is kept once per page.
import { h } from "../../../core";
import { read, write, type Life } from "../../../core/net";
import { button } from "../../../ui";
import { openMenu } from "../../../ui/float.shared";
import { iDown } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { confirm } from "../../../ui/window.shared";
import { must, NotDone } from "../data/outcome";
import { JOIN, ONLINE, parsePrivacy, planPrivacy, privacyLabel, privacyResult, runPrivacy, selectable, settingTitle, type PrivacyKey, type PrivacySetting } from "./privacy-model";

const API = "https://apis.roblox.com/user-settings-api/v1/user-settings";
const NAMES: Readonly<Record<PrivacyKey, string>> = { [JOIN]: "Who can join me", [ONLINE]: "Who sees me online" };
/** A press that moved on ends on the button itself: longer than the rest of a click, shorter than a wait anyone notices. */
const CLICK_END = 300;

type Face = { shown: AbortSignal; draw(): void };
const faces = new Set<Face>();
/** `edition` goes up with everything learned or changed: an answer asked for before that is old. */
let owner = 0, known: readonly PrivacySetting[] = [], edition = 0, changing = false, saving = false;

function draw(): void {
  for (const f of faces) {
    if (f.shown.aborted) faces.delete(f);
    else f.draw(); // also while Roblox has it out of the page: it comes back
  }
}
function learn(me: number, settings: readonly PrivacySetting[]): void { if (owner === me) { known = settings; edition++; draw(); } }
function own(me: number): void { if (owner !== me) { owner = me; learn(me, []); } }

/** `patient`: nobody pressed, so it may wait when Roblox says "later". */
const ask = (life: Life, patient = false): Promise<PrivacySetting[]> => read(life, `${API}/settings-and-options`, { private: true, fresh: true, retry: patient, parse: parsePrivacy });

async function change(life: Life, me: number, key: PrivacyKey, to: string): Promise<void> {
  const before = known, plan = planPrivacy(key, to, before);
  if (!plan.length || changing || owner !== me) return;
  changing = true;
  try {
    const lines = plan.map((c) => h("li", null, h("b", null, settingTitle(c.key)), `: ${privacyLabel(c.from)} → ${privacyLabel(c.to)}`));
    if (!await confirm({ title: "Change your Roblox privacy?", body: h("ul", null, lines), confirm: "Change", signal: life.signal }) || life.signal.aborted) return;
    saving = true; draw();
    // `as`: checked again before each request, so a second one never lands on another account
    const run = await runPrivacy(plan, (c) => write(life, API, { as: me, body: { [c.key]: c.to } }).then(must));
    const why = !run.stopped ? null : run.error instanceof NotDone ? { unclear: run.error.unclear, message: run.error.message } : { unclear: true, message: "" };
    learn(me, run.stopped ? [] : before.map((s) => ({ ...s, current: plan.find((c) => c.key === s.key)?.to ?? s.current })));
    const { good, text } = privacyResult(run, why);
    toast(good ? { text, kind: "good", ms: 5000 } : { text, kind: "bad", ms: 0 });
  } finally { changing = saving = false; draw(); }
}

function one(life: Life, me: number, key: PrivacyKey, shown: AbortSignal): HTMLElement {
  let waiting = false;
  const b = button({ label: NAMES[key], icon: iDown, kind: "quiet", size: "s", onPress: () => void press() });
  const face: Face = { shown, draw() {
    const now = owner === me ? known.find((s) => s.key === key) : undefined;
    b.set({ label: NAMES[key] + (now ? `: ${privacyLabel(now.current)}` : ""), busy: waiting || saving });
  } };
  const press = async () => {
    if (waiting || changing) return;
    own(me); faces.add(face);
    waiting = true; face.draw();
    // a press anywhere, or Escape, before the answer: they moved on, and no menu may jump up later
    const wait = new AbortController(), until = { capture: true, signal: wait.signal }, signal = AbortSignal.any([life.signal, wait.signal]);
    addEventListener("pointerdown", () => wait.abort(), until);
    addEventListener("keydown", (e) => { if (!e.repeat && ["Escape", "Enter", " "].includes(e.key)) wait.abort(); }, until);
    const got = await ask({ signal }).catch(() => []), left = signal.aborted;
    wait.abort();
    if (left) await new Promise((ok) => setTimeout(ok, CLICK_END));
    waiting = false; face.draw();
    if (left || changing || owner !== me) return;
    learn(me, got);
    const mine = got.find((s) => s.key === key);
    if (!mine) { toast({ text: "Couldn't read your privacy settings. Nothing was changed.", kind: "bad" }); return; }
    if (!b.el.isConnected) return;
    openMenu(b.el, { label: settingTitle(key), items: selectable(mine, got.find((s) => s.key !== key)).map((o) => ({ label: o.label, checked: o.value === mine.current, onPress: () => void change(life, me, key, o.value) })) });
  };
  faces.add(face);
  shown.addEventListener("abort", () => faces.delete(face), { once: true });
  face.draw();
  return b.el;
}

/** Join first. Nothing is asked before a press, except with `now`: then the labels show today's values as soon as they are known.
 *  `shown` ends with the panel they stand in. A change goes on after that: it was confirmed, and its answer must be said. */
export function privacyButtons(life: Life, me: number, now = false, shown = life.signal): HTMLElement[] {
  own(me);
  const both = [one(life, me, JOIN, shown), one(life, me, ONLINE, shown)];
  if (now) { const asked = edition; ask(life, true).then((got) => { if (edition === asked && !changing) learn(me, got); }, () => {}); }
  return both;
}
