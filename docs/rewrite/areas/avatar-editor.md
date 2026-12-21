# Full avatar editor (`avatar.studio`)

Code: `next/src/features/avatar/editor/`. Tests: `next/test/avatar-editor/`. The rest of the avatar area is `areas/avatar.md`.
Behaviour of each tool and the known problems (P numbers) are described there, sections 1, 4 and 5.

## Needs

From the avatar area:

1. Done: `avatar/build.mjs` and `avatar/worker.ts` use this editor. A second 3D frame and Save, written here at the same time, are gone.
   `public/avatar/assets/` stays: this editor uses those files.
2. **Open. Lock**: `turn` in `api/avatar.shared.ts` uses the locks of roblox.com; in the editor's frame the same line uses the extension's locks. So a tool on
   the page and the editor's frame do not take turns with each other. Both read the avatar again before a change. The worker sends one editor write at a time;
   a shared lock would need a message.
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

- `node --test next/test/avatar-editor/*.test.mjs`: Save, the worker's gate, the look and its table, device avatars, tools and lists, the host, sizes.
  `size.test.mjs` bundles the page: PC only.
- After `node next/build.mjs --test`, with `RX_OUT=dist-next-test`: `node next/test/avatar-editor/editor.browser.mjs` and `gate.browser.mjs`.
- `test/unit/avapp*` and `test/unit/gpose*`, named in the task, do not exist. `test/e2e-accadjust.mjs` is covered by the two browser scripts.

## Not known yet

- Never built, type-checked or run in a browser. Sizes of our own code are not measured; the engine was: 1,093 KB (0.8.0: 2,860 KB before the avatar).
- Whether Roblox takes a rename that carries the outfit's real look (0.8.0 sent an empty one).
- Reading `meta` of a published look, and the pictures of the head shapes, follow the package's code, not a real answer.
- The browser's list of loaded resources may show the frame's address to the page. It is of no use without the code.
