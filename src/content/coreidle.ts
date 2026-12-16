// Always-on, document_idle: player peek gate + the Power Search hook in ONE content script. Both are listener-only until
// used (Power Search loads its window with import() on first open, see powersearch.ts).
import "./peekGate"; // the peek card itself (peek.ts = content/peek-ui.js) loads on the first hover over a player link
import "./powersearch";
import "./gearmenu"; // gear-menu shortcut to the ROXTRA tab: two delegated listeners, reads settings only when the gear is used
import "./accountsLauncher"; // ROXTRA switcher behind Roblox's "Switch Accounts" (off by default; one settings read, listeners return at once when off)
import "./copyhelper"; // clipboard end of the right-click Copy ID menu: one message listener, nothing else
