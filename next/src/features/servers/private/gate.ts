// The payment gate belongs to catalog-buying. Its public file has its old name there for now, which the build refuses: until it is renamed, a
// renewal stops here and nothing is paid. Then this file goes and change.ts gets `payments` from "../../catalog-buying/public".
import type { Ctx } from "../../../core";

export type Order = { viewer: number; kind: "ps_renew"; target: string; name: string; price: number; request(token: string): { url: string; method: "PATCH"; body: Record<string, unknown>; collectible: false }; answer: "status" };
export type Payment = { readonly id: string };
export type Paid = { kind: "bought" } | { kind: "refused"; message: string } | { kind: "unknown"; message: string } | { kind: "open"; payment: Payment; message: string };
export type Gate = { pay(o: Order, again?: { again?: Payment }): Promise<Paid>; open(viewer: number, kind: "ps_renew", target: string): Promise<Payment | null>; proven(viewer: number, p: Payment): Promise<void> };
export const payments = (_ctx: Ctx): Promise<Gate> => Promise.reject(new Error("Renewing here is not ready yet. Use Roblox's own page. Nothing was paid."));
