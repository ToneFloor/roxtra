# How the foreign code was replaced (December 2026)

Up to version 1.0.1 ROXTRA held code from three GPL-3.0 projects (RoValra, RoAvatar, roavatar-renderer), and files that followed the logic of RoGold v2.1.2, which is
closed source. What came from where is listed in the headers of those files, in `docs/port/RESUSE-LOG.md` and in `docs/port/ROGOLD-PORT-LOG.md`, all in tag `v1.0.1`. The notes that were read out of those projects are no longer in `docs/port`.
On 2026-12-22 the owner asked for a version that is only our own. The first round (22 and 23 December) replaced the three GPL projects, the second (24 December) RoGold.

## Who saw what
| Side | Saw | Wrote |
|---|---|---|
| Describers | the old files | one page per feature: what it does, which Roblox addresses it asks, what is stored, what the user sees. No code, no inner names |
| Keeper | the old files | the clean copy: the old files, their assets and every sentence taken over are out |
| Builders | the clean copy and the pages | the new files |
| Checkers | both sides | a list of differences in behaviour, in words that hold no old code |

The builders were AI agents in fresh sessions. They were told never to open the old code, its history, the other projects or anything based on them, and to report it if they did by accident. Afterwards every command was read by a script: in the first round of all eight builder sessions and of the 64 helpers that changed files later, in the second round of all 237 sessions that wrote code. None of them opened an old file, the history or one of the other projects.

**The RoGold round.** 87 files carried a note that they follow RoGold. 51 more had none, but shared pieces of code with them. All 138 (11,200 lines) left the builders' folder first. In 115 of them nothing stayed. In the other 23 only single functions had followed RoGold: those were cut out and built new, and the rest, always our own, came back. Each of 41 parts then had its own describer, its own builder, and a checker who compared old and new, with the same inputs where something is computed. Another fresh builder repaired what the checker found, up to three times. The nine small pictures for games without an icon were drawn new, the rates for real money were taken from public sources of 23 December 2026, and settings texts that sounded like RoGold's were reworded.

What they did see of the old side, named here so nobody has to guess:
- The start of each session showed a short list of folder names and export names of this repository. Names only, no code.
- In the first round two builders saw a little of three RoGold parts that were still there: the first 25 lines of `refine.ts` and the exports of `thumbcam.ts`; and, while making the 3D view, about 25 lines of `refine.ts` and `gizmo.ts`. Nothing of it was used, and other builders wrote those files new in the second round.
- In the second round two helpers ran the tool that compares new files with old ones. It showed them the pieces both had in common, so only what already stood in their own files. After that the tool gave line numbers only.
- The checkers' test scripts run old and new files on the same inputs. 19 helpers that repaired something ran or opened one. The scripts name old paths and functions; one holds a line of old code.
- What the tools showed the builders in the second round was compared with the old files by a script: 259 pieces of 14 or more equal words stand only in old files. 251 came from the new files themselves, as their own builder had first written them. The other 8: one function signature in a page of notes (4 times), two lines of checkers' test scripts and a plain counting loop (twice).
- One session that fixed review findings saw, through a search, a few lines of our own test file `test/fixtures/old-0.8.0.mjs` (settings and storage names). After its last edit it was also shown work notes with folder names, export names and commit titles of the old version. In the last round one more helper saw a line of that test file the same way, and one listed the names of folders with test builds.
- The session that led the work had read the old files. It built none of the new ones. It made small edits in some of them: values written out plainly for the build, one style sheet moved to a file of its own, sentences that happened to equal RoGold's reworded, lists put in another order, comments. In the 3D view it only deleted three lines nobody used any more.
- On the web: help and developer pages of Roblox, and one search for how Roblox picks the colour of a name in chat.
- The leading session read how Roblox's trades page is built (from the live page and Roblox's own script) and gave it to the builder as a page of facts: which element holds what, in which order, and how Roblox marks the open one.

## What was measured
- Same runs of code in our tree and the three projects, before and after: 0.21 % before, 0.19 % after the first round, 0.13 % after the second (runs of 20 signs or words). What is left are patterns for web addresses and lists of Roblox's own names. The old files were mostly retold, not copied line by line, so this number says little about them: that is why they were replaced whole instead of edited
- Sentences, patterns and names that stand in both: 263 before, 216 after the first round, 205 after the second. What is left are names on Roblox's pages, body parts, currencies and everyday buttons like "Load more"
- The 3D view was built from Roblox's public file format notes, Roblox's own files and Roblox's own renders. Difference to Roblox's own pictures of the same avatars (0 = the same, 100 = black against white): bodies 0.8 (the old engine: 3.7) over ten people who keep Roblox's camera, heads 1.4 (the old engine: 8.3) over eight; the two others chose a camera of their own for the head
- The 115 files that were replaced whole, against their own old version: 14.2 % of the words stand in runs of 14 or more equal words. The longest such run has 233 words: the types for Roblox's answer about an avatar. The rest are imports, the types and names other files need, forms of Roblox's answers and lists of its item types
- When the new files were done, a script compared our build with RoGold's public package (2.1.3, read as text, never run; no builder saw it). Without the 3D library both use, 816 words stand in runs of 14 or more equal words: lists of Roblox's item types, field names and common short forms. No drawing is the same. Sentences that are the same are Roblox's own names and labels of two or three words
- The same comparison with BTRoblox 3.7.1 and RoSeal 2.1.69, which gave ideas: nothing but the 3D library, lists of Roblox's item types, its chat colours, class names of its pages and labels of two or three words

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
Setting ids, defaults, saved data, Roblox's addresses and answers, and the names of things on Roblox's pages. They are facts about our users' data and about Roblox.

## Rule from here on
Never copy from those projects or from any other extension, nor from our own files in versions up to 1.0.1. Want a feature they have? Write down what it does, in your own words, and build from that.

This page says what was done. It is not legal advice.
