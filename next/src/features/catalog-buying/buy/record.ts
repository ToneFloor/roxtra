// Worker code only: everything MCP needs to pay through the gate's record.
//  ledger                   the one record of payments ("mcp.jobs"), with the lock that pages and MCP share. What to pass: see paymentRecord in public.ts
//  through(ledger, spend, again, send, end)   save "started", send once with the record's token, save the end
//  saveJob, getJob, findJob the same record for uploads and publishes: never write "mcp.jobs" another way
//  spendOf(method, url, body)   what a raw request to Roblox would pay for, or null
export { endOf, through } from "./gate";
export { findJob, getJob, guestSpent, isOpen, ledger, paymentOf, saveJob } from "./ledger";
export * from "./offer";
export { NotSent, plainAnswer, readOutcome, unclear } from "./outcome";
