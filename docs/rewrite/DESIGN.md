# ROXTRA design

The kit is `src/ui/`. Every signature is in `api.ts`. See it: `node test/ui/demo.mjs`, `--shots` writes pictures to `test/shots/kit/`.
It should look like Roblox on a good day. The quality comes from spacing, type and motion, not from decoration.
One accent and one filled button per view. No gradients, glows, glass, icon tiles, coloured left borders. A colour never speaks alone: add a word or a sign.

## Type, space, shape
- Font: `--rx-font`, Roblox's own Builder Sans. On roblox.com the page brings it; on our own pages and frames `ownPage` does (installed, else Roblox's server, else Arial). Its licence forbids shipping it. Page title `h1` 28/34 bold, section `h2` 20/26 bold, card title `h3` 16/22 semibold, text 14/20, `.small` 12/16.
- Names and values are strong (`b`, `--rx-text-strong`), explanations `.muted`. Numbers that change or line up: `.num`.
- Space: `--rx-s1` 4, `s2` 8, `s3` 12, `s4` 16, `s5` 24, `s6` 32 px. Inside a control 8, between controls 12, in a card 16, between sections 32 or more.
- `--rx-top` is how high Roblox's own bar is (40 px, 82 in a narrow window): what sticks or scrolls to the top starts under it.
- Corners: `--rx-r1` 6 (badge), `r2` 8 (controls), `r3` 12 (cards, windows; a theme pack may change it), `--rx-pill`. The Corners setting changes all three (`r1` only gets smaller). A picture under 72 px takes `rp`: `r2`, but a quarter of the picture at most. Controls are 40 px high, small ones 32: a bar of ours in Roblox's page takes the small ones, all of them, our own windows and pages the 40.

## Colour
Only `--rx-*` names. They point at Roblox's variables, so dark, light, the user's accent and theme packs just work. A plain colour in a feature is a bug.
- Surfaces `--rx-surface-0` page, `-1` card, `-2` floating, `-3` filled block. Lines `--rx-line`, `--rx-line-strong`. States `--rx-hover`, `--rx-press`.
- Text `--rx-text`, `-strong`, `-muted`. Filled button `--rx-primary` with `--rx-on-primary`. Selected `--rx-emph`. Meaning `--rx-pos`, `--rx-neg`, `--rx-warn`, each with `-soft` (fill) and `--rx-on-…` (text on it).
- Heat scale: `color-mix(in srgb, var(--rx-emph) 20%, var(--rx-surface-1))`, then 45, 70 and 100%. It follows every theme.

## Motion
Only `translate`, `scale`, `rotate` and `opacity` move. Durations: 120 ms press, hover, leaving. 180 ms enter, move. 240 ms windows, height. 320 ms is the longest.
Easing: `enter` starts fast and lands softly, `exit` leaves quickly, `move` for what is already there. In CSS: `--rx-dur-1..3`, `--rx-ease`, `--rx-ease-in`, `--rx-ease-out`.
- Do the work first, never wait for a motion. A second press starts from where things are now; a shorter way takes less time.
- Lists: the first 8 follow each other, the rest comes at once. Nothing off screen moves. Nothing loops for ever; an unknown wait slows down and rests.
- Reduced motion, a hidden tab or the ROXTRA setting: everything lands at once. For your own drawing loop (3D) ask `isStill()`.
- Never write `transition` for enter, leave, move or height yourself. Hover colours and `rotate` in your own CSS are fine, with the tokens.

## Which file holds what
Each part loads once, and only on pages with a feature that imports it. Import from `"../../ui"` or `"../../ui/<part>.shared"`. KB minified / zipped:
- `ui` 16.5 / 6.8: `mount pageCss h real seen mask enter exit glide isStill icon button iconButton`
- `flow` 19.3 / 7.3: `reorder collapse swap enterAll rollingNumber tabs segments disclosure shelf pageRow card badge chip avatar skeleton emptyState noMatch failed waitText progress tileButton`
- `forms` 9.6 / 3.4: `toggle checkbox textField searchField slider colorField` · `float` 11.6 / 4.8: `openMenu select openPopover tooltip`
- `window` 9.1 / 4.1: `openDialog confirm` · `toast` 4.5 / 2.3: `toast undoable copy dock`, needs flow · `list` 8.2 / 3.8: `list table sortable`, needs flow
- `ui/icons` (plain strings, only what you use) and `ui/own-page` (our own pages and frames: `ownPage("dark")`) are copied into your file.

