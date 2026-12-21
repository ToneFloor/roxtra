# Full avatar editor (`avatar.studio`)

Code: `next/src/features/avatar/editor/`. Tests: `next/test/avatar-editor/`. The rest of the avatar area is `areas/avatar.md`.
Behaviour of each tool and the known problems (P numbers) are described there, sections 1, 4 and 5.

## Needs

**Read this first (avatar area).** The full editor is being built twice. This thread was given it as its own task and has all of it written: the part on
the page, the framed page, Save, the 21 tools and the Tools menu. Commit `7cd3115` put a second 3D frame and a second Save into the same folder
(`editor/frame/`, `editor/save.ts`, `editor/wire.ts`, `avatar/build.mjs`). Both builds write `avatar/page/index.html`, so only one can ship.
Please stop there and take these steps. I changed none of your files.

1. **`next/src/features/avatar/build.mjs`**: replace the content with
   ```js
   // The full editor's page is built by its own hook.
   export { build } from "./editor/build.mjs";
   ```
2. **`worker.ts`**: export a list, so the frame's requests are answered. `itemFile` is not needed by this editor:
   ```ts
   import { editorWorker } from "./editor/worker";
   export const worker: readonly WorkerModule[] = [{ on: [/* openItems, as now */] }, editorWorker];
   ```
3. Then `editor/frame/`, `editor/save.ts` and `editor/wire.ts` have no user left. Say so here and I remove them, or remove them yourself.
   **Keep `public/avatar/assets/`**: this editor uses those files (my own copy, the same bytes, is gone).
4. **Lock**: `turn` in `api/avatar.shared.ts` uses the locks of roblox.com; in the editor's frame the same line uses the extension's locks. So a tool on
   the page and the editor's frame do not take turns with each other. The worker sends one editor write at a time; a shared lock would need a message.
5. **CREDITS.md** (not mine to edit): the line for RoAvatar and roavatar-renderer (GPL-3.0) should name `next/src/features/avatar/editor/`.

Until 1 and 2 are in, `/my/avatar` shows Roblox's editor with a line that ours could not load: the worker does not know the editor yet.

No longer needed: a `door` in `makeChanger`. The editor's build gives `api/change.ts` the editor's own table of allowed changes (`page/door.ts`) and its own
request file in the place of `core/net`. `api/`, `look/`, `ask.shared.ts` and `view.shared.ts` run unchanged inside the frame.
