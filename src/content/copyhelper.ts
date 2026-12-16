// Clipboard end of the right-click "Copy ID" / "Copy clean link" / "Copy universe ID" menu (background/contextmenu.ts). One runtime
// message listener; it only acts on messages from this extension, writes the given text to the clipboard and shows a short toast.
// "Copy universe ID" arrives as a place id: one lookup (apis.roblox.com/universes/v1/places/{id}/universe), then the same copy.
import { h, injectStyle, closeAnimated } from "../shared/dom";
import { rbx } from "../shared/api";

const CSS = `#rx-copied{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:10060;padding:8px 14px;border-radius:var(--rx-pill);background:var(--rx-primary);color:var(--rx-on-primary);font:600 13px/1.2 var(--rx-font);box-shadow:var(--rx-shadow-2);animation:rx-toast-in var(--rx-dur-2) var(--rx-ease) both;pointer-events:none}`;

async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* page not focused: fall back */ }
  const ta = h("textarea", { readonly: true, "aria-hidden": "true", style: { position: "fixed", top: "-1000px", opacity: "0" } }) as HTMLTextAreaElement;
  ta.value = text;
  document.body.append(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  ta.remove();
  return ok;
}

async function universeOf(placeId: number): Promise<string | null> {
  try {
    const r = await rbx<{ universeId?: number }>(`https://apis.roblox.com/universes/v1/places/${placeId}/universe`, { ttl: 600_000, retry429: false });
    return typeof r?.universeId === "number" && Number.isSafeInteger(r.universeId) && r.universeId > 0 ? String(r.universeId) : null;
  } catch { return null; }
}

function toast(text: string): void {
  injectStyle("rx-copied-style", CSS);
  document.getElementById("rx-copied")?.remove();
  const el = h("div", { id: "rx-copied", role: "status" }, text);
  document.body.append(el);
  clearTimeout(t); t = window.setTimeout(() => closeAnimated(el, { remove: true }), 1600);
}

let t = 0;
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (sender.id !== chrome.runtime.id || msg?.type !== "rx-copy") return;
  if (Number.isSafeInteger(msg.universeOf) && msg.universeOf > 0) {
    void universeOf(msg.universeOf).then(async (id) => {
      if (!id) return toast("Couldn't find the universe ID for this experience.");
      toast((await copy(id)) ? `Universe ID copied: ${id}` : "Couldn't copy. Click the page and try again.");
    });
    return;
  }
  if (typeof msg.text !== "string" || msg.text.length > 300) return;
  void copy(msg.text).then((ok) => toast(ok
    ? `${msg.what === "Link" ? "Link" : "ID"} copied: ${msg.text.length > 60 ? msg.text.slice(0, 57) + "…" : msg.text}`
    : "Couldn't copy. Click the page and try again."));
});
