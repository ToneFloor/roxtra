# Banned-user avatar in 3D: route probe (2026-12-15)

Subject: user 83410246 (banned, R6, 21 assets). All probes logged-out, headless Playwright `request` context, origin www.roblox.com, one request each.

## What Roblox returned [RUN]
| Probe | Result |
|---|---|
| `GET avatar.roblox.com/v1/users/{id}/avatar` | 200. R6, scales, `bodyColors` as BrickColor ids only (359), 21 assets with `currentVersionId`. |
| `GET avatar.roblox.com/v2/avatar/users/{id}/avatar` | 200. Same plus `bodyColor3s` hex (`AF9483`). Use this one for render bodies. |
| `GET thumbnails.roblox.com/v1/users/avatar-3d?userId=83410246` | 403 "Invalid authentication data provided". Also 403 for a non-banned id (1): the endpoint needs login now, not only Blocked. |
| `GET thumbnails.roblox.com/v1/assets-thumbnail-3d?assetId=8262568021` | 403, same message (needs login). |
| `GET thumbnails.roblox.com/v1/users/outfit-3d?outfitId=1` | 403, same. |
| `GET assetdelivery.roblox.com/v1/assetId/8262568021` | 200 body with error 401 "Authentication required to access Asset." Raw meshes need login. |
| `POST avatar.roblox.com/v1/avatar/render` (avatarDefinition + thumbnailConfig `{thumbnailId:3, thumbnailType:"3d", size:"420x420"}`) | 403 + `x-csrf-token`, then with token 401 code 9002 "Authentication token is missing". Rate limit when logged out: `1;w=60`. |

Conclusion: every 3D route needs a Roblox session. Logged-out, nothing 3D is reachable.

## How the others do it [SRC, behaviour only]
- RoGold 2.1.2 (`main-1.js`): banned/custom avatars go through `POST /v1/avatar/render` with `thumbnailType:"3d"`; re-POSTs every 1 s while `state` is `Pending` (max 20); `imageUrl` is a JSON `{camera{position,direction,fov}, aabb{min,max}, obj, mtl, textures[]}`; hashes map to `https://t{n}.rbxcdn.com/{hash}` with n = (31 XOR every char code) % 8; full URLs are used as is. Normal users use `GET /v1/users/avatar-3d` the same way. Renders with bundled three.js (OBJ+MTL loaders).
- RoValra 284a706: banned profile falls back to `POST /v1/avatar/render` with `thumbnailType:"2d"` (flat image); its 3D profile viewer uses the npm `roavatar-renderer` (three.js, rebuilds rigs from rbxm meshes, needs asset delivery = login).

## Chosen route
Route (a) with the viewer's own session: render the outfit as a 3D thumbnail (whole avatar, Roblox-composed, textured), fetch the OBJ/MTL/textures from the CDN, draw with a small hand-written WebGL viewer (no three.js; much less code than three + loaders). Logged-out or any failure: keep the item grid with a one-line note.
Proof limits: the CDN JSON/OBJ shape and polling are taken from RoGold's schema; the e2e exercises them only against mocks. The real logged-out run proves the fallback.

## Live check 2026-12-15 [RUN] (owner's logged-in Chrome; render request only, no account change)
`POST avatar.roblox.com/v1/avatar/render` with the exact body `renderBody()` builds, for the banned test user (v2 avatar: 20 assets): 200 `Pending`, `Pending`, then `Completed` on the 3rd poll (1.5 s apart). Response keys: targetId, state, imageUrl, version. `imageUrl` is a `https://t7.rbxcdn.com/...` URL to JSON with keys camera, aabb, mtl, obj, textures (6 textures). OBJ fetched from the hash URL: 2.8 MB, 22,167 vertices, 16,929 faces, groups like `g Handle1`; MTL: 7 materials, 7 `map_Kd`. AABB y 100.0..105.8 (model sits ~100 units up: viewer must centre on the aabb).
Note: OBJ `v` lines carry 7 numbers (`x y z r g b a`), not 3: the parser must take the first three and may use the rest as vertex colour.
Not yet seen: the viewer drawing this real model (needs the extension loaded in the owner's browser).
