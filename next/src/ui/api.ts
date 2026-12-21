// Every signature of the UI kit in one file: types only, 0 bytes in the build. Import from "../../ui" (index.ts).
// Rules for all of it:
//  - Every on...() callback runs only for a real press by the user on something they can see (guard.ts). A page script's click() does nothing.
//  - A control returns { el, set(patch) }. Append `el` inside a mount() box. `set` changes what is shown and never calls your callback.
//  - `signal`: abort it (or call root.destroy()) and every listener, observer and timer is gone.

export type Child = Node | string | number | null | undefined | false | readonly Child[];
/** Path data of a 24x24 line icon, one of the i... constants in icons.ts, or your own string. */
export type IconPath = string;

export interface Handle<State> { readonly el: HTMLElement; set(patch: Partial<State>): void }

// ── mount ──────────────────────────────────────────────────────────────────────
export interface MountOptions { /** Page scripts can't reach inside. For anything that acts on the account. */ closed?: boolean; /** Your area's own rules. Use tokens only. */ css?: string; signal?: AbortSignal }
export interface UiRoot { readonly host: HTMLElement; /** Append your UI here. */ readonly box: HTMLElement; readonly signal: AbortSignal; destroy(): void }
export type Mount = (host: HTMLElement, o?: MountOptions) => UiRoot;

// ── guard ──────────────────────────────────────────────────────────────────────
/** The element is on screen, at least 8x8 px, and its opacity including parents is `min` (default .5) or more. */
export type Seen = (el: Element, min?: number) => boolean;
/** A real user event on an element that is `seen`. Kit controls already check this. */
export type Real = (e: Event, min?: number) => boolean;

// ── motion ─────────────────────────────────────────────────────────────────────
export type Side = "up" | "down" | "left" | "right";
/** true when it ran to the end, false when something newer took over. Never wait for it before doing the work. */
export type Done = Promise<boolean>;
export type SetReduced = (on: boolean) => void;                                   // the perf.reduceMotion setting; the system setting is read by the kit
export type Enter = (el: HTMLElement, o?: { from?: Side | "scale" | "fade"; delay?: number }) => Done;
export type Exit = (el: HTMLElement, o?: { to?: Side | "scale" | "fade"; /** Default true. false: `hidden` instead of removed. */ remove?: boolean }) => Done;
export type EnterAll = (els: Iterable<HTMLElement>) => Done;                       // staggered; only the first 8 wait, off screen ones just appear
/** Measure the children, run `change` (add, remove, move them), then glide every child to its new place. New ones enter, removed ones leave. */
export type Reorder = (parent: HTMLElement, change: () => void) => Done;
export type Collapse = (el: HTMLElement, open: boolean) => Done;                   // height open and close; what is below glides along
/** `el` grows out of `from` (a card) into its own place. unmorph goes back. */
export type Morph = (el: HTMLElement, from: Element) => Done;
/** Replace everything in `box`: old content leaves, new content enters. Use it for tabs, pages, and loading to loaded. */
export type Swap = (box: HTMLElement, next: Child, o?: { from?: Side | "fade" }) => Done;
export interface SortableOptions { /** Selector of the grip inside an item. */ grip: string; onMove(from: number, to: number): void; label?(item: HTMLElement): string; signal?: AbortSignal }
export type Sortable = (list: HTMLElement, o: SortableOptions) => void;            // drag with the mouse or a finger; Space, arrows, Space on the keyboard

// ── buttons ────────────────────────────────────────────────────────────────────
export interface ButtonState { label: string; icon: IconPath | null; disabled: boolean; /** Keeps its width, shows progress, ignores presses. */ busy: boolean; pressed: boolean | null }
/** One "primary" per view. "quiet" has no box until hover. */
export interface ButtonOptions extends Partial<ButtonState> { label: string; kind?: "primary" | "normal" | "quiet" | "danger"; size?: "s" | "m"; /** A link that looks like a button. */ href?: string; wide?: boolean; onPress?(e: MouseEvent): void }
export type Button = (o: ButtonOptions) => Handle<ButtonState>;
export interface IconButtonOptions extends Omit<ButtonOptions, "wide" | "kind"> { icon: IconPath; /** Shown as a tooltip and read out. */ label: string; kind?: "normal" | "quiet" | "danger" }
export type IconButton = (o: IconButtonOptions) => Handle<ButtonState>;