## Rules that keep people safe
- `onPress` and every `on…` runs only for a real press on something the user can see. For your own elements: `if (!real(e)) return;`.
- **Anything that spends, sends, deletes or changes the account asks `confirm`.** A normal button is not proof: a page can draw a picture over it.
- `confirm` has its own colours and font, so no theme or page style reaches it. Its button sleeps for half a second after it opened, moved, or was covered. A press counts if the window is still visible 0.15 s later. Tests wait until it is enabled. A page that draws no frame for 0.1 s also puts it back to sleep (0.25 s on a computer that is always slow). In its body: plain text and kit parts, never `mask` the price or the name. A `mask` in there follows Streamer mode itself, not the page's `--rx-mask-*`.
- In a frame on roblox.com the page around it could fade or cover us. `confirm` then refuses the press and says so. So never put `opacity` or a `filter` on such a frame: mask inside it. Firefox can't tell us, so there this one check is missing; there the page's own popovers close while the question is open and come back after. A frame can't see that the page zoomed it small: the script outside undoes it (`unzoom`), as the Switch Accounts window does. All this counts for buying, sending and deleting; switching accounts never asks (decision 63).
- Private values go through `mask(el, "robux")`. Streamer mode then hides them, also in closed roots.
- Everything takes a `signal` or lives in a `mount()` box. When that ends, nothing is left behind.

## One way for each of these
- Taking one entry off a list of ours: at once, then `undoable("Bee Swarm removed", undo)`. `confirm` first, and it says what goes: emptying a list, deleting what takes other things along (a playlist with games, a category with people in it, an avatar kept on this device), resetting what somebody typed, and anything on the Roblox account. The way back is offered after both.
- Hiding: "Hide", at once, then `undoable`. The way back is called "Unhide", for all of them "Unhide all", with the number where a list shows them.
- "Load more" stands only while there is more. It is grey only while Roblox makes us wait and nothing loaded is left to show, and then says why. At the end the line with the count says that this is everything.
- A filter that is on shows in its button: "Filter (2)". "Clear filters" is the last thing in its box, and the button of the empty state when filters hide everything.
- A tick box chooses what a list shows, or is one part of a form. A switch turns something on or off by itself.
- A copy says "Copied", or "Couldn't copy": `copy(text)` in a message, `copy(text, button)` on the button.
- A search or filter that finds nothing: `noMatch(clear?)`.
- Renaming in place: `textField({ onSave })`. Enter or leaving the field saves, Escape takes it back.
- Sorting: one menu with what to sort by and the direction together: "Most visits", "Name: A to Z". No arrow button.
- Escape empties a filled search field first, then closes.

