// Pictures of players in a server. Roblox gives tokens instead of names; 100 of them go into one request.
import type { Ctx } from "../../../core";
import { read } from "../../../core/net";
import { rows } from "./model.shared";

export function heads(ctx: Ctx, got: (token: string, src: string) => void) {
  const known = new Map<string, string>(); // "" = asked
  let wait: string[] = [];
  const ask = async () => {
    const all = wait; wait = [];
    for (let i = 0; i < all.length; i += 100) {
      const body = all.slice(i, i + 100).map((token) => ({ requestId: token, token, type: "AvatarHeadShot", size: "150x150", format: "Webp" }));
      const found = await read(ctx, "https://thumbnails.roblox.com/v1/batch", { body, maxAge: 0, parse: (raw) => rows((raw as { data?: unknown } | null)?.data).flatMap((o) => typeof o["requestId"] === "string" && typeof o["imageUrl"] === "string" && /^(https:\/\/[a-z0-9.-]+\.rbxcdn\.com\/|data:image\/)/i.test(o["imageUrl"]) ? [[o["requestId"], o["imageUrl"]] as const] : []) }).catch(() => []); // no faces: the card still works
      for (const [token, src] of found) { known.set(token, src); got(token, src); }
    }
  };
  return (tokens: readonly string[]) => {
    for (const t of tokens) {
      const src = known.get(t);
      if (src) got(t, src);
      if (src !== undefined) continue;
      known.set(t, "");
      if (wait.push(t) === 1) ctx.after(50, () => void ask());
    }
  };
}
