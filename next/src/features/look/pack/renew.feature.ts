// After an update the pack somebody wears is checked and turned into CSS again, once, so a new safety rule reaches it too.
import type { Feature, Start } from "../../../core";
import { isCurrent, PACK_CSS_KEY, storedCss, validatePack, type StoredCss } from "./pack.shared";
import { PACK_KEY } from "./stored";
import { wornFrom } from "./store";

export const feature: Feature = { on: "always", pages: "*", when: { hover: "#rx-want-renew" } };

export const start: Start = () => navigator.locks.request(PACK_KEY, async () => {
  const got = await chrome.storage.local.get([PACK_KEY, PACK_CSS_KEY]), worn = wornFrom(got[PACK_KEY]), old = got[PACK_CSS_KEY] as StoredCss | undefined;
  if (!worn || typeof old?.css !== "string" || isCurrent(old.css)) return;
  const { pack } = validatePack(worn.pack);
  if (pack) await chrome.storage.local.set({ [PACK_CSS_KEY]: storedCss(pack, worn.allowCss === true) });
});
