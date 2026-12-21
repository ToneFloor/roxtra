// Recorded-response layer for avatar.roblox.com in headless tests.
// Why: logged out, avatar.roblox.com allows ~1 request per minute per IP, so a live test cannot click through
// outfits. The JSON files next to this module are REAL responses captured from Roblox on 2026-12-15 (public user 156).
// Everything else (profile page, thumbnails, catalog prices) stays live. Page 2 of the outfit list and the
// synthetic outfits it contains are MOCK (that user only has 5 outfits). Outfit details are the real v3 responses recorded the same day., labelled "Mock ..." so they are obvious.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const load = (n) => JSON.parse(fs.readFileSync(path.join(dir, n + ".json"), "utf8"));
const have = (n) => fs.existsSync(path.join(dir, n + ".json"));

export const MOCK_PAGE2 = [
  { id: 9000000001, name: "Mock Zebra", isEditable: true, outfitType: "Avatar" },
  { id: 9000000002, name: "Mock Quokka", isEditable: true, outfitType: "Avatar" },
  { id: 9000000003, name: "Mock Narwhal", isEditable: true, outfitType: "Avatar" },
];

/** stats.list / stats.details / stats.avatar count requests that reached the (mock) API. */
export async function installAvatarMocks(ctx, stats = {}) {
  const bump = (k) => (stats[k] = (stats[k] ?? 0) + 1);
  const json = (route, body, status = 200) => route.fulfill({
    status, contentType: "application/json", headers: { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true" },
    body: JSON.stringify(body),
  });
  // catalog prices: real rows recorded 2026-12-15. Logged out, catalog allows 10 requests/min per IP (shared with other
  // test runs), so a live run is flaky for reasons unrelated to the feature. Items the catalog did not return stay missing.
  await ctx.route("https://catalog.roblox.com/v1/catalog/items/details", (route) => {
    const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    bump("catalog");
    const want = new Set((route.request().postDataJSON()?.items ?? []).map((i) => i.id));
    const rows = load("catalog-details").data.filter((r) => want.has(r.id));
    return route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ data: rows }) });
  });
  await ctx.route("https://avatar.roblox.com/**", (route) => {
    const u = new URL(route.request().url());
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token" } });
    let m;
    if ((m = /^\/v1\/users\/\d+\/avatar$/.exec(u.pathname))) { bump("avatar"); return json(route, load("avatar-156")); }
    // the same worn look as v2 gives it: the recorded colour ids as hex
    if (/^\/v2\/avatar\/users\/\d+\/avatar$/.test(u.pathname)) {
      bump("avatar");
      const { bodyColors: _ids, ...rest } = load("avatar-156"), dark = "1B2A35";
      return json(route, { ...rest, bodyColor3s: { headColor3: "FDEA8D", torsoColor3: "FFAF00", rightArmColor3: dark, leftArmColor3: dark, rightLegColor3: dark, leftLegColor3: dark } });
    }
    if (/^\/v2\/avatar\/users\/\d+\/outfits$/.test(u.pathname)) {
      bump("list");
      const tok = u.searchParams.get("paginationToken");
      const first = load("list-156");
      if (tok === "P2") return json(route, { data: MOCK_PAGE2, paginationToken: "" });
      return json(route, { data: first.data, paginationToken: stats.noMore ? "" : "P2" });
    }
    if ((m = /^\/v3\/outfits\/(\d+)\/details$/.exec(u.pathname))) {
      bump("details");
      (stats.detailIds ??= []).push(Number(m[1]));
      if (have("outfit-" + m[1])) return json(route, load("outfit-" + m[1]));
      // outfits without a recorded response: a tiny synthetic one
      return json(route, {
        id: Number(m[1]), name: "Mock outfit", assets: [{ id: 607702162, name: "Roblox Baseball Cap", assetType: { id: 8, name: "Hat" } }],
        bodyColor3s: { headColor3: "FFCC99", torsoColor3: "111111", rightArmColor3: "FFCC99", leftArmColor3: "FFCC99", rightLegColor3: "FFCC99", leftLegColor3: "FFCC99" },
        scale: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, playerAvatarType: "R15",
      });
    }
    return route.continue();
  });
}
