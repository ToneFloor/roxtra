// background.js. The full shell (messages, alarms, menus, updater) lands in the next step; this keeps the install shape.
chrome.runtime.onInstalled.addListener((d) => { if (d.reason === "install") void chrome.runtime.openOptionsPage(); });
