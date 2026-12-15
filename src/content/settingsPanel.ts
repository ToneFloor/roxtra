// Lazy ES module (content/settings-ui.js, web_accessible): the settings UI for the ROXTRA tab on /my/account. It carries
// the whole registry (labels, descriptions), so content/accountsettings.js only import()s it when the tab is opened.
export { mountSettingsUi } from "../shared/settingsUi";
