# ROXTRA: credits and licence

Roxtra is licensed under the **GNU General Public License v3.0** (see `LICENSE`). No store publishing.

## RoValra (GPL-3.0)
Parts of Roxtra are copied or adapted from **RoValra** by Valra, https://github.com/NotValra/RoValra (GPL-3.0).
Where RoValra code is used, its copyright and licence notice stay with the file (see the header of each such file) and the origin is listed in `docs/port/RESUSE-LOG.md`. Feature-by-feature comparison and the 2026-12-20 ports (RoValra commit 4c2206d): `docs/rovalra-parity.md`.
Not used, by RoValra's own notice: its logo, icons and donator-tier art (not GPL), and its `apis.rovalra.com` service (terms forbid replacement projects). Roxtra is not affiliated with or endorsed by RoValra.

## RoGold (Alrovi ApS)
ROXTRA is a fork-style port of **RoGold**'s feature set, with credit to RoGold: its features, the Roblox endpoints it calls
and the data formats it reads were studied from RoGold v2.1.2 and rebuilt for ROXTRA. RoGold is distributed only as minified
bundles, so its code was ported by behaviour and re-written rather than pasted; no RoGold bundle code is included.
ROXTRA is not affiliated with or endorsed by RoGold.

## RoAvatar and roavatar-renderer (GPL-3.0)
The ROXTRA Avatar Editor (setting `avatar.studio`, `src/avatarapp/`, built to `avatar/page/` + `avatar/assets/`) is adapted from
**RoAvatar** by steinann and contributors, https://github.com/steinann/RoAvatar (GPL-3.0, commit 18a7c4fd2a3d488bf4a74b5d459524be23a7d416):
its React editor (`src/App.tsx`, `src/react/*`, `src/main.tsx`, `src/index.css`, `index.html`), its background fetch, and its
`public/assets` (rigs, rbxasset meshes / textures, UI images; not its `icons/`). The 3D renderer is the npm package
**roavatar-renderer** 1.11.1 (GPL-3.0, https://github.com/steinann/RoAvatar-Renderer, gitHead 1bced5f4556ac2c0e356d7c53605dbdf36a1c7ec),
bundled unchanged; its worker is extracted from it at build time and its bundled Draco decoder (Apache-2.0, Google) is copied.
Every adapted file says so in its header. ROXTRA changes: ROXTRA branding and colours, one-request Save (`src/avatarapp/rxSave.ts`),
no autosave, no RoAvatar server (api.roavatar.net), Discord, share, try-in-game, plugin, version or review popups.
Not used, by RoAvatar's licence notice: its name and logo (the UI says "ROXTRA Avatar Editor"; the editor's settings menu says
"Editor based on RoAvatar (GPL-3.0)"). ROXTRA is not affiliated with or endorsed by RoAvatar.

Libraries bundled into the editor page: React and React DOM (MIT, Meta), three.js (MIT), react-tooltip (MIT, with @floating-ui, MIT),
n8ao (CC0-1.0) and postprocessing (Zlib) via roavatar-renderer, fzstd (MIT).
Icon font: a subset of **Material Symbols Outlined** (Apache-2.0, Google), `src/avatarapp/public/material-symbols-outlined.woff2`.

## Other inspiration
BTRoblox, RoSeal (feature ideas only; no code).

## Builder Sans (Roblox Corporation): not included
ROXTRA's own pages show Roblox's font Builder Sans, but no font file is in this repository or in a release. Its licence allows it only for making and promoting
Roblox creations: "You agree to not use or distribute the font for any other purpose whatsoever unless permitted by the Roblox Corporation in writing."
(https://create.roblox.com/docs/resources/builder-font-license). The page takes an installed copy, else the file Roblox's own pages load from Roblox's server.
