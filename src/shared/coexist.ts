// RoGold coexistence was cut (the owner replaced RoGold with ROXTRA, so there is nothing to step aside for): the probe and the
// `coexist.rogold` setting are gone. This no-op stays only so servers.ts, friends.ts, itemextras.ts and groupextras.ts still compile.
// To finish the cut, delete their `deferToRoGold` import and call, then this file.
export async function deferToRoGold(_s?: unknown): Promise<boolean> { return false; }
