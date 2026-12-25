// The editor's own rules. Tokens only. What stands between the quotes is sent to the browser, so the reasons are up here, in the order of the rules.
// .status: a margin and no right, so that its plate is only as wide as the words.
// .tray: two whole rows, never a part of a third. .head: 180px of search and "Filter (2)"; with less room both go to a second line.
// .tabs: the categories, over the whole width. .bare: they don't fit with their pictures.
// .page>.cats: the kinds, quieter than the tabs. In a short window they take one line, so that there is room for the items.
// .keep: the row with a tool's main button stays in sight at the panel's lower edge. The 56px that .scroll leaves free for Roblox's chat bar are its own padding.
// .slots: one row, or no emote would show under them in a low window. A cross would cover half of a slot there: the button in .under empties the one that is picked.
// .bar, less than all six on one line: the word at the price goes, then the gaps.
// .side, a low window: one row of worn things, so that the 3D view keeps room for all its tools.
// .rx, where 300 and 360px don't fit side by side: one above the other. The lists keep 320px, and what is too high for the window scrolls in here and not on the page,
// so that messages, menus and windows stay in sight.
export const CSS = `
:host{display:block;height:100%}
.rx{height:100%;color:var(--rx-text);font:14px/20px var(--rx-font)}
.app{box-sizing:border-box;height:100%;display:grid;grid-template:minmax(0,1fr)/minmax(300px,5fr) minmax(360px,7fr);gap:var(--rx-s3);padding:var(--rx-s1)}
.left{min-height:0;display:grid;grid-template:minmax(0,1fr) auto auto/minmax(0,1fr);gap:var(--rx-s3)}
.stage{position:relative;min-height:220px;overflow:hidden;border-radius:var(--rx-r3);background:var(--rx-surface-1)}
.canvas,.canvas>*,.handles{position:absolute;inset:0;width:100%;height:100%}
.canvas{opacity:0;transition:opacity var(--rx-dur-3) var(--rx-ease);cursor:grab;outline-offset:-3px;touch-action:pan-y}.canvas.on{opacity:1}.canvas:active{cursor:grabbing}.canvas canvas{display:block}
.still{position:absolute;inset:0;margin:auto;height:78%;max-width:100%;object-fit:contain;opacity:0;transition:opacity var(--rx-dur-3) var(--rx-ease)}.still.on{opacity:1}
.handles{pointer-events:none;overflow:visible}.handles .hit{pointer-events:stroke;cursor:grab;stroke:transparent;stroke-width:18;fill:none}.handles .hit:active{cursor:grabbing}
.over{position:absolute;inset:var(--rx-s3) var(--rx-s3) auto;display:flex;justify-content:space-between;align-items:start;pointer-events:none}.over>*{pointer-events:auto}
.tools{display:grid;gap:var(--rx-s1)}.tools.row{display:flex}
.stage :is(.tools,.centre),.status:not(:empty){border-radius:var(--rx-r2);background:var(--rx-surface-2);box-shadow:var(--rx-shadow-1)}
.centre{position:absolute;right:var(--rx-s3);bottom:var(--rx-s3)}
.status{position:absolute;left:64px;bottom:var(--rx-s3);margin-right:64px;padding:var(--rx-s2) var(--rx-s3);color:var(--rx-text-muted);pointer-events:none}
.wear{display:flex;flex-wrap:wrap;border-radius:var(--rx-r3);background:var(--rx-surface-1)}.side{display:grid;align-content:start;gap:var(--rx-s2);padding:var(--rx-s2) 0 var(--rx-s2) var(--rx-s2)}
.tray{position:relative;flex:1;min-width:0;max-height:calc(112px + 3*var(--rx-s2));overflow:auto;display:flex;flex-wrap:wrap;align-content:start;gap:var(--rx-s2);padding:var(--rx-s2);scroll-behavior:smooth;scroll-snap-type:y mandatory;scroll-padding:var(--rx-s2)}.tray>*{scroll-snap-align:start}
.mini{position:relative;flex:none;width:56px;height:56px;padding:0;border:0;border-radius:var(--rx-r2);background:var(--rx-surface-3);color:var(--rx-text-strong);overflow:hidden;cursor:pointer;display:grid;place-items:center}
.mini:is(:hover,:focus-visible){box-shadow:inset 0 0 0 2px var(--rx-emph)}.mini .pic{width:100%;height:100%;background:none;border-radius:0}.mini.bad{box-shadow:inset 0 0 0 2px var(--rx-neg)}.mini[aria-pressed=true]{box-shadow:0 0 0 2px var(--rx-emph)}
.mini svg{width:22px;height:22px}.rest{font:12px/16px var(--rx-font)}.counts{flex:1 0 100%;display:flex;gap:var(--rx-s3);padding:0 var(--rx-s2) var(--rx-s2)}.counts .over-it{color:var(--rx-neg)}
.right{position:relative;min-width:0;min-height:0;display:flex;flex-direction:column;border-radius:var(--rx-r3);background:var(--rx-surface-1);overflow:hidden}
.right>.k-pane,.page{flex:1;min-height:0;display:flex;flex-direction:column}
.head{display:flex;align-items:center;gap:var(--rx-s2);padding:var(--rx-s3) var(--rx-s3) 0}.head h2{flex:1}
.head:has(>.grow){flex-wrap:wrap}.grow{flex:1 1 305px;min-width:0;display:flex;gap:var(--rx-s2)}.grow>.k-in{flex:1}
.cats{display:flex;flex-wrap:wrap;gap:var(--rx-s1);padding:var(--rx-s2) var(--rx-s3) 0}
.tabs{padding-top:var(--rx-s1)}.tabs .k-tb{gap:0;margin:0;padding:0 2px}.tabs [role=tab]{gap:6px;padding:0 10px}.tabs [role=tab]>i{inset-inline:10px}.tabs .k-tp{display:none}.tabs.bare .k-ic{display:none}.tabs.bare .k-tb{padding:0 6px}.tabs.bare [role=tab]{padding:0 6px}.tabs.bare [role=tab]>i{inset-inline:6px}.tabs>.k-sk{margin:6px var(--rx-s3)}
.page>.cats .k-ch{background:none;box-shadow:none}.page>.cats .k-btn.k-btn.k-btn{color:var(--rx-text-muted)}.page>.cats .k-btn.k-btn.k-btn:is(:hover,[aria-pressed=true]){color:var(--rx-text-strong)}.page>.cats .k-btn.k-btn.k-btn[aria-pressed=true]{background:var(--rx-surface-3);box-shadow:none}
@media(max-height:600px){.page>.cats{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:thin;padding-bottom:var(--rx-s1)}.page>.cats>*{flex:none}}
.scroll{flex:1;min-height:0;overflow:auto;padding:var(--rx-s3) var(--rx-s3) 56px}
.items{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:var(--rx-s3)}.items.wide{grid-template-columns:repeat(auto-fill,minmax(140px,1fr))}
.it{position:relative;min-width:0}.it>button.main{display:block;width:100%;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:start;cursor:pointer;border-radius:var(--rx-r2)}
.it .pic{transition:transform var(--rx-dur-2) var(--rx-ease),box-shadow var(--rx-dur-1) var(--rx-ease),opacity var(--rx-dur-1) var(--rx-ease)}.it:hover .pic{transform:translateY(-2px)}.it[aria-busy] .pic{opacity:.5}
.it.on .pic::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 3px var(--rx-emph)}
.it .tick{position:absolute;right:var(--rx-s1);top:0;aspect-ratio:1;width:100%;pointer-events:none;color:var(--rx-accent-on,var(--rx-surface-0));opacity:0}.it.on .tick{opacity:1}.it .tick svg{position:absolute;right:0;bottom:var(--rx-s1);width:20px;height:20px;padding:3px;border-radius:50%;background:var(--rx-emph)}
.it .more{position:absolute;top:var(--rx-s1);right:var(--rx-s1);opacity:0;border-radius:var(--rx-r2);background:var(--rx-surface-2)}.it:is(:hover,:focus-within) .more{opacity:1}@media(hover:none){.it .more{opacity:1}}
.it .name{display:block;margin-top:var(--rx-s1);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rx-text-strong)}.it .sub{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.k-vl .it :is(.pic,.tick){aspect-ratio:auto;height:122px}
.small{font-size:12px;line-height:16px}.muted{color:var(--rx-text-muted)}.muted a{color:inherit}
.bar{container-type:inline-size;display:flex;flex-wrap:wrap;align-items:center;gap:var(--rx-s2);padding:var(--rx-s2) var(--rx-s3);border-radius:var(--rx-r3);background:var(--rx-surface-2)}.bar .say{flex:1 0 100%;min-width:0}.bar .gap{flex:1}
@container(max-width:430px){.cost{padding:0 10px}.cost>.k-tx{display:none}}@container(max-width:310px){.savebox~*{margin-left:calc(-1*var(--rx-s2))}}
.bar .say.warn{color:var(--rx-warn)}.savebox{padding:2px}
.form{display:grid;gap:var(--rx-s4);max-width:560px;align-content:start}.form section{display:grid;gap:var(--rx-s3)}
.swatches{display:grid;grid-template-columns:repeat(auto-fill,minmax(32px,1fr));gap:6px}.swatches button{aspect-ratio:1;padding:0;border:0;border-radius:50%;cursor:pointer;box-shadow:inset 0 0 0 1px var(--rx-line-strong)}.swatches button:is(:hover,:focus-visible){transform:scale(1.1)}.swatches button[aria-pressed=true]{outline:2px solid var(--rx-emph);outline-offset:2px}
.axis{display:grid;grid-template-columns:minmax(0,1fr) 92px;gap:var(--rx-s3);align-items:end}
.order{display:grid;gap:var(--rx-s2)}.order>*{display:flex;align-items:center;gap:var(--rx-s3);padding:var(--rx-s2);border-radius:var(--rx-r2);background:var(--rx-surface-2)}.order .mini{width:44px;height:44px;cursor:default}.order .what{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}
.grip{border:0;background:none;color:inherit;cursor:grab;padding:var(--rx-s1);touch-action:none}
.slots{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:var(--rx-s1)}.slots>:only-child{grid-column:1/-1}.slots .slot{position:relative;display:block;width:100%;padding:var(--rx-s1);border:0;border-radius:var(--rx-r2);background:var(--rx-surface-2);color:inherit;font:inherit;cursor:pointer;text-align:center}.slots .slot[aria-pressed=true]{box-shadow:inset 0 0 0 2px var(--rx-emph)}.slots .pic{margin-bottom:var(--rx-s1)}.under{display:flex;align-items:center;gap:var(--rx-s2)}.under>p{flex:1}
.fields{display:flex;flex-wrap:wrap;gap:var(--rx-s3);align-items:end}.fields>*{flex:1 1 180px}.actions{display:flex;flex-wrap:wrap;gap:var(--rx-s2)}
.keep{position:sticky;bottom:-56px;z-index:1;margin-bottom:-56px;padding:var(--rx-s2) 0 56px;background:var(--rx-surface-1)}.keep>p{flex:1 0 100%}.scroll:has(.keep){scroll-padding-bottom:120px}
.view{display:block;width:100%;max-width:420px;border-radius:var(--rx-r3);background:var(--rx-surface-2)}
.lines{margin:0;padding-inline-start:18px}
:is(.main,.mini,.slot,.swatches button,.canvas):focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px}
@media(max-height:499px){.side{display:flex}.tray{max-height:calc(56px + 2*var(--rx-s2))}}
@media(max-width:679px){.rx{overflow:hidden auto;scroll-behavior:smooth}.app{height:auto;min-height:100%;grid-template:minmax(min-content,58fr) minmax(320px,42fr)/minmax(0,1fr)}.right{contain:size}.tray{flex-wrap:nowrap;max-height:none;scroll-snap-type:none}.counts{display:none}}
@media(prefers-reduced-motion:reduce){.rx,.tray{scroll-behavior:auto}.it:hover .pic,.swatches button:hover{transform:none}}`;
