// A stand-in community page, Communities list and Configure page, with the answers Roblox would give. Shapes from docs/port/specs/live-selectors.md.
export const ME = 10, GID = 609;
export const MINE = [[701, "Robin", 255, "Owner"], [609, "Redwing Works", 200, "Admin"], [602, "Lantern", 1, "Member"], [603, "Kettle", 1, "Member"], [604, "Suite X", 1, "Member"]];
const head = `<meta name="user-data" data-userid="${ME}" data-name="bob" data-displayname="Bob">`;
const row = ([id, name]) => `<a class="groups-list-item" style="display:flex;padding:8px" href="https://www.roblox.com/communities/${id}/x"><div class="groups-list-item-thumbnail"><img alt="" width="40" height="40"></div><div class="groups-list-item-name">${name}</div></a>`;
const side = `<div class="groups-list-sidebar" style="position:fixed;left:0;top:40px;width:327px;bottom:0;overflow:auto"><div class="groups-list-new"><h1 class="groups-list-heading">Communities</h1>
<div class="groups-list-items-container"><div><span>Primary</span><div>${row(MINE[0])}</div></div><div><span>My Communities</span><div>${MINE.slice(1).map(row).join("")}</div></div></div></div></div>`;
const whole = (body) => `<!doctype html><html><head><title>mock</title>${head}</head><body class="rbx-body dark-theme" style="margin:0;font:14px sans-serif">${body}</body></html>`;
export const listPage = whole(`${side}<div id="content" style="margin-left:340px"></div>`);
export const configPage = whole(`<div id="content" style="max-width:1100px;margin:0 auto"><a href="/communities/${GID}/x">Back to Community</a><h1>Configure</h1><div ng-view>Members</div></div>`);
export const errorPage = whole(`<div id="content"><h1>Something went wrong</h1></div>`);
export const accountPage = whole(`<div id="content"><h1>Settings</h1></div>`);

