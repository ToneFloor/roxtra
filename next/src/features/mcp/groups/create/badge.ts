// roxtra_badge. A badge costs 100 Robux once the game's free ones for the day are used.
import { priceGuard, priorSpend, shared, spend } from "../../worker/spend";
import { isObj, type Obj, posInt, robux } from "../../worker/value";
import { given, ids, maybeFlag, maybeText, some, text } from "../args";
import { askObject, check, fileOf, get, idOf, me, must, req, stop, type Tools, transmit, twoStep, wrong } from "../kit";
import { field, needFile, shown, unreadable, write } from "./shared";
import { proven } from "./upload";

const BD = "https://badges.roblox.com/v1", ofGame = (p: Obj): string => `${BD}/universes/${idOf(p, "universeId")}`, ofBadge = (p: Obj): string => `${BD}/badges/${idOf(p, "badgeId")}`;
/** null: the number of free ones is unreadable, so the price is unknown. */
const feeFor = (left: unknown): number | null => { const n = robux(left); return n === null ? null : n > 0 ? 0 : 100; };

export const badge: Tools[string] = {
  async quota(p, f) { const left = await get(`${ofGame(p)}/free-badges-quota`, f); check(unreadable(feeFor(left), "badge fee")); return { freeBadgesLeft: left, createFee: feeFor(left) }; },
  async create(p, f) {
    const at = ofGame(p), name = text(p, "name", 50), description = maybeText(p, "description", 1000) ?? "", icon = fileOf(p), code = twoStep(p);
    await me(f); // signed in?
    const s = await shared({ since: Date.now(), kind: "badge", target: `${p.universeId as number}:${name}`, check: `roxtra_badges {"universeId":${p.universeId as number}} (is "${name}" there?) and the Robux balance.` });
    // a badge of this name made since the first try proves it; five minutes for clocks that differ
    const prior = await priorSpend(s, p, async (job) => {
      const { data } = must(await askObject(`${at}/badges?limit=100&sortOrder=Desc`, f)).data, b = (Array.isArray(data) ? data as unknown[] : []).find((x): x is Obj => isObj(x) && x.name === name && Date.parse(String(x.created)) > job.at - 300_000);
      return b ? { id: b.id, name } : null;
    });
    if (prior) return prior;
    const fee = feeFor(await get(`${at}/free-badges-quota`, f)); check(priceGuard(fee, p.expectedFee, "badge fee", p.dryRun));
    const make = (idempotencyKey: string) => ({ method: "POST", url: `${at}/badges`, form: { name, description, paymentSourceType: p.paymentSource === "Group" ? 2 : 1, expectedCost: fee, isActive: p.enabled !== false, idempotencyKey, ...(icon ? { files: field(icon) } : {}) } });
    if (p.dryRun === true) return shown(make("<set when sent>"), { quote: { badgeFee: fee } });
    const x = await spend({ ...s, quote: fee }, p, (token) => transmit(make(token), f, code), proven((d) => posInt(d.id)));
    return x.ok ? { ...x.r.data as Obj, jobId: x.jobId, feePaid: fee } : x;
  },
  update: (p, f) => write(p, f, req("PATCH", ofBadge(p), some({ ...given(p, ["name"], () => text(p, "name", 50)), ...given(p, ["description"], () => text(p, "description", 1000, 0)), ...given(p, ["enabled"], () => maybeFlag(p, "enabled")) }, "Give name, description or enabled."))),
  icon: (p, f) => write(p, f, { method: "POST", url: `${ofBadge(p)}/icon`, form: { Files: field(needFile(p, "file (the icon image) is required.")) } }),
  async reorder(p, f) {
    const at = ofGame(p), Ids = Array.isArray(p.badgeIds) ? ids(p, "badgeIds") : wrong("badgeIds (the badges in their new order) is required."), upper = posInt(p.upperBound), lower = posInt(p.lowerBound);
    const may = await get(`${at}/badges/is-authorized-to-reorder`, f);
    if (may === false || (isObj(may) && may.isAuthorized === false)) stop("forbidden", "This account cannot reorder this universe's badges.");
    return write(p, f, req("PATCH", `${at}/badges`, { orderingBins: [{ ...(upper ? { UpperBound: upper } : {}), Ids, ...(lower ? { LowerBound: lower } : {}) }] }));
  },
  delete_owned: (p, f) => write(p, f, req("DELETE", `${BD}/user/badges/${idOf(p, "badgeId")}`), { warning: "Removes the badge from this account's own inventory." }),
};
