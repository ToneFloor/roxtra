// The proof picture: drawn on this device from Roblox's record of the trade, saved as a PNG. Its colours are fixed: it leaves the page, so it must
// look the same whatever theme it was made in.
import { h } from "../../../core";
import { date } from "../../../core/format";
import { thumb } from "../../../core/lookups";
import { download } from "../../../core/net";
import type { Handle } from "../../../ui";
import { toast } from "../../../ui/toast.shared";
import { countedBy, detail, myId, price, robux, sidesOf, sorry, verdict, worthOf, type Trade, type View } from "./store.shared";

const W = 960, PAD = 32, COL = 432, ROW_H = 72, BACK = "#191a1f", TILE = "#272930", INK = "#f7f7f8", SOFT = "#bcbec8";

export async function saveProof(ctx: View, t: Trade, by: Handle<{ busy: boolean }>): Promise<void> {
  by.set({ busy: true });
  const says = await make(ctx, t).then(() => null, (e: unknown) => (e instanceof Said ? e.message : sorry(e, "this trade")));
  by.set({ busy: false });
  if (!ctx.signal.aborted) toast(says ? { text: says, kind: "bad" } : { text: "Proof picture saved", kind: "good" });
}
class Said extends Error {}

async function make(ctx: View, t: Trade): Promise<void> {
  await detail(ctx, t); // Roblox's own answer, not the short copy of this tab
  const d = t.detail, sides = d && sidesOf(d, myId());
  if (!d || !sides) throw new Said("Couldn't read this trade.");
  if (t.list !== "Completed") throw new Said("Only a completed trade can be saved.");
  await price(ctx, d.offers.flatMap((o) => o.userAssets.map((a) => a.assetId)));
  const s = verdict(ctx, d);
  if (!s) throw new Said("The values are still loading. Try again.");
  const both = [{ name: sides.mine.user.name, items: sides.mine.userAssets, sum: s.give, total: s.giveTotal }, { name: sides.theirs.user.name || t.user.name, items: sides.theirs.userAssets, sum: s.get, total: s.getTotal }];
  const pictures = new Map(await Promise.all([...new Set(both.flatMap((b) => b.items.map((a) => a.assetId)))].map(async (id) => [id, await picture(ctx, id)] as const)));

  const rows = Math.max(1, ...both.map((b) => b.items.length)), H = 176 + rows * ROW_H + 128, canvas = h("canvas", { width: W * 2, height: H * 2 }), g = canvas.getContext("2d")!;
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  const text = (words: string, x: number, y: number, size: number, bold = false, color = INK, room = COL) => { g.fillStyle = color; g.font = `${bold ? 700 : 400} ${size}px ${font}`; let w = words; while (w.length > 2 && g.measureText(w).width > room) w = `${w.replace(/…$/, "").slice(0, -1)}…`; g.fillText(w, x, y); };
  g.scale(2, 2);
  g.fillStyle = BACK; g.fillRect(0, 0, W, H);
  text("Completed trade", PAD, 60, 28, true);
  text(`Sent ${date(d.created)}  ·  Trade ${t.id}`, PAD, 88, 16, false, SOFT);
  both.forEach((b, i) => {
    const x = PAD + i * (COL + PAD), end = 152 + rows * ROW_H + 32;
    text(`${b.name} gave`, x, 132, 16, true, SOFT);
    b.items.forEach((a, n) => {
      const y = 152 + n * ROW_H, img = pictures.get(a.assetId), worth = s.basis === "value" ? worthOf(a) : a.recentAveragePrice;
      g.fillStyle = TILE; g.beginPath(); g.roundRect(x, y, 56, 56, 8); g.fill();
      if (img) g.drawImage(img, x, y, 56, 56);
      text(`${a.name || `Item ${a.assetId}`}${a.serialNumber ? ` #${a.serialNumber.toLocaleString("en-US")}` : ""}`, x + ROW_H, y + 24, 16, true, INK, COL - ROW_H);
      text(worth ? robux(worth) : "No price", x + ROW_H, y + 46, 15, false, SOFT);
    });
    const gaps = s.basis === "value" ? b.sum.unknownValue : b.sum.unknownRap;
    text(`${gaps || b.sum.unknownRobux ? "At least " : ""}${robux(b.total)}`, x, end, 24, true);
    text(b.sum.unknownRobux ? "Robux amount not readable" : b.sum.robux ? `With ${robux(b.sum.robux)}${b.sum.robuxNet !== b.sum.robux ? `, ${robux(b.sum.robuxNet)} after the fee` : ""}` : "", x, end + 24, 15, false, SOFT);
  });
  // the trade is a fact, its worth is not: values are today's
  text(`By ${countedBy(s.basis)}, on ${date(Date.now())}`, PAD, H - 32, 14, false, SOFT, COL + 24); // a long month needs a little of the gap
  text("Made with ROXTRA from Roblox's record", PAD * 2 + COL, H - 32, 14, false, SOFT);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
  if (ctx.signal.aborted) return;
  if (!blob) throw new Said("Couldn't draw the picture.");
  const url = URL.createObjectURL(blob);
  h("a", { href: url, download: `roxtra-trade-${t.id}.png` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
/** An item without a picture keeps its grey tile. */
const picture = async (ctx: View, id: number): Promise<ImageBitmap | null> => {
  try { const src = await thumb(ctx, "assets", id); return src ? await createImageBitmap(new Blob([await download(ctx, src, 2e6) as Uint8Array<ArrayBuffer>])) : null; } catch { return null; }
};
