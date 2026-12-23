// Pictures of players in a server. Roblox gives tokens instead of names; 100 of them go into one request.
import type { Ctx } from "../../../core";
import { isDrawing, passes } from "../../../core/again";
import { read } from "../../../core/net";
import type { Card } from "./card";
import { rows } from "./model.shared";

type Shown = Pick<Card, "el" | "face">;
type Found = readonly [token: string, src: string | null]; // null: ask again
const LATER = [1000, 5000, 15_000]; // ms before pictures that are still being drawn, or whose answer got lost, are asked for again
/** Call the result for a card that is almost on screen: its `face` gets each picture, now or once it is there. */
export function heads(ctx: Ctx) {
  const known = new Map<string, string>(), asked = new Map<string, Set<Shown>>();
  let wait: string[] = [];
  const ask = async (tokens: readonly string[], turn = 0): Promise<void> => {
    for (const t of tokens) if (![...asked.get(t)!].some((c) => c.el.isConnected)) asked.delete(t); // its cards are gone
    const all = tokens.filter((t) => asked.has(t)), late: string[] = [];
    for (let i = 0; i < all.length; i += 100) {
      const some = all.slice(i, i + 100), body = some.map((token) => ({ requestId: token, token, type: "AvatarHeadShot", size: "150x150", format: "Webp" }));
      const found = await read(ctx, "https://thumbnails.roblox.com/v1/batch", { body, maxAge: 0, parse: (raw) => rows((raw as { data?: unknown } | null)?.data).flatMap<Found>((o) => typeof o["requestId"] !== "string" ? []
        : typeof o["imageUrl"] === "string" && /^(https:\/\/[a-z0-9.-]+\.rbxcdn\.com\/|data:image\/)/i.test(o["imageUrl"]) ? [[o["requestId"], o["imageUrl"]]] : isDrawing(o["state"]) ? [[o["requestId"], null]] : []) })
        .catch((e: unknown): Found[] => passes(e) ? some.map((t) => [t, null]) : []); // no faces: the card still works
      for (const [token, src] of found) { if (!src) { late.push(token); continue; } known.set(token, src); for (const c of asked.get(token) ?? []) c.face(token, src); }
      for (const t of some) if (!late.includes(t)) asked.delete(t); // one without a picture is asked for again when its card is drawn again
    }
    const ms = LATER[turn];
    if (ms && late.length) ctx.after(ms, () => void ask(late, turn + 1)); else for (const t of late) asked.delete(t);
  };
  return (tokens: readonly string[], card: Shown) => {
    for (const t of tokens) {
      const src = known.get(t), others = asked.get(t);
      if (src) { card.face(t, src); continue; }
      if (others) { others.add(card); continue; }
      asked.set(t, new Set([card]));
      if (wait.push(t) === 1) ctx.after(50, () => { const now = wait; wait = []; void ask(now); });
    }
  };
}
