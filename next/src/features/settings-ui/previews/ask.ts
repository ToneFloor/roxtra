// The examples' own data comes from the signed-in account, read-only and never stored.
import { person, thumb } from "../../../core/lookups";
import { freshViewer, type Life, read } from "../../../core/net";
import { readFor, readKeys } from "../../../core/store";
import { posId, type Ask } from "./data";

export const askRoblox = (life: Life): Ask => ({
  async viewer() {
    // nobody ever signed in while ROXTRA was here: don't ask Roblox just because the settings are open
    if (!posId((await readKeys(["rx.us.last"]))["rx.us.last"])) return null;
    const id = await freshViewer(life);
    if (!id) throw new Error("signed out, or no answer"); // the core can't tell which: a failed look is tried again after 30 s
    const p = await person(life, id);
    return p ? { id: p.id, name: p.name, display: p.displayName } : null;
  },
  read: (url, { parse, body }) => read(life, url, { parse, private: true, retry: false, ...(body ? { body } : {}) }),
  thumb: (kind, id) => thumb(life, kind, id),
  async lastPlayed(uid) {
    const runs = (await readFor(uid, ["rx.pt.recent"]))["rx.pt.recent"];
    const last = (Array.isArray(runs) ? runs : []).reduce((a, r) => (posId(r?.u) && Number(r.e) > Number(a?.e ?? 0) ? r : a), null as { u: number; e: number } | null);
    return last && posId(last.u);
  },
});
