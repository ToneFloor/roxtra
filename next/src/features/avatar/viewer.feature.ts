// The 3D viewer, for whoever calls loadViewer() (public.shared.ts). Loaded on the first call, never before.
import type { Feature, Start } from "../../core";
import { renderAvatar } from "./api/render.shared";
import { provide } from "./late.shared";
import { makeViewer } from "./viewer/mount";
import { makeScenes } from "./viewer/scene";

export const feature: Feature = { on: "always", pages: "*", when: { near: '[data-rx-late="avatar-viewer"]' } };
export const start: Start = (ctx) => provide(ctx, "viewer", makeViewer(makeScenes(ctx, renderAvatar)));
