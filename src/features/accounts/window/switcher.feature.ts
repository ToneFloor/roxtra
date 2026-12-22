// Roblox's "Switch Accounts" opens ROXTRA's switcher (window.ts). This small part comes with the page and not on hover: a fast click came before
// it then, and opened Roblox's. If the window can't load, Roblox's own opens after all.
import type { Feature, Start } from "../../../core";
import { gate } from "./gate";

export const feature: Feature = { on: "accounts.enabled", pages: "*", when: { near: "#navbar-settings" } }; // short: this line is part of every page

export const start: Start = (ctx) => {
  if (chrome.extension?.inIncognitoContext) return; // saved accounts belong to normal windows
  let shut: (() => void) | null = null;
  gate(ctx, (back, closed) => {
    let over = false;
    void import("./window").then((m) => { if (!over) shut = m.open(back, closed); }, () => { closed(); back?.click(); });
    return () => { over = true; shut?.(); };
  });
  ctx.each("#rx-acct-switcher", () => () => shut?.()); // the page threw the window out: it is over, and the worker forgets it
};
