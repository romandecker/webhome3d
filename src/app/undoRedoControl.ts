import { REDO_ICON, UNDO_ICON } from "./icons.ts";
import { SELECTION_STRIP_HEIGHT_PX } from "./selectionStrip.ts";

/**
 * Floating touch/mouse equivalent of the keyboard undo/redo shortcuts (#21)
 * (see issue #22 / the parent spec #20). Icon-only, with the
 * icons of icons.ts.
 *
 * Purely presentational — viewerScreen.ts owns the actual undo()/redo()
 * calls and feeds this element's `update()` from the same reactive
 * UndoRedoController state (src/engine/undoRedo.ts) the keyboard handler
 * reads from, so both input methods stay in lock-step by construction.
 */
export class UndoRedoControl extends HTMLElement {
  #rootEl!: HTMLElement;
  #undoButton!: HTMLButtonElement;
  #redoButton!: HTMLButtonElement;

  connectedCallback(): void {
    this.innerHTML = `
      <style>
        .undo-redo {
          position: fixed;
          right: 12px;
          bottom: calc(12px + env(safe-area-inset-bottom, 0px));
          z-index: 10;
          display: flex;
          gap: 6px;
        }
        /* Clears the bottom-pinned selection strip (#11) or measurement bar
           (#26) when either is showing — mirrors viewerScreen.ts's own
           has-selection-strip/has-measurement-bar height bump. */
        .undo-redo.has-bottom-bar {
          bottom: calc(${SELECTION_STRIP_HEIGHT_PX}px + 12px + env(safe-area-inset-bottom, 0px));
        }
        .undo-redo.is-hidden {
          display: none;
        }
        .undo-redo button {
          width: 44px;
          height: 44px;
          padding: 0;
          border-radius: 50%;
          background: var(--field);
          box-shadow: var(--shadow);
        }
        /* The hover colour must stay opaque over the plan. */
        .undo-redo button:hover:not(:disabled) {
          background: color-mix(in srgb, var(--ink) 8%, var(--field));
        }
        /* The plan under the button is white, so a faded button stays legible. */
        .undo-redo button:disabled {
          opacity: 1;
          color: color-mix(in srgb, var(--soft) 45%, var(--field));
        }
      </style>
      <div class="undo-redo is-hidden">
        <button type="button" class="undo-redo__undo ui-button" title="Undo" aria-label="Undo">${UNDO_ICON}</button>
        <button type="button" class="undo-redo__redo ui-button" title="Redo" aria-label="Redo">${REDO_ICON}</button>
      </div>
    `;

    this.#rootEl = this.#require(".undo-redo");
    this.#undoButton = this.#require(".undo-redo__undo");
    this.#redoButton = this.#require(".undo-redo__redo");

    this.#undoButton.addEventListener("click", () => {
      this.dispatchEvent(new CustomEvent("undo", { bubbles: true }));
    });
    this.#redoButton.addEventListener("click", () => {
      this.dispatchEvent(new CustomEvent("redo", { bubbles: true }));
    });
  }

  /** Hidden entirely (not just disabled) once neither direction has anything to do. */
  update(canUndo: boolean, canRedo: boolean): void {
    this.#rootEl.classList.toggle("is-hidden", !canUndo && !canRedo);
    this.#undoButton.disabled = !canUndo;
    this.#redoButton.disabled = !canRedo;
  }

  /** True when the selection strip or the measurement bar (#26) occupies the bottom 48px. */
  setHasBottomBar(hasBottomBar: boolean): void {
    this.#rootEl.classList.toggle("has-bottom-bar", hasBottomBar);
  }

  #require<T extends Element>(selector: string): T {
    const el = this.querySelector<T>(selector);
    if (!el) throw new Error(`UndoRedoControl: missing ${selector}`);
    return el;
  }
}

customElements.define("undo-redo-control", UndoRedoControl);

declare global {
  interface HTMLElementTagNameMap {
    "undo-redo-control": UndoRedoControl;
  }
}
