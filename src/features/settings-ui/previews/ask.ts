// The examples' own data comes from the signed-in account, read-only and never stored.
import { thumb } from "../../../core/lookups";
import { type Life, read, sleep, viewer } from "../../../core/net";
import { readFor, readKeys } from "../../../core/store";
import { posId, type Ask } from "./data";

export const askRoblox = (life: Life): Ask => ({
  async viewer() {
    // nobody ever signed in while ROXTRA was here: don't ask Roblox just because the settings are open
    if (!viewer() && !posId((await readKeys(["rx.us.last"]))["rx.us.last"])) return null;
    // signed out rejects like no answer does: a failed look is tried again after 30 s
    return read(life, "https://users.roblox.com/v1/users/authenticated", { private: true, maxAge: 0, retry: false, parse: (raw) => {
      const { id, name, displayName } = raw as Record<string, unknown>, uid = posId(id);
      if (!uid || typeof name !== "string") throw new Error("not a user");
      return { id: uid, name, display: typeof displayName === "string" && displayName ? displayName : name };
    } });
  },
  read: (url, { parse, body }) => read(life, url, { parse, private: true, retry: false, ...(body ? { body } : {}) }),
  thumb: (kind, id) => Promise.race([thumb(life, kind, id), sleep(life, 4000).then(() => null)]), // the example is drawn once, with what is there
  async lastPlayed(uid) {
    const runs = (await readFor(uid, ["rx.pt.recent"]))["rx.pt.recent"];
    const last = (Array.isArray(runs) ? runs : []).reduce((a, r) => (posId(r?.u) && Number(r.e) > Number(a?.e ?? 0) ? r : a), null as { u: number; e: number } | null);
    return last && posId(last.u);
  },
});
