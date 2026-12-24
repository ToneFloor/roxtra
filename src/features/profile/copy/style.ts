export const CSS = `
.cp{display:grid;grid-template-columns:240px minmax(0,1fr);gap:24px;align-items:start}
.cp-side{position:sticky;top:0;display:grid;gap:12px}.cp p{margin:0}
.cp-pic{width:100%;height:clamp(96px,100vh - 470px,240px);border-radius:var(--rx-r3);background:var(--rx-surface-3);object-fit:contain}
.cp-what{font-weight:600;color:var(--rx-text-strong);overflow-wrap:anywhere}
.cp-look{display:flex;align-items:center;gap:4px;color:var(--rx-text-muted)}
.cp-look i{width:14px;height:14px;border-radius:50%;box-shadow:inset 0 0 0 1px var(--rx-line-strong)}.cp-look i:first-of-type{margin-left:8px}
.cp-sum{display:grid;gap:4px;margin:0}.cp-sum>div{display:flex;justify-content:space-between;gap:12px}.cp-sum>[hidden]{display:none}
.cp-sum dt{color:var(--rx-text-muted)}.cp-sum dd{margin:0;font-weight:600;color:var(--rx-text-strong);font-variant-numeric:tabular-nums}
.cp-sum .cp-bad,.cp-said.cp-bad{color:var(--rx-neg)}
.cp-hint{font-size:12px;line-height:16px;color:var(--rx-text-muted)}.cp-hint:empty,.cp-said:empty{display:none}
.cp-save{display:grid;gap:8px}.cp-save[hidden]{display:none}
.cp-said{flex:1 1 240px;align-self:center;color:var(--rx-text-strong)}
.cp-list{min-width:0;min-height:320px}
.cp-list h3{margin:16px 0 4px;font-size:14px;line-height:20px;font-weight:600;color:var(--rx-text-strong)}.cp-list h3:first-child{margin-top:0}
.cp-list h3 small{margin-left:8px;font-size:12px;font-weight:400;color:var(--rx-text-muted)}
.cp-list ul{margin:0;padding:0;list-style:none}
.rx-co-row{display:flex;align-items:center;gap:12px;min-height:52px;border-radius:var(--rx-r2)}
.cp-tick{flex:none;display:grid;place-items:center;width:20px;height:32px}
.rx-co-row img{flex:none;width:44px;height:44px;border-radius:var(--rx-r1);background:var(--rx-surface-3);object-fit:contain}
.rx-co-row a{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rx-text-strong);text-decoration:none}
.rx-co-row a:hover{text-decoration:underline}.rx-co-row a:focus-visible{outline:2px solid var(--rx-focus);outline-offset:-2px;border-radius:var(--rx-r1)}
.rx-co-row a small{display:block;font-size:12px;line-height:16px;color:var(--rx-text-muted)}
.rx-co-st{flex:none;display:inline-flex;align-items:center;gap:4px;max-width:45%;text-align:end;color:var(--rx-text);font-variant-numeric:tabular-nums}
.rx-co-st:is([data-s=owned],[data-s=bought]){color:var(--rx-pos)}.rx-co-st:is([data-s=failed],[data-s=unknown]){color:var(--rx-neg)}
.rx-co-st:is([data-s=offsale],[data-s=unavailable],[data-s=inbundle],[data-s=notsent],[data-s=skipped]){color:var(--rx-text-muted)}
@media (max-width:640px){.cp{grid-template-columns:minmax(0,1fr)}.cp-side{position:static}.cp-pic{width:140px;height:140px}}`;
