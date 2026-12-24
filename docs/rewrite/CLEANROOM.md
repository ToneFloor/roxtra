# How the foreign code was replaced (December 2026)

Up to version 1.0.1 ROXTRA held code from three GPL-3.0 projects: RoValra, RoAvatar and roavatar-renderer. What came from where is listed in the headers of
those files and in `docs/port/RESUSE-LOG.md`, both in tag `v1.0.1`. On 2026-12-22 the owner asked for a version that is only our own.

## Who saw what
| Side | Saw | Wrote |
|---|---|---|
| Describers | the old files | one page per feature: what it does, which Roblox addresses it asks, what is stored, what the user sees. No code, no inner names |
| Keeper | the old files | the clean copy: the old files, their assets and every sentence taken over are out |
| Builders | the clean copy and the pages | the new files |
| Checkers | both sides | a list of differences in behaviour, in words that hold no old code |

The builders were AI agents in fresh sessions. They were told never to open the old code, its history, the three projects or anything based on them, and to report it if they did by accident. Afterwards every command of all eight builder sessions, and of the 63 helpers that changed files later, was read by a script: none of them opened an old file, the history or one of the three projects.

What they did see of the old side, named here so nobody has to guess:
- The start of each session showed a short list of folder names and export names of this repository. Names only, no code.
- Two builders saw a little of three RoGold parts that stay: the first 25 lines of `refine.ts` and the exports of `thumbcam.ts`; and, while making the 3D view, about 25 lines of `refine.ts` and `gizmo.ts`. Nothing of it was used.
- One session that fixed review findings saw, through a search, a few lines of our own test file `test/fixtures/old-0.8.0.mjs` (settings and storage names). After its last edit it was also shown work notes with folder names, export names and commit titles of the old version. In the last round one more helper saw a line of that test file the same way, and one listed the names of folders with test builds.
- The session that led the work had read the old files. It wrote nothing in the new files that replace them; in the 3D view it only deleted three lines nobody used any more.
- On the web: help and developer pages of Roblox, and one search for how Roblox picks the colour of a name in chat.

## What was measured
- Same runs of code in our tree and the three projects, before and after: 0.21 % before, 0.19 % after (runs of 20 signs or words). What is left are patterns for web addresses and lists of Roblox's own names. The old files were mostly retold, not copied line by line, so this number says little about them: that is why they were replaced whole instead of edited
- Sentences, patterns and names that stand in both: 263 before, 216 after. What is left are names on Roblox's pages, body parts, currencies and everyday buttons like "Load more"
- The 3D view was built from Roblox's public file format notes, Roblox's own files and Roblox's own renders. Difference to Roblox's pictures (0 = the same): bodies 1.2 (the old engine: 3.7), heads 10.0 (the old engine: 11.5), over 24 avatars

## Numbers with a basis of our own
Some numbers and lists look like those of the old files because Roblox sets them. Each was found again without the old files:
| What | Where it comes from |
|---|---|
| The order of clothing layers | Roblox's own answers: 330 public avatars; 50 published looks use the same numbers minus 2 |
| The rule for a game picture made by AI | over 600 ordinary pictures of 240 games (2013 to 2026): none has another name, and their two dates are 0 to 174 ms apart |
| 5 free badges a day, then 100 Robux | Roblox's help pages |
| Names of menu counts and banners | read in the scripts that roblox.com loads |
| How different two head pictures may be | the common limit for this kind of picture hash (N. Krawetz, 2011) |

## What stayed the same on purpose
Setting names, defaults, saved data, Roblox's addresses and answers, and the names of things on Roblox's pages. They are facts about our users' data and about Roblox.

## Rule from here on
Never copy from those projects, nor from our own files in versions up to 1.0.1. Want a feature they have? Write down what it does, in your own words, and build from that.

This page says what was done. It is not legal advice.
