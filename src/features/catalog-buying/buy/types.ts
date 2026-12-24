// The payment gate's words. Types only.
export type Kind = "Asset" | "Bundle";
export type Ref = { readonly kind: Kind; readonly id: number };

/** What Roblox sells right now for one id. */
export type Offer = {
  kind: Kind; id: number; name: string;
  /** Exact Robux for a new copy, 0 is free. */
  price: number;
  sellerId: number; sellerType: "User" | "Group"; sellerName: string | null;
  collectibleItemId: string | null; collectibleProductId: string | null; productId: number | null;
};
export type NoOffer = { reason: "limited" | "offsale" | "experiences" | "unknown"; name: string | null };
export type OfferResult = { ok: true; offer: Offer } | ({ ok: false } & NoOffer);
/** One reseller's copy of a Limited. */
export type Listing = { price: number; sellerId: number; sellerType: Offer["sellerType"]; collectibleProductId: string; collectibleItemInstanceId: string };
export type PurchaseRequest = {
  url: string; body: Record<string, unknown>;
  /** The marketplace address, which takes an idempotency key. */
  collectible: boolean;
  /** Default: POST. */
  method?: "POST" | "PATCH";
};
/** What an answer means. "unknown": it may have gone through, so nothing sends it again by itself. */
export type Outcome =
  | { kind: "bought"; pending: boolean }
  | { kind: "refused"; code: string; message: string; /** It is yours already. */ owned?: boolean; /** Only possible on the item's own page. */ openPage?: boolean }
  | { kind: "unknown"; message: string };

/** A payment that was started and has no clear end. It blocks the same payment for this account: other tabs, after a reload, and MCP. */
export type Payment = {
  readonly id: string; readonly kind: string; readonly target: string; readonly name: string | null; readonly price: number | null;
  /** When the first try was sent. */
  readonly at: number;
  /** Kind "transfer": Roblox's own id for it. */
  readonly transfer?: string;
};
/** `open`: nothing was sent, because an earlier payment for the same thing is still unclear. */
export type PayResult = Outcome | { kind: "open"; payment: Payment; message: string };

/** Everything that spends Robux from a page goes through `pay` as one of these. */
export type Order = {
  /** The account that saw the confirm. */
  readonly viewer: number;
  /** "buy" (target "Asset:1", "Bundle:2"), "buy_resale" (target: collectible id), "ps_renew" (server id), "ps_create" ("<universe>:<name>"),
   *  "transfer" (Robux to a person; target always "robux", so one unclear transfer blocks every other). */
  readonly kind: PageKind; readonly target: string;
  readonly name: string; readonly price: number;
  /** Date.now() from right BEFORE your last read of the price and state (not after it, not when the page opened). The same thing paid for since
   *  then, in any tab or by MCP, stops this one. Read again before you pay? Then this is the time of that read. */
  readonly since: number;
  readonly ids?: Readonly<Record<string, string | number>>;
  /** `token`: put it in the body where Roblox takes an idempotency key. */
  request(token: string): PurchaseRequest;
  /** Default: the marketplace's answers. "status": the HTTP status says it all (private servers). */
  answer?: "status" | ((status: number, body: unknown) => Outcome);
};
export type PageKind = "buy" | "buy_resale" | "ps_renew" | "ps_create" | "transfer";

export type Checked =
  | { ok: true; order: Order; offer: Offer; listing: Listing | null; balance: number }
  | { ok: false; reason: NoOffer["reason"] | "owned" | "open" | "loggedOut" | "account" | "unreadable"; name: string | null; message: string; /** Who asked, when `payment` is there. */ viewer?: number; payment?: Payment };

/** One thing to buy in a run. */
export type BuyLine = {
  /** The caller's name for this line. */
  key: string;
  kind: Kind; id: number; name: string;
  /** The price the user confirmed. */
  expected: number;
  /** A reseller's copy of a Limited. */
  resale: boolean;
};
export type LineState = "checking" | "buying" | "bought" | "skipped" | "failed" | "notsent" | "unknown";
/** Lines by their key. At most one of `failed` and `unknown` is set. */
export type RunResult = {
  bought: string[]; skipped: string[]; notSent: string[]; failed: string | null; unknown: string | null; stoppedByUser: boolean;
  /** One sentence for the user: why the run ended early. */
  reason: string | null;
};

