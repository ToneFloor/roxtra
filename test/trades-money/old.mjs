// Lets the tests ported from 0.8.0 keep their words: old module name -> the new files, with the old names where ours changed.
import { load } from "../kit.mjs";

const F = "./features/trades-money/", all = (...files) => files.map((f) => `export * from "${F}${f}.ts";`).join("\n");
const CODE = {
  plus: all("money/plus"),
  robuxconv: all("money/fiat") + `import settings from "${F}settings.ts";
    export const CURRENCY_NAMES = Object.fromEntries(settings.find((s) => s.id === "money.currency").choices.map((c) => [c.value, c.label.slice(6)]));`,
  market: all("money/market") + `export { percent as fmtPct } from "${F}money/format.ts";`,
  transactions: all("transactions/parse", "transactions/records", "money/csv"),
  rolimons: all("rolimons/table", "rolimons/policy") + `export { itemLink as rolimonsItemLink, playerLink as rolimonsPlayerLink } from "${F}rolimons/table.ts";`,
  trade: all("trades/filter", "trades/history") + `export * from "${F}money/sum.ts"; import { summarize as s } from "${F}money/sum.ts";
    export const summarize = (t, me, band, o) => s(t, me, band, o && { basis: o.basis, worthOf: o.valueOf });`,
  tradeRisk: all("trades/risk"), tradeDates: all("trades/dates"),
  tradeRules: all("trades/rules") + `import { evaluateTrade as e } from "${F}trades/rules.ts";
    export const evaluateTrade = (t, me, rules, c = {}) => e(t, me, rules, { ...c, price: c.price && { basis: c.price.basis, worthOf: c.price.valueOf } });`,
  tradeNative: all("money/sum", "money/format", "trades/reading", "trades/history") + `import { short } from "${F}money/format.ts"; export const shortAmount = (n) => short(n, 100_000);`,
  values: all("inventory/values") + `import { short } from "${F}money/format.ts"; export const abbr = (n) => short(n); export { robux as exact } from "${F}money/format.ts"; export { barSplit } from "${F}money/sum.ts";`,
  itemValue: all("item/series", "money/format") + `export { percent as pct } from "${F}money/format.ts";`,
  navbal: all("page/digits"), inventory: all("inventory/rows", "inventory/categories"), unpending: all("transactions/pending") + `export { settingsReady } from "./core/settings/store";`, revenue: all("transactions/revenue", "chart.shared"), completion: all("completion/scan"),
};
export const old = (name) => load("", { code: CODE[name] });
