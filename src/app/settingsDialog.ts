import type { AppSettings } from "./settings.ts";
import type { UnitSystem } from "../engine/dimensions.ts";

/**
 * Wraps a native <dialog> — modal semantics (backdrop, Esc-to-close,
 * top-layer rendering regardless of the viewer's absolutely-positioned
 * ancestors) come for free, no framework needed.
 *
 * Every control applies and persists immediately on change (no separate
 * "Apply"/"Cancel" step) — settings are meant to be tweaked while watching
 * the plan update live, e.g. dragging the opacity slider.
 */
export class SettingsDialog extends HTMLElement {
  #dialog!: HTMLDialogElement;
  #unitInputs!: NodeListOf<HTMLInputElement>;
  #showBackgroundImageInput!: HTMLInputElement;
  #opacityInput!: HTMLInputElement;
  #current: AppSettings | null = null;
  #onChange: ((settings: AppSettings) => void) | null = null;

  connectedCallback(): void {
    this.innerHTML = `
      <style>
        dialog.settings-dialog {
          border: none;
          border-radius: 0.5rem;
          padding: 1rem 1.5rem 1.5rem;
          min-width: 260px;
          font-family: system-ui, sans-serif;
        }
        dialog.settings-dialog::backdrop {
          background: rgba(0, 0, 0, 0.4);
        }
        dialog.settings-dialog fieldset {
          border: 1px solid #ccc;
          border-radius: 0.375rem;
          margin: 0 0 1rem;
        }
        dialog.settings-dialog label {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          margin: 0.4rem 0;
        }
        dialog.settings-dialog input[type="range"] {
          flex: 1;
        }
        dialog.settings-dialog .close {
          padding: 0.4rem 1rem;
        }
      </style>
      <dialog class="settings-dialog">
        <form method="dialog">
          <h2>Settings</h2>

          <fieldset>
            <legend>Units</legend>
            <label><input type="radio" name="unit" value="metric" /> Metric (cm, m²)</label>
            <label><input type="radio" name="unit" value="imperial" /> Imperial (in, sq ft)</label>
          </fieldset>

          <fieldset>
            <legend>Background image</legend>
            <label>
              <input type="checkbox" class="show-background-image" />
              Show background image
            </label>
            <label>
              Opacity
              <input type="range" class="opacity" min="0" max="100" />
            </label>
          </fieldset>

          <button type="submit" class="close">Close</button>
        </form>
      </dialog>
    `;

    this.#dialog = this.#require("dialog");
    this.#unitInputs = this.querySelectorAll('input[name="unit"]');
    this.#showBackgroundImageInput = this.#require(".show-background-image");
    this.#opacityInput = this.#require(".opacity");

    this.#unitInputs.forEach((input) => {
      input.addEventListener("change", () => {
        this.#emitChange({ unit: input.value as UnitSystem });
      });
    });
    this.#showBackgroundImageInput.addEventListener("change", () => {
      this.#emitChange({
        showBackgroundImage: this.#showBackgroundImageInput.checked,
      });
    });
    this.#opacityInput.addEventListener("input", () => {
      this.#emitChange({
        backgroundImageOpacity: Number(this.#opacityInput.value) / 100,
      });
    });
  }

  open(current: AppSettings, onChange: (settings: AppSettings) => void): void {
    this.#current = current;
    this.#onChange = onChange;
    this.#unitInputs.forEach((input) => {
      input.checked = input.value === current.unit;
    });
    this.#showBackgroundImageInput.checked = current.showBackgroundImage;
    this.#opacityInput.value = String(
      Math.round(current.backgroundImageOpacity * 100),
    );
    this.#opacityInput.disabled = !current.showBackgroundImage;
    this.#dialog.showModal();
  }

  #emitChange(patch: Partial<AppSettings>): void {
    if (!this.#current || !this.#onChange) return;
    this.#current = { ...this.#current, ...patch };
    this.#opacityInput.disabled = !this.#current.showBackgroundImage;
    this.#onChange(this.#current);
  }

  #require<T extends Element>(selector: string): T {
    const el = this.querySelector<T>(selector);
    if (!el) throw new Error(`SettingsDialog: missing ${selector}`);
    return el;
  }
}

customElements.define("settings-dialog", SettingsDialog);

declare global {
  interface HTMLElementTagNameMap {
    "settings-dialog": SettingsDialog;
  }
}
