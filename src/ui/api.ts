// Every signature of the UI kit in one file: types only, 0 bytes in the build.
// Where to import from. Each line is one file that loads once, and only on pages that use it:
//   "../../ui"                mount pageCss h real seen mask  enter exit glide isStill  icon button iconButton
//   "../../ui/flow.shared"    reorder collapse swap enterAll rollingNumber  tabs segments disclosure shelf  card badge chip avatar skeleton emptyState failed progress tileButton
//   "../../ui/forms.shared"   toggle checkbox textField searchField slider colorField
//   "../../ui/float.shared"   openMenu select openPopover tooltip
//   "../../ui/window.shared"  openDialog confirm
//   "../../ui/toast.shared"   toast dock
//   "../../ui/list.shared"    list table sortable
//   "../../ui/icons"          iClose iCheck ... (plain strings, only the ones you use are packed)
//   "../../ui/own-page"       ownPage: for our own extension pages and frames
// Rules for all of it:
//  - Every on...() callback runs only for a real press by the user on something they can see (guard.ts). A page script's click() does nothing.
//  - A control returns { el, set(patch) }. Append `el` inside a mount() box. `set` changes what is shown and never calls your callback.
//  - `signal`: abort it (or call root.destroy()) and every listener, observer and timer is gone.

export type Child = Node | string | number | null | undefined | false | readonly Child[];
/** Path data of a 24x24 line icon, one of the i... constants in icons.ts, or your own string. */
export type IconPath = string;

export interface Handle<State> { readonly el: HTMLElement; set(patch: Partial<State>): void }

// ── mount ──────────────────────────────────────────────────────────────────────
export interface MountOptions { /** Closed, and no colour, font or variable of the page or a theme gets in. What `confirm` uses. */ sealed?: boolean; /** Page scripts can't reach inside. For anything that acts on the account. */ closed?: boolean; /** Your area's own rules. Use tokens only. */ css?: string; signal?: AbortSignal }
export interface UiRoot { readonly host: HTMLElement; /** Append your UI here. */ readonly box: HTMLElement; readonly signal: AbortSignal; destroy(): void }
export type Mount = (host: HTMLElement, o?: MountOptions) => UiRoot;

// ── guard ──────────────────────────────────────────────────────────────────────
/** The element is on screen, at least 8x8 px, and its opacity including parents is `min` (default .5) or more. */
export type Seen = (el: Element, min?: number) => boolean;
/** A real user event, at the place where the element is, and it is `seen`. Kit controls already check this.
 *  Not enough for anything that spends, sends or deletes: a page can still draw a picture over a control that lets clicks through. Only `confirm` notices that. */
export type Real = (e: Event, min?: number) => boolean;

// ── motion ─────────────────────────────────────────────────────────────────────
export type Side = "up" | "down" | "left" | "right";
/** true when it ran to the end, false when something newer took over. Never wait for it before doing the work. */
export type Done = Promise<boolean>;
export type SetReduced = (on: boolean) => void;                                   // the perf.reduceMotion setting; the system setting is read by the kit
export type Enter = (el: HTMLElement, o?: { from?: Side | "scale" | "fade"; delay?: number }) => Done;
export type Exit = (el: HTMLElement, o?: { to?: Side | "scale" | "fade"; /** Default true. false: `hidden` instead of removed. */ remove?: boolean }) => Done;
export type EnterAll = (els: Iterable<HTMLElement>) => Done;                       // staggered; only the first 8 wait, off screen ones just appear
/** Measure the children, run `change` (add, remove, move, hide, or set CSS `order`), then glide every child to its new place. New ones enter, removed ones leave.
 *  Works on Roblox's own lists: nothing is moved in the page, no style stays behind, off screen children are left alone. */
export type Reorder = (parent: HTMLElement, change: () => void) => Done;
export type Collapse = (el: HTMLElement, open: boolean) => Done;                   // height open and close; what is below glides along
/** `el` grows out of `from` (a card) into its own place. unmorph goes back. */
export type Morph = (el: HTMLElement, from: Element) => Done;
/** Replace everything in `box`: old content leaves, new content enters. Use it for tabs, pages, and loading to loaded. */
export type Swap = (box: HTMLElement, next: Child, o?: { from?: Side | "fade" }) => Done;
/** Slide a highlight (position:absolute, same parent) onto `target`. The first time it just appears there. */
export type Glide = (highlight: HTMLElement, target: HTMLElement) => void;
export interface SortableOptions { /** Selector of the grip inside an item. */ grip: string; onMove(from: number, to: number): void; label?(item: HTMLElement): string; signal?: AbortSignal }
export type Sortable = (list: HTMLElement, o: SortableOptions) => void;            // drag with the mouse or a finger; Space, arrows, Space on the keyboard