const games = [[1, "Zulu Obby", 1000], [2, "Alpha Tycoon", 234]].map(([id, name, placeVisits]) => ({ id, name, placeVisits, rootPlace: { id: id * 10 } })), hidden = { id: 4, name: "Secret B", placeVisits: 7, rootPlace: { id: 40 } };
const ROLES = [[2, "Member", 1, 4], [3, "Mod", 100, 1], [4, "Admin", 200, 1], [5, "Owner", 255, 1]].map(([id, name, rank, memberCount]) => ({ id, name, rank, memberCount }));
const mem = (id, name, r) => ({ user: { userId: id, username: name.toLowerCase(), displayName: name }, role: ROLES.find((x) => x.id === r) });
export const MEMBERS = [mem(ME, "Me", 4), mem(11, "Ada", 5), mem(12, "Ben", 3), mem(13, "Cy", 2), mem(14, "Di", 2)];
/** `log` gets every request ("GET groups/v1/..."), `writes` every one that changes something. `over`: other answers. */
export function routes(log = [], writes = [], over = {}) {
  const say = (f) => (q) => { const u = new URL(q.url()); log.push(`${q.method()} ${u.host.split(".")[0]}${u.pathname}${u.search}`); return typeof f === "function" ? f(q, u) : { json: f }; };
  const all = {
    "https://users.roblox.com/v1/users/authenticated": { id: ME, name: "bob" },
    "https://groups.roblox.com/v1/users/*/groups/roles*": { data: MINE.map(([id, name, rank, role]) => ({ group: { id, name, memberCount: id }, role: { id: rank, name: role, rank } })) },
    "https://groups.roblox.com/v1/user/groups/pending": { data: [] }, "https://users.roblox.com/v1/users": { data: [] },
    "https://groups.roblox.com/v2/groups?*": (_, u) => ({ json: { data: [{ id: Number(u.searchParams.get("groupIds")), created: "2014-10-31T12:00:00Z" }] } }),
    "https://groups.roblox.com/v1/groups/*/membership": { userRole: { role: ROLES[2] }, permissions: { groupMembershipPermissions: { changeRank: true, removeMembers: true }, groupManagementPermissions: { viewAuditLogs: true }, groupEconomyPermissions: { spendGroupFunds: true } } },
    "https://groups.roblox.com/v1/groups/*/settings": { areGroupFundsVisible: false },
    "https://groups.roblox.com/v1/groups/*/roles": { roles: ROLES },
    "https://groups.roblox.com/v1/groups/*/roles/*/permissions": { permissions: { groupMembershipPermissions: { changeRank: true } } },
    "https://groups.roblox.com/v1/groups/*/audit-log*": { data: [{ actor: { user: { userId: 11, username: "ada" }, role: { name: "Owner" } }, actionType: "RemoveMember", description: { TargetName: "spammer" }, created: "2026-12-01T10:00:00Z" }], nextPageCursor: null },
    "https://groups.roblox.com/v1/groups/*/users?*": { data: MEMBERS, nextPageCursor: null },
    "https://groups.roblox.com/v1/groups/*/users/*": (q) => { writes.push(`${q.method()} ${new URL(q.url()).pathname}${q.postData() ? ` ${q.postData()}` : ""}`); return { json: {} }; },
    "https://games.roblox.com/v2/groups/*/gamesV2*": (_, u) => ({ json: { data: u.searchParams.get("accessFilter") === "2" ? games : [...games, hidden], nextPageCursor: null } }),
    "https://games.roblox.com/v1/games/votes*": { data: [{ id: 1, upVotes: 9, downVotes: 1 }] },
    "https://games.roblox.com/v1/games?*": { data: [{ id: 1, name: "Zulu Obby", rootPlaceId: 10, playing: 12, visits: 1000, favoritedCount: 5 }] },
    "https://games.roblox.com/v1/games/*/favorites/count": { favoritesCount: 1 },
    "https://develop.roblox.com/v1/*": { data: [{ id: 1, name: "Zulu Obby", rootPlaceId: 10, isActive: true }, { id: 2, name: "Alpha Tycoon", rootPlaceId: 20, isActive: false }], nextPageCursor: null },
    "https://economy.roblox.com/v1/groups/*/currency": { robux: 12345 },
    "https://economy.roblox.com/v1/groups/*/revenue/summary/*": { itemSaleRobux: 300, pendingRobux: 100, groupPayoutRobux: -50 },
    "https://economy.roblox.com/v1/developer-exchange/info": { conversionPercent: 0.0038 },
    "https://apis.roblox.com/transaction-records/v1/groups/*": (_, u) => ({ json: { data: u.searchParams.get("transactionType") === "GroupPayout" ? [{ id: 1, transactionType: "GroupPayout", created: "2026-12-01T10:00:00Z", agent: { name: "ada" }, currency: { amount: 70 } }] : [], nextPageCursor: null } }),
    "https://apis.roblox.com/transaction-records/v1/users/*": { salesTotal: 100, groupPayoutsTotal: 50, purchasesTotal: -30 },
    "https://presence.roblox.com/*": { userPresences: [] }, "https://thumbnails.roblox.com/*": { data: [] },
    ...over,
  };
  // first match wins: the longer address is the more exact one
  return Object.fromEntries(Object.entries(all).sort(([a], [b]) => b.length - a.length).map(([k, v]) => [k, say(v)]));
}
const part = (tag, name) => `<ng-container><${tag}><div class="section"><h2>${name}</h2><div style="height:120px">${name}</div></div></${tag}></ng-container>`;
export const communityPage = whole(`${side}<div id="content" class="content" style="margin-left:340px"><div class="group-cover-photo-fullwidth" style="height:120px;background:#733"></div><div class="group-details">
<div class="group-profile-header"><div class="group-profile-header-info"><div><span>Redwing Works</span><div class="profile-header-details-owner-name">By Robin</div></div><div class="actions-container"><button class="contextual-menu-actions-btn" aria-label="More">...</button></div></div>
<div class="profile-insights-container" style="display:flex;gap:8px"><span>47.3K Members</span></div><div class="description-container"><pre>We build things</pre></div></div>
<div class="tab-content">${part("group-announcements", "Announcements")}${part("group-games", "Experiences")}${part("group-payouts", "Payouts")}</div></div></div>`);
