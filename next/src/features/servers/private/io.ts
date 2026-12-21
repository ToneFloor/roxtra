// The connections of change.ts on a page.
import { h, type Ctx } from "../../../core";
import { read, write } from "../../../core/net";
import { confirm } from "../../../ui/window.shared";
import { payments } from "../../catalog-buying/public";
import { changeServer, type IO, type Result } from "./change";
import { normalizePs, psUrl, type Change, type Ps } from "./model";

/** `now`: reads the server again, when the page can do more with the answer than the overview's strict reader. */
export function change(ctx: Ctx, setting: "servers.privateManage" | "servers.psRegen" | "servers.psQuick", seen: Ps, c: Change, as: number, now?: () => Promise<Ps | null>): Promise<Result> {
  const io: IO = {
    read: (id) => now ? now() : read(ctx, psUrl(id), { parse: normalizePs, fresh: true, private: true, retry: false }),
    confirm: (d) => confirm({ title: d.title, confirm: d.confirm, danger: d.danger, body: h("div", { style: { display: "grid", gap: "8px" } }, d.lines.map((l, i) => h("div", { class: i && i === d.lines.length - 1 ? "muted small" : null, style: { overflowWrap: "anywhere" } }, l))) }),
    write: (r, who) => write(ctx, r.url, { as: who, method: r.method, body: r.body }),
    gate: () => payments(ctx),
    allowed: () => !ctx.signal.aborted && ctx.get(setting) === true,
  };
  return changeServer(io, seen, c, as);
}
