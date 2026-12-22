// The rotator's state and the outfits per game, saved per account (outfit ids belong to one account). Every call names the account.
import { watchFor } from "../../../core/store";
import { changeMine, readMine } from "../../profile/public";
import { GAME_OUTFITS_KEY, normalizeGameOutfits, type GameOutfits } from "../look/games";
import { normalizeRotator, ROTATOR_KEY, type RotatorState } from "../look/rotate";
import type { Life } from "../net";

const ROT = ROTATOR_KEY as "roxtra.outfitRotator", GAMES = GAME_OUTFITS_KEY as "roxtra.gameOutfits";
export const readRotator = async (uid: number | null): Promise<RotatorState> => normalizeRotator(await readMine(uid, ROT));
/** One step over all tabs. `change` sees what is saved now; null leaves it. It may run twice, so it only computes. */
export async function changeRotator(uid: number | null, change: (now: RotatorState) => Partial<RotatorState> | null): Promise<RotatorState> {
  let out = normalizeRotator(null);
  await changeMine(uid, ROT, (raw) => { const now = normalizeRotator(raw), p = change(now); out = p ? { ...now, ...p } : now; return p ? out : raw; });
  return out;
}
/** Only this account's own changes. */
export function watchRotator(life: Life, uid: number, run: (s: RotatorState) => void): void {
  life.signal.addEventListener("abort", watchFor(uid, [ROT], (now) => run(normalizeRotator(now[ROT]))), { once: true });
}
export const readGames = async (uid: number | null): Promise<GameOutfits> => normalizeGameOutfits(await readMine(uid, GAMES));
export async function changeGames(uid: number | null, change: (now: GameOutfits) => GameOutfits): Promise<GameOutfits> {
  let out: GameOutfits = {};
  await changeMine(uid, GAMES, (raw) => (out = change(normalizeGameOutfits(raw))));
  return out;
}
export function watchGames(life: Life, uid: number, run: (g: GameOutfits) => void): void {
  life.signal.addEventListener("abort", watchFor(uid, [GAMES], (now) => run(normalizeGameOutfits(now[GAMES]))), { once: true });
}
