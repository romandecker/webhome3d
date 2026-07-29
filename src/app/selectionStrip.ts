import {
  Compass,
  DimensionLine,
  HomePieceOfFurniture,
  Label,
  ObserverCamera,
  Polyline,
  Room,
  Wall,
  type Selectable,
} from "sweethome3dts/SweetHome3D";
import {
  formatFurnitureHeadline,
  formatRoomHeadline,
  formatWallHeadline,
  getFurnitureLabel,
  getRoomLabel,
  getWallLabel,
  type UnitSystem,
} from "../engine/dimensions.ts";

/**
 * Kept in sync with this element's own CSS height below; viewerScreen.ts
 * imports it so the plan container's calc() can never drift out of step
 * with the strip it's making room for.
 */
export const SELECTION_STRIP_HEIGHT_PX = 48;

/**
 * Pinned to the bottom edge of the plan view (see docs/adr's parent spec,
 * issue #11): names the selection and shows its headline measurement, so the
 * common on-site question is answered in one tap with no dialog. Hidden
 * entirely when nothing is selected.
 *
 * Wall/Room/HomePieceOfFurniture are the only types with an inspector to
 * open (ADR-0002); the five neutralised types (Polyline, DimensionLine,
 * Label, Compass, ObserverCamera) and multi-selection get a non-tappable
 * label only. Classification is intentionally real `instanceof` checks
 * against the live engine classes, not the structurally-mocked seam
 * src/engine/dimensions.ts uses — there is no pure-testable seam for "which
 * concrete class is this" the way there is for formatting, so this is
 * exercised by the Playwright regression check instead.
 */
type InspectableKind = "wall" | "room" | "furniture";

export class SelectionStrip extends HTMLElement {
  #strip!: HTMLElement;
  #labelEl!: HTMLElement;
  #measurementEl!: HTMLElement;
  #chevronEl!: HTMLElement;
  #currentKind: InspectableKind | null = null;

  connectedCallback(): void {
    this.innerHTML = `
      <style>
        .selection-strip {
          position: fixed;
          left: 0;
          right: 0;
          bottom: 0;
          z-index: 10;
          box-sizing: border-box;
          height: ${SELECTION_STRIP_HEIGHT_PX}px;
          display: flex;
          align-items: center;
          gap: 0.5rem;
          padding: 0 12px;
          background: #222;
          color: #fff;
          font-size: 14px;
        }
        .selection-strip.is-hidden {
          display: none;
        }
        .selection-strip__label {
          font-weight: 600;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .selection-strip__measurement {
          flex: 1;
          color: #ccc;
        }
        .selection-strip__chevron {
          color: #ccc;
        }
        .selection-strip__chevron.is-hidden {
          visibility: hidden;
        }
      </style>
      <div class="selection-strip is-hidden">
        <span class="selection-strip__label"></span>
        <span class="selection-strip__measurement"></span>
        <span class="selection-strip__chevron" aria-hidden="true">&rsaquo;</span>
      </div>
    `;

    this.#strip = this.#require(".selection-strip");
    this.#labelEl = this.#require(".selection-strip__label");
    this.#measurementEl = this.#require(".selection-strip__measurement");
    this.#chevronEl = this.#require(".selection-strip__chevron");

    // Furniture and wall have inspectors (#12, #13); room doesn't yet (#14),
    // so a tap on a room is left a no-op rather than routing through
    // modifySelectedItem() and crashing the same way double-tap does today
    // for that type.
    this.#strip.addEventListener("click", () => {
      if (this.#currentKind !== "furniture" && this.#currentKind !== "wall") return;
      this.dispatchEvent(new CustomEvent("inspect", { bubbles: true }));
    });
  }

  /**
   * Renders the strip for the current selection. Returns whether the
   * strip's own visibility flipped, so callers only need to nudge the plan
   * view to recompute its size on an actual height change (see
   * viewerScreen.ts's `#setMode`, which does the same for the 2D/3D toggle).
   */
  update(items: readonly Selectable[], unit: UnitSystem): boolean {
    const wasVisible = !this.#strip.classList.contains("is-hidden");
    const isVisible = items.length > 0;
    this.#strip.classList.toggle("is-hidden", !isVisible);

    this.#currentKind = null;
    if (items.length === 0) {
      this.#render("", "", false);
    } else if (items.length > 1) {
      this.#render(`${items.length} items selected`, "", false);
    } else {
      const item = items[0]!;
      const inspectable = classifyInspectable(item, unit);
      if (inspectable) {
        this.#currentKind = inspectable.kind;
        this.#render(inspectable.label, inspectable.measurement, true);
      } else {
        this.#render(classifyNeutralizedTypeName(item), "", false);
      }
    }

    return wasVisible !== isVisible;
  }

  #render(label: string, measurement: string, tappable: boolean): void {
    this.#labelEl.textContent = label;
    this.#measurementEl.textContent = measurement;
    this.#chevronEl.classList.toggle("is-hidden", !tappable);
  }

  #require<T extends Element>(selector: string): T {
    const el = this.querySelector<T>(selector);
    if (!el) throw new Error(`SelectionStrip: missing ${selector}`);
    return el;
  }
}

function classifyInspectable(
  item: Selectable,
  unit: UnitSystem,
): { label: string; measurement: string; kind: InspectableKind } | null {
  if (item instanceof Wall) {
    return { label: getWallLabel(), measurement: formatWallHeadline(item, unit), kind: "wall" };
  }
  if (item instanceof Room) {
    return { label: getRoomLabel(item), measurement: formatRoomHeadline(item, unit), kind: "room" };
  }
  if (item instanceof HomePieceOfFurniture) {
    return {
      label: getFurnitureLabel(item),
      measurement: formatFurnitureHeadline(item, unit),
      kind: "furniture",
    };
  }
  return null;
}

/** Friendly names for the five types neutralised in #10 (see ADR-0002). */
function classifyNeutralizedTypeName(item: Selectable): string {
  if (item instanceof Polyline) return "Polyline";
  if (item instanceof DimensionLine) return "Dimension line";
  if (item instanceof Label) return "Label";
  if (item instanceof Compass) return "Compass";
  if (item instanceof ObserverCamera) return "Observer camera";
  return "Item";
}

customElements.define("selection-strip", SelectionStrip);

declare global {
  interface HTMLElementTagNameMap {
    "selection-strip": SelectionStrip;
  }
}
