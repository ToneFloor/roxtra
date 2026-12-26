# ROXTRA: credits and licence

ROXTRA is free software under the **GNU General Public License v3.0** (see [LICENSE](LICENSE)). The source code is at https://github.com/ToneFloor/roxtra.

## Libraries
- three.js (MIT, https://threejs.org): draws the avatar editor's 3D view.
- Draco (Apache 2.0, by Google, https://github.com/google/draco): unpacks Roblox's compressed meshes. The decoder that comes with three.js, with one export line added by us.
- tweetnacl (Unlicense, public domain): seals secrets for Roblox's Open Cloud.

The avatar editor also ships 12 of Roblox's own files, unchanged, from the `content` folder of a Roblox install: the classic head, the five classic body parts,
the classic face, and the five shapes shirts and pants are painted with (`src/features/avatar/public/avatar/assets/rbxasset`). They are Roblox's, not ours.

## Written new in December 2026
Versions up to 1.0.1 held code and files from other projects:
- **RoValra** (GPL-3.0, by Valra, https://github.com/NotValra/RoValra)
- **RoAvatar** and **roavatar-renderer** (GPL-3.0, by steinann and contributors, https://github.com/steinann/RoAvatar)
- **RoGold** v2.1.2 (closed source, by Alrovi ApS): files that followed its logic, some of its numbers and nine of its pictures

All of it was replaced: one side described what a feature does, another side built it from that description without seeing the old code. In 23 files only single
functions had followed RoGold: those were built new, and the rest of these files, always our own, stayed.
How that was done and what was checked: `docs/rewrite/CLEANROOM.md`. The old versions keep their old terms.

## Ideas
RoGold, BTRoblox, RoSeal, RoValra and RoAvatar gave feature ideas. None of their code is in ROXTRA. ROXTRA is not affiliated with or endorsed by any of them.

## Builder Sans (Roblox Corporation): not included
ROXTRA's own pages show Roblox's font Builder Sans, but no font file is in this repository or in a release. Its licence allows it only for making and promoting
Roblox creations: "You agree to not use or distribute the font for any other purpose whatsoever unless permitted by the Roblox Corporation in writing."
(https://create.roblox.com/docs/resources/builder-font-license). The page takes an installed copy, else the file Roblox's own pages load from Roblox's server.
