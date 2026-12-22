// On a subplace: say so, with the way to the main place. From the page's own data, no request.
import { h, type Feature, type Start } from "../../core";
import { addLine, creatorLine, gameOf } from "./game.shared";

export const feature: Feature = { on: "games.subplaces", pages: ["game"], when: "dom" };

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game || game.rootPlaceId === game.placeId || !await creatorLine(ctx)) return;
  addLine(ctx, 0, h("a", { id: "rx-gx-subplace", href: `https://www.roblox.com/games/${game.rootPlaceId}`, title: "This page is a subplace (not the main place) of the experience." }, "Subplace of this experience · Open the main place"));
};
