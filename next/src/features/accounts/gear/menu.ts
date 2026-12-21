/** Arrow keys in the gear menu. Roblox's menu only knows its own items, so ours need their own wrapping step. null: not our key. */
export function nextMenuIndex(len: number, cur: number, key: string): number | null {
  if (len <= 0) return null;
  if (key === "Home") return 0;
  if (key === "End") return len - 1;
  if (key === "ArrowDown") return cur < 0 ? 0 : (cur + 1) % len;
  if (key === "ArrowUp") return cur < 0 ? len - 1 : (cur - 1 + len) % len;
  return null;
}
