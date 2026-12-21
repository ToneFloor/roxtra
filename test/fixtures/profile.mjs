// Stand-in for a Roblox profile page (class names from a real one, captured 2026-12-16): header, stats row, the "more" button with
// its About dialog (built anew on every click, like Roblox does), and the sections in Roblox's own order. No live page load.
const section = (cls, title) => `<div class="${cls}" style="margin-bottom:24px"><h2>${title}</h2><div class="profile-carousel" style="height:150px;background:#dde">${title} (Roblox)</div></div>`;
// Roblox's own Communities carousel and Friends section as captured live on 2026-12-16: the arrow's top/bottom are the vertical middle
// of the WHOLE 248px card (thumbnail + text); the shipped fix centres it on the 152px thumbnail instead.
const communities = `<div class="profile-communities" style="margin-bottom:24px"><div class="profile-carousel"><div><div><a class="items-center inline-flex" href="#"><h2 class="content-emphasis text-heading-small padding-none inline-block">Communities</h2></a></div>
<div style="position:relative"><div style="display:flex;gap:12px;overflow:hidden">${Array.from({ length: 9 }, (_, i) => `<div id="collection-carousel-item" style="flex:none;width:152px;height:248px"><span class="thumbnail-2d-container base-tile-thumbnail radius-medium" style="display:block;width:152px;height:152px;background:#c9ccd3"></span><div>Community ${i}</div></div>`).join("")}</div>
<div class="scroll-arrow next" role="button" tabindex="0" style="position:absolute;inset-block:calc((100% - 40px)/2);right:-20px;width:40px;height:40px;border-radius:50%;background:#202227;color:#fff;display:flex;align-items:center;justify-content:center;opacity:.9;z-index:5">&rsaquo;</div></div></div></div></div>`;
const friends = `<div class="react-friends-carousel-container" style="margin-bottom:24px"><div class="container-header people-list-header"><a class="items-center inline-flex" href="#"><h2 class="content-emphasis text-heading-small padding-none inline-block">Friends<span class="friends-count">(9)</span></h2></a></div>
<div style="display:flex;gap:16px">${Array.from({ length: 9 }, (_, i) => `<div style="width:92px;text-align:center"><span style="display:block;width:90px;height:90px;border-radius:50%;background:#c9ccd3"></span>Friend ${i}</div>`).join("")}</div></div>`;
// `me`: the signed-in viewer. Roblox writes it into every page, and that is where ROXTRA looks first. Unset or 0: no such tag.
export const fixtureOpts = { friends: true, me: 0 }; // false: Roblox shows no Friends section on this profile (seen live 2026-12-16)
const profileHtml = () => `<!doctype html><title>profile</title>${fixtureOpts.me ? `<meta name="user-data" data-userid="${fixtureOpts.me}" data-name="viewer" data-displayname="viewer">` : ""}<style>.radius-circle{display:inline-flex;align-items:center;height:32px;padding:0 12px;border-radius:99px;background:#e3e5e8;color:#202227;font:600 14px sans-serif;text-decoration:none}</style><body class="rbx-body light-theme" style="font:16px sans-serif;margin:0"><div class="profile-platform-container" style="width:970px;margin:auto">
<div class="profile-header-overlay"><div class="user-profile-header"><h1>Target</h1>
<div class="flex flex-nowrap" style="display:flex;gap:8px">${["28 Friends", "0 Followers", "0 Following"].map((t) => `<a class="radius-circle" href="#">${t}</a>`).join("")}</div>
<p>No bio yet</p><button class="more-btn" type="button">more</button></div></div>
<div class="profile-content">${section("profile-currently-wearing", "Currently Wearing")}${section("profile-favorite-experiences", "Favorites")}${section("profile-carousel", "Badges")}${communities}${fixtureOpts.friends ? friends : ""}</div></div>
<script>
document.querySelector(".more-btn").onclick = () => {
  const d = document.createElement("div"); d.className = "foundation-web-dialog-content"; d.style.cssText = "position:fixed;top:60px;left:200px;width:480px;background:#fff;padding:24px;z-index:9";
  d.innerHTML = '<button id="close">Close</button><div class="body"><div><span class="group-description-dialog-body-header">Bio</span><p>No bio yet</p></div></div>';
  document.body.append(d); d.querySelector("#close").onclick = () => d.remove();
};
</script></body>`;
export const routeProfiles = (target) => target.route(/^https:\/\/www\.roblox\.com\/users\/\d+\/profile/, (r) => r.fulfill({ contentType: "text/html", body: profileHtml() }));
