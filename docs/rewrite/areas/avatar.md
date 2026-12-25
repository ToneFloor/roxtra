# Area: Avatar page and 3D editor (`avatar`)

> Written before and during the rewrite. `src/shared`, `src/content`, `src/background`, `src/options`, `src/avatarapp`, `src/assets`, `test/unit` and line numbers in `scripts/` are 0.8.0's: look in tag `v0.8.0`.

Written from the 0.8.0 source at commit 8921a19. Paths are under `src/` unless they start with `test/`, `docs/` or `next/`.

Proof words: **ran** = executed here. **read** = seen in the code, not executed. **guess** = neither. No test suite and no browser was run for this spec.

"Full editor" = `avatar.studio`, the framed page in `avatarapp/`. "Classic tools" = everything that works on top of Roblox's own editor.

## 0. Objections to the brief

**Decided since** (docs/rewrite/DECISIONS.md): the full editor gets the Tools menu (1), `avatar.aved` stays and is off by default (2, 5), the 3D viewer lives here (7). Item 6 went to `catalog-buying`. The text below is the original.

1. **Most promised avatar tools cannot be reached by default. [read]**
   - `avatar.studio` is on. `content/pages/avatar.ts:76-83` then opens the full editor and never starts `classic()`.
   - So these do nothing until the user picks "Use Roblox's editor" or the full editor fails: stacking accessories, quick tools, Advanced, tab wrapping, outfit repair, Plus prices, the ROXTRA tab, and the `#rx-ugc` link.
   - Set-up of the outfit rotator and of outfits per game lives in that tab too. A user who turns those settings on finds no screen for them.
   - Proposal: keep every id and default, and open the same tools from a "Tools" menu inside the full editor (section 5.3). Nothing new is promised; it makes the promised things reachable.
2. **There are three editors for one job.** Roblox's editor plus `aved` (75 KB), the ROXTRA tab (127 KB) and the full editor (2.1 MB).
   - Each has its own list of outfits, own emote list, own worn list and own way to save.
   - Simplest build: one look model, one writer, one set of lists, three thin screens. That is this design.
   - A simpler build still is to drop `avatar.aved` (off by default, most of it exists in the full editor). That breaks "every setting stays", so I keep it. **Owner decision, not mine.**
3. **"Post effects load only when switched on" is only partly possible. [ran + read]**
   - The old 3D package (gone since December 2026) always drew through its effect composer, even with effects off.
   - Only the ambient occlusion pass, the bloom and SMAA effects and the exporter can leave the start. That was measured (section 5.2).
4. **"Twice as light" holds for the start, not for `app.js` alone.** The renderer itself is 1.12 MB after every safe cut. The start halves because React, the second three.js and Draco go away too.
5. **FEATURES.md is wrong in two places.** It says the ROXTRA avatar editor (`avatar.aved`) is on by default; it is off. It has no line at all for the full editor, which is on. Comments in `content/avatarApp.ts:2` and `content/pages/avatar.ts:73` call the full editor "default OFF".
6. **`shared/combo.ts` is not avatar code.** It reads keyboard shortcuts for Power Search. Its only users are `powersearch.ts`, `powersearchCfg.ts` and `content/powersearch.ts`. Hand it to `catalog-buying`.
7. **The 3D viewer sits in the wrong area.** See section 6: today's split makes `items` and `avatar` import each other, which plan decision 1 forbids.
8. **The old browser tests do not match the shipped defaults.** Six suites test classic tools and never turn `avatar.studio` off: `avatareditor`, `avatargrid`, `aved`, `avside`, `avtabs`, `outfitrepair`. On a fresh profile they start in the full editor. Whether they pass today is unknown. They need one run on the PC before they count as a baseline.

## 1. Features

24 settings. One of them, `avatar.ugcTester`, is run by `catalog-buying`. Default in brackets. "Writes" = can change the account, only after a click.

### On `/my/avatar`, full editor

- `avatar.studio` (on, writes): the full editor in place of Roblox's. Its tools:
  1. Live 3D preview: turn, zoom, pan, recenter, jump, look at camera.
  2. Worn items: click takes off, View opens the item page, background tile, add by link or id.
  3. Move, rotate, scale and reset an accessory, with handles in the preview.
  4. Layered clothing order.
  5. Skin colour per part, palette and own colour.
  6. R6 / R15 and body scales.
  7. Head shape and facial animation.
  8. Makeup, animations, mood, background, spawn effect.
  9. Emote slots (written at once, not on Save).
  10. Inventory, Marketplace and Favorites with search, filters and sort.
  11. Outfits: create, wear, update, rename, delete, see contents.
  12. Avatars saved on this device, with file export and import.
  13. Published looks: publish and delete (Roblox asks for Premium 1000+ or Plus).
  14. View Others: another user's avatar and outfits.
  15. Profile Picture: camera, emote, save.
  16. Screenshot Mode: pose, camera, light, scene, picture export up to 4096 px.
  17. Roblox Thumbnail: a 720 px render with download.
  18. Undo, redo, Save as one request.
  19. "Continue last outfit?" after a crash or close.
  20. Cart: which worn items are not owned, and what they cost. **It never buys.**
  21. Settings: effects, clothing quality, mute, counters, recovery, "Use Roblox's editor", credits.

### On `/my/avatar`, over Roblox's editor

- `avatar.wrap` (on): all category tabs visible, wrapped in rows.
- `avatar.repair` (on, writes after a confirm): outfits with deleted items get a badge, a real picture and "Wear the rest".
- `avatar.gridMulti` (on, writes): Roblox's own clicks stack accessories instead of swapping.
- `avatar.quick` (on, writes): save, update, copy ids, wear by id, R6 / R15, redraw, under the preview.
- `avatar.advanced` (on, writes): the same Advanced panel as its own link. Only used when `avatar.quick` is off.
- `avatar.aved` (off, writes): staged editor around a 3D preview.
  - `aved.gizmo` (on), `aved.wear` (on), `aved.recent` (on).
- `avatar.tools` (on): the ROXTRA tab with Summary, Outfits, Items, Thumbnail.
  - `avatar.studio3d` (on): 3D preview in that tab.
  - `avatar.accessoryCap` (20, 1 to 64): limit for plans.
  - `avatar.wearOutfit` (off, writes): Wear in the outfit list.
  - `avatar.saveOutfit` (off, writes): Save and Replace outfit.
  - `avatar.multiEquip` (off, writes): Wear plan, layer order and Outfit roller.
  - `avatar.bodyAdvanced` (off, writes): scales, colours, type.
  - `avatar.emotes` (off, writes): eight emote slots.
  - `avatar.thumbnailCamera` (off, writes): apply or reset the profile camera.
  - `avatar.rotator` (off, writes on a timer): change outfit every 5 minutes to 24 hours while a Roblox tab is open. A badge with Stop shows on every page.
  - `avatar.outfitPerGame` (off, writes after a confirm): outfit offer on Play, on `/games/<id>`.
- `avatar.ugcTester` (on): `catalog-buying` owns the tester. I only open it, from the tools and from `#rx-ugc`.

### Elsewhere

- `items.wear` (off, writes): Wear / Take off on item pages (`items` gives the row).
- `profile.viewOutfits` (on): "View outfits" on profiles, in the header and in Roblox's menu.
- Emote preview on cards and item pages. Settings belong to `items` and `catalog-buying`.
- Outfit lists inside the profile inventory and the hover card. Settings belong to `profile` and `home-friends`.

### Compared with FEATURES.md and the parity list

- In FEATURES.md, not reachable by default: see 0.1. Default wrong: see 0.5.
- In the code, not in FEATURES.md: the full editor and all its tools; export and import of device avatars; Screenshot Mode; View Others; published looks; look codes have only half a line.
- RoValra has, we do not: removing Roblox's R6 warning, body categories on profiles, download of an avatar picture. The rewrite promises no new features, so these stay out. The Roblox Thumbnail tool already covers the user's own picture.
- "Partial" rows in that list (sticky avatar, grid filters, quick outfits on a game page, 3D on profiles) stay partial.

