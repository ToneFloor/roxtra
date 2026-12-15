# Reuse brief (addendum to AGENT-BRIEF.md; read both)

Roxtra is now GPL-3.0 and MAY reuse RoValra code (`D:\AI Programs\Roxtra-ref\RoValra`, pinned commit 284a706, GPL-3.0). Feature map: `docs/port/specs/rovalra-features.md` (paths relative to RoValra `src/`).
Owner's bar: Roxtra must be as good or BETTER than RoGold/RoValra; where their feature already works, KEEP its behaviour (don't redesign what isn't broken); improve only what you can show is better. No mistakes: prove it.

## Rules
1. **Adapt, don't dump.** RoValra files depend on RoValra's own helpers (`callRobloxApi`, its settings system, UI kit). Re-express them with Roxtra's: `src/shared/api.ts` (`rbx`, cached/deduped/CSRF), `src/shared/dom.ts` (`h`, `injectStyle`, `waitFor`), settings registry `src/shared/settings.ts`, content bundle per feature in `build.mjs`. Keep RoValra's behaviour, endpoints, constants and its production-tested DOM selectors. Rewrite glue freely; keep logic that works.
2. **Attribution (GPL).** Every Roxtra file that contains adapted RoValra code starts with: `// Adapted from RoValra (GPL-3.0) <path under src/> @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.` Then append one row to `docs/port/RESUSE-LOG.md` (single-line append with Bash `echo '| a | b | c |' >> file`, never rewrite it).
3. **Never use**: RoValra's logo/icons/art/donator assets; anything that calls `apis.rovalra.com`, `isRovalraApi: true`, or fetches from `*.rovalra.com` (their terms forbid replacement projects). If a feature depends on those, skip it and say so (or give a Roblox-direct local version if one is clearly possible).
4. **RoGold overlap.** Check `D:\AI Programs\Roxtra-ref\rogold-feature-strings.txt` for the same feature. If RoGold has an equal-or-better version and yours is not clearly better, guard your entry point with `deferToRoGold(s)` from `src/shared/coexist.ts` (see `src/content/transactions.ts`); if yours is better or RoGold lacks it, do not guard. State your choice in one line in your report.
5. **Owner's account is read-only for you** (AGENT-BRIEF rule 2). State-changing features (leave group, unfriend, decline...) ship default OFF, with a click-confirm listing exactly what will change, and are exercised only against mocks.
6. **Selectors you cannot verify logged-out** (copied from RoValra): list them in your report as "selector, source file, unverified logged-in", so the manager can check them live in the owner's real browser.
7. **Efficiency**: lazy, no page-wide observers, no polling on load, respect rate limits (see HANDOFF.md gotchas).
8. **Proof**: unit tests for pure logic (with a case that fails if the logic is wrong), mocked e2e with a screenshot you view. Report mock-only honestly.
9. Settings: add each feature as an option (default ON for read-only, OFF for state-changing) in the settings registry (new group if needed, add to GROUPS). Options page tests derive row counts from the registry, so no test edits needed there.
10. Keep each feature in its own content script/bundle; shared files are edited only with small anchored `Edit` calls.

## Added 2026-12-15 (owner decisions)
- Read `docs/port/specs/roblox-current.md` before using any Roblox endpoint: it lists what is current and what was verified live.
- When RoGold and RoValra both have a feature, build ONE version from whichever is better; never two. Guarding against an installed RoGold (`deferToRoGold`) is no longer required for new features: the owner does not care about running alongside other extensions.
- The project is private forever: never publish, never make anything public, never put names, account ids or emails of the owner in files. Do not run any git command (the manager commits).
- Do not build anything called the "40% method" (RoValra `40method.js`): the owner will discuss it first.
