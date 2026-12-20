// Part A, create and sell (roxtra_upload, roxtra_listing, roxtra_creations, roxtra_cloud_assets, roxtra_creator_store, roxtra_badge).
// Ops "create.<tool name without roxtra_>", each with an `action` argument; list read-only actions with readActions().
import { bad, type RpcResult } from "./mcpRoblox";

export async function handleCreateRpc(op: string, p: Record<string, unknown>, fetchImpl: typeof fetch): Promise<RpcResult> {
  void p; void fetchImpl;
  switch (op) {
    default: return bad(`Unknown op ${op}.`);
  }
}
