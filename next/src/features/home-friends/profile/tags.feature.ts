// The row under the @username: Roblox Staff, Video Star, Banned, your own categories, and for friends the title and Best friend you gave them.
// Public Roblox data, one lookup per person per day. The rest is saved on this device only.
import { h, type Feature, type Start } from "../../../core";
import { read, whoIs } from "../../../core/net";
import { button, enter, icon, mask, mount } from "../../../ui";
import { iMore, iPlus } from "../../../ui/icons";
import { EMPTY_CATS, HEART, isBest, titleOf } from "../data/cats";
import { factsOf, loadCache, lookUp } from "../data/facts.shared";
import { onSaved, readCats } from "../data/saved.shared";
import { computeTags, parseHeaderRelation, type Cache } from "../data/tagrules.shared";
import { target } from "./header";
import { tip } from "../data/tip";

const NAME = ".user-profile-header .stylistic-alts-username", LINE = ".user-profile-header :has(>.stylistic-alts-username)";
export const feature: Feature = { on: "tags.profile", pages: ["profile"], when: { near: NAME }, slot: { at: LINE, where: "after", height: 32 } };

const CSS = `.row{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.row:not(:empty){min-height:32px}
.tag{display:inline-flex;align-items:center;gap:6px;box-sizing:border-box;height:28px;padding:0 10px;border-radius:var(--rx-r1);background:var(--rx-surface-3);color:var(--rx-text-strong);font-size:12px;font-weight:600;white-space:nowrap}
.tag>i{width:8px;height:8px;border-radius:50%;background:var(--c)}.tag>.k-ic{color:var(--rx-neg);fill:currentColor}.tag.own{font-weight:400}.row>.k-btn{height:28px}`;

export const start: Start = async (ctx) => {
  const user = target(), host = ctx.slot;
  if (!user || !host) return;
  const me = await whoIs(ctx).catch(() => null); // signed out: only what Roblox says in public, and nothing is saved
  if (me === user) host.style.minHeight = "0"; // no button here, and hardly ever a tag: keep no empty line
  let cats = EMPTY_CATS, cache: Cache = {}, friend = false;
  const other = me && me !== user ? me : null, mine = () => ctx.get("tags.custom") && !!me, organize = () => ctx.get("friends.categorize") && !!other;
  [cats, cache] = await Promise.all([me ? readCats(me).catch(() => EMPTY_CATS) : EMPTY_CATS, loadCache()]);
  if (ctx.signal.aborted) return;
  host.id = "rx-tags";
  const root = mount(host, { signal: ctx.signal, css: CSS }), row = h("div", { class: "row" }), chips = new Map<string, HTMLElement>();
  root.box.append(row);

  const friendly = () => organize() && (friend || isBest(cats, user) || !!titleOf(cats, user));
  const open = async () => {
    edit.set({ busy: true });
    try { (await import("../friends/organize")).openOrganize(ctx, edit.el, { me: me!, id: user, name: (await (await import("./header")).nameOf(ctx, user)), friend: friendly() }); } catch { edit.set({ label: "Could not open. Reload the page." }); }
    edit.set({ busy: false });
  };
  const edit = button({ label: "Category", icon: iPlus, kind: "quiet", size: "s", onPress: () => void open() });
  let first = true;
  const draw = () => {
    if (ctx.signal.aborted) return;
    const on = { staff: ctx.get("tags.staff"), star: ctx.get("tags.star"), banned: ctx.get("tags.banned"), custom: mine(), verified: false, new: false, veteran: false, mutual: false }; // Roblox's own header already says those four
    const title = friendly() && ctx.get("friends.titles") ? titleOf(cats, user) : "", best = friendly() && isBest(cats, user);
    const want: [key: string, make: () => HTMLElement][] = [
      ...(title ? [[`title:${title}`, () => mask(h("span", { class: "tag own", title: "The title you gave this friend" }, title), "friends")] as [string, () => HTMLElement]] : []),
      ...(best ? [["best", () => mask(h("span", { class: "tag", title: "One of your best friends" }, icon(HEART, 12), "Best friend"), "friends")] as [string, () => HTMLElement]] : []),
      ...computeTags(factsOf(cache, user), { now: Date.now(), on, cats }).map((t) => [`${t.key}:${t.label}:${t.color}`, () => { const el = h("span", { class: "tag", "data-tag": t.key }, h("i", { style: `--c:${t.color}` }), t.label); if (t.kind !== "custom") el.title = t.tooltip; return t.kind === "custom" ? mask(tip(el, "friends", t.tooltip), "friends") : el; }] as [string, () => HTMLElement]),
    ];
    for (const [key, el] of chips) if (!want.some(([k]) => k === key)) { el.remove(); chips.delete(key); }
    for (const [key, make] of want) { let el = chips.get(key); const fresh = !el; el ??= make(); chips.set(key, el); row.append(el); if (fresh && !first) void enter(el, { from: "fade" }); }
    const can = !!other && (mine() || friendly()); // categories sort your friends: nothing to sort on your own profile
    edit.set(friendly() ? { label: "Organize", icon: iMore } : { label: "Category", icon: iPlus });
    edit.el.title = "Only you see this. It is saved on this device.";
    if (can) row.append(edit.el); else edit.el.remove();
    first = false;
  };
  draw();
  if (me) onSaved(ctx, me, { cats(c) { cats = c; draw(); } });
  ctx.watch(["tags.staff", "tags.star", "tags.banned", "tags.custom", "friends.categorize", "friends.titles"], draw);
  await Promise.all([
    lookUp(ctx, [user], { groups: ctx.get("tags.staff") || ctx.get("tags.star"), account: ctx.get("tags.banned") ? "one" : null }, draw).catch(() => {}),
    // whether you are friends decides if the title and Best friend can be set here. Roblox does not say it to visitors
    organize() ? read(ctx, "https://apis.roblox.com/profile-platform-api/v1/profiles/batch/get", {
      private: true, retry: false, maxAge: 300_000, body: { profileType: "User", profileIds: [String(user)], components: [{ component: "UserProfileHeader" }] },
      parse: (v) => { const p = (v as { profiles?: Record<string, { components?: { UserProfileHeader?: unknown } } | undefined> } | null)?.profiles; return parseHeaderRelation(p?.[String(user)]?.components?.UserProfileHeader).friend; },
    }).then((f) => { friend = f === true; draw(); }, () => {}) : null,
  ]);
  if (!row.childElementCount) host.style.minHeight = "0"; // nothing to say and nothing to press: no empty line. A removed place would be put back
};
