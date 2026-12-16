// The extension options page: options.html provides the header, search bar, sidebar and dialog; the rendering lives in
// shared/settingsUi.ts, which the ROXTRA tab inside roblox.com's /my/account page uses too.
import { mountSettingsUi } from "../shared/settingsUi";

void mountSettingsUi(document.body, { embedded: false, q: new URLSearchParams(location.search).get("q") ?? "" }); // ?q= from a section's settings button
