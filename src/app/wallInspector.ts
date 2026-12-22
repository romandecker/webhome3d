import type { Wall, WallController } from "sweethome3dts/SweetHome3D";
import {
  applyWallFieldEdits,
  buildWallFieldModel,
  type WallField,
  type WallFieldEdit,
  type WallFieldKey,
} from "../engine/wallFieldModel.ts";
import type { EngineLengthUnit, UnitSystem } from "../engine/dimensions.ts";

/**
 * Full-screen wall object inspector (see ADR-0002 and issue #13). Driven
 * through the vendored WallController: this component only renders the
 * field model and collects edits — reading the selection, the coupled-field
 * arithmetic between an end point and the distance between end points, and
 * applying changes stays the controller's job (modifyWalls()).
 *
 * Deliberately not a native <dialog>, for the same reason as
 * furnitureInspector.ts: the plan/3D containers are hidden by
 * viewerScreen.ts while this is open, not overlaid.
 */
export class WallInspector extends HTMLElement {
  #root!: HTMLElement;
  #cancelButton!: HTMLButtonElement;
  #applyButton!: HTMLButtonElement;
  #bodyEl!: HTMLFormElement;
  #arcExtentField!: HTMLElement;
  #arcExtentValue!: HTMLElement;
  #viewportListener = (): void => this.#syncViewport();

  connectedCallback(): void {
    this.innerHTML = `
      <style>
        .inspector__field--readonly {
          flex-direction: row;
          align-items: center;
          justify-content: space-between;
          min-height: 44px;
        }
        .inspector__field--readonly[hidden] {
          display: none;
        }
      </style>
      <div class="inspector is-hidden">
        <header class="inspector__header">
          <button type="button" class="inspector__cancel ui-button">Cancel</button>
          <span class="inspector__title">Wall</span>
          <button type="button" class="inspector__apply ui-button ui-button--primary">Apply</button>
        </header>
        <form class="inspector__body">
          <div class="inspector__field inspector__field--readonly" data-key="arc-extent" hidden>
            <span class="inspector__field-label">Arc extent (°)</span>
            <span class="inspector__field-value"></span>
          </div>
        </form>
      </div>
    `;

    this.#root = this.#require(".inspector");
    this.#cancelButton = this.#require(".inspector__cancel");
    this.#applyButton = this.#require(".inspector__apply");
    this.#bodyEl = this.#require("form.inspector__body");
    this.#arcExtentField = this.#require('[data-key="arc-extent"]');
    this.#arcExtentValue = this.#require(".inspector__field-value");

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
    controller: WallController,
    wall: Wall,
    unit: UnitSystem,
    lengthUnit: EngineLengthUnit,
    onClose: () => void,
  ): void {
    const model = buildWallFieldModel(controller, wall, unit);
    const dirty = new Map<WallFieldKey, string>();
    const heightWasInherited = model.fields.some((field) => field.key === "height" && field.inherited);

    this.#renderFields(model.fields, dirty);

    this.#arcExtentField.hidden = model.arcExtentDegrees === null;
    if (model.arcExtentDegrees !== null) {
      this.#arcExtentValue.textContent = `${round1(model.arcExtentDegrees)}°`;
    }

    const close = (): void => {
      this.#root.classList.add("is-hidden");
      onClose();
    };

    this.#cancelButton.onclick = () => close();

    this.#applyButton.onclick = () => {
      const edits: WallFieldEdit[] = [...dirty].map(([key, rawText]) => ({ key, rawText }));
      const result = applyWallFieldEdits(controller, edits, unit, lengthUnit, heightWasInherited);

      this.#clearInvalidFields();
      if (!result.ok) {
        this.#markInvalidFields(result.invalidKeys);
        return;
      }

      controller.modifyWalls();
      close();
    };

    this.#root.classList.remove("is-hidden");
  }

  #renderFields(fields: readonly WallField[], dirty: Map<WallFieldKey, string>): void {
    this.#bodyEl.querySelectorAll(".inspector__field:not(.inspector__field--readonly)").forEach((el) => el.remove());

    for (const field of fields) {
      const label = document.createElement("label");
      label.className = "inspector__field";
      label.dataset["key"] = field.key;

      const labelText = document.createElement("span");
      labelText.className = "inspector__field-label";
      labelText.textContent = field.label;

      const input = document.createElement("input");
      input.className = "inspector__field-input ui-field";
      input.type = "text";
      input.inputMode = "decimal";
      input.value = field.value;
      input.addEventListener("input", () => dirty.set(field.key, input.value));
      input.addEventListener("focus", () => input.scrollIntoView({ block: "center" }));

      label.append(labelText, input);
      this.#bodyEl.insertBefore(label, this.#arcExtentField);
    }
  }

  #clearInvalidFields(): void {
    this.#bodyEl
      .querySelectorAll(".inspector__field-input.is-invalid")
      .forEach((el) => el.classList.remove("is-invalid"));
  }

  #markInvalidFields(keys: readonly WallFieldKey[]): void {
    for (const key of keys) {
      this.#bodyEl.querySelector(`[data-key="${key}"] .inspector__field-input`)?.classList.add("is-invalid");
    }
  }

  #require<T extends Element>(selector: string): T {
    const el = this.querySelector<T>(selector);
    if (!el) throw new Error(`WallInspector: missing ${selector}`);
    return el;
  }
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

customElements.define("wall-inspector", WallInspector);

declare global {
  interface HTMLElementTagNameMap {
    "wall-inspector": WallInspector;
  }
}
