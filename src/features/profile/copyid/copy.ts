// The page's end of the right-click menu "Copy ID", "Copy clean link" and "Copy universe ID".
import type { Ctx } from "../../../core";
import { read } from "../../../core/net";
import { copy, toast } from "../../../ui/toast.shared";
import type { Copy } from "../../foundation/public";
import { id, obj } from "../parse.shared";

export async function copyIt(ctx: Ctx, c: Copy): Promise<void> {
  if ("text" in c) { if (c.text.length <= 300) await copy(c.text); return; }
  const wait = toast({ text: "Looking up the universe ID…", ms: 0 });
  const n = await read(ctx, `https://apis.roblox.com/universes/v1/places/${c.universeOf}/universe`, { maxAge: 600_000, parse: (v) => id(obj(v)?.["universeId"]) }).catch(() => null);
  wait.close();
  if (n) await copy(String(n)); else toast({ text: "Couldn't find the universe ID of this game", kind: "bad" });
}