## 2. Data

### Saved (shapes must not change)

- `localOutfits` (chrome local, **no prefix, not per account**): up to 1000 entries of `{name, id, creator, date, image?, buffer, bg}`. `buffer` is base64 of the renderer's own outfit format. `image` is a 150 px webp data URL.
- `rxav.recovery-outfit`: one such entry or `null`.
- `rxav.s-postprocessing` (false), `rxav.s-rbfquality` (false), `rxav.s-mute-sounds` (false), `rxav.s-show-accessory-counter` (false), `rxav.s-recovery-outfit` (true). `rxav.s-moved`: not a setting; there after the first drag in 3D, so the hint about it is not shown again.
- `roxtra.outfitRotator@<uid>`: `{enabled, userId, outfitIds (2-100), intervalMinutes (5-1440), lastRotatedAt, lastOutfitId, lastOutfitName, lastResult, claim}`.
- `roxtra.gameOutfits@<uid>`: place id to `{default?, R6?, R15?}`. An old plain number means `default`.
- Old keys without `@<uid>` move once. The owner is the account stored in the rotator, else the signed-in one (`shared/userStores.ts:45-56`, owned by `profile`).
- `roxtra.outfitRepair.img` per account and session `rx.outfitRepair.img`: repaired pictures, one day.
- Page storage: local `rx.aved.wear`; session `rx-avapp-roblox`, `rx.reveal.chain`, `rx.reveal.cool` (the last two belong to `profile`).
- Export file `localOutfits.json`: an array of the same entries. Import merges by name and date.
- Look code: text starting `RXA1~`.
- Links: `/my/avatar#rx-ugc` and `#rx-ugc=<ids>`, `/users/<id>/profile#rx-outfits`, `#rx-outfit-<id>`.

### Messages

- Full editor frame to page: `{rxav: "ready" | "fail" | "saved" | "roblox", why}`. Target is `https://www.roblox.com` only.
- Frame to worker: `rxav-fetch` `{url, method, headers, body}`; answer `{status, headers, text, b64?}`.
- Page to worker: `rx-open-tabs`, at most 25 plain catalog links.
- Between the page-world script and ours: events `rx-gm-5c1e83-x` and `rx-gm-5c1e83-p`.
- Locks: `roxtra-outfit-rotator`, `roxtra-outfit-rotator-state`.

### Roblox requests, on `avatar.roblox.com`

| Request | For | Quirks |
|---|---|---|
| GET `v2/avatar/avatar` | own look | hex colours, item extras |
| GET `v4/avatar?selectionTypes=0..6` | full editor load, thumbnail camera (`=4`) | |
| GET `v4/avatar/users/{id}`, `v2/avatar/users/{id}/avatar` | other users | |
| GET `v1/avatar-rules` | limits, adjust bounds, palette | cache 1 h |
| GET `v2/avatar/users/{id}/outfits` | outfit lists | 50 per page; the full editor asks for 1000 and reads page 1 only |
| GET `v3/outfits/{id}/details`, `v4/outfits/{id}/details` | one outfit | the scale field is `scale`, not `scales` |
| GET `v1/avatar-inventory` | recent, owned, head shapes | `nextPageToken`. `sortOption` `recentAdded` or `recentEquipped`: the second took over from `v1/recent-items/all/list`, which is gone (404, seen 2026-12-24). Kinds 56, 57, 58: 400 for the whole list |
| GET `v1/game-start-info?universeId=` | R6 or R15 forced | |
| POST `v2/avatar/set-wearing-assets` | wear | **200 with `invalidAssetIds` means refused**. Layered items need `meta.order` |
| POST `v2/avatar/set-body-colors`, `v1/avatar/set-scales`, `v1/avatar/set-player-avatar-type` | body | type 1 = R6, 3 = R15 |
| PATCH `v4/avatar` | Save, emotes, thumbnail camera | needs `success: true`. More than 3 hats allowed |
| POST `v3/outfits/create`, PATCH `v3/outfits/{id}` | save, overwrite | `outfitType: 1` |
| POST `v4/outfits/create`, PATCH `v4/outfits/{id}`, POST `v1/outfits/{id}/delete` | full editor outfits | |
| POST and DELETE `v1/emotes/...` | full editor emote slots | one request per slot |
| POST `v1/avatar/thumbnail-customization`, `redraw-thumbnail` | full editor camera | distance -1 = legacy camera |
| POST `v1/avatar/render` | pictures and 3D | changes nothing. One uniform scale; bad extras give 400; `Pending` is polled, about 25 s; 429 is common and never repeated at once |

### Roblox requests, elsewhere

- `catalog`: item details (120 per call), search (120 per page), navigation menu, favorites (queued at 1 per second).
- `apis`: looks (list, read, create, delete), avatar widgets, user search, Plus state.
- `inventory`: owned check, owned lists. `users`: signed-in user, names. `premiumfeatures`: Premium tier. `economy`: item details as a fallback.
- `thumbnails`: 100 per batch. An outfit answer `Blocked` means deleted items. `asset-thumbnail-animated` for emote clips, without login.
- `assetdelivery` and `rbxcdn.com`: item files, without login.
- Write shield today: `assertAllowedStep` (`shared/avatareditor.ts`) lets through only the classic writes above. The full editor bypasses it (P5).

## 3. Rules and edge cases

Test names: `e:` = `test/e2e-<name>.mjs`, `u:` = `test/unit/<name>.test.mjs`. "asserted" means a test checks it, not that it passes today.

**Reading and writing**
- Opening any editor writes nothing. `e:accadjust` 141, `e:aved` 182, `e:avatareditor` 266, `e:avside` 104
- Full editor Save: one request with only the changed parts; nothing sent when nothing changed. `e:accadjust` 188-196 (items only; colours, scales, type and background: untested)
- 403 on Save: the same body again with the new token, once. `e:accadjust` 188, `u:gridmerge` 189-211
- Wear an outfit: type, colours, items, scales, in that order. `e:avatareditor` 293-297, `u:avatareditor` 103-107
- Wear stops at the first request that throws, but **goes on after an item refusal** (`shared/avatarwear.ts:29` uses `continue`). Untested.
- Any `invalidAssetIds` is shown as a failure with the item names. `e:avatareditor` 369, `u:avatareditor` 125-130
- An empty `{}` answer counts as worn (`u:avatareditor` 128). Nothing reads it back.
- Every classic write checks the account fresh first. `e:avatareditor` 596 (rotator only), others untested
- Outfit update keeps the name and sends the current look. Name: `e:avside` 130; body: `e:avatareditor` 323 only
- Outfit names: empty and over 100 characters refused. `u:avatareditor` 122
- Unknown hosts, look-alike hosts, outfit delete: blocked in classic code. `u:avatareditor` 116-121, `u:thumbcam` 57-63

**Items**
- 10 accessories and 10 layered in Roblox's grid; the plan goes to `avatar.accessoryCap`. `u:gridwear` 17-49, `e:avatareditor` 363
- Hats, hair, face, neck, shoulder, front, back, waist and layered stack. Shirts, pants and bodies swap. `u:gridwear` 28-49, `e:avatargrid` 140-179
- At the limit, Roblox's own swap is honoured. `u:gridmerge` 42-58, `e:avatargrid` 198
- Roblox's editor sends its whole stale list. We correct it from the real one, in the same request. `e:avatargrid` 137-161
- The clicked card counts for 4 s; a same-body repeat within 5 s of a 403 is Roblox's retry. `u:gridmerge` 170-211
- Two fast clicks both stay. `e:avatargrid` 167
- New layered items go outermost; hair is order 13. `u:avatareditor` 76-99, `e:avatareditor` 352
- Adjust bounds come from `avatar-rules` and are clamped, also on Save. `u:gridwear` 68-77, `u:aved` 64-77, `e:avatargrid` 252
- Number boxes in the full editor refuse a value out of range. `e:accadjust` 178
- Scales outside the range are refused, not clamped. Colours outside the palette are refused. `u:avatareditor` 133-159
- Facial animation only on a dynamic head. `u:aved` 53-61
- R6 has no run or swim; walk plays. Untested

