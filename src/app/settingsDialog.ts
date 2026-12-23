import { hasDriveSignIn, signOutOfDrive } from "./driveAuth.ts";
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
  #signOutButton!: HTMLButtonElement;
  #planInfoEl!: HTMLElement;
  #current: AppSettings | null = null;
  #onChange: ((settings: AppSettings) => void) | null = null;

  connectedCallback(): void {
    this.innerHTML = `
      <style>
        dialog.settings-dialog h2 {
          margin: 0 0 14px;
          font-size: 26px;
          line-height: 1.1;
        }
        dialog.settings-dialog fieldset {
          margin: 0 0 14px;
          padding: 2px 14px 6px;
          border: 1px solid var(--line);
          border-radius: var(--radius);
        }
        dialog.settings-dialog legend {
          padding: 0 6px;
          color: var(--soft);
          font-size: 14px;
          font-weight: 600;
        }
        dialog.settings-dialog label {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          min-height: 44px;
        }
        dialog.settings-dialog input {
          margin: 0;
          accent-color: var(--green);
        }
        dialog.settings-dialog input:is([type="radio"], [type="checkbox"]) {
          width: 20px;
          height: 20px;
        }
        dialog.settings-dialog input[type="range"] {
          flex: 1;
          min-width: 0;
          height: 44px;
        }
        dialog.settings-dialog .sign-out {
          width: 100%;
          margin-bottom: 10px;
        }
        dialog.settings-dialog .plan-info {
          margin: 0 0 14px;
          color: var(--soft);
          font-size: 14px;
          overflow-wrap: anywhere;
        }
        dialog.settings-dialog [hidden] {
          display: none;
        }
        dialog.settings-dialog .close {
          width: 100%;
        }
      </style>
      <dialog class="settings-dialog ui-dialog">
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

          <p class="plan-info"></p>
          <button type="button" class="sign-out ui-button ui-button--outline">
            Sign out of Google Drive
          </button>
          <button type="submit" class="close ui-button ui-button--primary">Close</button>
        </form>
      </dialog>
    `;

    this.#dialog = this.#require("dialog");
    this.#unitInputs = this.querySelectorAll('input[name="unit"]');
    this.#showBackgroundImageInput = this.#require(".show-background-image");
    this.#opacityInput = this.#require(".opacity");
    this.#signOutButton = this.#require(".sign-out");
    this.#planInfoEl = this.#require(".plan-info");
    this.#signOutButton.addEventListener("click", () => {
      signOutOfDrive();
      this.#signOutButton.hidden = true;
    });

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

  /** `planInfo` is the status text of the plan. A phone has no room for it in the toolbar. */
  open(current: AppSettings, planInfo: string, onChange: (settings: AppSettings) => void): void {
    this.#planInfoEl.textContent = planInfo;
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
    this.#signOutButton.hidden = !hasDriveSignIn();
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
