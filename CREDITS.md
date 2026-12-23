# ROXTRA: credits and licence

Roxtra is licensed under the **GNU General Public License v3.0** (see `LICENSE`). No store publishing.

## RoGold (Alrovi ApS)
ROXTRA is a fork-style port of **RoGold**'s feature set, with credit to RoGold: its features, the Roblox endpoints it calls
and the data formats it reads were studied from RoGold v2.1.2 and rebuilt for ROXTRA. RoGold is distributed only as minified
bundles, so its code was ported by behaviour and re-written rather than pasted; no RoGold bundle code is included.
Files that follow it closely say so at the top; they are used with the owner's permission.
ROXTRA is not affiliated with or endorsed by RoGold.

## Libraries
- three.js (MIT, https://threejs.org): draws the avatar editor's 3D view.
- Draco (Apache 2.0, by Google, https://github.com/google/draco): unpacks Roblox's compressed meshes. The decoder that comes with three.js, with one export line added by us.
- tweetnacl (Unlicense, public domain): seals secrets for Roblox's Open Cloud.

The avatar editor also ships 12 of Roblox's own files, unchanged, from the `content` folder of a Roblox install: the classic head, the five classic body parts,
the classic face, and the five shapes shirts and pants are painted with (`src/features/avatar/public/avatar/assets/rbxasset`). They are Roblox's, not ours.

## Written new in December 2026
Versions up to 1.0.1 held code and files from **RoValra** (GPL-3.0, by Valra, https://github.com/NotValra/RoValra) and from **RoAvatar** and
**roavatar-renderer** (GPL-3.0, by steinann and contributors, https://github.com/steinann/RoAvatar). Those versions stay under the GPL-3.0.
Every such file was replaced: one side described what a feature does, another side built it from that description without seeing the old code.
How that was done and what was checked: `docs/rewrite/CLEANROOM.md`.

## Ideas
BTRoblox, RoSeal, RoValra and RoAvatar (feature ideas only; no code). ROXTRA is not affiliated with or endorsed by any of them.

## Builder Sans (Roblox Corporation): not included
ROXTRA's own pages show Roblox's font Builder Sans, but no font file is in this repository or in a release. Its licence allows it only for making and promoting
Roblox creations: "You agree to not use or distribute the font for any other purpose whatsoever unless permitted by the Roblox Corporation in writing."
(https://create.roblox.com/docs/resources/builder-font-license). The page takes an installed copy, else the file Roblox's own pages load from Roblox's server.
