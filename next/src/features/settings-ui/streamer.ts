const real = (v: unknown): v is "streaming" | "recording" | "custom" => v === "streaming" || v === "recording" || v === "custom";
/** What the Streamer mode switch goes to. `last`: the preset that was on before. The same rule as `look`'s hotkey and pill. */
export const togglePreset = (now: unknown, last: unknown): "off" | "streaming" | "recording" | "custom" => real(now) ? "off" : real(last) ? last : "streaming";
