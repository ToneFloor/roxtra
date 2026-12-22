// Between our script on /my/avatar and the worker. Apart from messages.ts, because this is in every start of that page.
import { message } from "../../../core/messages";

export const PAGE = "avatar/page/index.html", ROBLOX = "avatar-react-container", ATTR = "data-rx-avapp";
/** Set for one load of the page: "show Roblox's editor this time". */
export const BACK = "rx-avapp-roblox";
/** "": Roblox's editor is hidden. "all": everything beside ours in #content is. null: nothing is. */
export type Mark = (v: "" | "all" | null) => void;
export const newToken = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
export const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const token = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{32}$/.test(v);

/** Our script opens the editor with this one-time code. The worker answers only a frame that knows it. */
export const opened = /* @__PURE__ */ message<{ token: string }, boolean>("rx-editor-open", { from: "roblox", limit: [6, 2_000], input: (v) => isObj(v) && token(v.token) ? { token: v.token } : null });
export const closed = /* @__PURE__ */ message<Record<string, never>, void>("rx-editor-close", { from: "roblox", limit: [6, 2_000], input: (v) => isObj(v) ? {} : null });
