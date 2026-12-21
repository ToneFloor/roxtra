// For other areas' worker code (MCP). A separate file, so pages that import public.shared.ts don't load it.
//  ledger                   the one record of payments ("mcp.jobs"), with the lock that pages and MCP share
//  through(ledger, spend, again, send, end)   save "started", send once with the record's token, save the end
//  saveJob, getJob, findJob the same record for uploads and publishes: never write "mcp.jobs" another way
//  spendOf(method, url, body)   what a raw request to Roblox would pay for, or null
export { endOf, through } from "./buy/gate";
export { findJob, getJob, isOpen, ledger, paymentOf, saveJob } from "./buy/ledger";
export * from "./buy/offer";
export { NotSent, plainAnswer, readOutcome, unclear } from "./buy/outcome";
export type * from "./buy/types";
