// Part C, Open Cloud data, ops and ads (roxtra_datastores, roxtra_memorystore, roxtra_servers, roxtra_luau, roxtra_bans, roxtra_configs, roxtra_analytics, roxtra_webhooks, roxtra_ads, roxtra_secrets).
// Ops "ops.<tool name without roxtra_>", each with an `action` argument; list read-only actions with readActions().
import { bad, type RpcResult } from "./mcpRoblox";

export async function handleOpsRpc(op: string, p: Record<string, unknown>, fetchImpl: typeof fetch): Promise<RpcResult> {
  void p; void fetchImpl;
  switch (op) {
    default: return bad(`Unknown op ${op}.`);
  }
}
