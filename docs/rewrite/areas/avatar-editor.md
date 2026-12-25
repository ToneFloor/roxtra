# Full avatar editor (`avatar.studio`)

> Written before and during the rewrite. `src/shared`, `src/content`, `src/background`, `src/options`, `src/avatarapp`, `src/assets`, `test/unit` and line numbers in `scripts/` are 0.8.0's: look in tag `v0.8.0`.

Code: `src/features/avatar/editor/`. Tests: `test/avatar-editor/`. The rest of the avatar area is `areas/avatar.md`.
Behaviour of each tool and the known problems (P numbers) are described there, sections 1, 4 and 5.

## Needs

From the avatar area:

1. Done: `avatar/build.mjs` and `avatar/worker.ts` use this editor. A second 3D frame and Save, written here at the same time, are gone.
   `public/avatar/assets/` stays: this editor uses those files.
2. Done: one lock for the page's tools and this editor. `turn` in `api/turn.ts` asks the worker (`turns.ts`), on the page and in the frame alike. The editor never
   names the lock: its writes call `send`, and `send` takes the turn, so nothing about it is needed in `public.ts`.
   A tab that closes gives its turn back only when the worker has sent that tab's change (`ended.then(idle)` in `turns.ts`, added by the avatar area).
3. Done: CREDITS.md names this folder.

The editor's build gives `api/change.ts` the editor's own table of allowed changes (`page/door.ts`) and its own request file in the place of `core/net`.
`api/`, `look/`, `ask.shared.ts` and `view.shared.ts` run unchanged inside the frame.

## How it works

- `host.feature.ts` starts with `/my/avatar` and only hides Roblox's editor (`display: none`). `seat.ts`, a part of its own, makes a one-time code, gives it to
  the worker, and only then starts our page in a frame inside a closed root. Failure, 30 seconds of silence or "Use Roblox's editor" bring Roblox's back at once.
- `page/main.ts` waits for that code from `https://www.roblox.com`. Without the right one the worker answers nothing, so a frame made by a page script stays empty.
- `worker.ts` answers only that frame, in that tab, while the Roblox page that opened it is still there. `allow.ts` lists the lookups, `steps.ts` the changes.
- Save: `page/saved.ts` through `send` of `api/avatar.shared.ts`: account, what is worn now, my changes on top of it part by part, limits, table, one request,
  read back. The same thing changed in two places asks first. An answer nobody can read sends nothing.
- The draft and its undo steps are whole avatars made on top of `saved`, what Roblox had. `saved` never moves alone: `took` (after a Save) and `follow` (read again)
  in `page/state.ts` put what came from elsewhere into the draft and into every undo step. So Save, Undo and a second try only ever send the user's own changes.
  A Save without an answer is remembered (`tried`): what of it came through counts as saved, and can be undone.
- `docNow` in `page/now.ts` is the only read of the own avatar. It throws when another account is signed in, or when nothing is worn all of a sudden.
- When that read fails at the start, the frame says `unread` with the reason, and `seat.ts` brings back Roblox's editor with one line saying why (decision 46).
  A read that fails later changes nothing: the draft stays and the editor stays open. Both are in `page/reads.ts`.
- A background Roblox does not name is never written and never counts as saved. A changed one then stops the Save, with the reason.
- Save, emote slots and the profile picture also need the bar around the button to be visible (`page/visible.ts`). Firefox has no such check. `seat.ts` looks, from the page: asked from inside the frame,
  Chrome calls everything covered as soon as Roblox's chat lies over any part of the frame, and Save would never work.