**Prices**
- Off sale with price 0 is never "free". A Limited costs its cheapest listing. Unknown is never 0. Body parts are not counted. `u:avatareditor` 29-46, `u:outfits` 20-84, `e:avatareditor` 180-186

**Deleted items**
- Broken only on Roblox's exact marker name or a `Blocked` picture. `Pending` and `Error` are not proof. `u:brokenoutfit` 29-38
- Only cards on screen are checked, in batches. Healthy cards keep Roblox's click. `e:avtabs` 186-218
- A failed picture is asked for again later. The old file header says so; untested.

**Rotator**
- Only a real `true` starts it. It needs 2 outfits. `u:avatareditor` 314-350
- After opening a page it waits 20 s plus up to 5 s. An overdue change never fires on load. `e:avatareditor` 573-581
- One tab acts: lock, then a claim that goes stale after 60 s. Arithmetic: `u:avatareditor` 322-342. Two real tabs: untested
- Another account signed in: it turns itself off and wears nothing. `e:avatareditor` 596

**Outfit per game**
- Play is held only when this game has an outfit and you wear something else. `e:avatareditor` 641-658
- "Play without changing", Cancel and Escape never wear anything. `e:avatareditor` 645-656
- If Roblox forces R6, the R6 slot is used. `e:avatareditor` 655

**Page behaviour**
- Roblox's editor is hidden, never removed. A failure or 30 s of silence brings it back with a note. `e:accadjust` 128, 220
- "Use Roblox's editor" keeps the setting on, for this visit only. After a Save it reloads once. `e:accadjust` 202-212
- If Roblox's layout is missing, `avatar.aved` gives up and touches nothing. `e:aved` 377
- Escape closes Roblox's profile menu after "View outfits". `e:viewoutfits` 68
- The outfit link is read before Roblox rewrites the address. `e:outfits` 163 (weak)
- Script clicks do nothing: proven for `aved` Save, quick Save and Advanced Remove only.
- Emote preview: 403, a still clip, a wrong target or a look-alike host shows nothing; 429 is passed on. `u:emotePreview` 87-100

## 4. Known problems

Line numbers checked at 8921a19. All **read** unless marked.

### Can lose an avatar, an outfit or saved data

- **P1. An answer we cannot read becomes an empty avatar.** `lookFromAvatar` turns any odd 200 into "no items" (`shared/avatareditor.ts:88-91`; `lookFromOutfit` too). `planOutfit`, `planLook`, `wearApi.readWorn` and `aved.saveOutfit` then plan writes from it. **[ran]** with the old functions and five odd answers (`null`, `{}`, an error body, a renamed field, ids as text): each was read as 0 items, and adding a hat planned a write with only that hat. An outfit answer of `{}` planned "wear nothing". Same class as B2 in `mcp.md`.
- **P2. Save in the full editor does not check the account** (`avatarapp/rxSave.ts:37-58`). Switch account in another tab, press Save, and the old avatar lands on the new account.
- **P3. `aved` and the full editor save over newer changes.** `aved.ts:199-206` sends its whole draft with no fresh read. A hat added in another tab disappears.
- **P4. A four-step wear can stop half way** (`shared/avatarwear.ts:18-41`). The user is left with new colours and old clothes. The report lists steps, but offers no way on or back.
- **P5. The full editor's other writes have no shield.** Outfit delete, overwrite, looks and emotes go through a worker route that allows any `roblox.com` address with POST, PATCH or DELETE (`background/avatarFetch.ts:6-20`).
- **P6. Outfits per game are written without a lock** (`shared/avatarstore.ts:60-67`). Two tabs lose one change. The rotator next to it does lock.
- **P7. Device avatars: whole list written from memory, not awaited, no error shown** (`avatarapp/react/localOutfitCategory.tsx:226-291`). Two open editors erase each other. A full disk loses the entry in silence.
- **P8. Late first answer wipes early edits** (`avatarapp/react/avatarPreview.tsx:475-520`). A slow bundle answer also replaces a newer click (`categoryShared.ts:54-187`).
- **P9. Save can be greyed out with unsaved work.** Save, undo, edit again: the history number matches the saved one (`saveButton.tsx:33`, `:54`).
- **P10. Text without digits in the "Asset ID" box reloads the frame** and drops all edits (`gpose.tsx:104-106`).
- **P11. A legacy profile camera is shown as custom**, and Save then overwrites it (`thumbnailAdjustment.tsx:566-603`).
- **P12. The crash copy is cleared when a Save ends**, even if the user edited meanwhile (`saveButton.tsx:66`).
- **P13. Two whole-list writes can overlap.** The Advanced panel and quick tools each have their own `busy` flag (`avatarGrid.ts:42`, `avatarSide.ts:73`).

### Guards

- **P14. "Start rotating" accepts a script click** (`content/avatareditor.ts:1059`; compare `:218`, which checks). The panel is in Roblox's page, so a page script can press it. Needs `avatar.rotator` on.
- **P15. Any script on roblox.com can frame the full editor** and lay something over it. The page is web-accessible, and only Save checks for a real click. Scripts cannot press inside the frame; a tricked user can.
- **P16. A forged but well-formed `rx-gm-5c1e83-p` event** is accepted as the worn list for the marks (`pages/avatar.ts:145-151`). It changes marks, not writes.

### Wrong results

- P17. "Try & Buy In-Game" does nothing: the button it presses does not exist (`buyItems.tsx:194-201`). A missing price shows as Free (`:110`). A failed owned check counts as owned (`:76`). Against plan decision 15.
- P18. Emote equip shows success even when Roblox refuses (`emoteCategory.tsx:117`, `:167`).
- P19. Failed loads show nothing or vanish: Marketplace error disappears at once (`App.tsx:281`), wear errors are silent (`categoryShared.ts`).
- P20. Search text goes into the address unescaped: "black & white" searches "black ".
- P21. Typing a width saves the depth of the old width (`scaleCategory.tsx:52`, `:70`).
- P22. One failed read of `avatar-rules` is kept for the visit in the ROXTRA tab (`content/avatareditor.ts:178`). `wearApi.ts` retries.
- P23. Play mode is skipped after an outfit offer, because Play is pressed again by script (also in `servers.md`).
- P24. In the outfit compare view, prices are fetched after the tiles are drawn and never shown (`shared/outfitView.ts:254-264`).
- P25. Screenshot file names carry a wrong date; the emote keeps playing after closing.

### Slow or wasted

- P26. **Start of the full editor: 2,860,102 bytes of script** before the avatar shows: `app.js` 2,139,954 and `draco_decoder.js` 720,148, the latter blocking. **[ran: build]**
- P27. `three.js` ships twice: 311,335 bytes for one import in our own files. **[ran]**
- P28. Two loops always run: a 60 per second timer and an endless frame loop, also when idle. Each tick describes the whole avatar again.
- P29. Failed lists retry at once, forever (`marketplaceCategory`, `lookCategory`, `itemCategory`, `thumbnailAdjustment`).
- P30. The closed Profile Picture panel loads **every** owned emote and its picture at start (`thumbnailAdjustment.tsx:315`, `itemCategory.tsx:486`).
- P31. Every keystroke redraws the whole app, adds two listeners that never leave and applies the whole avatar again (`avatarPreview.tsx:130`, `:138`).
- P32. No list draws only what is visible. Each card adds a document listener.
- P33. Undo history has no limit. Every slider redraws 30 times a second.
- P34. `avatarApp.ts:68-73` watches the whole page for changes as long as the editor is open.
- P35. Classic tools look for their place with timers (400 to 700 ms, up to 40 tries) and again after every click. Their listeners stay when a setting goes off.
- P36. `avatar-main.js` reads Roblox's answers in the page even when stacking is off.

