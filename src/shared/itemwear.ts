// "Wear" / "Take off" on an item page you own. It goes through the same confirmed path as the Avatar Studio (shared/avatareditor.ts +
// shared/avatarwear.ts): your avatar is read fresh, the new worn list is planned with Roblox's own wearing rules, a card lists exactly
// what changes and which request is sent, and only the button on that card sends it (assertAllowedStep still checks every request).
// Both buttons that lead to a change (Wear / Take off, and the one on the card) act only on a real click (isTrusted), like shared/confirm.ts:
// a page script that calls .click() on them cannot change the avatar.
import { h, injectStyle, closeAnimated } from "./dom";
import { rbx } from "./api";
import { runSteps, errMsg } from "./avatarwear";
import {
  AVATAR_URL, RULES_URL, buildPlan, describeDiff, diffLooks, lookFromAvatar, wearStep, DEFAULT_CAPS,
  type Caps, type Look, type Rules, type WAsset,
} from "./avatareditor";

export type WearTarget = { id: number; name: string; assetTypeId: number };

const CSS = `
#rx-wear{position:fixed;box-sizing:border-box;max-height:78vh;overflow:auto;overflow-wrap:anywhere;left:0;right:0;top:18vh;margin:0 auto;z-index:10000;width:min(460px,calc(100vw - 32px));padding:14px 16px;border-radius:var(--rx-r3);background:var(--rx-surface-0);color:var(--rx-text);border:1px solid var(--rx-line-strong);box-shadow:var(--rx-shadow-2);font:13px/1.45 var(--rx-font);animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
#rx-wear h3{margin:0 0 6px;font-size:16px;color:var(--rx-text-strong)}
#rx-wear ul{margin:6px 0;padding-left:18px}
#rx-wear .rx-hint{font-size:12px;color:var(--rx-text-muted);margin:4px 0}
#rx-wear .rx-err{color:var(--rx-neg);font-weight:600;margin:4px 0}
#rx-wear .rx-ok{color:var(--rx-pos);font-weight:600;margin:4px 0}
#rx-wear .rx-req{font-family:ui-monospace,monospace;font-size:12px}
#rx-wear .rx-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
#rx-wear button,.rx-wear-btn{cursor:pointer;border:1px solid var(--rx-line);border-radius:var(--rx-r2);padding:6px 12px;font:700 13px var(--rx-font);background:var(--rx-surface-3);color:inherit}
#rx-wear button.rx-go{background:var(--rx-primary);color:var(--rx-on-primary);border-color:transparent}
#rx-wear button[disabled]{opacity:.5;cursor:default}
.rx-wear-btn{height:28px;padding:0 12px;font-size:12px;background:var(--rx-surface-0);border-color:var(--rx-line-strong);color:var(--rx-text-strong)}
.rx-wear-btn:hover{background:var(--rx-hover)}
`;

/** Is the item on the avatar right now? */
export const isWorn = (cur: Look, id: number) => cur.assets.some((a) => a.id === id);

/** The worn list after wearing or taking off `t`, or the reason it cannot be done. Pure: unit-tested. */
export function planWear(cur: Look, t: WearTarget, wear: boolean, rules: Rules | null, caps: Caps = DEFAULT_CAPS): { assets: WAsset[]; lines: string[] } | { error: string } {
  const typeName = rules?.wearableAssetTypes?.find((x) => x.id === t.assetTypeId)?.name ?? "Unknown";
  const item: WAsset = { id: t.id, name: t.name, assetType: { id: t.assetTypeId, name: typeName } };
  const plan = wear ? buildPlan(cur.assets, [item], new Set(), rules, caps) : buildPlan(cur.assets, [], new Set([t.id]), rules, caps);
  if (plan.errors.length) return { error: plan.errors.join(" ") };
  const diff = diffLooks(cur, { ...cur, assets: plan.assets });
  return diff.noop ? { error: wear ? "You are already wearing this item." : "You are not wearing this item." } : { assets: plan.assets, lines: describeDiff(diff) };
}