// ── inputs ─────────────────────────────────────────────────────────────────────
export interface CheckState { checked: boolean; disabled: boolean }
/** Return a promise and the control flips back by itself when it rejects. */
export interface CheckOptions extends Partial<CheckState> { label: string; /** Read out only; the row already shows it. */ hideLabel?: boolean; onChange(on: boolean): void | Promise<unknown> }
export type Toggle = (o: CheckOptions) => Handle<CheckState>;
export type Checkbox = (o: CheckOptions) => Handle<CheckState>;
export interface Choice<V extends string = string> { value: V; label: string; hint?: string; icon?: IconPath; disabled?: boolean }
export interface SelectState<V extends string> { value: V; choices: readonly Choice<V>[]; disabled: boolean }
export interface SelectOptions<V extends string> extends Partial<SelectState<V>> { label: string; hideLabel?: boolean; value: V; choices: readonly Choice<V>[]; onChange(v: V): void }
export type Select = <V extends string>(o: SelectOptions<V>) => Handle<SelectState<V>>;
export interface SliderState { value: number; disabled: boolean }
export interface SliderOptions extends Partial<SliderState> { label: string; hideLabel?: boolean; min: number; max: number; step?: number; value: number; format?(v: number): string; /** While dragging. */ onInput?(v: number): void; /** When let go. */ onChange?(v: number): void }
export type Slider = (o: SliderOptions) => Handle<SliderState>;
export interface TextState { value: string; disabled: boolean; /** Shown under the field and read out. */ error: string | null }
export interface TextOptions extends Partial<TextState> { label: string; hideLabel?: boolean; placeholder?: string; type?: "text" | "password" | "number"; maxLength?: number; onInput?(v: string): void; /** Enter. */ onSubmit?(v: string): void }
export type TextField = (o: TextOptions) => Handle<TextState> & { readonly input: HTMLInputElement };
export interface SearchOptions { label: string; placeholder?: string; value?: string; /** 120 ms after the last key; at once on clear. */ onSearch(q: string): void }
export type SearchField = (o: SearchOptions) => Handle<{ value: string }> & { readonly input: HTMLInputElement };

// ── navigation and floating things ─────────────────────────────────────────────
export interface TabsOptions<V extends string> { label: string; value: V; tabs: readonly Choice<V>[]; /** Draw the tab in `box`. The kit slides it in. */ panel(v: V): Child }
export type Tabs = <V extends string>(o: TabsOptions<V>) => Handle<{ value: V }>;
export interface MenuItem { label: string; icon?: IconPath; hint?: string; danger?: boolean; disabled?: boolean; checked?: boolean; onPress(e: Event): void }
export interface Floating { readonly el: HTMLElement; readonly closed: Promise<void>; close(): void }
export type OpenMenu = (anchor: HTMLElement, o: { label: string; items: readonly (MenuItem | "line")[] }) => Floating;
export type OpenPopover = (anchor: HTMLElement, o: { label: string; body: Child; side?: Side }) => Floating;
export type Tooltip = (anchor: HTMLElement, text: string | (() => string)) => void;
export interface DialogOptions { title: string; body: Child; /** Right side, main one last. */ actions?: readonly HTMLElement[]; size?: "s" | "m" | "l"; /** Grow out of this card and go back into it. */ from?: Element; closed?: boolean; css?: string; onClose?(): void }
export interface Dialog extends Floating { readonly root: UiRoot; readonly body: HTMLElement }
export type OpenDialog = (o: DialogOptions) => Dialog;
/** Always in a closed root. Resolves true only for a real press on a confirm button the user could see. `word`: must be typed first. */
export interface ConfirmOptions { title: string; body: Child; confirm: string; cancel?: string; danger?: boolean; word?: string }
export type Confirm = (o: ConfirmOptions) => Promise<boolean>;
export interface ToastOptions { text: string; kind?: "info" | "good" | "bad"; action?: { label: string; onPress(): void }; /** Default 5000. 0 stays until closed. */ ms?: number }
export type Toast = (o: ToastOptions) => { close(): void };

// ── content ────────────────────────────────────────────────────────────────────
export interface CardOptions { body: Child; /** Makes the whole card one button (or link) with this name. Controls inside still work. */ label?: string; href?: string; onPress?(e: MouseEvent): void }
export type Card = (o: CardOptions) => HTMLElement;
export interface ListOptions<T> { label: string; items: readonly T[]; key(item: T): string; /** Called for rows on screen only. */ row(item: T, index: number): HTMLElement; /** The same key came back with new data: change the drawn row in place (numbers roll, badges change). Without it the row is drawn again. */ update?(row: HTMLElement, item: T): void; rowHeight: number; gap?: number; /** Makes it a grid: at least this wide per cell. */ minWidth?: number; /** The element that scrolls. Default: the page. */ scroller?: HTMLElement; signal: AbortSignal }
/** `items`: rows added, removed and moved are animated. `refresh`: draw the same rows again. */
export type List = <T>(o: ListOptions<T>) => { readonly el: HTMLElement; items(next: readonly T[]): void; refresh(): void };
export interface DisclosureOptions { label: string; body: Child | (() => Child); open?: boolean; onToggle?(open: boolean): void }
export type Disclosure = (o: DisclosureOptions) => Handle<{ open: boolean }>;
export type RollingNumber = (value: number, format?: (v: number) => string) => Handle<{ value: number }>;
/** Grey blocks the size of what is coming, so nothing jumps. "text" rows, a "box", or a "circle". */
export type Skeleton = (shape: "text" | "box" | "circle", o?: { width?: number | string; height?: number; count?: number }) => HTMLElement;
export type EmptyState = (o: { title: string; text?: string; icon?: IconPath; action?: HTMLElement }) => HTMLElement;
export type Badge = (text: string, o?: { tone?: "neutral" | "good" | "warn" | "bad"; icon?: IconPath; dot?: boolean }) => HTMLElement;
/** `value` 0 to 1, or null when unknown. */
export type Progress = (o: { label: string; value: number | null }) => Handle<{ value: number | null }>;
/** Put on anything private: it is blurred in streamer mode, inside shadow roots too. */
export type Mask = <E extends HTMLElement>(el: E) => E;