## Components
```ts
// mount: a box the page's CSS can't reach. `css` is yours, prefix nothing
const root = mount(host, { signal: ctx.signal, css: `.row{display:flex;gap:var(--rx-s2)}` });
root.box.append(h("div", { class: "row" }, "Hello"));
// button: "primary" once per view, "normal", "quiet", "danger". Busy keeps its width. While the promise of a press runs, the next press does not count (4 s at most)
const save = button({ label: "Save", kind: "primary", onPress: () => { save.set({ busy: true }); void work().finally(() => save.set({ busy: false })); } });
root.box.append(save.el);
// iconButton: the label is its tip and what a screen reader says
const star = iconButton({ icon: iStar, label: "Favourite", pressed: false, onPress: () => star.set({ pressed: true }) });
root.box.append(star.el);
// tileButton: for Roblox's own tiles, in the page itself, no shadow root per tile
const play = tileButton({ icon: iPlay, label: "Play", onPress: () => join() });
tile.append(play.el);
// toggle and checkbox: return a promise and it flips back when saving fails. `set({ checked })` waits for nothing, but never turns back a tick that is being saved
const sound = toggle({ label: "Sound", checked: true, onChange: (on) => store(on) });
const full = checkbox({ label: "Hide full servers", onChange: (on) => filter(on) });
// textField: type "text", "password", "number" or "date"; `rows` makes it a text area
const name = textField({ label: "Label", maxLength: 24, onInput: (v) => name.set({ error: v ? null : "Give it a name" }) });
const since = textField({ label: "From", type: "date", value: "2026-12-01", onInput: (day) => store(day) });
// searchField: calls after a short pause, Escape clears
const find = searchField({ label: "Search players", onSearch: (q) => filter(q) });
root.box.append(find.el);
// slider: onInput while dragging, onChange when let go
const most = slider({ label: "At most", min: 1, max: 50, value: 20, format: (v) => `${v} players`, onChange: (v) => store(v) });
root.box.append(most.el);
// colorField: always gives #rrggbb. For see-through add a slider
const accent = colorField({ label: "Accent", value: "#c8161d", onChange: (hex) => store(hex) });
root.box.append(accent.el);
// select: for more than five choices
const sort = select({ label: "Sort", value: "ping", choices: [{ value: "ping", label: "Best ping" }, { value: "few", label: "Fewest players" }], onChange: (v) => store(v) });
root.box.append(sort.el);
// segments: two to five choices, always visible
const view = segments({ label: "View", value: "all", choices: [{ value: "all", label: "All" }, { value: "mine", label: "Mine" }], onChange: (v) => store(v) });
root.box.append(view.el);
// tabs: draws the panel and slides it in from the right side
const pages = tabs({ label: "Game", value: "about", tabs: [{ value: "about", label: "About" }, { value: "store", label: "Store" }], panel: (t) => h("p", null, t) });
root.box.append(pages.el);
// openMenu: arrows, letters, Escape. "line" separates
const more = iconButton({ icon: iMore, label: "More", onPress: () => openMenu(more.el, { label: "Server", items: [{ label: "Copy link", onPress: () => join() }, "line", { label: "Forget", danger: true, onPress: () => join() }] }) });
root.box.append(more.el);
// openPopover: any content; Tab stays inside, the focus comes back. `signal` closes it
const pop = openPopover(save.el, { label: "Filter", body: most.el });
void pop.closed.then(() => store(1));
// tooltip: explains, never the only place for something important. A `title` inside a mount() box looks the same by itself
tooltip(save.el, "Ping is measured by Roblox, not by you.");
tooltip(star.el, () => (star.el.ariaPressed === "true" ? "Remove" : "Add"));
// openDialog: at "middle", "top" (search) or "side" (on the left, clear of Roblox's chat; the page stays usable). `from` grows it out of a card
const win = openDialog({ title: "Tower Climb", from: tile, body: h("p", null, "Text"), actions: [save.el] });
void win.closed.then(() => store(1));
// confirm: say what happens and that it can't be undone. `word` must be typed first
const yes = await confirm({ title: "Remove Mika?", body: "This erases the saved login.", confirm: "Remove", danger: true, word: "REMOVE" });
if (yes) join();
// toast: what happened, with Undo when you can. `body` for a second line or a picture, `ms: 0` stays until it is answered
const note = toast({ text: "Copied", kind: "good", action: { label: "Undo", onPress: () => join() } });
note.set({ text: "Copied twice" });
// dock: anything else that floats. One stack per side, never on Roblox's chat
const leave = dock(h("div", null, "Streamer mode is on"), "left");
ctx.signal.addEventListener("abort", leave);
// card: with `label` the whole card is one button, controls inside still work
const card1 = card({ label: "Open Tower Climb", body: [h("h3", null, "Tower Climb"), h("div", { class: "muted" }, "Yesterday")], onPress: () => join() });
root.box.append(card1);
// list: draws visible rows only. minWidth makes it a grid. For a tree: give it the open rows, set aria-level
const many = list({ label: "Players", items: people, key: (p) => p.id, rowHeight: 48, row: (p) => h("div", null, p.name), signal: ctx.signal });
many.items(people.slice(1)); // removed, added and moved rows glide
// table: `sort` makes the header a button, `num` lines digits up
const sales = table({ label: "Sales", items: people, key: (p) => p.id, columns: [{ label: "Name", width: "2fr", cell: (p) => p.name }, { label: "Robux", num: true, sort: (a, b) => a.n - b.n, cell: (p) => p.n }], signal: ctx.signal });
root.box.append(sales.el);
// sortable: mouse, finger, or Space and the arrows. Store the order in onMove
sortable(box, { grip: "[data-rx-grip]", label: (row) => row.textContent ?? "", onMove: (from, to) => store([from, to]), signal: ctx.signal });
star.el.setAttribute("data-rx-grip", "");
// shelf: one row of whole cards, about `width` px each, that scrolls sideways; an arrow press is a full page. A row of your own: `pageRow` with `paged(gap)` on its cards
const recent = shelf({ label: "Recently played", items: [card1] });
root.box.append(recent);
// disclosure: the body is drawn when first opened
const details = disclosure({ label: "Details", body: () => h("p", null, "Longer text") });
root.box.append(details.el);
// skeleton, emptyState, swap: reserve the space (core `slot`), then load, then swap. Say what to do when there is nothing
box.append(skeleton("text", { count: 3 }));
void swap(box, people.length ? many.el : emptyState({ title: "No servers match", text: "Loosen a filter.", action: save.el }));
// badge, chip, avatar: a fact, a filter or removable tag, a person
root.box.append(badge("Slow", { tone: "warn", dot: true }), badge("Builders", { color: "#7a5cff" }), avatar({ name: "Mika", src: null, size: 32 }));
root.box.append(chip({ label: "Online", count: 12, pressed: true, onPress: () => filter(true) }).el, chip({ label: "Obby", onRemove: () => filter(false) }).el);
// progress and rollingNumber: null is "no idea how long"; only digits that change roll
const bar = progress({ label: "Copying", value: null }), total = rollingNumber(12840, number); // from core/format
bar.set({ value: 0.5 }); total.set({ value: 13090 });
// reorder, collapse, enter, exit: also for Roblox's own lists (add, remove, hide or CSS `order` inside the function)
void reorder(tile, () => { play.el.style.order = "-1"; });
void collapse(box, false); void enter(card1, { from: "down" }); void exit(card1);
```