let card: HTMLElement | null = null;
function close() { closeAnimated(card, { remove: true }); card = null; document.removeEventListener("keydown", onKey, true); }
function onKey(e: KeyboardEvent) { if (e.key === "Escape") close(); }
function show(...kids: (Node | null)[]) {
  if (!card) {
    injectStyle("roxtra-itemwear", CSS);
    card = h("div", { id: "rx-wear", role: "dialog", "aria-label": "Change your avatar", "data-rx": "wear" });
    document.body.append(card);
    document.addEventListener("keydown", onKey, true);
  }
  card.replaceChildren(...(kids.filter(Boolean) as Node[]));
  card.querySelector<HTMLButtonElement>("[data-rx=wear-cancel]")?.focus();
}
const btn = (label: string, rx: string, on: (e: Event) => void, cls = "") => h("button", { type: "button", class: cls, "data-rx": rx, onclick: on }, label) as HTMLButtonElement;

/** Builds the Wear / Take off button. Null when this kind of item cannot be worn through the avatar API or the avatar cannot be read. */
export async function wearControl(t: WearTarget, caps: Caps = DEFAULT_CAPS): Promise<HTMLElement | null> {
  const [rules, avatar] = await Promise.all([
    rbx<Rules>(RULES_URL, { ttl: 3_600_000, retry429: false }).catch(() => null),
    rbx<unknown>(AVATAR_URL, { private: true, ttl: 30_000, retry429: false }).catch(() => null),
  ]);
  const wearable = rules?.wearableAssetTypes?.find((x) => x.id === t.assetTypeId);
  if (!rules || !wearable || wearable.maxNumber === 0 || !avatar) return null;
  injectStyle("roxtra-itemwear", CSS);
  let worn = isWorn(lookFromAvatar(avatar), t.id);
  const status = h("span", { class: "rx-hint", role: "status" });
  const main = h("button", { type: "button", class: "rx-wear-btn", "data-rx": "wear-btn", title: "Opens a card that shows exactly what would change before anything is sent" }, worn ? "Take off" : "Wear") as HTMLButtonElement;
  main.addEventListener("click", async (e) => {
    if (!e.isTrusted) return;
    main.disabled = true; status.textContent = "";
    try {
      const cur = lookFromAvatar(await rbx<unknown>(AVATAR_URL, { fresh: true, retry429: false })); // fresh: never plan on a stale list
      worn = isWorn(cur, t.id);
      main.textContent = worn ? "Take off" : "Wear";
      const wear = !worn;
      const p = planWear(cur, t, wear, rules, caps);
      if ("error" in p) { status.textContent = p.error; return; }
      const step = wearStep(p.assets, wear ? `Wear ${t.name}` : `Take off ${t.name}`);
      const result = h("div", { class: "rx-hint", "data-rx": "wear-status", role: "status" }, "Nothing changes unless you press the button below.");
      const go = btn(wear ? "Wear it" : "Take it off", "wear-go", async (e) => {
        if (!e.isTrusted) return;
        go.setAttribute("disabled", ""); cancel.setAttribute("disabled", "");
        result.textContent = "Changing your avatar…";
        const r = await runSteps([step], (id) => (id === t.id ? t.name : `#${id}`));
        result.className = r.ok ? "rx-ok" : "rx-err";
        result.replaceChildren(...r.report.map((x) => h("div", null, x.text)));
        cancel.removeAttribute("disabled"); cancel.textContent = "Close"; go.remove();
        if (r.ok) { worn = wear; main.textContent = worn ? "Take off" : "Wear"; }
      }, "rx-go");
      const cancel = btn("Cancel", "wear-cancel", close);
      show(h("h3", null, wear ? `Wear "${t.name}"?` : `Take off "${t.name}"?`),
        h("div", { class: "rx-hint" }, "This changes your Roblox avatar:"),
        h("ul", { "data-rx": "wear-lines" }, p.lines.map((l) => h("li", null, l))),
        h("div", { class: "rx-hint" }, "Request that will be sent:"),
        h("ul", { class: "rx-req" }, h("li", null, `POST /v2/avatar/set-wearing-assets (${step.label})`)),
        result, h("div", { class: "rx-row" }, go, cancel));
    } catch (e) { status.textContent = errMsg(e); }
    finally { main.disabled = false; }
  });
  return h("div", { class: "rx-bx-files" }, main, status);
}
