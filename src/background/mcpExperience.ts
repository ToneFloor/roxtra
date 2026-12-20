// Part B, experiences and developer (roxtra_experience, roxtra_experience_media, roxtra_places, roxtra_game_store, roxtra_collaborators, roxtra_localization, roxtra_experience_comms, roxtra_ownership_transfer).
// Ops "exp.<tool name without roxtra_>", each with an `action` argument; list read-only actions with readActions().
import { bad, type RpcResult } from "./mcpRoblox";

export async function handleExperienceRpc(op: string, p: Record<string, unknown>, fetchImpl: typeof fetch): Promise<RpcResult> {
  void p; void fetchImpl;
  switch (op) {
    default: return bad(`Unknown op ${op}.`);
  }
}
