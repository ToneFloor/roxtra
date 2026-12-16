// Stand-in for a Roblox profile page (class names from a real one, captured 2026-12-16): header, stats row, the "more" button with
// its About dialog (built anew on every click, like Roblox does), and the sections in Roblox's own order. No live page load.
const section = (cls, title) => `<div class="${cls}" style="margin-bottom:24px"><h2>${title}</h2><div class="profile-carousel" style="height:150px;background:#dde">${title} (Roblox)</div></div>`;
export const PROFILE_HTML = `<!doctype html><title>profile</title><body class="rbx-body light-theme" style="font:16px sans-serif;margin:0"><div class="profile-platform-container" style="width:970px;margin:auto">
<div class="profile-header-overlay"><div class="user-profile-header"><h1>Target</h1>
<div class="flex flex-nowrap" style="display:flex;gap:8px">${["28 Friends", "0 Followers", "0 Following"].map((t) => `<a class="radius-circle" href="#">${t}</a>`).join("")}</div>
<p>No bio yet</p><button class="more-btn" type="button">more</button></div></div>
<div class="profile-content">${section("profile-currently-wearing", "Currently Wearing")}${section("profile-favorite-experiences", "Favorites")}${section("profile-carousel", "Badges")}${section("profile-communities", "Communities")}</div></div>
<script>
document.querySelector(".more-btn").onclick = () => {
  const d = document.createElement("div"); d.className = "foundation-web-dialog-content"; d.style.cssText = "position:fixed;top:60px;left:200px;width:480px;background:#fff;padding:24px;z-index:9";
  d.innerHTML = '<button id="close">Close</button><div class="body"><div><span class="group-description-dialog-body-header">Bio</span><p>No bio yet</p></div></div>';
  document.body.append(d); d.querySelector("#close").onclick = () => d.remove();
};
</script></body>`;
export const routeProfiles = (target) => target.route(/^https:\/\/www\.roblox\.com\/users\/\d+\/profile/, (r) => r.fulfill({ contentType: "text/html", body: PROFILE_HTML }));
