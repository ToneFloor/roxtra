// The native menu stays in Roblox's React tree. These rules stop applying as soon as Roxtra is disabled.
export const ACCOUNT_CSS = `
@font-face{font-family:RoxtraInter;src:url("${chrome.runtime.getURL("options/settings-assets/Inter.woff2")}") format("woff2");font-weight:100 900;font-display:swap}
#content:has([data-rx-account]){width:100%;max-width:1412px;padding-inline:clamp(16px,3vw,36px);box-sizing:border-box}
#user-account:has([data-rx-account]),#settings-container:has([data-rx-account]){width:100%;max-width:none;margin-inline:0;padding-inline:0}
#settings-container:has([data-rx-account]){container:rx-settings / inline-size}
#react-user-account-base:has([data-rx-account])>h1,#settings-container:has([data-rx-account])>.mobile-navigation-dropdown{display:none!important}
[data-rx-account]{
  --rail:clamp(204px,17.2vw,245px);--space:clamp(28px,4vw,60px);--ui:RoxtraInter,"Builder Sans","Segoe UI",sans-serif;
  --text:var(--rx-text-strong);--dim:var(--rx-text-muted);--rule:var(--rx-line);
  --surface:var(--rx-surface-1);--selected:var(--rx-surface-3);
  display:grid!important;grid-template-columns:var(--rail) minmax(0,1fr);column-gap:var(--space);align-items:start;
  width:100%!important;float:none!important;color-scheme:light
}
body:is(.dark-theme,.color-mode-dark:not(.light-theme)) [data-rx-account]{color-scheme:dark}
[data-rx-account]::before,[data-rx-account]::after{display:none!important}
#roxtra-panel{grid-column:1/-1;min-width:0;text-align:left}
[data-rx-account]>.tab-content.rbx-tab-content,[data-rx-account]>ul.menu-vertical{
  min-width:0;width:100%!important;margin:0!important;padding:0!important;float:none!important;box-sizing:border-box
}
[data-rx-account]>ul.menu-vertical{display:block!important;background:none!important;position:sticky;top:65px;max-height:calc(100dvh - 78px);overflow-y:auto;scrollbar-width:thin}
[data-rx-account][data-rx-view]>:is(ul.menu-vertical,.tab-content.rbx-tab-content){display:none!important}
[data-rx-account] .settings-v2-header h2{font:690 34px/1.3 var(--ui);letter-spacing:-.04em;margin:0 0 24px}
[data-rx-account] .settings-container-v2>.setting-section{padding-block:10px 20px;border-bottom:1px solid var(--rule)}
[data-rx-account] .settings-container-v2 .setting-section-header{font:620 19px/1.35 var(--ui);letter-spacing:-.025em}
[data-rx-account]>ul.menu-vertical>.menu-option{width:100%;height:auto;background:none;border:none;box-shadow:none!important}
[data-rx-account]>ul.menu-vertical>[data-rx-group]::before{
  content:attr(data-rx-group);display:block;text-align:left;padding:22px 14px 8px;font:520 13px/1.4 var(--ui);color:var(--dim)
}
[data-rx-account]>ul.menu-vertical>li:first-child::before{padding-top:5px}
[data-rx-account]>ul.menu-vertical .menu-option>a.menu-option-content{
  display:flex!important;align-items:center;gap:13px;min-height:48px;height:auto;box-sizing:border-box;
  padding:12px 14px!important;border:0!important;box-shadow:none!important;border-radius:9px;background:none!important;
  color:var(--text);font:560 15px/1.38 var(--ui);letter-spacing:-.018em;text-decoration:none;text-align:left
}
[data-rx-account]>ul.menu-vertical .menu-option-content>.font-caption-header{font:inherit;color:inherit;white-space:normal;overflow-wrap:anywhere}
[data-rx-account]>ul.menu-vertical .menu-option-content>.rx-section-icon{color:var(--dim)}
[data-rx-account]>ul.menu-vertical .menu-option-content::before,[data-rx-account]>ul.menu-vertical .menu-option-content::after,
[data-rx-account]>ul.menu-vertical .rbx-tab-subtitle:empty{display:none}
[data-rx-account]>ul.menu-vertical .menu-option>a.menu-option-content:hover{background:var(--surface)!important}
[data-rx-account]>ul.menu-vertical .menu-option>a.menu-option-content:is(.active,[aria-current=page]){background:var(--selected)!important;font-weight:650}
[data-rx-account]>ul.menu-vertical a:focus-visible{outline:2px solid var(--text);outline-offset:-3px}
@container rx-settings (max-width:900px){
  [data-rx-account]{--rail:188px;--space:24px}
}
@container rx-settings (max-width:740px){
  [data-rx-account]{grid-template-columns:minmax(0,1fr)}
  [data-rx-account]:not([data-rx-browse])>ul.menu-vertical{display:none!important}
  [data-rx-account]>ul.menu-vertical{position:static;max-height:65dvh;margin-bottom:20px!important}
  [data-rx-account] .settings-container-v2>.settings-v2-header{display:block!important}
  [data-rx-account] .settings-v2-header h2{font-size:26px}
}
`;

