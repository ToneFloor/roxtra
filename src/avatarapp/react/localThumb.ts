// ROXTRA: draws a saved outfit's card picture with the editor's own renderer when Roblox gives no thumbnail for it (most often a
// "content deleted" outfit: one of its items was taken down, so Roblox blocks the whole picture). Items Roblox no longer serves are left
// out, the rest is drawn as Roblox would wear it. One outfit is drawn at a time (each needs a WebGL scene), and each picture is kept for
// the life of the page, so scrolling back is instant.
import { API, Authentication, generateOutfitThumbnail, Outfit } from "roavatar-renderer";

const done = new Map<string, Promise<string | undefined>>();
let queue: Promise<unknown> = Promise.resolve();

const draw = async (auth: Authentication, outfit: Outfit) => {
    const r = await generateOutfitThumbnail(auth, outfit, [150, 150], "webp", 0.7).catch(() => undefined);
    return typeof r === "string" && r.startsWith("data:image/") ? r : undefined;
};

async function render(auth: Authentication, id: number, creatorId: number): Promise<string | undefined> {
    const outfit = await API.Avatar.GetOutfitDetails(id, creatorId).catch(() => undefined);
    if (!(outfit instanceof Outfit)) return undefined;
    const first = await draw(auth, outfit);
    if (first) return first;
    // A taken-down item makes the whole outfit fail: find the items Roblox no longer serves and draw the outfit without them
    const gone: number[] = [];
    await Promise.all(outfit.assets.map(async (a) => {
        const b = await API.Asset.GetAssetBuffer(`rbxassetid://${a.id}`).catch(() => undefined);
        if (!(b instanceof ArrayBuffer)) gone.push(Number(a.id));
    }));
    if (!gone.length) return undefined;
    const rest = outfit.clone();
    for (const g of gone) rest.removeAsset(g);
    return draw(auth, rest);
}

/** The outfit's picture drawn here, or undefined when it cannot be drawn (the card then shows the broken-avatar picture as before). */
export function localOutfitThumb(auth: Authentication, id: number | string, creatorId = 0): Promise<string | undefined> {
    const key = String(id);
    let p = done.get(key);
    if (!p) {
        p = queue.then(() => render(auth, Number(id), creatorId), () => undefined);
        queue = p.catch(() => undefined);
        done.set(key, p);
    }
    return p;
}
