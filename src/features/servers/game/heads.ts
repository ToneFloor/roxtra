// Pictures of players in a server. Roblox gives tokens instead of names; 100 of them go into one request.
import type { Ctx } from "../../../core";
import { read } from "../../../core/net";
import { rows } from "./model.shared";

type Face = (token: string, src: string) => void;
/** Call the result for a card that is almost on screen: its `face` gets each picture, now or once it is there. */
export function heads(ctx: Ctx) {
  const known = new Map<string, string>(), asked = new Map<string, Set<Face>>();
  let wait: string[] = [];
  const ask = async () => {
    const all = wait; wait = [];
    for (let i = 0; i < all.length; i += 100) {
      const body = all.slice(i, i + 100).map((token) => ({ requestId: token, token, type: "AvatarHeadShot", size: "150x150", format: "Webp" }));
      const found = await read(ctx, "https://thumbnails.roblox.com/v1/batch", { body, maxAge: 0, parse: (raw) => rows((raw as { data?: unknown } | null)?.data).flatMap((o) => typeof o["requestId"] === "string" && typeof o["imageUrl"] === "string" && /^(https:\/\/[a-z0-9.-]+\.rbxcdn\.com\/|data:image\/)/i.test(o["imageUrl"]) ? [[o["requestId"], o["imageUrl"]] as const] : []) }).catch(() => []); // no faces: the card still works
      for (const [token, src] of found) { known.set(token, src); for (const face of asked.get(token) ?? []) face(token, src); }
      for (const { token } of body) asked.delete(token); // one without a picture is asked for again when its card is drawn again
    }
  };
  return (tokens: readonly string[], face: Face) => {
    for (const t of tokens) {
      const src = known.get(t), others = asked.get(t);
      if (src) { face(t, src); continue; }
      if (others) { others.add(face); continue; }
      asked.set(t, new Set([face]));
      if (wait.push(t) === 1) ctx.after(50, () => void ask());
    }
  };
}