### Duplicate work

- Item type sets in 6 files; rules cache ×2; outfit list loader ×4; owned emotes ×3; preview wrappers ×3; copy-to-clipboard fallback ×3; worn marks ×2; stable JSON ×2.
- The same helpers are bundled again into `avatar-studio`, `avatar-aved`, `avatar-grid`, `avatar-outfits`, `outfitrotator-ui`, `outfitpergame-ui` and `viewoutfits-ui`: 373 KB of files together.

## 5. New design

### 5.1 Files (all in `src/features/avatar/`)

```
public.ts       small typed door for other areas (section 6.4)
settings.ts          my settings
editor.feature.ts    /my/avatar: opens the full editor
*.feature.ts         one per classic tool, plus rotator, per game, View outfits
stack.early.ts       page-world part of stacking (under 2 KB)
worker.ts            the frame's requests, open tabs
build.mjs            builds app/ with the renderer plugin
public/              the avatar assets
look/                pure, no page, no requests
  model.ts           one Look type; read strictly or fail
  plan.ts            stack, swap, limits, layers, adjust bounds, diff
  cost.ts  code.ts   prices; RXA1~ codes
  scales.ts colors.ts emotes.ts camera.ts repair.ts
api/
  read.ts            avatar, rules, outfits, inventory, emotes
  write.ts           the only file that changes the account
  render.ts          pictures and 3D, one queue
  allow.ts           table of allowed writes, shared with the worker
stores/              rotator, per game, device avatars, recovery
classic/             wrap, repair, stack (page world), side, staged (aved)
tools/               outfits, plan, roller, body, thumbnail, emotes, rotator, games
play/                per-game offer, rotator runner
profile/             View outfits, outfit panel
emote/               emote preview
app/                 the framed editor
  host.ts            frame, handshake, fallback
  shell.ts           layout, preview, worn list, Save, undo
  engine.ts          the only file that touches the renderer
  source/            inventory, marketplace, favorites, looks, others, device
  tool/              adjust, layers, head, colour, scale, picture, screenshot, cart
```

- Target: no file over 300 lines. No React, react-tooltip or floating-ui. No new package.
- Credits: only the libraries (CREDITS.md). RoGold, RoAvatar and roavatar-renderer are gone since December 2026: own editor files, own 3D engine (`avatar-editor.md`, `../CLEANROOM.md`). What this page says about "the renderer" is about the old one.

### 5.2 Size and start of the full editor

> Written for the old 3D package. Since December 2026 ROXTRA has its own engine: `avatar-editor.md`, "The 3D engine".

Measured here with the repo's own bundler, sizes only; the cut renderer has **not** been run in a browser.

| Part | Now | New | When |
|---|---|---|---|
| Our app, React and helpers | 398 KB | about 120 KB shell **[guess]** | first |
| Renderer with its own three.js | 1,430 KB | **1,123 KB [ran]** | after the shell shows |
| Second three.js | 311 KB | 0 | never |
| Draco | 720 KB | 720 KB | first Draco mesh |
| Occlusion, bloom, SMAA | in renderer | about 270 KB | effects setting on |
| Model exporter | in renderer | 0 | never: no tool uses it |
| Screenshot, picture, looks, others, cart | in app | 5 to 25 KB each **[guess]** | when opened |

- **Start: 2,860 KB becomes about 1,243 KB, 43%.** The first usable screen needs about 120 KB of it.
- Compressed renderer: 446 KB becomes 290 KB **[ran]**. This matters for the download, not the start.

How:

1. **A build plugin edits the renderer's file.** It has clear section markers (117 of them). The plugin exports its own three.js for our code, replaces the effect calls with a loader and drops the exporter. It **fails the build** when a marker is missing or the package version is not 1.11.1.
2. **Draco on demand.** The renderer only checks that `DracoDecoderModule` exists, then awaits it (`dist/index.js:44773-44774`, `:44863`). A tiny stand-in that loads the real file on first call needs no patch.
3. **Shell first.** Layout, Roblox's 2D picture and the worn list show while the renderer loads. `ready` is sent when the shell has the real avatar; `drawn` is a second, new message.
4. **Draw only when something moves.** One loop: it runs while an animation, a drag, a fade or a loading mesh needs it. It stops when hidden, off screen or idle. The idle pose plays 20 s after the last input, as `items` does; none with reduced motion.
5. **Apply once per change.** Changes are gathered per frame, compared, and only then given to the renderer.
6. **Lists draw what is visible**, through the kit's list. A failed page shows "Try again" and waits; no loops.

If the cut renderer draws differently with effects off, I keep the shipped one and lose 307 KB of the gain. Everything else still stands: about 1,550 KB, 54%.

### 5.3 What loads when

| Moment | Loads | Requests |
|---|---|---|
| Any page, all avatar settings off | nothing (on `/my/avatar`: the 2 KB early script) | none |
| `/my/avatar`, full editor on | host (≤ 6 KB), then the frame | avatar, rules |
| Full editor drawn | renderer | item files |
| A source tab opens | that source | its first page |
| `/my/avatar`, Roblox's editor | one part per setting, when its place exists | none |
| Pointer or focus on the ROXTRA tab | tools shell | none until click |
| Rotator on, any page | badge and runner (≤ 6 KB) | none until due |
| Game page, this game has an outfit | offer, at Play | avatar, outfit, game type |
| Profile | one button | none until click |

- The page-world script for stacking has to be there at page start, also when stacking is off. CORE.md allows it 2 KB; today it is 6,512 bytes.
  - Plan: it only holds Roblox's save request and asks our side for the corrected list. The planning moves out of the page's world.
  - Risk: the answer must arrive before the request goes. If our side is silent for 1 s, Roblox's own request goes unchanged.
- Page budget: 58,812 bytes in 0.8.0, so 29,406 now. Core and theme may take 19,456 of it. That leaves about 9,900 for everything of mine that starts by default.
- Classic tools now cost 373 KB in seven files with shared code copied. Target: under 150 KB, shared code once **[guess]**.
- **Tools menu in the full editor:** Rotator, Outfits per game, Roller, Look code, UGC Tester, Wear by id. Each shows only with its own setting on. Same modules as the ROXTRA tab; its writes go through the same confirm.
- When the full editor and `aved` are both on, the full editor wins, as today.

### 5.4 One writer

`api/write.ts` is the only path for every write, in the page and in the frame. In order:

1. The press was real, visible and on top.
2. Fresh signed-in user equals the user who loaded this look. Else stop: "You switched accounts. Reload to edit this one."
3. Fresh read of the avatar. **Unreadable means stop**, never "empty" (fixes P1).
4. If Roblox's version changed since loading, our edits go on top of it, part by part. If both changed the same item, ask: "Your avatar changed somewhere else", with Keep mine and Reload.
5. Address, method and body checked against `allow.ts`. The worker checks the same table again for the frame.
6. Send once. A 403 with a token repeats the same body once. Nothing else is repeated.
7. Result is **done**, **refused** (with item names) or **unknown**. Unknown: read the avatar back and say what is true.

- Wear an outfit becomes one `PATCH v4/avatar` where Roblox accepts it. That removes half-changed avatars (P4). **Unsure:** never tried with type, colours, items and scales together from classic code. The full editor's Save sends the same shape, so it is likely. Until the owner confirms it live, the four steps stay, with "Finish" and "Go back" when one fails.
- One lock per account around all avatar writes, so quick tools, Advanced, the rotator and the editors take turns.
- Overwrite and delete of an outfit always ask, with the name read from Roblox for that id.
- The look on screen after a write is what Roblox reports, not what we sent.

