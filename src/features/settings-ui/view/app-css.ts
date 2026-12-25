// The settings page, on our own page and in the panel. In a kit mount, so only the kit's names and ours.
// Three columns: the sections, the open section's groups (filled cards, one line per setting), and the stage, which gets the most room. Text 14/20, corners like Roblox's own cards.
/** One look for keys, here and in the popup. */
export const KEYS = "kbd{padding:2px 7px;border-radius:var(--rx-r1);background:var(--rx-surface-3);color:var(--rx-text-strong);font:600 12px/18px var(--rx-font)}";
export default `
.rx{--card:16px;container:rx/inline-size;font-size:14px;line-height:20px}
#shell{display:grid;grid-template-columns:clamp(220px,14cqw,280px) minmax(0,1fr)}
.rail{position:sticky;top:0;height:100dvh;display:flex;flex-direction:column;min-width:0;padding:24px 16px 12px;background:var(--rx-surface-1)}
main{outline:none;min-width:0;width:min(100%,2100px);margin:0 auto;padding:32px 40px 72px}
main>header{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px 16px;padding-bottom:20px}
mark{background:var(--rx-warn-soft);color:inherit;border-radius:3px;box-shadow:0 0 0 1px var(--rx-warn-soft)}

#nav{display:flex;flex-direction:column;flex:1;min-height:0;overflow-y:auto;scrollbar-width:thin}
#nav>.k-btn{flex:none;justify-content:flex-start;gap:12px;height:40px;padding:0 12px;color:var(--rx-text);font-weight:500;text-align:start;outline-offset:-2px}
#nav>.k-btn[aria-current]{background:var(--rx-press);color:var(--rx-text-strong);font-weight:600}
#nav .k-ic{color:var(--rx-text-muted)}#nav [aria-current] .k-ic{color:inherit}
#nav .ct{margin-left:auto;color:var(--rx-text-muted)}
#nav-changed{margin-bottom:12px}#nav-manage{margin-top:12px}
.subs{flex:none}.subs>div{display:grid;padding:4px 0 10px 32px}
.subs .k-btn{justify-content:flex-start;color:var(--rx-text-muted);font-weight:500;outline-offset:-2px}.subs .k-btn:is(:hover,[aria-current]){color:var(--rx-text-strong)}.subs .k-btn[aria-current]{font-weight:600}
#about a{color:inherit}

/* where the page starts */
#start{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr));gap:20px}
.hl{display:flex;flex-direction:column;overflow:hidden;border-radius:var(--card);background:var(--rx-surface-1)}
.hl .film{border-radius:0}.hl-top{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 20px 0}.hl p{padding:4px 20px 20px;color:var(--rx-text-muted)}
.hl h2{font-size:16px;line-height:22px}.hl h2 button,.from{padding:0;border:0;background:none;color:inherit;font:inherit;text-align:start;cursor:pointer}.hl h2 button:hover{text-decoration:underline}

/* the groups */
.staged .panes{display:grid;grid-template-columns:minmax(400px,1fr) minmax(0,1.3fr);gap:20px}
.list{position:relative;display:grid;gap:16px}
.grp{padding:20px 8px 8px;border-radius:var(--card);background:var(--rx-surface-1);scroll-margin-block:calc(var(--rx-top,0px) + 24px) 24px}
.gh{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;padding:0 12px 12px}.gh h2,.part h2,#site-results h2{font-size:16px;line-height:22px}.gh p{grid-column:1/-1}
.from{color:var(--rx-text-muted);font-weight:500}.from::after{content:"›";padding:0 8px}.from:hover{color:var(--rx-text-strong)}
#root:not(.search,.changed) .from,#root:not(.changed) .gh .k-btn{display:none}
.row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:0 16px;min-height:44px;padding:4px 12px;border-radius:var(--rx-r2);scroll-margin-block:96px}
.staged .row.on{background:var(--rx-hover)}
.kids{padding-bottom:8px}.kids>.row{padding-left:calc(28px + var(--d,0)*16px)}.kids .lbl{font-weight:400;color:var(--rx-text)}
.name{display:flex;flex-wrap:wrap;align-items:center;min-width:0}
.lbl{color:var(--rx-text-strong);font-weight:500;margin-right:16px}
.line{flex-basis:100%;color:var(--rx-text-muted);padding-bottom:4px}
.row.off .lbl,.row.ctx .lbl{opacity:.6}
.name .k-btn{height:28px;margin:0 12px 0 -8px;padding:0 8px;color:var(--rx-text-muted);font-weight:500}.name .k-btn:hover{color:var(--rx-text-strong)}.name .k-sq{width:28px;padding:0}
.fold .k-ic,.rest-b .k-ic{transition:rotate var(--rx-dur-2) var(--rx-ease)}[aria-expanded=true]>.k-ic{rotate:180deg}.info[aria-expanded=true]>.k-ic{rotate:none}
.staged .info,.staged .about{display:none}
.rest-b{margin:0 0 4px 4px;color:var(--rx-text-muted)}
.ctl{display:flex;align-items:center;justify-content:flex-end;gap:8px;max-width:300px}.ctl>.k-btn{flex:none}
.t-textarea{grid-template-columns:minmax(0,1fr);padding-block:10px}.t-textarea>.ctl{display:block;max-width:none;margin-top:4px}
.range{display:grid;grid-template-columns:minmax(120px,160px) 6ch;align-items:center;gap:12px}.range .val{text-align:end;white-space:nowrap;color:var(--rx-text-muted)}
.text .warn{margin-bottom:10px;color:var(--rx-warn)}.text .k-btn{margin-top:6px}
.about{grid-column:1/-1;max-width:640px;padding:8px 0 16px}.about .film{margin-bottom:12px}

/* the stage */
.stage{display:none}.staged .stage{display:block;position:sticky;top:24px;align-self:start;padding:12px;border-radius:var(--card);background:var(--rx-surface-1)}
.film{display:block;width:100%;padding:0;border:0;border-radius:var(--rx-r3);overflow:hidden;background:var(--rx-surface-2);cursor:pointer}
.film video{display:block;width:100%;aspect-ratio:1120/700;object-fit:cover}
.stage .film{width:min(100%,calc((100dvh - 350px)*1.6))}
.words{display:grid;gap:8px;max-width:76ch}.stage .words{padding:16px 12px 12px}
.lead{color:var(--rx-text);font-size:16px;line-height:24px}.words .k-ds>button{width:auto;min-height:28px;gap:6px;color:var(--rx-text-muted);font-weight:500}.words .k-ds>button:hover{color:var(--rx-text-strong)}.words .k-ds>div>div{padding:4px 0 0}.words .muted{white-space:pre-line}.notes{display:flex;flex-wrap:wrap;gap:8px}
.packs{padding:0 12px 12px}.packs[aria-busy]{min-height:240px}

/* presets & backup, Roblox's own results */
#manage{columns:3 480px;column-gap:16px}
.part{break-inside:avoid;margin-bottom:16px;padding:20px;border-radius:var(--card);background:var(--rx-surface-1)}.part h2{margin-bottom:8px}.part p{max-width:66ch}#about p+p{margin-top:8px}
.tools{display:flex;flex-wrap:wrap;gap:8px}p+.tools{margin-top:12px}
.action{display:flex;align-items:center;justify-content:space-between;gap:24px;padding:10px 0}.action>.k-btn{flex:none}
.changes li{display:flex;gap:10px;padding:3px 0}.changes li b{flex:none;width:3ch}
#site-results h2{margin:16px 0 4px}
#site-results .k-btn{justify-content:space-between;height:44px;padding:0 12px;font-weight:500}

@container rx (max-width:850px){
  #shell{display:block}
  .rail{position:static;height:auto;padding:12px 16px}
  #nav{flex:none}#nav:not(.open){display:none}#nav.open{margin-top:12px}
  main{padding:24px 16px 56px}
}
@container rx (max-width:520px){
  .row:not(.t-toggle){grid-template-columns:minmax(0,1fr)}.row:not(.t-toggle)>.ctl{justify-content:flex-start;max-width:none;margin:4px 0 8px}
  .action{flex-wrap:wrap}
}
@media (max-height:840px){#nav>.k-btn{height:36px}.subs .k-btn{height:28px}}`;
