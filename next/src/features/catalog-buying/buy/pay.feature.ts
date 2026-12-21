// The gate on a page: the logic of gate.ts with the core's requests and the worker's ledger. Loaded when `payments(ctx)` is first called.
import type { Ctx, Feature, Start } from "../../../core";
import { open } from "../door.shared";
import { createGate, type GateIO } from "./gate";
import { NotSent } from "./outcome";
import type { Gate, Ledger } from "./types";

export const feature: Feature = { on: "always", pages: "*", when: { near: "[data-rx-want=pay]" } };
export const start: Start = (ctx) => { ctx.undo(open("pay", gateFor)); };

// Waiting for core/net and the worker's messages (docs/rewrite/CORE.md). Until then every check answers "could not read, nothing was bought".
const missing = () => Promise.reject(new NotSent("The request layer is not on the branch yet"));
const ledger: Ledger = { reserve: missing, settle: missing, open: missing, lease: missing };

function gateFor(_ctx: Ctx): Gate {
  const io: GateIO = { read: missing, send: missing, viewer: missing, ledger, payment: () => { throw new Error("unreachable"); } };
  return createGate(io);
}
