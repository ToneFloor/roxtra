// What an area writes for one feature. See docs/rewrite/CORE.md.
import type { Message } from "./messages";
import type { PageName, Page } from "./pages";
import type { SettingId, SettingValue } from "./settings/registry";

/** When a feature is on. A plain id: the switch is on, or a choice/text is set to something else than "", "off" or "default". */
export type On = SettingId | { readonly id: SettingId; readonly not: SettingValue } | { readonly all: readonly On[] } | { readonly any: readonly On[] };

/** "now": before Roblox draws. "dom": the HTML is there. "idle": the page is quiet and visible.
 *  appears / near / hover: the first element matching the selector exists / is almost on screen / is pointed at or focused.
 *  message: the worker sent this message (messages.ts) and nobody was listening yet. */
export type When = "now" | "dom" | "idle" | { readonly appears: string } | { readonly near: string } | { readonly hover: string } | { readonly message: string };

export type Where = "before" | "after" | "first" | "last";
/** Space kept free from the start for UI that arrives later. `ctx.slot` is the element to fill. `height`: px, or a CSS length. */
export type Slot = { readonly at: string; readonly where: Where; readonly height: number | string };

export type Feature = { readonly on: On | "always"; readonly pages: readonly PageName[] | "*"; readonly when: When; readonly slot?: Slot };
export type Start = (ctx: Ctx) => void | Promise<void>;
/** Code that must run before the first paint, before settings are known. On its pages it loads even when its setting is off: keep it tiny. */
export type Early = { readonly pages: readonly PageName[] | "*"; readonly world?: "MAIN" };

/** One feature in the core's table: name, on, pages ("*" or names), when, shared files it needs, slot. */
export type Row = readonly [name: string, on: On | "always", pages: "*" | readonly PageName[], when: When, needs: readonly string[], slot?: Slot];

export type Place = { readonly at: string | Element | (() => Element | null); readonly where?: Where };

/** Everything a running feature may touch. All of it is undone when the feature stops: setting off, or another page. */
export type Ctx = {
  readonly name: string;
  readonly page: Page;
  /** Aborted when the feature stops. Pass it to anything that takes a signal. */
  readonly signal: AbortSignal;
  /** The element that started the feature (appears, near, hover), else null. */
  readonly hit: Element | null;
  /** The reserved space, when the feature declares one. */
  readonly slot: HTMLElement | null;

  get<K extends SettingId>(id: K): SettingValue<K>;
  /** `run` after one of these settings changed (not at start). */
  watch(ids: readonly SettingId[], run: () => void): void;
  /** `run` when the address changed but the page stayed the same (tab, query, hash). */
  url(run: (url: URL) => void): void;

  on<K extends keyof DocumentEventMap>(target: Document, type: K, run: (e: DocumentEventMap[K]) => void, o?: AddEventListenerOptions): void;
  on<K extends keyof WindowEventMap>(target: Window, type: K, run: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions): void;
  on<K extends keyof HTMLElementEventMap>(target: Element, type: K, run: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions): void;
  on(target: EventTarget, type: string, run: (e: Event) => void, o?: AddEventListenerOptions): void;
  after(ms: number, run: () => void): () => void;
  /** Runs `go`, and again after 15 s and after 60 s when it throws because Roblox gave no answer (not after a clear no, a 4xx). For a part
   *  whose first read may get lost: it comes a moment later instead of being gone until a reload. */
  again(go: () => Promise<unknown>): Promise<void>;
  /** `run` each time the user comes back to this page, from another tab or from a window or game in front of it, `ms` after the start or the last time at the earliest.
   *  For whatever may have changed meanwhile: something bought, played, added in another tab. */
  back(ms: number, run: () => void): void;
  /** Sleeps while the tab is hidden and catches up once when it comes back. */
  every(ms: number, run: () => void): () => void;
  /** Read layout in `read`, write in `write`: every feature's reads run before any write of that frame. */
  frame<T>(read: () => T, write: (value: T) => void): void;

  /** The first match, now or later. null when the feature stops, or after `ms`. */
  find<E extends Element = HTMLElement>(selector: string, ms?: number): Promise<E | null>;
  /** `run` once for every match, now and later. Return a function to clean up when that element leaves (or, with `attrs`, when one of
   *  those attributes changes on or in it: then `run` is called again). */
  each<E extends Element = HTMLElement>(selector: string, run: (el: E) => void | (() => void), o?: { attrs?: readonly string[] }): void;
  /** `run` once, when `el` is less than 300 px from the screen. */
  near(el: Element, run: () => void): () => void;

  /** Answer a message from the worker (`from: "worker"`). With `when: { message: name }` the feature is loaded when the first one comes. */
  receive<I, O>(m: Message<I, O>, run: (data: I) => O | Promise<O>): void;

  /** Add CSS to the page. Call the result to change it. */
  style(css: string): (css: string) => void;
  /** Put `el` into the page, and back again if Roblox redraws that part. The result takes it out (animated). */
  place<E extends HTMLElement>(el: E, at: Place): () => Promise<void>;
  /** Anything else to undo on stop. */
  undo(run: () => void): void;
};
