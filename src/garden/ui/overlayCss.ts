/** Styles of the Garden view controls. All rules start with `.gv`. */
export function overlayCss(font: string, fontExt: string): string {
  return `
@font-face {
  font-family: "Garden Figtree";
  src: url("${font}") format("woff2");
  font-weight: 300 900;
  font-display: swap;
}
@font-face {
  font-family: "Garden Figtree";
  src: url("${fontExt}") format("woff2");
  font-weight: 300 900;
  font-display: swap;
  unicode-range: U+0100-024F, U+0259, U+1E00-1EFF, U+2020, U+20A0-20AB, U+2C60-2C7F, U+A720-A7FF;
}
.gv {
  --field: light-dark(#fbfaf5, #1b221c);
  --ink: light-dark(#1f2a20, #eef1e8);
  --soft: light-dark(#566253, #aab5a5);
  --line: light-dark(#d9dccf, #3a453a);
  --green: light-dark(#2f6b3a, #8cc97d);
  --on-green: light-dark(#fff, #10200f);
  --left: max(12px, env(safe-area-inset-left));
  --right: max(12px, env(safe-area-inset-right));
  --below: max(10px, env(safe-area-inset-bottom));
  color-scheme: light dark;
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  color: var(--ink);
  font: 500 16px/1.4 "Garden Figtree", system-ui, sans-serif;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}
.gv * { box-sizing: border-box; min-width: 0; }
.gv [hidden] { display: none !important; }
.gv button, .gv input { font: inherit; color: inherit; }
.gv button { cursor: pointer; }
.gv :focus-visible { outline: 3px solid var(--green); outline-offset: 2px; }
.gv-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.gv-card { background: var(--field); border: 0; border-radius: 14px; box-shadow: 0 2px 14px #0003; pointer-events: auto; }

.gv-top { position: absolute; left: var(--left); top: 12px; right: 180px; display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-start; }
.gv-stages { display: flex; flex-wrap: wrap; margin: 0; padding: 4px; max-width: 100%; }
.gv-stages label { position: relative; display: grid; place-items: center; min-height: 44px; padding: 0 16px; border-radius: 10px; cursor: pointer; white-space: nowrap; }
.gv-stages input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
.gv-stages label:has(:checked) { background: var(--green); color: var(--on-green); font-weight: 600; }
.gv-stages label:has(:focus-visible) { outline: 3px solid var(--ink); }
.gv-button { min-height: 52px; padding: 0 16px; }
.gv .gv-names[aria-pressed="true"] { background: var(--green); color: var(--on-green); }

.gv-map { position: absolute; right: var(--right); top: 12px; width: 148px; padding: 8px; cursor: crosshair; }
.gv-map > span { position: relative; display: block; }
.gv-map img { display: block; width: 100%; height: auto; }
.gv-me { position: absolute; width: 0; height: 0; border: 7px solid transparent; border-bottom: 15px solid #d8391f; border-top: 0; filter: drop-shadow(0 0 1.5px #fff) drop-shadow(0 0 1px #fff); }

.gv-info { position: absolute; left: var(--left); top: 76px; width: min(330px, calc(100% - 190px)); max-height: 40%; overflow-y: auto; padding: 14px 48px 14px 16px; }
.gv-info b { display: block; font-size: 18px; font-weight: 700; }
.gv-info p { margin: 4px 0 0; font-weight: 400; color: var(--soft); white-space: pre-line; }
.gv .gv-close { position: absolute; right: 2px; top: 2px; width: 44px; height: 44px; border: 0; background: none; font-size: 24px; }

.gv-bottom { position: absolute; left: var(--left); right: var(--right); bottom: var(--below); display: flex; flex-direction: column; align-items: center; gap: 8px; }
.gv-panel { align-self: stretch; display: grid; grid-template-columns: minmax(0, 1fr) minmax(280px, 420px); gap: 4px 24px; align-items: center; padding: 8px 14px 10px; }
.gv-views { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; margin-left: -6px; }
.gv-view { flex: none; min-height: 44px; padding: 0 13px; border: 0; border-radius: 10px; background: none; font-weight: 600; }
.gv .gv-view:hover, .gv .gv-view:active { background: var(--line); }
.gv-sliders { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; grid-column: -2; }
.gv-views[hidden] + .gv-sliders { grid-column: 1 / -1; }
.gv-sliders label { display: grid; font-size: 14px; color: var(--soft); }
.gv-sliders label span { display: flex; justify-content: space-between; }
.gv-sliders output { color: var(--ink); font-weight: 700; }
.gv-sliders input { width: 100%; height: 30px; margin: 0; accent-color: var(--green); }

.gv-tip { color: #fff; font-weight: 600; text-shadow: 0 1px 4px #000a; text-align: center; max-width: 90%; }
.gv-start { padding: 10px 16px; font-weight: 600; text-align: center; pointer-events: none; }
.gv-stick { display: none; position: relative; align-self: flex-start; flex: none; width: 108px; height: 108px; border-radius: 50%; background: #ffffff40; border: 2px solid #ffffff90; place-items: center; pointer-events: auto; touch-action: none; }
.gv-stick i { width: 48px; height: 48px; border-radius: 50%; background: #fffffff0; box-shadow: 0 2px 8px #0004; }
.gv-stick span { position: absolute; bottom: 6px; color: #fff; font-size: 13px; font-weight: 700; text-shadow: 0 1px 3px #000c; }
.gv--touch .gv-stick { display: grid; }
.gv-stick--held { position: fixed; margin: 0; }
.gv-stick--held span { display: none; }

.gv-crosshair { display: none; position: absolute; left: 50%; top: 50%; width: 8px; height: 8px; margin: -4px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1.5px #0008; }
.gv-keys { display: none; position: absolute; left: 0; right: 0; bottom: 14px; padding: 0 16px; text-align: center; color: #fff; font-size: 14px; font-weight: 600; text-shadow: 0 1px 3px #000c, 0 0 2px #000a; }
.gv--captured .gv-crosshair, .gv--captured .gv-keys { display: block; }
.gv--captured .gv-top, .gv--captured .gv-bottom, .gv--captured .gv-close { display: none; }
.gv--captured .gv-info { top: 12px; }

.gv-labels { position: absolute; inset: 0; overflow: hidden; }
.gv-labels span { position: absolute; left: 0; top: 0; background: var(--field); padding: 3px 9px; border-radius: 8px; font-size: 14px; font-weight: 600; white-space: nowrap; }

.gv-hint { position: absolute; left: var(--left); right: var(--right); top: 36%; max-width: 360px; margin: 0 auto; padding: 16px; text-align: center; }
.gv-hint b { display: block; font-size: 18px; }
.gv-hint p { margin: 6px 0 12px; color: var(--soft); }

.gv-busy { display: none; position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); color: #fff; font-weight: 700; text-shadow: 0 1px 4px #000c; white-space: nowrap; }
.gv--busy .gv-busy { display: block; }
.gv--busy .gv-panel { opacity: 0.7; }

.gv-dialog { border: 0; border-radius: 18px; padding: 24px; width: min(560px, calc(100vw - 24px)); max-height: calc(100% - 24px); background: var(--field); color: var(--ink); box-shadow: 0 10px 50px #0006; font-weight: 400; pointer-events: auto; }
.gv-dialog::backdrop { background: #0006; }
.gv-dialog h2 { font-size: 24px; line-height: 1.1; margin: 0 48px 12px 0; }
.gv-dialog p { margin: 8px 0; color: var(--soft); }
.gv .gv-dialog .gv-close { right: 10px; top: 10px; }
.gv-dialog small { display: block; margin-top: 20px; color: var(--soft); font-size: 13px; }
.gv-action { min-height: 44px; margin-top: 8px; padding: 0 16px; border-radius: 10px; border: 1.5px solid var(--green); background: none; font-weight: 600; }
.gv .gv-action[aria-pressed="true"], .gv .gv-action--full { background: var(--green); color: var(--on-green); }

@media (max-width: 860px) {
  .gv-panel { grid-template-columns: minmax(0, 1fr); }
  .gv-sliders { grid-column: 1; }
}
@media (max-width: 600px) {
  .gv { --left: max(8px, env(safe-area-inset-left)); --right: max(8px, env(safe-area-inset-right)); }
  .gv-top { right: 108px; gap: 8px; top: 8px; }
  .gv-stages label { padding: 0 11px; font-size: 15px; }
  .gv-button { min-height: 46px; padding: 0 13px; font-size: 15px; }
  .gv-map { width: 92px; padding: 5px; top: 8px; }
  .gv-info { top: auto; bottom: 244px; width: calc(100% - 16px); }
  .gv-panel { padding: 4px 12px 6px; gap: 0; }
}
@media (max-height: 520px) {
  .gv-map { width: 92px; padding: 5px; }
  .gv-panel { grid-template-columns: minmax(0, 1fr) minmax(250px, 340px); padding: 4px 12px; gap: 0 16px; }
  .gv-sliders { grid-column: -2; }
  .gv-stick { width: 92px; height: 92px; }
  .gv-info { top: 68px; bottom: auto; width: min(330px, calc(100% - 130px)); max-height: 45%; }
  .gv-hint { top: 18%; }
}
@media (prefers-reduced-motion: reduce) {
  .gv * { animation: none !important; transition: none !important; }
}
`;
}