// The shadow root keeps both sets of styles apart. The bar is available before the registry loads.
export const BAR_CSS = `
:host .settings{
  --rail:inherit;--rx-font:var(--ui);--bg:var(--rx-surface-0);--card:var(--surface);--fg:var(--text);
  --edge:var(--rx-line-strong);--selected:inherit;
  --mut:var(--dim);--line:var(--rule);--acc:var(--text);--on-acc:var(--bg);--field:var(--card);--acc-soft:var(--surface);
  --sw-off:light-dark(#737780,#868990);--mark:light-dark(#f6e29a,#5c4a10);--danger:var(--rx-neg);
  --risk-bg:light-dark(#fbf3df,#2e2410);--risk-fg:light-dark(#6b4500,#f0c768);--risk-line:light-dark(#e3c680,#5f4a1a);
  --bgd-bg:var(--surface);--bgd-fg:var(--dim);--bgd-line:var(--edge);--rx-r1:6px;--rx-r2:8px;--rx-r3:12px;
  color:var(--text);font:15px/1.45 var(--ui);letter-spacing:-.015em
}
#bar,#bar *{box-sizing:border-box}
#bar{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:16px;border-bottom:1px solid var(--rule);padding:18px 0;margin-bottom:30px}
#bar h1,#bar button{display:flex;align-items:center;gap:11px;margin:0;color:inherit}
#bar h1{font:700 25px/1.3 var(--ui);letter-spacing:-.04em;gap:16px}
.rb{display:inline-block;width:1em;height:1em;box-sizing:border-box;border:.36em solid currentColor;transform:rotate(14deg);margin-inline:2px}
#bar [role=group]{display:flex;padding:4px;border:1px solid var(--rule);background:var(--surface);border-radius:14px}
#bar button{background:transparent;border:0;cursor:pointer;justify-content:center;min-height:40px;min-width:126px;padding:8px 12px;border-radius:10px;font:580 15px var(--ui);letter-spacing:-.02em;color:var(--dim)}
#bar button:hover{background:var(--selected);color:var(--text)}
#bar button[aria-pressed=true]{background:var(--rx-surface-2);color:var(--text);font-weight:660}
#bar #roxtra svg{transform:rotate(-10deg)}
#bar label{position:relative;display:flex;align-items:center;justify-self:end;min-width:0;width:min(100%,266px)}
#bar label svg{position:absolute;left:15px;color:var(--dim)}
#bar input{width:100%;appearance:none;min-width:0;background:var(--surface);color:var(--text);border:1px solid var(--edge);border-radius:10px;padding:0 10px 0 42px;height:44px;font:14px var(--ui);letter-spacing:-.015em}
#bar input::placeholder{color:var(--dim)}
@container rx-settings (max-width:355px){#bar input{padding-left:31px;padding-right:5px;font-size:13px}#bar label svg{left:9px}}
#bar :focus-visible{outline:2px solid var(--text);outline-offset:2px}
#bar #browse{display:none}
#view[hidden]{display:none!important}
@container rx-settings (max-width:850px){
  #bar{grid-template-columns:1fr auto minmax(252px,1fr)}
  #bar button{min-width:102px}
}
@container rx-settings (max-width:740px){
  #bar{grid-template-columns:minmax(0,1fr) auto;gap:15px 8px;margin-bottom:24px;padding:12px 0;border:none}
  #bar h1{font-size:21px}
  #bar h1 .rb{display:none}
  #bar [role=group]{justify-self:end}
  #bar button{font-size:13px;gap:7px;min-width:0;padding:7px 11px}
  #bar label{width:calc(100% - 96px);grid-row:2;grid-column:1/-1;justify-self:start}
  #bar #browse{display:flex;justify-self:end;grid-area:2/2;padding:6px 8px;color:var(--text);font-size:14px}
}
@container rx-settings (max-width:310px){
  #bar button{padding:6px 8px}
  #bar button :is(i,svg),#bar label svg{display:none}
  #bar label{width:calc(100% - 75px)}
  #bar input{padding-left:9px}
}
`;

