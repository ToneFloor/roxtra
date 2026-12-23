// How the examples look: the kit's tokens, small versions of Roblox's own cards.
export default `
.example-title{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:12px;color:var(--rx-text-muted);font-size:13px}
.example-title b{font-size:15px}
.mask-note{margin-top:10px;color:var(--rx-text-muted);font-size:12px;line-height:16px}
.sample{display:grid;gap:10px;padding:14px;border-radius:var(--rx-r3);background:var(--rx-surface-2);color:var(--rx-text);box-shadow:inset 0 0 0 1px var(--rx-line);font-size:13px;line-height:19px;overflow-wrap:anywhere}
.is-off .sample{opacity:.8}
.waits :is(b,.s-note,.s-line,strong){color:transparent!important}.waits :is(.s-note,.s-line>b){border-radius:4px;background:var(--rx-surface-3)}.waits img{visibility:hidden}
.s-line{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.s-line b{display:inline-flex;align-items:center;gap:4px}
.s-note{display:block;color:var(--rx-text-muted);font-size:12px}.s-line>.s-note:last-child{margin-left:auto}
.s-line>:is(img,.s-pic){flex:none;width:40px;height:40px;border-radius:var(--rx-r2);background:var(--rx-surface-3);object-fit:cover}
.sample img.round{border-radius:50%}
.s-pic{display:block;background:var(--rx-surface-3)}
.s-ic{flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.s-sw{width:26px;height:16px;border-radius:8px;background:radial-gradient(circle at 18px 50%,var(--rx-on-primary) 5.5px,transparent 6px) var(--rx-primary)}
.s-act{padding:2px 6px;border-radius:var(--rx-r1);box-shadow:inset 0 0 0 1px var(--rx-line-strong);font-size:11px;font-weight:600}
.s-foot{padding-top:10px;border-top:1px solid var(--rx-line);font-size:12px;font-weight:600}
.outfit>.s-line:first-child>:is(img,.s-pic){width:64px;height:64px;object-fit:contain}
.body-colors{display:flex;align-items:center;gap:4px;margin-top:4px;font-size:11px}.body-colors i{width:12px;height:12px;border-radius:50%;background:#a3a2a5}
@keyframes s-late{from{opacity:0}}.outfit.late{animation:s-late var(--rx-dur-2) var(--rx-ease) var(--late,0ms) backwards}
.worn{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;text-align:center}.worn :is(img,.s-pic){display:block;width:100%;aspect-ratio:1;border-radius:var(--rx-r2);background:var(--rx-surface-3);object-fit:contain}.worn .s-note{padding-top:4px}
.s-tabs{display:flex;flex-wrap:wrap;gap:8px 14px;border-bottom:1px solid var(--rx-line)}.s-tabs span{padding-bottom:6px}.s-tabs span:first-child{color:var(--rx-text-strong);box-shadow:inset 0 -2px var(--rx-emph)}
.s-play{display:flex;gap:2px}.s-play>*{display:flex;align-items:center;justify-content:center;gap:6px;height:40px;padding:0 10px;background:var(--rx-primary);color:var(--rx-on-primary)!important}.s-play>b{flex:1;border-radius:var(--rx-r2) 0 0 var(--rx-r2)}.s-play>:last-child{border-radius:0 var(--rx-r2) var(--rx-r2) 0}.s-play>b:last-child{border-radius:var(--rx-r2)}
.s-menu{display:grid;gap:8px;padding:10px 12px;border-radius:var(--rx-r2);background:var(--rx-surface-3)}
.s-server{display:grid;gap:6px;padding-top:10px;border-top:1px solid var(--rx-line)}.s-server img{width:28px!important;height:28px!important}
.s-line:has(>div:nth-child(3)){justify-content:space-between}
.s-chip{justify-self:start;padding:3px 8px;border-radius:var(--rx-pill);background:var(--rx-surface-3);font-size:12px}
.dim{opacity:.55}
.s-tile{position:relative;display:flex;flex-direction:column;justify-content:space-between;min-height:165px;padding:8px;border-radius:var(--rx-r2);overflow:hidden;background:var(--rx-surface-3)}
.s-tile>:is(img,.s-pic){position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.s-tile .s-line{z-index:1;gap:4px}.s-tile .s-line>*{display:flex;padding:6px;border-radius:var(--rx-r2);background:var(--rx-surface-1);color:var(--rx-text-strong)}.s-tile .s-line>img{width:30px;height:30px;padding:2px}.s-tile .on{outline:2px solid var(--rx-focus)}
.s-tile.solo .s-line:first-of-type{position:absolute;inset:0;justify-content:center}.s-tile.solo .s-line>span{padding:14px;border-radius:50%}
.s-side{display:grid;gap:12px}.s-page{flex:1;display:grid;justify-items:center;padding:8px;border-radius:var(--rx-r2);background:var(--rx-surface-3)}.s-page :is(img,.s-pic){width:66px;height:66px;object-fit:contain}
.s-graph{width:100%;fill:none;stroke:var(--rx-emph);stroke-width:2}
.s-friends{display:flex;gap:10px;justify-content:space-evenly;text-align:center}.s-friends img{display:block;width:56px;margin:0 auto 4px;background:var(--rx-surface-3)}
.appearance{--c:8px;display:flex;align-items:center;gap:10px;background:#191a1f;color:#d5d7dd;--rx-text-strong:#f7f7f8;--rx-text-muted:#bcbec8}.appearance.black{background:#000}
.appearance>:is(img,.s-pic){width:48px;height:48px;border-radius:var(--c);background:#2a2b31;object-fit:cover}
.s-accent{display:grid;justify-items:center;gap:4px;margin-left:auto;font-size:12px}.s-accent::before{content:"";width:34px;height:34px;border-radius:var(--c);background:var(--example-color,#f7f7f8)}
.appearance[data-corners=square]{--c:0px;border-radius:0}.appearance[data-corners=sharp]{--c:2px;border-radius:2px}.appearance[data-corners=round]{--c:18px;border-radius:20px}
.appearance[data-font=verdana]{font-family:Verdana,sans-serif}.appearance[data-font=system]{font-family:system-ui,sans-serif}.appearance[data-font=mono]{font-family:ui-monospace,Consolas,monospace}`;
