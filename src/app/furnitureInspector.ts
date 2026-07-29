import type { HomeFurnitureController } from "sweethome3dts/SweetHome3D";
import {
  applyFurnitureFieldEdits,
  buildFurnitureFieldModel,
  type FurnitureField,
  type FurnitureFieldEdit,
  type FurnitureFieldKey,
} from "../engine/furnitureFieldModel.ts";
import type { EngineLengthUnit, UnitSystem } from "../engine/dimensions.ts";

/**
 * Full-screen furniture object inspector (see ADR-0002 and issue #12).
 * Driven through the vendored HomeFurnitureController: this component only
 * renders the field model and collects edits — reading the selection and
 * applying changes stays the controller's job (modifyFurniture()).
 *
 * Deliberately not a native <dialog>: the plan/3D containers are hidden by
 * viewerScreen.ts while this is open (not overlaid), so there's nothing
 * underneath for a modal's top-layer/backdrop semantics to matter for.
 */
export class FurnitureInspector extends HTMLElement {
  #root!: HTMLElement;
  #titleEl!: HTMLElement;
  #cancelButton!: HTMLButtonElement;
  #applyButton!: HTMLButtonElement;
  #bodyEl!: HTMLFormElement;
  #keepProportionsField!: HTMLElement;
  #keepProportionsInput!: HTMLInputElement;
  #viewportListener = (): void => this.#syncViewport();