export interface Gate {
  /** Offer, owned and balance, all fresh. Anything unreadable stops. `again`: the user said that open payment did not go through. */
  check(ref: Ref, o?: { viewer?: number; resale?: boolean; again?: Payment }): Promise<Checked>;
  /** Checks the account, saves "payment started", sends once, saves the end. Call it only after the user confirmed name and price.
   *  `signal`: looked at last, right before the request goes out. Aborted by then: nothing is sent (refused, code "Stopped"). The ctx's own signal always counts. */
  pay(order: Order, o?: { again?: Payment; signal?: AbortSignal }): Promise<PayResult>;
  /** Several items, one after the other: each is checked again right before it is bought. Aborting stops before the next one. */
  run(lines: readonly BuyLine[], o: { viewer: number; signal: AbortSignal; progress(key: string, state: LineState, text: string): void }): Promise<RunResult>;
  /** The open payment for this, if any. Throws when that can't be read: then don't offer to buy. */
  open(viewer: number, kind: PageKind, target: string): Promise<Payment | null>;
  /** Paid for in the last 10 minutes: count it as owned, Roblox's own answer can be behind. */
  paid(viewer: number, kind: PageKind, target: string): Promise<boolean>;
  /** Only reads: do you own it now? "bought" closes the payment. */
  recheck(viewer: number, payment: Payment): Promise<"bought" | "no" | "unreadable">;
  /** Your own read proved that it went through (a renewed server, a new private server). */
  proven(viewer: number, payment: Payment): Promise<void>;
  /** Your own read proved that it never happened. A request that is still on its way keeps it open. */
  disproven(viewer: number, payment: Payment): Promise<void>;
}

// ── the worker's side ──
/** One saved payment or upload, as 0.8.0's MCP wrote it under "mcp.jobs". */
export type Job = { id: string; kind: string; at: number; state: string; creator?: string; fileHash?: string; quote?: unknown; token?: string; ids?: Record<string, unknown>;
  /** Paid through MCP by somebody the owner shares the account with, and how much. */ guest?: { name: string; robux: number } };
export type Spend = {
  /** Who asks. */
  uid: number; kind: string; target: string; quote?: unknown; ids?: Record<string, unknown>;
  /** Whose Robux, when it is not the asker's: "group:<id>". Everybody who may spend them shares one record. */
  payer?: `group:${number}`;
  /** As in Order: Date.now() from right before the last read of price and state. */
  since: number;
};
export type Reserved = { ok: true; job: Job & { token: string }; /** It is a second try of an open payment. */ again: boolean }
  | { ok: false; /** state "done": it was paid for in the meantime. */ open: Job };
/** done and failed close it. unknown keeps it open. */
export type End = "done" | "failed" | "unknown";

export interface Ledger {
  /** Looks for an open payment for the same thing and saves "sending", in one step. `again`: true, or the id of the open payment to send again with its own token. `id`: this try.
   *  `guest`: their limit for one day (UTC). Counted in the same step; over it nothing is saved and it rejects with an MCP failure. */
  reserve(s: Spend, o?: { again?: boolean | string; id?: string; /** A community may pay for it. */ community?: boolean; guest?: { name: string; robux: number; perDay: number } }): Promise<Reserved>;
  /** `by`: the try that got this answer (the `id` given to reserve), or "proof": a read of Roblox showed the end. "failed" from a try closes only a
   *  payment with no other try; without `by` it counts as a try. Nothing closes as failed while another try waits for its answer. */
  settle(uid: number, id: string, end: End, by?: string): Promise<void>;
  open(s: Pick<Spend, "uid" | "kind" | "target" | "ids" | "payer">): Promise<Job | null>;
  /** Paid for in the last 10 minutes. "buy" is then refused by `reserve` too, unless MCP forces it. */
  paid(s: Pick<Spend, "uid" | "kind" | "target" | "ids" | "payer">): Promise<boolean>;
  /** One run of several purchases at a time per account. Call it again to keep it (90 s), with `on: false` to end it. */
  lease(uid: number, id: string, on: boolean): Promise<boolean>;
}
