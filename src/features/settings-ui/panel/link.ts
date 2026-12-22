// What the header, the part that drives it (drive.ts) and the panel give each other.

/** Roblox's own menu, and a link in it. */
export const LIST = "#settings-container ul.menu-vertical[role=tablist]", LINK = "a.menu-option-content";

/** The header, as it stands at page start. */
export type Bar = {
  readonly q: HTMLInputElement; readonly browse: HTMLButtonElement; readonly roxtra: HTMLElement; readonly view: HTMLElement; readonly frame: HTMLElement;
  list(): HTMLElement | null;
  layout(): HTMLElement | null;
  /** Our view or Roblox's, and which switch is pressed: ROXTRA's, Roblox's (false), or none during a search. `ready`: the panel is there. */
  show(on: boolean, side: boolean | null, ready?: boolean): void;
  /** One line instead of the panel; with a "Try again". */
  say(text: string, again?: () => void): void;
  /** ROXTRA is asked for already. */
  readonly active: boolean;
};
export type Drive = { choose(on: boolean): void; browse(): void; typed(): void; render(): void };
export type Site = {
  readonly signal: AbortSignal;
  /** The search box in the header. */
  readonly search: { get(): string; set(q: string): void; focus(): void };
  /** Roblox's own menu, as it is now. */
  menu(): readonly { readonly link: HTMLAnchorElement; readonly group: string }[];
  /** Go to one of Roblox's own sections. */
  open(link: HTMLAnchorElement): void;
  /** The user picked something in the panel: ROXTRA is the chosen side now. */
  chosen(): void;
  /** The topic list opened or closed. */
  topics(open: boolean): void;
};
