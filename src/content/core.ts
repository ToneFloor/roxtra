// Always-on, document_start: global theme CSS + streamer mode in ONE content script (one injection, one settings
// module copy). Each part keeps its own file; imports run in the old manifest order. Neither part has an observer,
// timer or request (test/e2e-streamer.mjs checks the built file).
import "./global";
import "./streamer";
