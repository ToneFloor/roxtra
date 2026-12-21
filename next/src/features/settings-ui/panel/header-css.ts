// The header's own look, for its shadow root. The kit costs more than this whole header, so the one thing that moves before it loads does it with the kit's own timing.
export default `
:host{--bg:var(--rx-surface-0,var(--color-surface-0,light-dark(#fff,#121215)));--card:var(--rx-surface-1,var(--color-surface-100,light-dark(#f7f7f8,#191a1f)));--text:var(--rx-text-strong,var(--color-content-emphasis,light-dark(#202227,#f7f7f8)));--dim:var(--rx-text-muted,var(--color-content-muted,light-dark(#5d6275,#bcbec8)));--line:var(--rx-line,var(--color-stroke-default,light-dark(#1b254b1f,#d0d9fb1f)));display:block;min-width:0;color:var(--text);font:400 15px/22px var(--rx-font,"Builder Sans",Arial,sans-serif)}
*{box-sizing:border-box}[hidden]{display:none!important}
#bar{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:16px;padding:16px 0;margin-bottom:24px;border-bottom:1px solid var(--line)}
h1{display:flex;align-items:center;gap:12px;margin:0;font-size:24px;line-height:32px;font-weight:700}
svg{flex:none;display:block;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.rb{width:1em;height:1em;fill:currentColor;stroke:none}
button{display:flex;align-items:center;justify-content:center;gap:10px;min-width:0;height:40px;padding:0 14px;border:0;border-radius:8px;background:none;color:var(--dim);font:inherit;font-weight:600;cursor:pointer}
button:hover,button[aria-pressed=true]{color:var(--text)}
:focus-visible{outline:2px solid var(--text);outline-offset:2px}
[role=group]{position:relative;display:grid;grid-template-columns:1fr 1fr;padding:4px;border-radius:12px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line)}
[role=group]>button{position:relative;min-width:120px;height:36px}
#pill{position:absolute;inset:4px 50% 4px 4px;border-radius:8px;background:var(--bg);box-shadow:0 0 0 1px var(--line);transition:translate var(--rx-dur-2,.18s) var(--rx-ease,cubic-bezier(.2,0,0,1))}
[role=group]:has(#roxtra[aria-pressed=true])>#pill{translate:100% 0}[role=group]:not(:has([aria-pressed=true]))>#pill{opacity:0}
label{display:flex;align-items:center;gap:8px;justify-self:end;width:min(100%,280px);height:40px;padding:0 12px;border-radius:8px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line);color:var(--dim);cursor:text}
label:focus-within{outline:2px solid var(--text);outline-offset:-1px}
input{flex:1;min-width:0;height:100%;padding:0;border:0;outline:0!important;background:none;color:var(--text);font:inherit;appearance:none}
input::placeholder{color:var(--dim);opacity:1}
#browse{display:none}
.msg{display:flex;align-items:center;gap:12px;color:var(--dim)}.msg button{color:var(--text);box-shadow:inset 0 0 0 1px var(--line)}
@container rx-settings (max-width:740px){
  #bar{grid-template-columns:minmax(0,1fr) auto;gap:12px 8px;padding:8px 0;border:0}
  h1{font-size:20px}h1 .rb{display:none}[role=group]>button{min-width:0;font-size:14px}
  label{grid-row:2;justify-self:stretch;width:auto}
  #browse{display:flex;grid-area:2/2;color:var(--text)}
}
@media (prefers-reduced-motion:reduce){#pill{transition:none}}`;
