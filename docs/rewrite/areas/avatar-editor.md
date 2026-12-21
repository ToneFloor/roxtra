# Full avatar editor (`avatar.studio`)

Code: `next/src/features/avatar/editor/`. Tests: `next/test/avatar-editor/`. The rest of the avatar area is `areas/avatar.md`.
Behaviour of each tool and the known problems (P numbers) are described there, sections 1, 4 and 5.

## Needs

From the avatar area (its files, so please add these; each is a few lines):

1. **`next/src/features/avatar/build.mjs`** (new file). The build only looks for hooks there:
   ```js
   // The full editor's page is built by its own hook.
   export { build } from "./editor/build.mjs";
   ```
2. **`worker.ts`**: export a list, so the frame's requests are answered:
   ```ts
   import { editorWorker } from "./editor/worker";
   export const worker: readonly WorkerModule[] = [{ on: [/* openItems, as now */] }, editorWorker];
   ```
3. **`api/change.ts`: `makeChanger(net, turn, after, door?)`** with
   `door = { allowed(step): Step; steps(p: Preview): Step[]; refusal(step, answer, nameOf): string | null }`, defaults as today
   (`assertAllowedStep`, `stepsFor`, `refusal`). The editor saves everything in one `PATCH v4/avatar` as 0.8.0's editor did, so an avatar is
   never half changed, and it writes outfits (v4, with background), looks and the picture. Its table is `editor/steps.ts`.
   Until this is there the editor saves through your four steps, and what only its own table allows says that it was not sent.
4. **Lock**: `turn` in `api/avatar.shared.ts` uses the locks of roblox.com; in the editor's frame the same line uses the extension's locks. So a tool on
   the page and the editor's frame do not take turns with each other. The worker sends one editor write at a time; a shared lock would need a message.

Nothing else needs to change: `api/`, `look/`, `ask.shared.ts` and `view.shared.ts` run unchanged inside the frame, because the editor's build puts its own request file
in the place of `core/net`.
