// Adapted from RoAvatar (GPL-3.0) src/website/shared.ts@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
// The renderer's FETCH_FUNC: *.roblox.com API calls go through ROXTRA's worker (src/background/avatarFetch.ts, which only accepts this
// extension page and only https *.roblox.com URLs), like RoAvatar's own background fetch. Anything else (Roblox's CDN) is fetched here.
// RoAvatar's own server (api.roavatar.net) is not contacted at all.

const isApi = (u: string) => { try { const x = new URL(u); return x.protocol === "https:" && /(^|\.)roblox\.com$/.test(x.hostname) && x.hostname !== "contentdelivery.roblox.com"; } catch { return false; } };

export const fetchFunc = async (input: URL | RequestInfo, init?: RequestInit): Promise<Response> => {
    const first = await fetchOnce(input, init)
    // a failed read is tried once more (what the renderer's own API_REQUEST_RETRY did, now off so writes are never sent twice)
    const method = (init?.method ?? "GET").toUpperCase()
    if (method === "GET" && !first.ok && (first.status >= 500 || first.status === 429 || first.status === 0)) return fetchOnce(input, init).catch(() => first)
    return first
}

const fetchOnce = async (input: URL | RequestInfo, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : input.toString()
    if (!isApi(url)) return fetch(input, init)
    const headers = init?.headers ? Object.fromEntries(Array.from(new Headers(init.headers).entries())) : undefined
    const body = typeof init?.body === "string" ? init.body : undefined
    const result = await chrome.runtime.sendMessage({ type: "rxav-fetch", url, method: init?.method ?? "GET", headers, body }) as
        { status: number, headers: Record<string, string>, text: string, b64?: string } | undefined
    if (!result) return new Response("{}", { status: 500 })
    // a Response cannot carry 1xx / 204-with-body etc.: keep what the constructor accepts
    const status = result.status >= 200 && result.status <= 599 ? result.status : 500
    const payload = result.b64 ? Uint8Array.from(atob(result.b64), (c) => c.charCodeAt(0)) : result.text
    return new Response([101, 204, 205, 304].includes(status) ? null : payload, { status, headers: result.headers })
}