export const PANEL_CSS = `
#toast.rx-docked{z-index:9999}
#shell{display:grid;gap:var(--space)}
#shell>aside{background:none;border:none;padding:0;top:65px;height:auto;max-height:calc(100dvh - 78px);min-width:0}
#shell #nav{display:flex;gap:2px;padding:0}
#shell #nav h2{margin:22px 14px 7px}
#shell #nav button{font-weight:560;padding:12px 14px;min-height:48px;border-radius:9px}
#shell #nav button[aria-current]{font-weight:650}
#shell #nav .ct{background:var(--selected);color:var(--text);font-size:13px;padding:2px 7px;border-radius:7px}
#shell #nav-manage-settings{margin-top:22px;padding-top:22px}
#shell #nav #full-options{font-size:14px;font-weight:530;color:var(--dim);gap:8px}
#nav p{font-size:13px;line-height:1.55;color:var(--dim);margin:0 14px 12px}
#shell main{width:100%;padding:0 0 70px}
#shell .heading{border:0;padding-bottom:18px}
#shell .heading h1{font-size:34px;letter-spacing:-.04em}
#shell #tabs:not([hidden]){flex-wrap:nowrap;overflow-x:auto;white-space:nowrap;scrollbar-width:thin}
#shell #tabs button{flex:none;min-height:44px}
#shell .with-examples .settings-panes{grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:clamp(24px,3.6vw,54px)}
#shell .example-dock{top:66px}
#shell .previewing{background:transparent;box-shadow:none}
#shell .previewing:is(:hover,:focus-within){background:var(--surface);border-radius:8px}
#shell .example-dock .sample{padding:17px;gap:14px;border-radius:16px}
#shell .example-dock .sample-line>img{width:56px;height:56px}
/* Background tabs can resize before the preview's ResizeObserver runs. */
@container rx-settings (width < 1000px){
  #shell .settings-panes{display:block}
  #shell .example-dock{display:none}
}
#shell .quick .row{min-height:93px}
#shell .row{scroll-margin-top:72px}
#shell .requires:disabled{opacity:1;color:var(--mut)}
#site-results h2{font-size:17px;margin:18px 0 0;letter-spacing:-.025em}
#site-results button{display:flex;justify-content:space-between;align-items:center;gap:10px;width:100%;text-align:left;background:none;border:none;border-radius:0;border-bottom:1px solid var(--line);padding:17px 0;font-size:15px}
#site-results button:hover{background:var(--surface)}
@container rx-settings (max-width:740px){
  #shell{display:block}
  #shell>aside{position:static;max-height:65dvh}
  #shell #nav:not(.open){display:none}
  #shell #nav.open{margin:0 0 24px}
  #shell .heading h1{font-size:26px}
  #shell #saved{display:none}
  #shell .quick .row{min-height:87px}
  #shell .heading{padding-bottom:12px}
  #shell .row{scroll-margin-top:60px}
}
`;
