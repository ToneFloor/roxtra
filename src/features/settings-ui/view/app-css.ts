// The settings page, on our own page and in the panel. In a kit mount, so only the kit's names and ours.
// Menu, cards and text have the sizes of Roblox's own settings page: a card is 16 round, 1 px line, 16 by 20 inside; text 14/20.
/** One look for keys, here and in the popup. */
export const KEYS = "kbd{padding:2px 7px;border-radius:var(--rx-r1);background:var(--rx-surface-3);color:var(--rx-text-strong);font:600 12px/18px var(--rx-font)}";
export default `
.rx{--card:16px;container:rx/inline-size;font-size:15px;line-height:22px}
#shell{display:grid;grid-template-columns:clamp(232px,22cqw,300px) minmax(0,1fr)}
.rail{position:sticky;top:0;height:100dvh;display:flex;flex-direction:column;min-width:0;padding:24px 16px 12px;background:var(--rx-surface-1);box-shadow:inset -1px 0 var(--rx-line)}
main{outline:none;min-width:0;font-size:14px;line-height:20px;width:min(100%,1180px);margin:0 auto;padding:32px 40px 72px}
main>header{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:8px 24px;padding-bottom:20px}
.mark{position:absolute;pointer-events:none}
mark{background:var(--rx-warn-soft);color:inherit;border-radius:3px;box-shadow:0 0 0 1px var(--rx-warn-soft)}

#nav{position:relative;display:flex;flex-direction:column;flex:1;min-height:0;overflow-y:auto;scrollbar-width:thin}
#nav>.mark{border-radius:var(--rx-r2);background:var(--rx-press)}
#nav h2{margin:18px 12px 6px;color:var(--rx-text-muted);font-size:13px;line-height:18px;font-weight:600}#nav .mark+h2{margin-top:4px}
#nav .k-btn{flex:none;justify-content:flex-start;gap:12px;height:auto;min-height:44px;padding:8px 12px;color:var(--rx-text);font-weight:500;line-height:20px;text-align:start;white-space:normal;outline-offset:-2px}
#nav .k-btn[aria-current]{color:var(--rx-text-strong);font-weight:600}
#nav .k-ic{color:var(--rx-text-muted)}
#nav small{display:block;color:var(--rx-text-muted);font-size:13px;line-height:18px;font-weight:400}
#nav .ct{margin-left:auto;color:var(--rx-text-muted)}
#nav-manage-settings{margin-top:auto}
#nav p{margin:0 12px 12px}
#about a{color:inherit}
#tabs{position:relative;display:flex;gap:4px;margin-bottom:16px;overflow-x:auto;scrollbar-width:none;box-shadow:inset 0 -1px var(--rx-line)}
#tabs .k-btn{flex:none;height:44px;padding:0 12px;border-radius:var(--rx-r2) var(--rx-r2) 0 0;color:var(--rx-text-muted);outline-offset:-2px}
#tabs .k-btn[aria-current]{color:var(--rx-text-strong)}
#tabs>.mark::after{content:"";position:absolute;inset:auto 12px 0;height:3px;border-radius:3px 3px 0 0;background:var(--rx-emph)}

.with-examples .panes{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(280px,1fr);gap:40px}
.example-dock{display:none}.with-examples .example-dock{display:block;position:sticky;top:24px;align-self:start;min-height:320px}
.example-dock>div,.part>.in{padding:16px 20px;border:1px solid var(--rx-line);border-radius:var(--card)}
.example-dock .sample:not(.appearance){padding:0;border-radius:0;background:none;box-shadow:none}
.with-examples .peek-b,.with-examples .peek-in{display:none!important}
.list{position:relative}
.grp{display:flex;align-items:center;gap:8px;height:22px;margin:31px 0 11px}.grp.first{margin-top:0}.grp h2,.part h2,#site-results h2{font-size:16px;line-height:22px}.grp .gres{margin-left:auto}
#root:not(.changes) .gres{display:none}
.row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:0 24px;padding:16px 20px;padding-left:calc(20px + var(--d,0)*20px);border:1px solid var(--rx-line);border-bottom:0;scroll-margin-block:72px}
.row.first{border-radius:var(--card) var(--card) 0 0}.row.last{border-bottom:1px solid var(--rx-line);border-radius:0 0 var(--card) var(--card)}.row.first.last{border-radius:var(--card)}
.row>.ctl{display:flex;justify-content:flex-end;max-width:260px}
.row:is(.t-textarea)>.ctl{grid-column:1/-1;display:block;max-width:none;margin-top:12px}.row.t-textarea{grid-template-columns:minmax(0,1fr)}
.top{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}
.lbl{color:var(--rx-text-strong);font-weight:700}
.short{max-width:62ch}
.row.off .lbl,.row.off .short,.row.ctx .lbl{opacity:.65}
.acts{display:flex;flex-wrap:wrap;align-items:center;gap:2px 4px;margin:4px 0 -6px -8px}
.acts .k-btn{height:28px;padding:0 8px;color:var(--rx-text-muted);font-weight:500}.acts .k-btn:hover{color:var(--rx-text-strong)}
.acts .requires.k-btn:disabled{opacity:1}
.acts .k-ic{transition:rotate var(--rx-dur-2) var(--rx-ease)}.acts [aria-expanded=true] .k-ic{rotate:180deg}
.more .body{padding:10px 0 4px;max-width:66ch;white-space:pre-line}.more .small{padding-bottom:4px;font-size:13px}
.peek-in{grid-column:1/-1;padding-top:12px}
.range{display:grid;grid-template-columns:minmax(120px,170px) 5ch;align-items:center;gap:12px}.range .val{text-align:end;white-space:nowrap;color:var(--rx-text-muted)}
.text .warn{margin-bottom:10px;color:var(--rx-warn);font-size:14px;line-height:20px}.text .k-btn{margin-top:6px}

.part+.part{margin-top:31px}.part h2{margin-bottom:11px}.part p{max-width:66ch}#about p+p{margin-top:8px}
.tools{display:flex;flex-wrap:wrap;gap:8px}p+.tools{margin-top:12px}
.action{display:flex;align-items:center;justify-content:space-between;gap:24px;padding:10px 0}.action>.k-btn{flex:none}
.changes li{display:flex;gap:10px;padding:3px 0}.changes li b{flex:none;width:3ch}
#site-results h2{margin:16px 0 4px}
#site-results .k-btn{justify-content:space-between;height:52px;padding:0 4px;border-radius:0;font-weight:500;box-shadow:inset 0 -1px var(--rx-line)}

@container rx (max-width:850px){
  #shell{display:block}
  .rail{position:static;height:auto;padding:12px 16px;box-shadow:inset 0 -1px var(--rx-line)}
  #nav{flex:none}#nav:not(.open){display:none}#nav.open{margin-top:12px}
  main{padding:24px 16px 56px}
}
@container rx (max-width:520px){
  .row:not(.t-toggle){grid-template-columns:minmax(0,1fr)}.row:not(.t-toggle)>.ctl{justify-content:flex-start;max-width:none;margin-top:10px}
  .action{flex-wrap:wrap}
}
@media (max-height:840px){#nav .k-btn{min-height:40px}#nav small{display:none}}
/* theme packs load when the tab opens. The rows below wait for them, so nothing jumps */
.themes{margin:12px 0 24px}.themes[aria-busy],.themes[aria-busy]:not([hidden])~.panes{opacity:0}`;
