# App chrome is vanilla TypeScript + Web Components, no UI framework

The app chrome (file picker, level switcher, recent files, settings dialog,
PWA shell) is built in strict TypeScript with plain Web Components —
deliberately **no React/Vue/Svelte**.

The vendored engine ([ADR-0004](./0004-vendored-sweethome3dts-engine.md))
already owns the DOM of the plan/3D canvases directly (it mounts and mutates
elements itself, outside any virtual-DOM diffing). A framework managing the
surrounding chrome would fight that ownership rather than coexist with it, for
no benefit proportional to a personal, single-page app's actual UI complexity.

## Consequences

- Chrome components are custom elements (`<file-picker-screen>`,
  `<plan-viewer-screen>`, `<settings-dialog>`, ...), each owning its own
  DOM/state, communicating via bubbling `CustomEvent`s rather than a
  framework's data-binding.
- No build-time JSX/template compilation step beyond plain TypeScript + Vite.
- If app chrome complexity grows enough to want componentized state
  management, revisit this — but the bar is "the vendored engine's DOM
  ownership no longer conflicts," which isn't expected to change.
