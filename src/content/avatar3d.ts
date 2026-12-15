// Banned-user 3D avatar glue. The viewer itself lives in content/view3d.ts (its own lazily loaded bundle, see
// shared/view3dLoader.ts); this file only turns a user id into a render body and keeps the old banned.ts API.
import { rbx } from "../shared/api";
import { renderBody, type V2Avatar } from "../shared/avatar3d";
import { loadViewer, asAvatar3dError } from "../shared/view3dLoader";

export { Avatar3dError, failNote, type Fail } from "../shared/avatar3d";

export const AVATAR3D_CSS = `
#rx-banned .rx-3d{position:relative;height:380px;border-radius:var(--rx-radius,12px);overflow:hidden;margin:4px 0 10px;
 background:radial-gradient(ellipse at 50% 35%,var(--color-surface-300,#e6e6ea),var(--color-surface-200,#d9d9de) 70%)}
`;

/** Fetches + renders this user's avatar into `box`. Resolves once the first frame is drawn; rejects with Avatar3dError. */
export async function mountAvatar3d(box: HTMLElement, uid: number): Promise<void> {
  try {
    const av = await rbx<V2Avatar>(`https://avatar.roblox.com/v2/avatar/users/${uid}/avatar`, { ttl: 300_000 });
    const v = await loadViewer();
    await v.mountViewer(box, renderBody(av), { rateLimitUi: false }).ready;
  } catch (e) { throw asAvatar3dError(e); }
}
