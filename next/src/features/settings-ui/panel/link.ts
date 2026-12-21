// What the header gives the panel. Types only: the panel's code loads when ROXTRA is opened or something is searched.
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