// ── buttons ────────────────────────────────────────────────────────────────────
export interface ButtonState { label: string; icon: IconPath | null; disabled: boolean; /** Keeps its width, shows progress, ignores presses. */ busy: boolean; pressed: boolean | null }
/** One "primary" per view. "quiet" has no box until hover. */
export interface ButtonOptions extends Partial<ButtonState> { label: string; kind?: "primary" | "normal" | "quiet" | "danger"; size?: "s" | "m"; /** A link that looks like a button. */ href?: string; wide?: boolean; onPress?(e: MouseEvent): void }
export type Button = (o: ButtonOptions) => Handle<ButtonState>;
export interface IconButtonOptions extends Omit<ButtonOptions, "wide" | "kind"> { icon: IconPath; /** Shown as a tooltip and read out. */ label: string; kind?: "normal" | "quiet" | "danger" }
export type IconButton = (o: IconButtonOptions) => Handle<ButtonState>;
/** A small round button for Roblox's own tiles. Lives in the page itself: no shadow root per tile. */
export type TileButton = (o: { icon: IconPath; label: string; pressed?: boolean; onPress(e: MouseEvent): void }) => Handle<{ icon: IconPath; label: string; pressed: boolean; disabled: boolean }>;
/** A filter (onPress, pressed) or a tag that can go (onRemove). */
export type Chip = (o: { label: string; count?: number; pressed?: boolean; onPress?(): void; onRemove?(): void }) => Handle<{ label: string; count: number; pressed: boolean }>;

// ── inputs ─────────────────────────────────────────────────────────────────────
export interface CheckState { checked: boolean; disabled: boolean }
/** Return a promise and the control flips back by itself when it rejects. */
export interface CheckOptions extends Partial<CheckState> { label: string; /** Read out only; the row already shows it. */ hideLabel?: boolean; onChange(on: boolean): void | Promise<unknown> }
export type Toggle = (o: CheckOptions) => Handle<CheckState>;
export type Checkbox = (o: CheckOptions) => Handle<CheckState>;
export interface Choice<V extends string = string> { value: V; label: string; hint?: string; icon?: IconPath; disabled?: boolean }
export interface SelectState<V extends string> { value: V; choices: readonly Choice<V>[]; disabled: boolean }
export interface SelectOptions<V extends string> extends Partial<SelectState<V>> { label: string; hideLabel?: boolean; /** "s": looks like a small button, to stand beside one. */ size?: "s" | "m"; value: V; choices: readonly Choice<V>[]; onChange(v: V): void }
export type Select = <V extends string>(o: SelectOptions<V>) => Handle<SelectState<V>>;
export interface SliderState { value: number; disabled: boolean }
export interface SliderOptions extends Partial<SliderState> { label: string; hideLabel?: boolean; min: number; max: number; step?: number; value: number; format?(v: number): string; /** While dragging. */ onInput?(v: number): void; /** When let go. */ onChange?(v: number): void }
export type Slider = (o: SliderOptions) => Handle<SliderState>;
export interface TextState { value: string; disabled: boolean; /** Shown under the field and read out. */ error: string | null }
export interface TextOptions extends Partial<TextState> { label: string; hideLabel?: boolean; /** "s": 32 px, beside small buttons. */ size?: "s" | "m"; placeholder?: string; /** "date": the value is yyyy-mm-dd, the computer's own calendar opens. */ type?: "text" | "password" | "number" | "date"; maxLength?: number; /** More than one line. */ rows?: number; onInput?(v: string): void; /** Enter. */ onSubmit?(v: string): void; /** For a name that is changed in place: Enter or leaving the field saves what is new, Escape puts the old words back and closes nothing. It didn't work: `set({ value: old })`. false: refused, so it is not what Escape brings back. */ onSave?(v: string): unknown }
export type TextField = (o: TextOptions) => Handle<TextState> & { readonly input: HTMLInputElement | HTMLTextAreaElement };
/** The computer's own colour picker plus the code as text. `value` is always #rrggbb. */
export type ColorField = (o: { label: string; value: string; onChange(hex: string): void }) => Handle<{ value: string }>;
/** Two to five choices side by side with a sliding marker. */
/** `size: "s"`: 32 high like the small buttons, for a bar of ours in Roblox's page. */
export type Segments = <V extends string>(o: { label: string; value: V; choices: readonly Choice<V>[]; size?: "s"; onChange(v: V): void }) => Handle<{ value: V }>;
export interface SearchOptions { label: string; size?: "s" | "m"; placeholder?: string; value?: string; /** 120 ms after the last key; at once on clear. */ onSearch(q: string): void }
export type SearchField = (o: SearchOptions) => Handle<{ value: string }> & { readonly input: HTMLInputElement };

