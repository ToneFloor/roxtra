# Full avatar editor (`avatar.studio`)

Code: `next/src/features/avatar/editor/`. Tests: `next/test/avatar-editor/`. The rest of the avatar area is `areas/avatar.md`.
Behaviour of each tool and the known problems (P numbers) are described there, sections 1, 4 and 5.

## Needs

From the avatar area:

1. Done: `avatar/build.mjs` and `avatar/worker.ts` use this editor. A second 3D frame and Save, written here at the same time, are gone.
   `public/avatar/assets/` stays: this editor uses those files.
2. **Open. Lock**: `turn` in `api/avatar.shared.ts` uses the locks of roblox.com on the page and the extension's own locks in the editor's frame, so the two do
   not take turns with each other. Every account write of the editor already goes through `turn`, with its fresh read inside, so the editor takes over whatever
   lock `turn` uses. What the shared one must do for the frame:
   - One name for both sides, built in one function that `public.ts` exports. Held in the extension (worker), not on roblox.com.
   - It answers our own page inside a roblox.com tab too, not only a content script, and it is free again when that frame or tab is gone.
   - The frame can be gone while the worker still sends its change (tab closed, page changed). The lock must stay taken until that request is through.
   - `next/test/avatar-editor/frame.mjs` starts only this editor's worker part: a new worker message has to be added there.
3. **Open. CREDITS.md** (not mine to edit): the line for RoAvatar and roavatar-renderer (GPL-3.0) should name `next/src/features/avatar/editor/`.

The editor's build gives `api/change.ts` the editor's own table of allowed changes (`page/door.ts`) and its own request file in the place of `core/net`.
`api/`, `look/`, `ask.shared.ts` and `view.shared.ts` run unchanged inside the frame.

## How it works

- `host.feature.ts` starts with `/my/avatar` and only hides Roblox's editor (`display: none`). `seat.ts`, a part of its own, makes a one-time code, gives it to
  the worker, and only then starts our page in a frame inside a closed root. Failure, 30 seconds of silence or "Use Roblox's editor" bring Roblox's back at once.
- `page/main.ts` waits for that code from `https://www.roblox.com`. Without the right one the worker answers nothing, so a frame made by a page script stays empty.
- `worker.ts` answers only that frame, in that tab, while the Roblox page that opened it is still there. `allow.ts` lists the lookups, `steps.ts` the changes.
- Save: `page/saved.ts` through `send` of `api/avatar.shared.ts`: account, what is worn now, my changes on top of it part by part, limits, table, one request,
  read back. The same thing changed in two places asks first. An answer nobody can read sends nothing.
- Save, emote slots and the profile picture also need the bar around the button to be visible (`page/visible.ts`). Firefox has no such check.
- Order of loading: `main.js` (the whole first screen, with Roblox's own small picture), then the engine, then each tool when it is opened. Draco loads with the
  first packed mesh, the effects only while "High graphics" is on. `cut.mjs` takes them out of the package and stops the build when the package changes.
- No React: the kit does it all.

- Leaving with "Use Roblox's editor" waits for a change that is on its way (`settled` in `page/net.ts`), then reloads the page when anything was sent.

## What writes, for a review

Not reviewed by anyone yet. All paths are in `next/src/features/avatar/editor/`.

To the account at Roblox. Each one through `send` of `api/avatar.shared.ts`:

- `page/saved.ts`, `page/save.ts`: Save (items, colours, R6 or R15, size, background), and the question when both sides changed the same thing.
- `page/tools/outfits.ts`: new outfit, replace, rename, delete.
- `page/tools/emotes.ts`: emote slots. `page/tools/picture.ts`: both profile pictures, and "draw again".
- `page/tools/looks.ts`: publish a look on the Marketplace, take it down.
- `page/tools/more.ts` opens the area's own panes for the rotator and outfits per game; their code is not in this folder.

What decides whether and how it goes out:

- `steps.ts` (the table of changes and what builds them), `allow.ts` (compares), `worker.ts` (who may ask, sends), `page/net.ts`, `page/wire.ts`, `messages.ts`.
- `build.mjs` and `page/door.ts`: inside the frame they put `page/net.ts` in the place of `core/net`, and our own table in the place of the area's.
- `page/state.ts` (`rebase`, `changedParts`, `mineFirst`, `issues`), `page/visible.ts` (is the button really visible), `link.ts`, `open.ts`, `seat.ts` (the code).

`page/tools/render.ts` asks Roblox for a drawing with a POST. It changes nothing.

To storage on this computer:

- `page/recovery.ts`: `rxav.recovery-outfit`. `page/tools/device.ts`: `localOutfits`. Both read and write in one step with `update` of `core/lock.ts`.
- `page/app.ts` (`setPref`): the editor's five switches, one key each, a plain write.
- `worker.ts`: `rx.editor.open.<tab>` in session storage. `seat.ts`, `host.feature.ts`: one mark in the page's `sessionStorage`.

## The 21 tools

1 `page/engine.ts`, `stage.ts`; 2 `worn.ts`; 3 `tools/adjust.ts`; 4 `tools/layers.ts`; 5 `tools/colors.ts`; 6 `tools/scale.ts`; 7 `tools/head.ts`; 8 lists in
`lists.ts`; 9 `tools/emotes.ts`; 10 `browse.ts`, `lists.ts`; 11 `tools/outfits.ts`, `contents.ts`; 12 `tools/device.ts`; 13 `tools/looks.ts`; 14 `tools/others.ts`;
15 `tools/picture.ts`; 16 `tools/shot.ts`; 17 `tools/render.ts`; 18 `state.ts`, `save.ts`; 19 `recovery.ts`; 20 `tools/cart.ts`; 21 `tools/settings.ts`.
Tools menu (`tools/more.ts`): rotator, outfits per game, roller, look code, UGC Tester, wear by id. Each shows only while its own setting is on.

Different from 0.8.0:
- The old "View Others" link with `?avatarHistory` is not carried over.
- "High graphics" counts from the next opening.
- The roller tries looks on here, from the first page of each kind you own.
- Going over a limit is allowed while trying on; Save then says what to take off.

## Tests

- `node --test next/test/avatar-editor/*.test.mjs`: Save, taking turns (`lock`), the worker's gate, the look and its table, device avatars, tools and lists, the host, sizes.
  `size.test.mjs` bundles the page: PC only.
- After `node next/build.mjs --test`, with `RX_OUT=dist-next-test`: `node next/test/avatar-editor/editor.browser.mjs` and `gate.browser.mjs`.
- `test/unit/avapp*` and `test/unit/gpose*`, named in the task, do not exist. `test/e2e-accadjust.mjs` is covered by the two browser scripts.

## Not known yet

- Never built, type-checked or run in a browser. Sizes of our own code are not measured; the engine was: 1,093 KB (0.8.0: 2,860 KB before the avatar).
- Whether Roblox takes a rename that carries the outfit's real look (0.8.0 sent an empty one).
- Reading `meta` of a published look, and the pictures of the head shapes, follow the package's code, not a real answer.
- The browser's list of loaded resources may show the frame's address to the page. It is of no use without the code.