  connectedCallback(): void {
    this.innerHTML = `
      <style>
        .inspector {
          position: fixed;
          inset: 0;
          z-index: 30;
          display: flex;
          flex-direction: column;
          background: #fff;
          font-family: system-ui, sans-serif;
        }
        .inspector.is-hidden {
          display: none;
        }
        .inspector__header {
          flex: 0 0 auto;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.5rem;
          padding: 10px 12px;
          background: #222;
          color: #fff;
        }
        .inspector__header button {
          font-size: 14px;
          padding: 6px 12px;
          border: none;
          border-radius: 4px;
          background: #444;
          color: #fff;
        }
        .inspector__apply {
          background: #2f7d32;
        }
        .inspector__title {
          flex: 1;
          text-align: center;
          font-weight: 600;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .inspector__body {
          flex: 1 1 auto;
          overflow-y: auto;
          padding: 12px;
          margin: 0;
        }
        .inspector__field {
          display: flex;
          flex-direction: column;
          gap: 4px;
          margin-bottom: 12px;
        }
        .inspector__field-label {
          font-size: 13px;
          color: #444;
        }
        .inspector__field-input {
          font-size: 16px;
          padding: 8px;
          border: 1px solid #ccc;
          border-radius: 4px;
        }
        .inspector__field-input:disabled {
          background: #f0f0f0;
          color: #888;
        }
        .inspector__field-input.is-invalid {
          border-color: #c0392b;
        }
        .inspector__field--toggle {
          flex-direction: row;
          align-items: center;
          justify-content: space-between;
        }
        .inspector__field--toggle[hidden] {
          display: none;
        }
      </style>
      <div class="inspector is-hidden">
        <header class="inspector__header">
          <button type="button" class="inspector__cancel">Cancel</button>
          <span class="inspector__title">Furniture</span>
          <button type="button" class="inspector__apply">Apply</button>
        </header>
        <form class="inspector__body">
          <label class="inspector__field inspector__field--toggle" data-key="keep-proportions" hidden>
            <span class="inspector__field-label">Keep proportions</span>
            <input type="checkbox" class="keep-proportions-input" />
          </label>
        </form>
      </div>
    `;

    this.#root = this.#require(".inspector");
    this.#titleEl = this.#require(".inspector__title");
    this.#cancelButton = this.#require(".inspector__cancel");
    this.#applyButton = this.#require(".inspector__apply");
    this.#bodyEl = this.#require("form.inspector__body");
    this.#keepProportionsField = this.#require('[data-key="keep-proportions"]');
    this.#keepProportionsInput = this.#require(".keep-proportions-input");

    this.#syncViewport();
    window.visualViewport?.addEventListener("resize", this.#viewportListener);
    window.visualViewport?.addEventListener("scroll", this.#viewportListener);
  }

  disconnectedCallback(): void {
    window.visualViewport?.removeEventListener("resize", this.#viewportListener);
    window.visualViewport?.removeEventListener("scroll", this.#viewportListener);
  }

  /**
   * `.inspector` is `position: fixed; inset: 0`, which sizes it to the
   * layout viewport. On mobile, opening the software keyboard shrinks the
   * *visual* viewport without shrinking the layout viewport, so the fixed
   * box (and the Apply/Cancel row at its top) can end up positioned behind
   * the keyboard. Following `visualViewport` keeps the box — and its
   * header — within whatever is actually visible.
   */
  #syncViewport(): void {
    const viewport = window.visualViewport;
    if (!viewport) return;
    this.#root.style.top = `${viewport.offsetTop}px`;
    this.#root.style.left = `${viewport.offsetLeft}px`;
    this.#root.style.width = `${viewport.width}px`;
    this.#root.style.height = `${viewport.height}px`;
  }

  /**
   * Opens the inspector for the given controller's current selection.
   * `onClose` fires exactly once, on both Apply and Cancel, so the caller
   * (viewerScreen.ts) can restore the plan/3D containers it hid.
   */
  open(
    controller: HomeFurnitureController,
    unit: UnitSystem,
    lengthUnit: EngineLengthUnit,
    onClose: () => void,
  ): void {
    const model = buildFurnitureFieldModel(controller, unit);
    const dirty = new Map<FurnitureFieldKey, string>();
    let keepProportionsTouched = false;

    this.#titleEl.textContent = controller.getName() || "Furniture";
    this.#renderFields(model.fields, dirty);

    this.#keepProportionsField.hidden = !model.showKeepProportionsToggle;
    this.#keepProportionsInput.checked = model.keepProportions;
    this.#keepProportionsInput.onchange = () => {
      keepProportionsTouched = true;
    };

    const close = (): void => {
      this.#root.classList.add("is-hidden");
      onClose();
    };

    this.#cancelButton.onclick = () => close();

    this.#applyButton.onclick = () => {
      const edits: FurnitureFieldEdit[] = [...dirty].map(([key, rawText]) => ({ key, rawText }));
      const keepProportions = keepProportionsTouched
        ? this.#keepProportionsInput.checked
        : undefined;
      const result = applyFurnitureFieldEdits(controller, edits, unit, lengthUnit, keepProportions);

      this.#clearInvalidFields();
      if (!result.ok) {
        this.#markInvalidFields(result.invalidKeys);
        return;
      }

      controller.modifyFurniture();
      close();
    };

    this.#root.classList.remove("is-hidden");
  }

  #renderFields(fields: readonly FurnitureField[], dirty: Map<FurnitureFieldKey, string>): void {
    this.#bodyEl.querySelectorAll(".inspector__field:not(.inspector__field--toggle)").forEach((el) => el.remove());

    for (const field of fields) {
      const label = document.createElement("label");
      label.className = "inspector__field";
      label.dataset["key"] = field.key;

      const labelText = document.createElement("span");
      labelText.className = "inspector__field-label";
      labelText.textContent = field.label;

      const input = document.createElement("input");
      input.className = "inspector__field-input";
      input.type = "text";
      if (field.kind !== "text") input.inputMode = "decimal";
      input.value = field.value;
      input.disabled = !field.editable;
      input.addEventListener("input", () => dirty.set(field.key, input.value));
      input.addEventListener("focus", () => input.scrollIntoView({ block: "center" }));

      label.append(labelText, input);
      this.#bodyEl.insertBefore(label, this.#keepProportionsField);
    }
  }

  #clearInvalidFields(): void {
    this.#bodyEl
      .querySelectorAll(".inspector__field-input.is-invalid")
      .forEach((el) => el.classList.remove("is-invalid"));
  }

  #markInvalidFields(keys: readonly FurnitureFieldKey[]): void {
    for (const key of keys) {
      this.#bodyEl.querySelector(`[data-key="${key}"] .inspector__field-input`)?.classList.add("is-invalid");
    }
  }

  #require<T extends Element>(selector: string): T {
    const el = this.querySelector<T>(selector);
    if (!el) throw new Error(`FurnitureInspector: missing ${selector}`);
    return el;
  }
}

customElements.define("furniture-inspector", FurnitureInspector);

declare global {
  interface HTMLElementTagNameMap {
    "furniture-inspector": FurnitureInspector;
  }
}
