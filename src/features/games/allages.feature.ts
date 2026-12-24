// A line under the creator while Roblox checks the game for all ages, for people who manage the experience.
import { h, type Feature, type Start } from "../../core";
import { read } from "../../core/net";
import { addLine, creatorLine, gameOf, managed } from "./game.shared";
import { underReview } from "./logic/manage";

export const feature: Feature = { on: "games.allAges", pages: ["game"], when: "idle" };

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx), id = game?.universeId;
  if (!id || !await managed(ctx, id)) return;
  const yes = await read(ctx, "https://apis.roblox.com/core-content/v1/universe-eligibility/batch", { private: true, maxAge: 600_000, retry: false, body: { universeIds: [id] }, parse: (r) => underReview(r, id) });
  if (yes && await creatorLine(ctx)) addLine(ctx, 10, h("div", { id: "rx-allages", class: "rx-warn", role: "note", title: "Roblox is reviewing this game for all-ages eligibility. Only people who manage it see this." }, "All-ages check by Roblox is still running"));
};