// ── navigation and floating things ─────────────────────────────────────────────
export interface TabsOptions<V extends string> { label: string; value: V; tabs: readonly Choice<V>[]; /** Draw the tab in `box`. The kit slides it in. */ panel(v: V): Child }
export type Tabs = <V extends string>(o: TabsOptions<V>) => Handle<{ value: V }>;
export interface MenuItem { label: string; icon?: IconPath; hint?: string; danger?: boolean; disabled?: boolean; checked?: boolean; onPress(e: Event): void }
export interface Floating { readonly el: HTMLElement; readonly closed: Promise<void>; close(): void }
export type OpenMenu = (anchor: HTMLElement, o: { label: string; items: readonly (MenuItem | "line")[] }) => Floating;
/** Focus goes in, Tab stays inside, and closing gives it back to the anchor. */
export type OpenPopover = (anchor: HTMLElement, o: { label: string; body: Child; side?: Side; /** Closes it. */ signal?: AbortSignal }) => Floating;
/** `text`: "" shows nothing; an element is drawn as it is. `card`: a panel with controls in it, beside the anchor. It opens on hover and on keyboard focus. */
export type Tooltip = (anchor: HTMLElement, text: string | (() => string | HTMLElement), o?: { card?: string }) => void;
export interface DialogOptions { title: string; body: Child; /** Right side, main one last. */ actions?: readonly HTMLElement[]; /** "xl": for a grid of many cards. */ size?: "s" | "m" | "l" | "xl"; /** "top": near the top, without a title bar (the title is read out). "side": a panel on the right that leaves the page usable. */ at?: "middle" | "top" | "side"; /** Grow out of this card and go back into it. */ from?: Element; closed?: boolean; css?: string; /** Closes it: the feature stopped, or what it is about went away. */ signal?: AbortSignal; onClose?(): void }
export interface Dialog extends Floating { readonly root: UiRoot; readonly body: HTMLElement }
export type OpenDialog = (o: DialogOptions) => Dialog;
/** In the browser's top layer, with its own colours and font: no theme or page style gets in. Focus starts on Cancel.
 *  Its button works once the window has been fully visible for a moment, and again after anything covered or moved it. True only for a real press on it. `word`: must be typed by hand first.
 *  In `body` use plain text and kit parts; never `mask` the price or the name. */
export interface ConfirmOptions { title: string; body: Child; confirm: string; cancel?: string; danger?: boolean; word?: string; /** Closes it, as a no. */ signal?: AbortSignal }
export type Confirm = (o: ConfirmOptions) => Promise<boolean>;
export interface ToastOptions { text: string; /** Under the text: a second line, a picture, a progress bar. */ body?: Child; kind?: "info" | "good" | "bad"; action?: { label: string; onPress(): void }; /** Default 5000. 0 stays until closed. */ ms?: number }
/** Put anything that floats over the page here (status pill, launch notice): one stack per side, never over Roblox's chat or each other. Returns: take it away. */
export type Dock = (el: HTMLElement, side?: "left" | "middle" | "right") => () => void;
export type Toast = (o: ToastOptions) => { set(p: { text: string }): void; close(): void };
/** Something was taken away, hidden or reset at once: the message with the way back, for 8 s. `text`: "Folder deleted", no full stop. */
export type Undoable = (text: string, undo: () => void) => ReturnType<Toast>;
/** Copies and says "Copied" or "Couldn't copy": on the button that was pressed, for a moment, or in a message. */
export type Copy = (text: string, from?: Handle<ButtonState>) => Promise<boolean>;

// ── content ────────────────────────────────────────────────────────────────────
export interface CardOptions { body: Child; /** Makes the whole card one button (or link) with this name. Controls inside still work. */ label?: string; href?: string; onPress?(e: MouseEvent): void }
export type Card = (o: CardOptions) => HTMLElement;
export interface ListOptions<T> { label: string; items: readonly T[]; key(item: T): string; /** Called for rows on screen only. */ row(item: T, index: number): HTMLElement; /** The same key came back with new data: change the drawn row in place (numbers roll, badges change). Without it the row is drawn again. */ update?(row: HTMLElement, item: T): void; rowHeight: number; gap?: number; /** Makes it a grid: at least this wide per cell. */ minWidth?: number; /** The element that scrolls. Default: the page. */ scroller?: HTMLElement; signal: AbortSignal }
/** Also for a tree: hand it the open rows as one flat list, set aria-level and the indent in `row`, and call `items` when one opens.
 *  `items`: rows added, removed and moved are animated. `refresh`: draw the same rows again. */
