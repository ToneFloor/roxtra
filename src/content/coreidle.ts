// Always-on, document_idle: player peek + the Power Search hook in ONE content script. Both are listener-only until
// used (Power Search loads its window with import() on first open, see powersearch.ts).
import "./peek";
import "./powersearch";
