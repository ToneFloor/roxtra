// The built-in "message of the day" list as its own lazy ES module (content/motd-data.js, web_accessible): build.mjs turns
// messages/motd.txt into the virtual module "rx:motd" (scripts/motd.mjs). Loaded by homeGreeting.ts only when the source uses it.
export { MOTD } from "rx:motd";
