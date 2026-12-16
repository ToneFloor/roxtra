// Always-on, document_start: global theme CSS + streamer mode + page layout in ONE content script (one injection, one settings
// module copy). Each part keeps its own file; imports run in the old manifest order. Neither part has an observer,
// timer or request (test/e2e-streamer.mjs checks the built file).
import "./global";
import "./streamer";
import "./layout"; // page layout apply step + the "Layout" button (the editor panel is content/layout-ui.js, imported on click)