### 5.5 The frame

- `host.ts` sends a one-time code into its own frame by message. Without it the frame shows nothing and the worker refuses its requests. A copy framed by a page script never gets one (P15).
- The worker accepts only the exact hosts, paths and methods in the table, ties each frame to its tab, and adds the account check to writes. Reads stay cookie-bound but limited to the listed addresses.
- CORE.md: no `chrome-extension://` address in Roblox's page. The frame needs one. It sits in a closed shadow root, as today, and nowhere else. **Unsure:** the browser's own list of loaded resources may still show it to the page.
- Putting the frame back when a script removes it: a watcher on the parent only, not the page.
- Roblox's editor comes back on failure exactly as today, within 30 s.

### 5.6 Look and motion

Everything is built from the kit and its tokens. One filled button per view: **Save**.

- **Full editor.** Two columns inside the page width. Left: square preview, worn items under it, Save row at the bottom. Right: source switch, search, category tabs, grid. Under 1000 px the preview shrinks and stays on top.
  - A tapped item gets its tick at once. It enters the worn list by growing from its card; taking off shrinks it, and the rest close the gap.
  - Category change: the marker slides, the grid fades across in place. New rows appear, they do not bounce.
  - Save: the button keeps its width, shows progress, then "Saved". A refusal opens a line above it with the item names.
  - Undo and redo move the preview, not the page.
- **Preview.** 2D picture first, then a cross-fade in the same box when the first frame is ready. Tools sit in one row under it, not floating over it. Handles: red, green, blue as today, with matching number boxes.
- **Adjust, layers, colour, scale, head.** They open in place of the worn list, sliding from the right; Back returns. Sliders move the model live and add one undo step when let go. Layer rows drag, or move with the keyboard.
- **Screenshot Mode and Profile Picture.** The right column turns into the tool. The preview keeps its place, so nothing jumps.
- **Cart.** A popover with count, list and total. Unknown prices say "Unknown". Each line links to the item page. No buy button.
- **ROXTRA tab.** Looks like Roblox's tabs, with the small red dot. The panel opens under the row and pushes the page down with a height glide.
- **Quick tools.** One flat block under Roblox's preview, column width. Save opens a name field in place. Update picks an outfit, then confirms.
- **Advanced.** A disclosure in that block. Rows drag to reorder and close the gap on removal.
- **Outfits with deleted items.** Badge text inside the picture, then a cross-fade to the repaired picture. "Wear the rest" uses the confirm.
- **Staged editor (`aved`).** Same preview, adjust card and Save bar as the full editor. While it is open the quick tools have no "Save as outfit": that would save the old look. "Unsaved" shows next to Save.
- **Rotator badge.** One line with the outfit name and Stop, bottom left, clear of Roblox's chat. It appears once and does not pulse.
- **Per-game offer.** Kit dialog growing from Play: what changes, "Wear it and play", "Play without changing", Cancel. Focus starts on Cancel.
- **View outfits.** Dialog with a picture grid. A card grows into its details; Back returns to the same scroll place.
- With reduced motion everything swaps with no movement, the idle pose stays still, and drags still follow the hand.

### 5.7 Private parts (streamer mode)

- `ownRobux`: totals for the look, the cart, an outfit, and Limited value.
- `ownName`: own name in View Others and in the account warning.
- `outfitNames`: own outfit and device avatar names, also in the rotator badge and the per-game offer.
- `lookCode`: the code field.
- Public item prices on cards stay visible, as on Roblox itself. Confirmed by plan decisions 14 and 39.

### 5.8 Behaviour that changes on purpose

- Start rotating, Update outfit, Delete, emotes, looks and camera need a real, visible press.
- Failed loads say so. Unknown prices say so.
- Emotes in the full editor show the slot only after Roblox accepts it.
- Undo keeps the last 100 steps.
- A full device list (1000) refuses, and an import says exactly which entries were left out.
- Search works with `&`, `#` and `+`.
- "Try & Buy In-Game" goes away: it never did anything.

## 6. Needs from others

### 6.1 Needs from core

Everything first asked for has landed. Open: nothing that blocks.

### 6.2 Needs from ui

