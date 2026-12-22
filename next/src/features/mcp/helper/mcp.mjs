#!/usr/bin/env node
// ROXTRA's link between AI chats and the browser.
//   node mcp.mjs                                        MCP server on stdio, started by the chat app
//   node mcp.mjs --guest <name>                         the same for somebody the owner shares this account with (guests.mjs), started by sshd
//   node mcp.mjs --native <origin> [--parent-window=N]  native messaging host, started by the browser
import { guestDesk } from "./oc/guest.mjs";
import { native } from "./oc/host.mjs";
import { server } from "./oc/server.mjs";

process.umask(0o077); // what we write is for this user only: keys, the shared report, the bridge
const [mode, ...rest] = process.argv.slice(2);
if (mode === "--native") native(rest);
else if (mode === undefined) server();
else if (mode === "--guest" && rest.length === 1 && rest[0]) server(guestDesk(rest[0]));
else { process.stderr.write("Usage: node mcp.mjs (MCP server on stdio) | node mcp.mjs --native <origin> [--parent-window=N]\n"); process.exitCode = 2; }
