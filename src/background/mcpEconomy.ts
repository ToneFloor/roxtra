// Part D, economy, trades, buying and inventory (roxtra_wallet, roxtra_trades, roxtra_buy, roxtra_inventory, roxtra_private_servers, roxtra_group_payouts, roxtra_watch, roxtra_favorites).
// Ops "eco.<tool name without roxtra_>", each with an `action` argument; list read-only actions with readActions().
import { bad, type RpcResult } from "./mcpRoblox";

export async function handleEconomyRpc(op: string, p: Record<string, unknown>, fetchImpl: typeof fetch): Promise<RpcResult> {
  void p; void fetchImpl;
  switch (op) {
    default: return bad(`Unknown op ${op}.`);
  }
}