export type List = <T>(o: ListOptions<T>) => { readonly el: HTMLElement; items(next: readonly T[]): void; refresh(): void };
/** `width` is one CSS grid track ("120px", "2fr"). `num`: right aligned, digits of equal width. `sort`: the header becomes a button. */
export interface Column<T> { label: string; width?: string; num?: boolean; sort?(a: T, b: T): number; cell(item: T): Child }
/** Sticky header, visible rows only, sorted rows glide to their place. */
export type Table = <T>(o: { label: string; columns: readonly Column<T>[]; items: readonly T[]; key(item: T): string; rowHeight?: number; scroller?: HTMLElement; signal: AbortSignal }) => { readonly el: HTMLElement; items(next: readonly T[]): void };
/** Turns `row` into pages of whole cards: as many as fit, about `width` px each, that fill it exactly. One press is one page, quick presses add up, and an arrow is there only while
 *  there is more on its side. The caller's CSS makes it a scrolling flex row with that `gap`, and gives its cards `paged(gap)`. `arrow` builds a button, -1 for the left one. `end` runs when less than `ahead` pages (2) are left, this one included.
 *  Call `look` when cards came or went, `first` to go back to the start at once. */
export type PageRow = (row: HTMLElement, o: { width: number; gap: number; arrow(way: 1 | -1, press: () => void): HTMLElement; end?(): void; ahead?: number; signal?: AbortSignal }) => { back: HTMLElement; next: HTMLElement; look(): void; first(): void };
/** One row of cards that scrolls sideways, with arrows that know when there is no more. `width`: about how wide a card is (152); they fill the row exactly. */
export type Shelf = (o: { label: string; items: readonly HTMLElement[]; gap?: number; width?: number }) => HTMLElement;
/** Our own pages and frames have no Roblox theme: follow the computer, or what the frame was told, with the user's accent and "less motion". Returns a way to change it. */
export type OwnPage = (mode?: "dark" | "light") => (mode?: "dark" | "light") => void;
export interface DisclosureOptions { label: string; body: Child | (() => Child); open?: boolean; onToggle?(open: boolean): void }
export type Disclosure = (o: DisclosureOptions) => Handle<{ open: boolean }>;
export type RollingNumber = (value: number, format?: (v: number) => string) => Handle<{ value: number }>;
/** Grey blocks the size of what is coming, so nothing jumps. "text" rows, a "box", or a "circle". */
export type Skeleton = (shape: "text" | "box" | "circle", o?: { width?: number | string; height?: number; count?: number }) => HTMLElement;
/** "Couldn't load ..." with a way to try again. `e`, the error: adds how long Roblox asks to wait, and when Roblox just did not answer, `retry` also runs by itself
 *  after 15 s and after 60 s, while this is still on screen. So `retry` only loads. null: the button alone. */
export type Failed = (what: string, e: unknown, retry: () => void) => HTMLElement;
export type WaitText = (e: unknown) => string;
export type EmptyState = (o: { title: string; text?: string; icon?: IconPath; action?: HTMLElement }) => HTMLElement;
/** A search or filter of ours finds nothing. `clear`: a filter is on, so there is a "Clear filters" button. */
export type NoMatch = (clear?: () => void) => HTMLElement;
export type Badge = (text: string, o?: { /** The user's own colour; the text stays readable. */ color?: string; tone?: "neutral" | "good" | "warn" | "bad"; icon?: IconPath; dot?: boolean }) => HTMLElement;
/** `value` 0 to 1, or null when unknown. */
export type Progress = (o: { label: string; value: number | null }) => Handle<{ value: number | null }>;
/** The person's picture, or their initial while it loads or when there is none. */
export type Avatar = (o: { name: string; src?: string | null; size?: number }) => HTMLElement;
/** Blurs `el` while streamer mode hides that part, also inside closed roots. Whoever answers for privacy sets --rx-mask-<part> on <html>.
 *  In a `confirm` the kit asks the setting itself: a page can set that name too. */
export type Mask = <E extends HTMLElement>(el: E, part: string) => E;
/** The browser's own tooltip with something private in it: empty while streamer mode hides that part. */
export type Tip = <E extends HTMLElement>(el: E, part: string, text: string) => E;
/** Your rules for things that live in Roblox's own DOM, once per page, with the tokens ready to use. Prefix every selector with rx-. */
export type PageCss = (css: string) => void;
