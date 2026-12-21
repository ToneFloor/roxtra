// Light and backdrop. Normal: the page's own colour. Screenshot mode sets everything by hand and leaves no trace behind.
import { RBXRenderer } from "roavatar-renderer";
import type { DirectionalLight } from "three";
import type { Options, Scene } from "../wire";
import { Vector3 } from "./three";

const PLACE = { sun: [-5, 15, -8], moon: [5, -7, 5] } as const;
export function makeScene(options: () => Options) {
  let now: Scene | null = null, wide = false;
  const scene = RBXRenderer.firstScene, lamps = () => ({ sun: scene.directionalLight, moon: scene.directionalLight2 });
  const power = { sun: scene.directionalLight?.intensity ?? 3.5, moon: scene.directionalLight2?.intensity ?? 0.3 };
  /** A bigger, sharper shadow while a picture is made. */
  function shadow(sun: DirectionalLight | undefined, big: boolean): void {
    if (!sun || wide === big) return;
    wide = big;
    const c = sun.shadow.camera, k = big ? 2 : 0.5;
    c.far *= k; c.left *= k; c.right *= k; c.top *= k; c.bottom *= k; c.updateProjectionMatrix();
    sun.shadow.mapSize.set(big ? 1024 : 256, big ? 1024 : 256);
    sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.needsUpdate = true;
    if (RBXRenderer.renderer) RBXRenderer.renderer.shadowMap.needsUpdate = true;
  }
  return {
    get now() { return now; },
    get face() { return now?.face ?? 0; },
    set(s: Scene | null): void {
      const l = lamps(), o = options(), ended = !!now && !s;
      now = s;
      RBXRenderer.setBackgroundColor(s?.background ?? (o.light ? "#f2f2f3" : "#2b2d33"));
      RBXRenderer.setBackgroundTransparent(!!s?.clear);
      if (scene.shadowPlane) scene.shadowPlane.visible = s?.shadow ?? true;
      if (scene.ambientLight) scene.ambientLight.visible = s?.ambient ?? true;
      for (const which of ["sun", "moon"] as const) {
        const lamp = l[which];
        if (!lamp) continue;
        lamp.color.set(s?.[which].color ?? "#ffffff"); lamp.intensity = s?.[which].power ?? power[which];
        if (which === "moon") lamp.visible = !!s || o.effects;
        if (ended) lamp.position.set(...PLACE[which]);
      }
      shadow(l.sun, !!s);
    },
    /** The light comes from where you look. */
    here(which: "sun" | "moon"): void { const p = new Vector3(0, 0, 15).applyQuaternion(scene.camera.quaternion); lamps()[which]?.position.set(p.x, p.y, p.z); },
  };
}
