// Stand-in for a Roblox community page (class names and box positions from a real one, captured 2026-12-16): the fixed
// "Communities" list sits INSIDE .section next to the group header, placed by `left` against the viewport. Anything that
// makes .section a containing block (transform, filter, contain, content-visibility...) drags the list onto the header.
// No live page load.
// Guess: Roblox's rows link to their community (the folders feature reads the id from that link): the real markup was not captured.
const item = (n) => `<a class="groups-list-item" href="/communities/${100 + n}/community-${n}"><span class="groups-list-item-thumbnail"></span><div class="group-list-item-info">Community ${n}<div class="content-muted">${n * 7} members${n === 4 ? " • Owned" : ""}</div></div></a>`;
const html = (userId) => `<!doctype html><title>community</title>${userId ? `<meta name="user-data" data-userid="${userId}">` : ""}<style>
body{margin:0;font:14px sans-serif;background:#111;color:#eee}
#header{position:fixed;top:0;left:0;right:0;height:40px;background:#222}
#left-navigation-container{position:fixed;top:40px;left:0;width:280px;bottom:0;background:#1a1a1a}
.container-main{position:relative;margin-left:289px;padding-top:40px}
.content{margin-left:327px;padding:0 20px;max-width:629px}
.groups-list-sidebar{position:fixed;left:289px;top:40px;width:327px;bottom:0;background:#181818;overflow:auto}
.groups-list-item{display:flex;gap:8px;padding:8px}
.group-profile-header{display:flex;flex-direction:column;gap:16px;padding-top:24px}
.profile-insights-container{display:flex;gap:8px;flex-wrap:wrap}
.bg-surface-300{background:#333}.radius-circle{border-radius:999px}.padding-x-medium{padding-left:12px;padding-right:12px}.padding-y-xsmall{padding-top:4px;padding-bottom:4px}
.text-caption-medium{font:600 12px sans-serif}.content-muted{color:#aaa}.flex{display:flex}.items-center{align-items:center}.cursor-pointer{cursor:pointer}
.group-tabs{height:900px}
</style><body class="rbx-body dark-theme"><div id="wrap" class="wrap logged-in has-groups-list-sidebar">
<div id="header"></div><div id="left-navigation-container"><div class="left-nav"><nav><ul><li><a href="/home">Home</a></li><li><a href="/communities">Communities</a></li></ul></nav></div></div>
<main id="container-main" class="container-main"><div id="content" class="content"><div id="group-container"><div class="group-details-container">
<div class="section group-details-container-desktop-and-tablet new-list">
<div class="groups-list-sidebar"><div class="groups-list-heading">Communities</div><div class="groups-list-items-container">${[1, 2, 3, 4, 5, 6].map(item).join("")}</div></div>
<div class="group-profile-header"><div class="profile-header-details-names-container"><span class="profile-header-details-community-name">Test Community</span>
<span class="profile-header-details-owner-name">By <a href="#">Owner</a></span></div>
<div class="profile-insights-container"><button type="button" class="flex items-center bg-surface-300 radius-circle text-caption-medium padding-x-medium padding-y-xsmall cursor-pointer profile-insight-pill-button" style="border:none;color:inherit">2,529 Members</button></div>
<div class="description-container"><pre class="description-content">A community.</pre></div></div>
<div class="group-tabs">Home / Posts</div>
</div></div></div></div></main></div></body>`;
export const COMMUNITY_HTML = html(0);
/** Serves the stand-in for every /communities/<id>/... page. No redirects: Playwright does not route a redirect's target, so it would load live. */
/** `userId` makes it a signed-in page (the <meta name="user-data"> Roblox puts in the head). A page-level route beats the context-level one, so a test can switch account by routing again. */
export const routeCommunities = (target, userId = 0) => target.route(/^https:\/\/www\.roblox\.com\/communities\/\d+/, (r) => r.fulfill({ contentType: "text/html", body: userId ? html(userId) : COMMUNITY_HTML }));
/** True when the Communities list box and the group header box overlap (the bug). */
export const listOverlapsHeader = (page) => page.evaluate(() => {
  const a = document.querySelector(".groups-list-sidebar").getBoundingClientRect(), b = document.querySelector(".group-profile-header").getBoundingClientRect();
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
});