1. **`confirm` with a third choice.** The per-game question has three: "Wear it and play", "Play without changing", close. `confirm` has two, so it is a kit dialog in a closed root. It is not covered by decision 32 (themes can't restyle confirms).

### 6.3 Needs from other areas

- **Kit.** `disclosure` can't change its label. 0.8.0 showed the number of worn items in the heading, also while folded; now it is the first line inside.

Already done there: the UGC Tester opener and `#rx-ugc` (`catalog-buying`), outfit links on profiles (`profile`), the Wear row on item pages (`items`).

### 6.4 What `public.ts` gives

- For `items`: `renderBody`, `buildItemAvatar`, `previewable`, `definitionKey`, model parser, `renderAvatar` with cancel, outfit details, `playEmote`, `wearControl`, and the viewer if it moves.
- For `profile`: outfit panel, `planLook`, the writer, category groups, look for renders. They ask for `runSteps` and `assertAllowedStep`; both become `writeLook`.
- For `catalog-buying`: `playEmote`, look building, outfit details.
- For `home-friends`: outfit pictures. For `games`: `parseGameStartType`. For `settings-ui`: cost lines for its examples.
- For `mcp`: the strict look reader. It fixes the same bug as their B2 with one piece of code.
- A real avatar model is about 3 MB of text. The parser works in slices of at most 8 ms, and in a worker inside the frame. Byte, vertex and time limits apply (plan decision 8).

## 7. Test plan

### Old browser scripts that cover this area (owner's PC only)

| Script | Covers | Before use |
|---|---|---|
| `e2e-accadjust` | full editor: load, wear, adjust Y, Save, fallback | its colour check at 154 cannot fail |
| `e2e-avatareditor` | ROXTRA tab, rotator, per game, camera | set `avatar.studio` off; 222 cannot fail; 663 throws leaks away |
| `e2e-avatargrid` | stacking, Advanced | studio off; 210 cannot catch a bad write |
| `e2e-aved` | staged editor | studio off; 382 only prints unknown requests |
| `e2e-avside` | quick tools | studio off; 130 checks only the name of an overwrite |
| `e2e-avtabs`, `e2e-outfitrepair` | tab rows, deleted items | studio off; 227 cannot fail |
| `e2e-outfits` | profile outfits | loads live pictures; 163 accepts two outcomes |
| `e2e-viewoutfits` | View outfits | as is |
| `perf-avatar` | times, asserts nothing | gives the before and after numbers |
| avatar sections of `e2e-item-timing` | lazy loading | as is |

Command: `RX_OUT=dist node test/<file>.mjs` after the build. Run `perf-avatar` on old and new with the same machine and settings.

### Test changes I expect, with reasons

- Studio set off in six suites: they test classic tools, and the default changed after they were written.
- Selectors inside the full editor (`.save-button`, `.menu-open`, `.accessory-select`): the new markup has `data-rx` names. Same checks, new names.
- Page globals (`window.outfit`, `RBXRenderer`): only in the test build (plan decision 19).
- "Four requests" in the wear checks: only if the one-request wear is confirmed live. Until then unchanged.
- Weak checks listed above get stricter, never looser.

### Unit tests

Ported with their assertions unchanged first: `avatar3d` (86 assertions), `avatareditor` (340), `avatarstore` (28), `aved` (73), `brokenoutfit` (32), `emotePreview` (25), `gridmerge` (32), `gridwear` (42), `outfits` (60), `rendermeta` (8), `thumbcam` (67). Plus the Wear cases of `itemblock.test.mjs`.

New, all in `test/avatar/`, for logins, saved data and account changes:

1. Unreadable avatar and unreadable outfit, every odd shape from P1: no write from any path (P1).
2. Account switched between load and Save, for each writer: nothing sent (P2).
3. Avatar changed elsewhere: our edits kept, theirs kept, same item asks (P3).
4. Step 2, 3 and 4 failing: exact state shown, Finish sends only the rest (P4).
5. The allow table: every used write passes; other hosts, methods, extra fields and look-alikes fail, in the page and in the worker (P5).
6. Answer lost after sending: unknown, one read, no second write.
7. 429 and 5xx on every write: sent once.
8. Two tabs writing outfits per game, rotator and device avatars: both changes kept (P6, P7).
9. Device avatars: storage full, corrupt entry, 1000 limit, import of a large or broken file, old entries still open in the new editor.
10. Rotator: two tabs, stale claim, other account, Stop during a run.
11. Script presses, faded and covered buttons on every write control.
12. Frame without the code, wrong tab, wrong origin: refused (P15).
13. Overwrite of an outfit: whole body checked. Delete: name and id match.
14. Save state by comparing looks: save, undo, edit (P9).
15. Late answers: first load, bundle, search (P8).
16. Old unscoped keys with new keys present; crash between write and remove.
17. The renderer plugin: every marker found, one three.js in the output, size limit per file.
18. Loop stops when hidden and idle; no listener is left after closing.

### Only the owner can check, logged in

- That Roblox's live tab row, preview and grid still match the copied markup.
- One request for type, colours, items and scales together.
- Whether `PATCH v4/avatar` can answer 200 and refuse single items.
- The cut renderer against the shipped one: same outfit, effects on and off, a Draco head, layered clothing, particles, a lost graphics context.

## 8. Every owned file

**used** = logic ported. **merged** = joins another file. **dropped** = gone, with the reason.

### `src/avatarapp`

| File | Fate |
|---|---|
| `src/avatarapp/App.tsx` | used: `app/shell.ts` and `app/source/` |
| `src/avatarapp/main.tsx` | used: `app/engine.ts` |
| `src/avatarapp/index.html`, `src/avatarapp/index.css` | used: rewritten with kit tokens |
| `src/avatarapp/css.d.ts` | dropped: no CSS imports |
| `src/avatarapp/tsconfig.json` | dropped: one strict config, no JSX |
| `src/avatarapp/rxBridge.ts` | used: `app/host.ts` |
| `src/avatarapp/rxSave.ts` | merged: `api/write.ts` |
| `src/avatarapp/website/shared.ts` | merged: core's request layer |
| `src/avatarapp/react/accessoryAdjustment.tsx`, `src/avatarapp/react/generic/adjustmentGeometry.ts` | used: `app/tool/adjust` |
| `src/avatarapp/react/accessoryList.tsx`, `src/avatarapp/react/orderAdjustment.tsx` | used: `app/tool/layers` |
| `src/avatarapp/react/animationPicker.tsx`, `src/avatarapp/react/generic/animation.ts` | used: preview bar |
| `src/avatarapp/react/avatarAdjustment.tsx` | used: tool row; its dead "Reset Avatar" dropped |
| `src/avatarapp/react/avatarPreview.tsx`, `src/avatarapp/react/generic/cameraData.ts`, `src/avatarapp/react/generic/lookAnimation.ts` | used: `app/engine.ts`; the unused second path dropped |
| `src/avatarapp/react/barButton.tsx`, `src/avatarapp/react/barCategory.tsx` | merged: kit tabs |
| `src/avatarapp/react/bodyColorCategory.tsx` | used: `app/tool/colour` |
| `src/avatarapp/react/buyItems.tsx` | used: cart; dead buy button dropped |
| `src/avatarapp/react/captureButton.tsx` | used: Roblox Thumbnail |
| `src/avatarapp/react/categoryShared.ts` | merged: `look/plan.ts` |
| `src/avatarapp/react/context/alert-context.ts`, `src/avatarapp/react/context/auth-context.ts`, `src/avatarapp/react/context/outfit-context.ts` | dropped: React only |
| `src/avatarapp/react/emoteCategory.tsx` | used: emotes, shared with the ROXTRA tab |
| `src/avatarapp/react/generic/config.ts` | dropped: three constants, two for dead code |
| `src/avatarapp/react/generic/icon.tsx`, `src/avatarapp/react/generic/radialButton.tsx`, `src/avatarapp/react/generic/selectInput.tsx`, `src/avatarapp/react/generic/sliderInput.tsx`, `src/avatarapp/react/generic/toggleButton.tsx` | dropped: the kit has them |
| `src/avatarapp/react/generic/settings.ts` | merged: `stores/`, same keys |
| `src/avatarapp/react/generic/tip.tsx`, `src/avatarapp/react/generic/useHighlight.tsx`, `src/avatarapp/react/subCategory.tsx` | dropped: nothing imports them |
| `src/avatarapp/react/generic/userSearch.tsx`, `src/avatarapp/react/outfitViewerCategory.tsx` | used: `app/source/others` |
| `src/avatarapp/react/gpose.tsx` | used: `app/tool/screenshot` |
| `src/avatarapp/react/headAdjustmentCategory.tsx` | used: `app/tool/head` |
| `src/avatarapp/react/itemCard.tsx`, `src/avatarapp/react/itemCardBundleDetails.tsx`, `src/avatarapp/react/nothingLoaded.tsx` | used: one card file |
| `src/avatarapp/react/itemCategory.tsx`, `src/avatarapp/react/marketplaceCategory.tsx`, `src/avatarapp/react/searchFilter.tsx` | used: `app/source/` |
| `src/avatarapp/react/localOutfitCategory.tsx`, `src/avatarapp/react/localThumb.ts` | used: `app/source/device`; pictures get a limit |
| `src/avatarapp/react/lookCategory.tsx` | used: `app/source/looks` |
| `src/avatarapp/react/recoveryOutfit.tsx` | used: `stores/recovery` |
| `src/avatarapp/react/saveButton.tsx`, `src/avatarapp/react/undoRedo.tsx` | used: `app/shell.ts` |
| `src/avatarapp/react/scaleCategory.tsx` | used: `app/tool/scale` |
| `src/avatarapp/react/settingsButton.tsx` | used: editor settings |
| `src/avatarapp/react/specialCategory.tsx` | dropped: a switch that `app/source/` replaces |
| `src/avatarapp/react/thumbnailAdjustment.tsx` | used: `app/tool/picture`, shared with the Thumbnail tab |
| `src/avatarapp/react/wornItemCounters.tsx` | used: worn list header |

### Assets

- Used by our code: `src/avatarapp/public/{blankline.png,broken-avatar-200px.png,economy.svg,economy_light.svg,error.svg,itemtags.svg,logo.svg,newnewoutfit.png,newpublish.png,newremove.png}`. Those that become kit icons are dropped in phase 2, one by one, once nothing uses them.
- `src/avatarapp/public/material-symbols-outlined.woff2`: dropped, the kit draws its own icons. It goes last, when no text icon is left.
- Used by the renderer: `src/avatarapp/public/{RigR15.rbxm,RigR6.rbxm}`.
- Used, or can be named by a Roblox item file, so **all stay**:
  - `src/avatarapp/public/rbxasset/avatar/compositing/{CompositExtraSlot0,CompositExtraSlot1,CompositExtraSlot2,CompositExtraSlot3,CompositExtraSlot4,CompositFullAtlasBaseTexture,CompositFullAtlasOverlayTexture,CompositLeftArmBase,CompositLeftLegBase,CompositPantsTemplate,CompositQuad,CompositRightArmBase,CompositRightLegBase,CompositShirtTemplate,CompositTShirt,CompositTorsoBase,R15CompositLeftArmBase,R15CompositRightArmBase,R15CompositTorsoBase}.mesh`
  - `src/avatarapp/public/rbxasset/avatar/heads/{head,headA,headB,headC,headD,headE,headF,headG,headH,headI,headJ,headK,headL,headM,headN,headO,headP}.mesh`
  - `src/avatarapp/public/rbxasset/avatar/meshes/{leftarm,leftleg,rightarm,rightleg,torso}.mesh`
  - `src/avatarapp/public/rbxasset/textures/face.png`
  - `src/avatarapp/public/rbxasset/textures/particles/{SquareParticle,common_alpha,explosion01_core_alpha,explosion01_core_main,explosion01_implosion_color,explosion01_implosion_main,explosion01_shockwave_main,explosion01_smoke_alpha,explosion01_smoke_color_new,explosion01_smoke_main,explosion_alpha,explosion_color,fire_alpha,fire_color,fire_main,fire_sparks_color,fire_sparks_main,forcefield_alpha,forcefield_glow_alpha,forcefield_glow_color,forcefield_glow_main,forcefield_vortex_color,forcefield_vortex_main,legacy_fire_alpha_color,smoke_color,smoke_main,sparkles_color,sparkles_main}.png`
- `src/avatarapp/public/rbxasset/textures/particles/test.png`: dropped, no code names it.
- `src/assets/empty-outfits.svg`: dropped unless `next` reuses it. No file under `src/` names it.

### Worker, content and shared code

| File | Fate |
|---|---|
| `src/background/avatarFetch.ts` | used: worker part with the exact table |
| `src/background/outfitTabs.ts` | used: same message, same limit of 25 |
| `src/content/avatar3d.ts` | merged: one preview wrapper |
| `src/content/avatarApp.ts` | used: `app/host.ts` |
| `src/content/avatarGrid.ts` | used: `classic/` stack and Advanced |
| `src/content/avatarMain.ts` | used: page-world part of stacking |
| `src/content/avatarOutfits.ts` | used: `classic/repair` |
| `src/content/avatarSide.ts` | used: `classic/side` |
| `src/content/avatarThumb.ts` | used: `tools/thumbnail` |
| `src/content/avatareditor.ts` | used: split over `tools/` |
| `src/content/aved.ts` | used: `classic/staged` |
| `src/content/css/avtabs.css` | used: `classic/wrap` |
| `src/content/emotePreview.ts` | used: `emote/` |
| `src/content/outfitpergame.ts` | used: `play/` |
| `src/content/outfitrotator.ts` | used: `play/` |
| `src/content/pages/avatar.ts` | used: `editor.feature.ts` and one feature file per tool |
| `src/content/profileOutfits.ts` | merged: `profile/` |
| `src/content/viewOutfits.ts` | used: `profile/` |
| `src/shared/avatar3d.ts` | used: parser and render body, behind `public.ts` |
| `src/shared/avatarRender.ts`, `src/shared/renderMeta.ts` | used: `api/render.ts` |
| `src/shared/avatarView.ts`, `src/shared/outfitView.ts` | used: outfit panel |
| `src/shared/avatareditor.ts` | used: split over `look/` |
| `src/shared/avatarstore.ts` | used: `stores/`, now locked |
| `src/shared/avatarwear.ts`, `src/shared/wearApi.ts` | merged: `api/write.ts` and `api/read.ts` |
| `src/shared/aved.ts` | used: `look/plan.ts` and handle maths |
| `src/shared/brokenOutfit.ts`, `src/shared/brokenOutfitApi.ts` | used: `look/repair.ts` and `classic/repair` |
| `src/shared/combo.ts` | handed to `catalog-buying` |
| `src/shared/gridMerge.ts`, `src/shared/gridwear.ts` | merged: `look/plan.ts` |
| `src/shared/itemwear.ts` | used: `wearControl` |
| `src/shared/outfitApi.ts` | merged: `api/read.ts` |
| `src/shared/outfitMath.ts` | used: `look/cost.ts` |
| `src/shared/thumbcam.ts` | used: `look/camera.ts` |

### Tests

- Kept as the yardstick, with the changes in section 7: `test/e2e-accadjust.mjs`, `test/e2e-avatareditor.mjs`, `test/e2e-avatargrid.mjs`, `test/e2e-aved.mjs`, `test/e2e-avside.mjs`, `test/e2e-avtabs.mjs`, `test/e2e-outfitrepair.mjs`, `test/e2e-outfits.mjs`, `test/e2e-viewoutfits.mjs`.
- Ported: `test/unit/avatar3d.test.mjs`, `test/unit/avatareditor.test.mjs`, `test/unit/avatarstore.test.mjs`, `test/unit/aved.test.mjs`, `test/unit/brokenoutfit.test.mjs`, `test/unit/emotePreview.test.mjs`, `test/unit/gridmerge.test.mjs`, `test/unit/gridwear.test.mjs`, `test/unit/outfits.test.mjs`, `test/unit/rendermeta.test.mjs`, `test/unit/thumbcam.test.mjs`.

## 9. Open questions

None that block. Doubts are under Status.

## 10. Status

Proof: types, all unit tests and the build passed at `7181e10`. Later work only had its own test files run. **No browser check has run and nothing has been seen on roblox.com.**

### Built

- Classic tools: wrapped tabs, stacking, quick tools, Advanced, outfit repair, Plus prices.
- ROXTRA tab: summary, outfits, shopping plan, roller, body, emotes, thumbnail, rotator, outfits per game, and the button to the UGC Tester.
- View outfits on profiles. Wear control for item pages (shown by `items`).
- Outfit rotator and outfits per game.
- Staged editor (`avatar.aved`).
- 3D viewer and renders for the other areas (`public.ts`).

- Save a look as a new outfit, for other areas: `offerLook(ctx, look, { title, note?, saveAs?, onSaved?(ok, text) })` in `public.ts`.
  - `saveAs` is the outfit's name. After one yes the look is worn, then saved through the one writer, which checks the account.
  - `onSaved` gives one sentence for the user. It returns "done", "cancelled", "refused" or "unknown". It can't save without wearing.
- Full editor (`avatar.studio`, all 21 tools): written by its own thread in `editor/`; notes in `avatar-editor.md`, tests in `test/avatar-editor/`.
  - I saw a screen in the code for each tool. I did not review it line by line.
  - This area's build step and worker now use it. The steps 1 to 3 asked for there are done.
  - It was built twice for a short time. The second copy (3D frame, Save, lists, device avatars) and its tests are removed. `public/avatar/assets/` stays.

- Roblox's own editor, from PR #34 (`classic/`). All four rest while `avatar.studio` hides Roblox's editor.
  - The selectors were read on the real page on 2026-12-24. There the items stand in `.right-panel`, not in `.right-wrapper`, and the page has no `#left-navigation-container`. `test/avatar/mocks.mjs` has that nesting now.
  - `avatar.gridSearch` + `avatar.gridFilters`: `grid.feature.ts`, the rules in `gridFilter.ts` (prices through `look/cost.ts`), the window in `gridFilters.ts`. Off while `aved.recent` shows its own search.
  - `avatar.stickyPreview`: `sticky.feature.ts`. CSS only, no scroll listener. Off with `avatar.aved` and where Roblox pins the column. A column taller than the window scrolls by itself, so the quick tools stay in reach.
  - `avatar.r6NoWarn`: `r6.feature.ts`. Answers one dialog, once, within 1.5 s of a real click on the switch, and only when it is the single open dialog. No 2D/3D flip after it, as RoValra does: **not checked** if Roblox's preview redraws by itself.
  - Check: `test/avatar/grid.browser.mjs`, `gridfilter.test.mjs`.

### Not built

- No feature line is left out in the code, as far as reading it shows.

### One change at a time

- Every change to an avatar takes a turn first (`api/turn.ts`, `turns.ts`): page tools, rotator, outfits per game and the full editor, in every tab. The avatar is
  read again inside the turn, so the second of two saves is made on top of the first, or says why not. Tests: `turn.test.mjs`, `lock.test.mjs`.
- Not `locked` of `core/lock.ts`. That is one lock for all saved data, a page script can't take it, and an avatar change of some seconds would hold up every setting.
  It is a browser lock of its own per account, held by the worker.
- The turn also waits for a change the editor's worker part is still sending when its tab closes.

### Changed on purpose

- One writer for all account changes. An answer it can't read stops it (decision 40).
- "Update outfit" asks in the confirm window, not by a second click.
- Dragging an item to the plan and an emote to a slot became buttons (DESIGN.md).
- Layer arrows became the kit's sortable grip, which works with the keyboard too.
- The staged editor's views sit in one "View" menu. Its adjust card shows one of Move, Turn and Resize at a time.
- "Wear it and play" sends only what differs. 0.8.0 always sent everything.
- The old "View others" link (`?avatarHistory`) works again.

### Old test checks changed

- `avatareditor`: six checks that unreadable data becomes an empty look are gone. `read.test.mjs` checks the opposite (decision 40).
- `avatareditor`: the `outfitNameOf` line is gone with that function. The link list is `itemLinksText`.
- `gridmerge`: new harness, because the page script is now two halves. Same assertions.
- `avatarstore`: calls name the account. Same assertions. `aved`: unchanged.

### Old browser scripts changed (Phase 3)

All nine run on a `--test` build and never ran yet. Each is a row of steps: one that stops is a FAIL with its name, and the next one starts. Those for the classic tools switch `avatar.studio` off. Mocks answer a whole avatar, because reading is strict
(decision 40). Confirm windows are the kit's. Checks whose meaning changed, and why:

- `avside`: the first press on Update opens a confirm window that names the outfit and what is lost. It was "Click again" on the button.
- `avatargrid`: Wear by id asks first (one check more). Layers move with the kit's grip and the keyboard. Advanced is the kit's fold-out, so it has no Roblox class.
- `viewoutfits`: the focus goes to the window itself, and Close must be visible. The late file is `avatar-gallery.js`.
- `outfits`: "Copied" and no "!". Type and number of items are one line, "R6 · 5 items".
- `avatareditor`:
  - Confirm windows name the changes, not the web addresses. Addresses and contents are still compared exactly, in any key order.
  - Body type, sizes and colours are one draft, reviewed together. The button is off while a value is wrong.
  - "Load items and costs" can end in "+": some prices are not known. "Left out" now says why.
  - "Wear it and play" sends one request, not three. The UGC Tester is a button. Dragging became buttons (DESIGN.md). The camera pane starts on Headshot.
- `aved`: one of Move, Turn, Resize at a time, so "Changed" is checked for the one shown. Views are in the menu. The fallback checks wait past the last retry.
  New: the handles must be there before the 2D view hides them, and saving an outfit says the avatar itself is not saved.
- `avtabs`: its stand-in for Roblox now keeps type, sizes and colours too, because a change is read back.
- `accadjust`: there is no `window.outfit` or `RBXRenderer`. What is worn is read from the screen, and where a hat stands from its handles, which sit on its part in
  the 3D scene. A value past the limit is put at the limit and the limits are named; it was ignored. The chat bar may lie over the frame but over no button of the bar.
  The colour check could not fail; now it can. New: a frame that keeps starting again gives Roblox's editor back.

Lost in the new code, found by these scripts and built: "N items" on outfit cards; place of "View outfits"; Limited and resale price on plan tiles; number of
Limiteds in the value line; colour codes in the summary; "Preview only" note; why an item is left out of the plan; items, cost and distance for the whole outfit
list; a confirm before "Save as new outfit"; exact numbers for the camera; both pictures on a camera reset; the number of worn items in the staged editor.

### Browser scripts for the owner's PC

- On the owner's PC, build 4939fb1: `timed`, `tools`, `avatargrid`, `aved`, `avside`, `outfits` (the old one) and `avatareditor` pass. `outfits.browser.mjs` stopped at
  its last page. Guess, from reading: the script pressed "View outfits" while it still faded in, and the kit ignores such a press. It waits now, and each part has a
  page of its own. Not run again since. Passed on earlier builds: `classic`, `staged`, `stack`, `avtabs`, `outfitrepair`, `viewoutfits`.
  Not reported since its stop on build 253e7af: `accadjust` (Save under the chat bar was fixed in the editor).
  What the stops on build 253e7af were:
  - Product: a saved outfit was not in the list for 5 minutes (`api/avatar.shared.ts` now forgets the list after a change of ours); a hidden 3D model stayed drawn
    behind the 2D picture (`away` in `view.shared.ts`); the outfits in the hover card were one column of big pictures, now three.
  - Test: `avatargrid` had no signed-in user; `avside` read the text of a host, which is always empty; `avatareditor` wanted the pictures asked for in one order;
    `accadjust` had a body of one colour, so the engine asked for default clothes, got a mesh and dropped the figure.
  Start them with `node build.mjs --test`, then `RX_OUT=dist-test node test/avatar/<name>.browser.mjs` for `classic`, `stack`, `tools`, `staged`, `timed`, `outfits`.
- Full editor, new, never run: `test/avatar-editor/editor.browser.mjs` and `gate.browser.mjs`, started the same way.
- Old scripts that cover this area: `avatareditor`, `avatargrid`, `aved`, `avside`, `avtabs`, `copyoutfit`, `outfitrepair`, `outfits`, `viewoutfits`, `accadjust`, `perf-avatar`. `view3d` belongs to `items`.
  - Nine of them fit the new pages (above). `copyoutfit` and `perf-avatar` were not given to this area in Phase 3.
  - `accadjust` failed in 0.8.0 too (7 checks passed). Its last check wants every request mocked: a new request of another area's feature on this page would fail it.

### Reviewed

One other agent read every path that changes the account. 10 findings, all fixed, one test each in `review.test.mjs`. Not fixed: "Equip multiple" corrects Roblox's own request, so it has no account check of its own.

The outside review of avatar saving (2026-12-21) found two faults in the one writer. Both are fixed, with tests in `change.test.mjs`:

- What was agreed to is compared by item id, not by name. When the new question would read the same, it shows the ids.
- A 200 with an `errors` list is a no, for every request. A change is "done" only when the avatar read afterwards shows it. If not, it is read once more after 2 seconds, and only then
  it says what did not take. The full editor's Save has its own second read, after 1.5 seconds (`editor/page/saved.ts`).
  An avatar that can't be read afterwards still counts as done, without a look: Roblox did say yes.

The wait after a 429 on a picture or model is the one Roblox names, 5 minutes at most, 30 seconds when it names none. The minimum of 5 seconds was not in 0.8.0 and is gone.

### Doubts

- Guess: Roblox's read is up to date 2 seconds after a change. If it lags longer, a change that worked is reported as "did not take". Only a live account can show it.
- FEATURES.md says `avatar.aved` is on by default (it is off) and has no line for the full editor. Fix at cut-over.
- Read from code, not from live answers: which 3D part belongs to which item, the shape of recent items, and an inventory request with several categories.
- An outfit is worn in four steps, not one `PATCH`. One request would be safer, but nobody has tried it live.
- Page start of the avatar page was 32,419 bytes on the PC (limit 29,406). Since then the editor's opener (`seat.ts`) and the tab row's CSS
  (`tabRow.ts`) load later. Estimate: about 27,000 now, not measured. The profile page was 62.2 of 65.8 KB.
  - With the full editor on, the tab row is wrapped when Roblox's editor shows again, so it can change shape for a moment then.
- Not type-checked and not built since the full editor was wired in.
