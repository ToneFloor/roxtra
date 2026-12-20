// Part E, social, avatar, account and community (roxtra_friends, roxtra_messages, roxtra_play, roxtra_avatar, roxtra_outfits, roxtra_profile, roxtra_group_settings, roxtra_group_moderation).
// Ops "social.<tool name without roxtra_>", each with an `action` argument; list read-only actions with readActions().
import { bad, type RpcResult } from "./mcpRoblox";

export async function handleSocialRpc(op: string, p: Record<string, unknown>, fetchImpl: typeof fetch): Promise<RpcResult> {
  void p; void fetchImpl;
  switch (op) {
    default: return bad(`Unknown op ${op}.`);
  }
}
