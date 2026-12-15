// Lazy loader for the 3D viewer bundle (content/view3d.js). Content scripts are classic scripts, so the viewer ships
// as a separate ES module listed in web_accessible_resources and is pulled in with a dynamic import() only when the
// user asks for 3D. Pages that never open a viewer never download or parse it.
// Why not esbuild code splitting: splitting needs format "esm", and Chrome/Firefox load manifest content scripts as
// classic scripts, so shared chunks cannot be wired in. Why not chrome.scripting.executeScript from the background:
// it needs the "scripting" permission plus host access for www.roblox.com and a message round trip, and still has
// to hand the API back through a global. A dynamic import() of an extension URL works in Chrome MV3, and in Firefox
// MV3 (128+) for extension URLs listed in web_accessible_resources (Firefox: not run here, see the report).
import { Avatar3dError, type Fail } from "./avatar3d";
import type { ViewerHandle, ViewerOpts, ViewerSource } from "../content/view3d";

export type ViewerApi = { mountViewer(box: HTMLElement, source: ViewerSource, opts?: ViewerOpts): ViewerHandle };
export type { ViewerHandle, ViewerOpts, ViewerSource };

let api: Promise<ViewerApi> | null = null;
export function loadViewer(): Promise<ViewerApi> {
  api ??= (import(/* @vite-ignore */ chrome.runtime.getURL("content/view3d.js")) as Promise<ViewerApi>).catch((e) => {
    api = null; // allow a retry (e.g. the extension was reloaded)
    throw new Avatar3dError("error", `viewer bundle: ${String(e?.message ?? e)}`);
  });
  return api;
}

/** The viewer bundle has its own Avatar3dError class, so instanceof across bundles is false: normalise by `kind`. */
export function asAvatar3dError(e: unknown): Avatar3dError {
  const x = e as { kind?: Fail; message?: string; retryAfter?: number } | null;
  if (x && typeof x.kind === "string") return new Avatar3dError(x.kind, x.message, x.retryAfter ?? 0);
  return new Avatar3dError("error", String((e as Error)?.message ?? e));
}

/** Mount a viewer and wait for the first frame. Failures come back as this bundle's Avatar3dError. */
export async function mountLazy(box: HTMLElement, source: ViewerSource, opts?: ViewerOpts): Promise<ViewerHandle> {
  try {
    const v = await loadViewer();
    const handle = v.mountViewer(box, source, opts);
    await handle.ready;
    return handle;
  } catch (e) { throw asAvatar3dError(e); }
}