## Not in the kit, and what to do instead
- **Chart:** `trades-money` builds the only one, on these tokens. **Suggestions under Roblox's own search field:** `list` in your `mount()` box, keys stay with that feature.
- **Dragging into a folder or onto a preview:** "Move to…" in the row's menu; it also works on a keyboard. **Sorting 2,000 rows by hand:** the same menu with up, down, top.
- **Colour grid:** small buttons with `pressed`, `colorField` for the own value. **Pager, inline editor:** two `iconButton`s and `swap`; `textField` with `onSubmit`.
- **A dice turn:** CSS `rotate` with `--rx-dur-3`. **Fixed ids in `confirm`:** find the button by its text through the test build.

## Needs from others
- `foundation`: load a shared part on demand, so a menu costs nothing until pressed. Define `__RX_TEST__` in the test build (it opens closed roots) and own the one deep-query helper. **Core 13.5 + base 15.2 KB is over the 21.3 KB limit of the `search`, `other`, `messages` and `privateServer` pages:** there, start on `near`, `hover` or a message, or give the kit its own allowance.
- `look`: a small feature that sets `data-rx-still` on `<html>` for `perf.reduceMotion`, and `--rx-mask-<part>` (a CSS filter) for streamer mode. An accent needs `--rx-accent-on` with a contrast of 4.5 or more.

## Checks
Anywhere: `npx tsc -p . && npx tsc -p test/ui` types · `node --test test/ui/*.test.mjs` logic · `node test/ui/size.mjs` sizes.
They start a browser, so only on the owner's PC, never on Cloud: `node test/ui/kit-check.mjs [part]` · `node test/ui/demo.mjs --shots` pictures.
