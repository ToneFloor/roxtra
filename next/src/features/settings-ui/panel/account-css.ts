// Roblox's own menu and forms stay in its React tree. This only gives them room and the same calm look, and ends with the feature.
export default `
#content:has([data-rx-account]){width:100%;max-width:1412px;padding-inline:clamp(16px,3vw,36px);box-sizing:border-box}
#user-account:has([data-rx-account]),#settings-container:has([data-rx-account]){width:100%;max-width:none;margin-inline:0;padding-inline:0}
#settings-container:has([data-rx-account]){container:rx-settings/inline-size}
#react-user-account-base:has([data-rx-account])>h1,#settings-container:has([data-rx-account])>.mobile-navigation-dropdown{display:none!important}
[data-rx-account]{display:grid!important;grid-template-columns:clamp(204px,17.2vw,245px) minmax(0,1fr);column-gap:clamp(28px,4vw,60px);align-items:start;width:100%!important;float:none!important}
[data-rx-account]::before,[data-rx-account]::after{display:none!important}
#roxtra-panel{grid-column:1/-1;min-width:0;text-align:left;color-scheme:light}body.dark-theme #roxtra-panel{color-scheme:dark}
[data-rx-account]>:is(.tab-content.rbx-tab-content,ul.menu-vertical){min-width:0;width:100%!important;margin:0!important;padding:0!important;float:none!important;box-sizing:border-box}
[data-rx-account]>ul.menu-vertical{display:block!important;background:none!important;position:sticky;top:65px;max-height:calc(100dvh - 78px);overflow-y:auto;scrollbar-width:thin}
[data-rx-account][data-rx-view]>:is(ul.menu-vertical,.tab-content.rbx-tab-content){display:none!important}
[data-rx-account]>ul.menu-vertical>.menu-option{width:100%;height:auto;background:none;border:0;box-shadow:none!important}
[data-rx-account]>ul.menu-vertical>[data-rx-group]::before{content:attr(data-rx-group);display:block;text-align:left;padding:18px 12px 6px;font-size:13px;line-height:18px;font-weight:600;color:var(--color-content-muted)}
[data-rx-account]>ul.menu-vertical>li:first-child::before{padding-top:4px}
[data-rx-account]>ul.menu-vertical a.menu-option-content{display:flex!important;align-items:center;gap:12px;min-height:44px;height:auto;box-sizing:border-box;padding:8px 12px!important;border:0!important;box-shadow:none!important;border-radius:8px;background:none!important;color:var(--color-content-emphasis);font-size:15px;line-height:20px;font-weight:500;text-align:left;text-decoration:none}
[data-rx-account]>ul.menu-vertical .menu-option-content>.font-caption-header{font:inherit;color:inherit;white-space:normal;overflow-wrap:anywhere}
[data-rx-account] .rx-section-icon{flex:none;color:var(--color-content-muted);fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
[data-rx-account]>ul.menu-vertical .menu-option-content::before,[data-rx-account]>ul.menu-vertical .menu-option-content::after,[data-rx-account]>ul.menu-vertical .rbx-tab-subtitle:empty{display:none}
[data-rx-account]>ul.menu-vertical a.menu-option-content:hover{background:var(--color-state-hover)!important}
[data-rx-account]>ul.menu-vertical a.menu-option-content:is(.active,[aria-current=page]){background:var(--color-state-press)!important;font-weight:600}
[data-rx-account]>ul.menu-vertical a:focus-visible{outline:2px solid currentColor;outline-offset:-3px}
@container rx-settings (max-width:900px){[data-rx-account]{grid-template-columns:188px minmax(0,1fr);column-gap:24px}}
@container rx-settings (max-width:740px){
  [data-rx-account]{grid-template-columns:minmax(0,1fr)}
  [data-rx-account]:not([data-rx-browse])>ul.menu-vertical{display:none!important}
  [data-rx-account]>ul.menu-vertical{position:static;max-height:65dvh;margin-bottom:20px!important}
}`;
