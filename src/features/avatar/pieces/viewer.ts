// The 3D viewer, loaded on the first use. One per page, so models are shared between everyone who shows one.
import { renderAvatar } from "../api/render.shared";
import { makeViewer } from "../viewer/mount";
import { makeScenes } from "../viewer/scene";
import type { ViewerApi } from "../viewer/types";
let one: ViewerApi | undefined;
export const viewer = (): ViewerApi => one ??= makeViewer(makeScenes({ signal: new AbortController().signal }, renderAvatar));
