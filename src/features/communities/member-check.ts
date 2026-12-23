// The window behind "Check members": looks for repeated names and near-identical pictures among the newest members. It reads and shows, nothing else.
import { h, type Ctx } from "../../core";
import { many, number } from "../../core/format";
import { thumb } from "../../core/lookups";
import { sleep, type Life } from "../../core/net";
import { button } from "../../ui";
import { avatar, badge, emptyState, progress, segments, swap } from "../../ui/flow.shared";
import { list } from "../../ui/list.shared";
import { openDialog } from "../../ui/window.shared";
import { dHash, grayGrid, similarClusters } from "../profile/public";
import { isAbort, readPage, roles, sorry, usersUrl } from "./api";
import { entryRoles, mergeMembers, parseMembers, type Member } from "./members";
import { BAD, reason, suspects, WARN, type Suspect } from "./suspects";

const CSS = `.set{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rx-s3);margin:var(--rx-s4) 0}.who{display:flex;align-items:center;gap:var(--rx-s3);height:100%}.who>div{flex:1;min-width:0}.who a{color:var(--rx-text-strong);font-weight:600}.who .muted{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`;
const SIZES = ["100", "300", "500"] as const, HANDS = 6; // pictures compared at the same time

type Found = { seen: number; checked: number; unread: number; flagged: Suspect[]; heads: Map<number, string> };
async function scan(life: Life, gid: number, limit: number, step: (text: string, part: number | null) => void): Promise<Found> {
  step("Reading roles…", null);
  const entry = entryRoles(await roles(life, gid)), seen = new Set<number>();
  let members: Member[] = [], cursor = "";
  for (let p = 0; p < limit / 100; p++) {
    const r = await readPage(life, usersUrl(gid), cursor, { maxAge: 120_000 }), rows = parseMembers(r.raw);
    for (const m of rows) seen.add(m.userId);
    members = mergeMembers(members, rows.filter((m) => entry.has(m.roleId)));
    step(`Reading members… ${number(seen.size)}`, null);
    if (!r.next || r.next === cursor) break;
    cursor = r.next;
  }
  const heads = new Map<number, string>();
  step("Loading pictures…", null);
  await Promise.race([sleep(life, 6_000), Promise.all(members.map((m) => thumb(life, "users/avatar-headshot", m.userId, "48x48").then((url) => { if (url) heads.set(m.userId, url); }, () => {})))]); // the ones without a picture are counted below
  const queue = [...members], hashes: { id: number; hash: string | null }[] = [];
  await Promise.all(Array.from({ length: HANDS }, async () => {
    for (let m = queue.shift(); m; m = queue.shift()) {
      life.signal.throwIfAborted();
      const url = heads.get(m.userId), gray = url ? await grayGrid(url, 9, 8) : null;
      hashes.push({ id: m.userId, hash: gray && dHash(gray) });
      step(`Comparing avatars… ${hashes.length} of ${members.length}`, hashes.length / members.length);
    }
  }));
  life.signal.throwIfAborted();
  return { seen: seen.size, checked: members.length, unread: hashes.filter((x) => !x.hash).length, flagged: suspects(members, similarClusters(hashes)), heads };
}

export function show(page: Ctx, gid: number, from: Element): void {
  const gone = new AbortController();
  let size: (typeof SIZES)[number] = "300", lists: AbortController | null = null;
  const status = h("p", { class: "muted", role: "status" }), out = h("div"), bar = progress({ label: "Checking members", value: null });
  bar.el.hidden = true;
  const row = (m: Suspect, src: string | null) => h("div", { class: "who", "data-uid": m.userId }, avatar({ name: m.displayName, src, size: 40 }),
    h("div", null, h("a", { href: `/users/${m.userId}/profile`, target: "_blank", rel: "noopener" }, m.displayName), h("div", { class: "small muted" }, `@${m.username} · ${reason(m)}`)),
    badge(`Score ${m.score}`, { tone: m.score >= BAD ? "bad" : m.score >= WARN ? "warn" : "neutral" }));
  const run = async () => {
    go.set({ busy: true }); bar.el.hidden = false; bar.set({ value: null });
    try {
      const r = await scan(gone, gid, Number(size), (text, part) => { status.textContent = text; bar.set({ value: part }); });
      status.textContent = `Scanned ${many(r.seen, "newest member")}, ${number(r.checked)} with the default role.${r.unread ? ` ${many(r.unread, "avatar")} couldn't be compared, so copies among them are not found.` : ""}`;
      lists?.abort(); lists = new AbortController();
      const old = lists.signal;
      const view = r.flagged.length ? list<Suspect>({ label: "Likely bots", items: r.flagged, key: (m) => String(m.userId), row: (m) => row(m, r.heads.get(m.userId) ?? null), rowHeight: 60, scroller: win.body, signal: AbortSignal.any([old, gone.signal]) }).el : emptyState({ title: "Nothing suspicious found" });
      void swap(out, h("div", null, r.flagged.length ? h("h3", null, many(r.flagged.length, "member looks suspicious", "members look suspicious")) : null, view));
    } catch (e) { if (!isAbort(e)) { status.textContent = sorry(e, "this community's members"); void swap(out, null); } }
    finally { go.set({ busy: false, label: "Scan again" }); bar.el.hidden = true; }
  };
  const go = button({ label: "Scan", kind: "primary", onPress: () => void run() });
  const win = openDialog({ title: "Check members", from, css: CSS, onClose: () => gone.abort(), body: h("div", null,
    h("p", { class: "muted" }, "Looks at members with the entry-level role for repeated display names and near-identical avatars. A flag is a hint, not proof. Nobody is banned, kicked or changed."),
    h("div", { class: "set" }, segments({ label: "How many of the newest members", value: size, choices: SIZES.map((value) => ({ value, label: `Newest ${value}` })), onChange: (v) => { size = v; } }).el, go.el), bar.el, status, out) });
  page.undo(win.close);
}
