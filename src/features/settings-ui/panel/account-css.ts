// Roblox's own menu and forms stay in its React tree. This only gives them room and the same calm look, and ends with the feature.
// Nested, because it counts at page start: every rule is about the menu in [data-rx-account].
export default `
#content:has([data-rx-account]){width:100%;max-width:2100px;padding-inline:clamp(16px,3vw,36px);box-sizing:border-box}
:is(#user-account,#settings-container):has([data-rx-account]){width:100%;max-width:none;margin-inline:0;padding-inline:0}
#settings-container:has([data-rx-account]){container:rx-settings/inline-size}
#react-user-account-base:has([data-rx-account])>h1,#settings-container:has([data-rx-account])>.mobile-navigation-dropdown{display:none!important}
#roxtra-panel{grid-column:1/-1;min-width:0;text-align:left;color-scheme:light}body.dark-theme #roxtra-panel{color-scheme:dark}
[data-rx-account]{display:grid!important;grid-template-columns:clamp(204px,17.2vw,245px) minmax(0,1fr);column-gap:clamp(24px,2.4vw,44px);align-items:start;width:100%!important;float:none!important;
&::before,&::after{display:none!important}
>:is(.tab-content.rbx-tab-content,ul.menu-vertical){min-width:0;width:100%!important;margin:0!important;padding:0!important;float:none!important;box-sizing:border-box}
&[data-rx-view]>:is(ul.menu-vertical,.tab-content.rbx-tab-content){display:none!important}
.settings-container-v2:has(>.setting-section~.setting-section){columns:2 600px;column-gap:clamp(24px,2.4vw,44px);>.settings-v2-header{column-span:all}>.setting-section{break-inside:avoid}}
.rx-section-icon{flex:none;color:var(--color-content-muted);fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
>ul.menu-vertical{display:block!important;background:none!important;position:sticky;top:calc(var(--rx-top) + 25px);max-height:calc(100dvh - var(--rx-top) - 38px);overflow-y:auto;scrollbar-width:thin;
>.menu-option{width:100%;height:auto;background:none;border:0;box-shadow:none!important}
>[data-rx-group]::before{content:attr(data-rx-group);display:block;text-align:left;padding:18px 12px 6px;font-size:13px;line-height:18px;font-weight:600;color:var(--color-content-muted)}
>li:first-child::before{padding-top:4px}
a.menu-option-content{display:flex!important;align-items:center;gap:12px;min-height:44px;height:auto;box-sizing:border-box;padding:8px 12px!important;border:0!important;box-shadow:none!important;border-radius:8px;background:none!important;color:var(--color-content-emphasis);font-size:15px;line-height:20px;font-weight:500;text-align:left;text-decoration:none;
&:hover{background:var(--color-state-hover)!important}
&:is(.active,[aria-current=page]){background:var(--color-state-press)!important;font-weight:600}}
.menu-option-content>.font-caption-header{font:inherit;color:inherit;white-space:normal;overflow-wrap:anywhere}
.menu-option-content::before,.menu-option-content::after,.rbx-tab-subtitle:empty{display:none}
a:focus-visible{outline:2px solid currentColor;outline-offset:-3px}}
@container rx-settings (max-width:900px){grid-template-columns:212px minmax(0,1fr);column-gap:24px}
@container rx-settings (max-width:740px){grid-template-columns:minmax(0,1fr);
&:not([data-rx-browse])>ul.menu-vertical{display:none!important}
>ul.menu-vertical{position:static;max-height:65dvh;margin-bottom:20px!important}}}`;
