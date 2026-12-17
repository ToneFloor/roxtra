// The manifest runs this first in the extension's isolated world.
import { shared } from "../shared/shared";
import { loadSettings, saveSettings, watchSettings } from "../shared/settingsCore";
import "./global";
import "./streamer";
import "./layout"; // page layout apply step + the "Layout" button (the editor panel is content/layout-ui.js, imported on click)

// build.mjs links the idle scripts to this copy of the settings runtime and defaults.
Object.assign(globalThis, { __rxCore: { shared, loadSettings, saveSettings, watchSettings } });
