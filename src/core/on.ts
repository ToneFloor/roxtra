// Is a feature on? See `On` in types.ts.
import { setting } from "./settings/store";
import type { On } from "./types";

export function isOn(on: On | "always", get: (id: never) => unknown = setting as never): boolean {
  if (on === "always") return true;
  if (typeof on === "string") { const v = get(on as never); return typeof v === "string" ? v !== "" && v !== "off" && v !== "default" : !!v; }
  if ("all" in on) return on.all.every((x) => isOn(x, get));
  if ("any" in on) return on.any.some((x) => isOn(x, get));
  return get(on.id as never) !== on.not;
}
