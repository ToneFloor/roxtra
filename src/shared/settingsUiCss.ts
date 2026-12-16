// Styles for the settings UI when it is embedded in roblox.com (/my/account, ROXTRA tab). Only Roblox theme tokens
// (--color-*) and currentColor are used, so the panel follows whatever theme the user has. The standalone options
// page has its own stylesheet (options.css); nothing here is shipped to it.
export const EMBED_CSS_ID = "rxs-style";
export const EMBED_CSS = `
.rxs{display:block;width:100%;color:var(--rx-text)}
.rxs *,.rxs *::before,.rxs *::after{box-sizing:border-box}
.rxs [hidden]:not(.rxs-gbody){display:none!important}
.rxs-gbody{display:grid;grid-template-rows:1fr;transition:grid-template-rows var(--rx-dur-3) var(--rx-ease),visibility 0s}
.rxs-gin{min-height:0;overflow:hidden}
.rxs-gbody[hidden]{display:grid;grid-template-rows:0fr;visibility:hidden;transition:grid-template-rows var(--rx-dur-2) var(--rx-ease-out),visibility 0s linear var(--rx-dur-2)}
.rxs h2{margin:0}
.rxs-top{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between}
.rxs-top p{margin:4px 0 0;opacity:.7}
.rxs-brand{display:flex;gap:12px;align-items:center}
.rxs svg.rxs-logo{width:36px;height:36px}
.rxs svg.rx-empty-art{width:96px;height:64px}
.rxs-tile button svg{width:14px;height:14px}
.rxs-actions,.rxs-presets{display:flex;gap:8px;flex-wrap:wrap}
.rxs-bar{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.rxs-search{flex:1 1 220px;min-width:0;display:block}
.rxs-search input{width:100%;max-width:100%;box-sizing:border-box;height:40px;margin:0}
.rxs-chk{white-space:nowrap;flex:0 0 auto}
.rxs-chk{display:flex;gap:6px;align-items:center;cursor:pointer}
.rxs-status{opacity:.7}
.rxs-grp .rxs-gh{display:flex;align-items:center;gap:8px;justify-content:space-between}
.rxs-gh h2{flex:1;min-width:0}
.rxs-gtoggle{display:flex;align-items:center;gap:8px;width:100%;padding:8px 0;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.rxs-gtoggle .rxs-gc{margin-left:auto;color:var(--rx-text-muted);font-size:12px}
.rxs-gtoggle .rxs-chev{transition:transform var(--rx-dur-2) var(--rx-ease)}
.rxs-gtoggle[aria-expanded="false"] .rxs-chev{transform:rotate(-90deg)}
.rxs button:focus-visible,.rxs a:focus-visible,.rxs select:focus-visible,.rxs textarea:focus-visible{outline:2px solid var(--rx-brand);outline-offset:2px}
.rxs svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}
.rxs-row{display:flex;gap:12px;align-items:flex-start;justify-content:space-between;padding:12px 0 12px calc(var(--d,0)*22px);border-top:1px solid var(--rx-line)}
.rxs-row.rxs-stack{flex-direction:column;align-items:stretch}
.rxs-row.rxs-off{opacity:.55}
.rxs-row.rxs-ctx{opacity:.75}
.rxs-chg{width:6px;height:6px;border-radius:50%;margin-top:8px;flex:none;background:transparent}
.rxs-row.rxs-changed>.rxs-chg{background:var(--rx-text-muted)}
.rxs-txt{flex:1;min-width:0}
.rxs-ltop{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center}
.rxs-lbl{font-weight:700}
.rxs-short,.rxs-meta,.rxs-more p{margin:2px 0 0;opacity:.8}
.rxs-meta{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px;color:var(--rx-text-muted)}
.rxs-more summary{cursor:pointer;margin-top:4px;color:var(--rx-text-strong);text-decoration:underline;text-underline-offset:3px}
.rxs-ctl{flex:none;max-width:48%}
.rxs-stack>.rxs-ctl{max-width:none}
.rxs-ctl select,.rxs-ctl textarea{max-width:100%}
.rxs-ctl textarea{width:100%;min-height:110px;font-family:monospace}
.rxs-warn{margin:6px 0;padding:8px 10px;border:1px solid var(--rx-warn);border-radius:var(--rx-r2)}
.rxs-badge{display:inline-flex;align-items:center;gap:4px;font-size:12px;padding:1px 8px;border-radius:var(--rx-pill);border:1px solid var(--rx-line-strong)}
.rxs-badge svg{width:14px;height:14px}
.rxs-badge.rxs-risk{border-color:var(--rx-warn);color:var(--rx-warn)}
.rxs-rng{display:flex;gap:8px;align-items:center}
.rxs-rng input{width:150px}
.rxs-val{min-width:3ch;text-align:right}
.rxs-sw{position:relative;width:44px;height:26px;flex:none;display:block}
.rxs-sw input{opacity:0;position:absolute;inset:0;margin:0;width:100%;height:100%;cursor:pointer;z-index:1}
.rxs-sw input:disabled{cursor:not-allowed}
.rxs-sw i{position:absolute;inset:0;background:var(--rx-line-strong);border-radius:99px;transition:background-color var(--rx-dur-2) var(--rx-ease)}
.rxs-sw i::after{content:"";position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:var(--rx-surface-0);box-shadow:0 0 0 1px var(--rx-line-strong);transition:transform var(--rx-dur-2) var(--rx-ease),background-color var(--rx-dur-2) var(--rx-ease)}
.rxs-sw input:checked+i{background:var(--rx-primary)}
.rxs-sw input:checked+i::after{transform:translateX(18px);background:var(--rx-on-primary)}
.rxs-sw input:focus-visible+i{outline:2px solid var(--rx-brand);outline-offset:3px}
.rxs mark{background:color-mix(in srgb,var(--rx-warn) 30%,transparent);color:inherit;border-radius:2px}
.rxs-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.rxs-empty{padding:24px 8px;text-align:center}
.rxs-empty p{margin:6px 0 12px;opacity:.7}
.rxs-wgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px;margin:12px 0}
.rxs-tile{display:flex;flex-direction:column;gap:6px;align-items:flex-start;padding:12px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2)}
.rxs-tile span{opacity:.8;flex:1}
.rxs-wact{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.rxs-mut{opacity:.7}
.rxs-about p{margin:6px 0}
.rxs-btns{margin-top:8px}
.rxs-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%) translateY(8px);opacity:0;z-index:2147483000;display:none;gap:12px;align-items:center;max-width:90vw;padding:8px 14px;border-radius:var(--rx-r2);background:var(--rx-surface-3);color:var(--rx-text-strong);border:1px solid var(--rx-line-strong);box-shadow:var(--rx-shadow-2);transition:opacity var(--rx-dur-1) var(--rx-ease-out),transform var(--rx-dur-1) var(--rx-ease-out),display var(--rx-dur-1) allow-discrete}
.rxs-toast.rxs-on{display:flex;opacity:1;transform:translateX(-50%);transition-duration:var(--rx-dur-2);transition-timing-function:var(--rx-ease)}
@starting-style{.rxs-toast.rxs-on{opacity:0;transform:translateX(-50%) translateY(8px)}}
.rxs-dlg{max-width:min(520px,92vw);padding:20px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);border:1px solid var(--rx-line-strong);box-shadow:var(--rx-shadow-2);opacity:0;transform:translateY(8px) scale(.98);transition:opacity var(--rx-dur-1) var(--rx-ease-out),transform var(--rx-dur-1) var(--rx-ease-out),overlay var(--rx-dur-1) allow-discrete,display var(--rx-dur-1) allow-discrete}
.rxs-dlg[open]{opacity:1;transform:none;transition-duration:var(--rx-dur-3);transition-timing-function:var(--rx-ease)}
@starting-style{.rxs-dlg[open]{opacity:0;transform:translateY(8px) scale(.98)}}
.rxs-dlg::backdrop{background:var(--rx-scrim);opacity:0;transition:opacity var(--rx-dur-2) var(--rx-ease),overlay var(--rx-dur-2) allow-discrete,display var(--rx-dur-2) allow-discrete}
.rxs-dlg[open]::backdrop{opacity:1}
@starting-style{.rxs-dlg[open]::backdrop{opacity:0}}
.rxs-dlg textarea{width:100%;min-height:90px;font-family:monospace}
.rxs-dlg-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}
@media (max-width:640px){.rxs-row{flex-direction:column;align-items:stretch}.rxs-ctl{max-width:none}}
@media (prefers-reduced-motion:reduce){.rxs *{transition:none!important}}
`;