- Order of loading: `main.js` (the whole first screen, with Roblox's own small picture), then the engine, then the avatar area's writer once the avatar is
  read, then each tool when it is opened and `page/add.ts` with the first press on a card. Draco loads with the
  first packed mesh.
- No React: the kit does it all.

- Leaving with "Use Roblox's editor" waits for a change that is on its way (`settled` in `page/net.ts`), then reloads the page when anything was sent.

## The 3D engine

Our own since December 2026 (`engine/`, 36 files, about 2,900 lines). three.js draws, everything else is ours. `page/engine.ts` is the only door: no other file of the page touches three.js.

- **Two halves.** A helper thread (`engine/worker.ts`, shipped as `engine-build.js`) reads Roblox's files, stretches the body, fits layered clothes and paints the skin. It has no network and no three.js; the page hands it every file. The page gets a figure as plain data (`kinds.ts`) and only draws and moves it, so it never waits for the heavy part.
- **What it reads:** mesh files of every version (`mesh.ts`), model files (`rbxm.ts`), animations (`clip.ts`). Files come from whoever made an item: every size and count has a limit in `caps.ts` (about five times the largest honest file), `link.ts` replaces a helper thread that hangs, and a file that never comes is given up after 30 s. A bad file costs one item, which is named, never the figure.
- **Light and cameras** were fitted on Roblox's own pictures, so ours look the same (`material.ts`, `view.ts`). Layered clothes: `wrap.ts` and `rbf.ts`.
- **Head shapes** (`mold.ts`): a head that can move wears the shape of a classic one, 30 of them. The face is laid on the front of the classic head, whose own surface is the rest. The table in that file was measured on heads Roblox built (the 3D models it hands out for such an avatar): where the face's edge lies, the neck, hats and glasses, each for heads with more than 50 face bones and for older ones. The face bones go so that every point ends where it does on the head as it was, on the new shape. On newer heads the light is that of the mood worn, because Roblox made them from smiling faces.
- **Saved avatars** keep the byte form 0.8.0 wrote (`pack.ts`), so old saves still open.
- **Assets:** 12 of Roblox's own files, unchanged (`../public/avatar/assets/rbxasset`). Google's Draco decoder is a file of its own.
- **Tests:** `test/avatar-editor/engine.test.mjs` (files, body, save form), `editor.browser.mjs`, `turn.browser.mjs` (drags with a real mouse, read from the pictures), `size.test.mjs`.
- **Turn and camera** (`view.ts`): a left drag, one finger or the left and right arrow keys turn the figure (`spin`); a right drag takes the camera round it; Shift, Ctrl or the middle button slide the camera. The figure faces -z.
  `spin` is only on the root of the figure in the view. Whatever counts from its front has to take it out: `eye()` (looking at the camera) and `framed()` (the box for the profile picture's camera). While a picture is posed the figure faces ahead, and its turn comes back after.
- **Known limits:** two of 24 test bodies stand 4 to 5% too near in Roblox's own picture camera; fire is a little wide; smoke, sparkles, trails and beams were only tried on made-up items.

## What writes, for a review

Reviewed once from outside (2026-12-21). The faults in this folder are fixed, each with a test in `review.test.mjs` or `review-tools.test.mjs`. All paths are in `src/features/avatar/editor/`.

To the account at Roblox. Each one through `send` of `api/avatar.shared.ts`:

- `page/saved.ts`, `page/save.ts`: Save (items, colours, R6 or R15, size, background), and the question when both sides changed the same thing.
- `page/tools/outfits.ts`: new outfit, replace, rename, delete. Replace and delete read the whole outfit again right before the request, and ask again when it changed.
- `page/tools/emotes.ts`: emote slots. `page/tools/picture.ts`: both profile pictures, and "draw again".
- `page/tools/looks.ts`: publish a look on the Marketplace, take it down.
- `page/tools/more.ts` opens the area's own panes for the rotator and outfits per game; their code is not in this folder.

What decides whether and how it goes out:

- `steps.ts` (the table of changes and what builds them), `allow.ts` (compares), `worker.ts` (who may ask, sends), `page/net.ts`, `page/wire.ts`, `messages.ts`.
- `build.mjs` and `page/door.ts`: inside the frame they put `page/net.ts` in the place of `core/net`, and our own table in the place of the area's.
- `page/now.ts`: the fresh read a Save is based on.
- `page/reads.ts`: when the avatar is read, and what happens when that fails.
- `page/state.ts` (`rebase`, `changedParts`, `mineFirst`, `issues`), `page/visible.ts` (is the button really visible), `link.ts`, `open.ts`, `seat.ts` (the code).

`page/tools/render.ts` asks Roblox for a drawing with a POST. It changes nothing.

To storage on this computer:

- `page/recovery.ts`: `rxav.recovery-outfit@<user id>`, and beside it `rxav.recovery-base@<user id>`: what Roblox had then, in the same shape. So "Bring back" puts
  only the changes on what is worn now. 0.8.0's one copy for everybody (no user id) moves to its owner once; someone else's is left alone.
- `page/tools/device.ts`: `localOutfits`, shape unchanged. `id` is now different for each avatar; old ones get theirs when the list opens.
  All of these read and write in one step with `update` of `core/lock.ts`.
- `page/app.ts` (`setPref`): the editor's five switches, one key each, a plain write.
- `worker.ts`: `rx.editor.open.<tab>` in session storage. `seat.ts`, `host.feature.ts`: one mark in the page's `sessionStorage`.

## The 21 tools

1 `page/engine.ts`, `stage.ts`; 2 `worn.ts`; 3 `tools/adjust.ts`; 4 `tools/layers.ts`; 5 `tools/colors.ts`; 6 `tools/scale.ts`; 7 `tools/head.ts`; 8 lists in
`lists.ts`; 9 `tools/emotes.ts`; 10 `browse.ts`, `lists.ts`; 11 `tools/outfits.ts`, `contents.ts`; 12 `tools/device.ts`; 13 `tools/looks.ts`; 14 `tools/others.ts`;
15 `tools/picture.ts`; 16 `tools/shot.ts`; 17 `tools/render.ts`; 18 `state.ts`, `save.ts`; 19 `recovery.ts`; 20 `tools/cart.ts`; 21 `tools/settings.ts`.
Tools menu (`tools/more.ts`): rotator, outfits per game, roller, look code, UGC Tester, wear by id. Each shows only while its own setting is on.

Different from 0.8.0:
- The old "View Others" link: `?avatarHistory` opens "View others" in this editor (built by the avatar area).
- "High graphics" counts from the next opening.
- The roller tries looks on here, from the first page of each kind you own.
- Going over a limit is allowed while trying on; Save then says what to take off.

## Tests

- `node --test test/avatar-editor/*.test.mjs`: Save, taking turns (`lock`), what the review found (`review`, `review-tools`), the worker's gate, the look and its table, device avatars, tools and lists, the host, sizes.
  `size.test.mjs` bundles only this page and prints what the first screen is made of.
- After `node build.mjs --test`, with `RX_OUT=dist-test`: `node test/avatar-editor/editor.browser.mjs`, `turn.browser.mjs`, `lost3d.browser.mjs` and `gate.browser.mjs`.
- `test/unit/avapp*` and `test/unit/gpose*`, named in the task, do not exist. `test/e2e-accadjust.mjs` is covered by the two browser scripts.

## Not known yet

- Measured with `size.test.mjs`: first screen 156 KB (limit 160), 845 KB before the avatar shows with our own engine (1,264 KB with the old package, 2,860 KB in 0.8.0), 1,604 KB with every tool.
- Whether Roblox takes a rename that carries the outfit's real look (0.8.0 sent an empty one).
- Reading `meta` of a published look, and the pictures of the head shapes, follow the package's code, not a real answer.
- The browser's list of loaded resources may show the frame's address to the page. It is of no use without the code.
