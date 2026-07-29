import { SELECTION_STRIP_HEIGHT_PX } from "./selectionStrip.ts";

/** Canvas-relative pixel point — same space PlanComponent's own convertXModelToPixel/Y return. */
export interface OverlayPoint {
  readonly x: number;
  readonly y: number;
}

export interface MeasurementOverlayRenderInput {
  /** null once the measurement is complete — the pin/label/controls hide, only the drawn line remains. */
  readonly placing: "start" | "end" | null;
  readonly liveDistanceText: string | null;
  /** Confirmed start point, reprojected every frame so it tracks panning/zooming. Null until confirmed. */
  readonly startPx: OverlayPoint | null;
  /** Confirmed end point (complete only) — during placing-end the moving endpoint is the pin, not this. */
  readonly endPx: OverlayPoint | null;
  /**
   * The resolved (possibly snapped, see issue #27) point that would be
   * captured if confirmed right now, reprojected to screen space every
   * frame. Coincides with the fixed screen-center pin when unsnapped, and
   * moves to the snapped geometry corner otherwise. Null while not placing.
   */
  readonly candidatePx: OverlayPoint | null;
  /** Current snap-toggle state while placing; null while not placing. */
  readonly snapEnabled: boolean | null;
}

/**
 * Purely presentational overlay for the Measurement tool (#26): a pin/X
 * fixed at screen centre with live world-point readout while floating, and
 * an SVG line + point markers for the confirmed measurement that stays drawn
 * on the plan through completion. Sized to match `.viewer__plan` exactly
 * (see viewerScreen.ts) so its own local pixel space lines up with
 * PlanComponent's canvas-relative convertXModelToPixel/Y output — all
 * decisions (what state we're in, what to show) come from the caller via
 * `render()`; this element owns no measurement/vendor-engine logic itself.
 */
export class MeasurementOverlay extends HTMLElement {
  #rootEl!: HTMLElement;
  #lineEl!: SVGLineElement;
  #startMarkerEl!: SVGCircleElement;
  #endMarkerEl!: SVGCircleElement;
  #candidateMarkerEl!: SVGCircleElement;
  #labelEl!: HTMLElement;
  #controlsEl!: HTMLElement;
  #confirmButton!: HTMLButtonElement;
  #cancelButton!: HTMLButtonElement;
  #snapCheckbox!: HTMLInputElement;
  #snapToggleEl!: HTMLElement;

  connectedCallback(): void {
    this.innerHTML = `
      <style>
        .measurement-overlay {
          position: absolute;
          top: 32px;
          left: 0;
          width: 100%;
          height: calc(100% - 32px);
          pointer-events: none;
          z-index: 6;
        }
        .measurement-overlay.has-bar {
          height: calc(100% - 32px - ${SELECTION_STRIP_HEIGHT_PX}px);
        }
        .measurement-overlay.is-hidden {
          display: none;
        }
        .measurement-overlay__svg {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
        }
        .measurement-overlay__line {
          stroke: #ff9800;
          stroke-width: 2;
        }
        .measurement-overlay__line.is-hidden {
          display: none;
        }
        .measurement-overlay__marker {
          fill: #ff9800;
          stroke: #fff;
          stroke-width: 1;
        }
        .measurement-overlay__marker.is-hidden {
          display: none;
        }
        .measurement-overlay__candidate-marker {
          fill: none;
          stroke: #ff9800;
          stroke-width: 2;
          stroke-dasharray: 3 2;
        }
        .measurement-overlay__candidate-marker.is-hidden {
          display: none;
        }
        .measurement-overlay__pin {
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%);
          width: 20px;
          height: 20px;
          color: #ff9800;
          font-size: 20px;
          line-height: 1;
          text-shadow: 0 0 2px #fff, 0 0 2px #fff;
        }
        .measurement-overlay__pin.is-hidden {
          display: none;
        }
        .measurement-overlay__label {
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, calc(-50% - 28px));
          white-space: nowrap;
          background: #222;
          color: #fff;
          padding: 4px 8px;
          border-radius: 4px;
          font-size: 12px;
        }
        .measurement-overlay__label.is-hidden {
          display: none;
        }
        .measurement-overlay__controls {
          position: absolute;
          left: 50%;
          bottom: calc(16px + env(safe-area-inset-bottom, 0px));
          transform: translateX(-50%);
          display: flex;
          gap: 8px;
          pointer-events: auto;
        }
        .measurement-overlay__controls.is-hidden {
          display: none;
        }
        .measurement-overlay__controls button {
          font-size: 14px;
          padding: 8px 16px;
          border: none;
          border-radius: 4px;
          color: #fff;
        }
        .measurement-overlay__confirm {
          background: #2e7d32;
        }
        .measurement-overlay__cancel {
          background: #555;
        }
        .measurement-overlay__snap-toggle {
          display: flex;
          align-items: center;
          gap: 4px;
          font-size: 13px;
          background: #222;
          padding: 8px 12px;
          border-radius: 4px;
        }
        .measurement-overlay__snap-toggle.is-hidden {
          display: none;
        }
      </style>
      <div class="measurement-overlay is-hidden">
        <svg class="measurement-overlay__svg">
          <line class="measurement-overlay__line is-hidden" />
          <circle class="measurement-overlay__marker measurement-overlay__start-marker is-hidden" r="5" />
          <circle class="measurement-overlay__marker measurement-overlay__end-marker is-hidden" r="5" />
          <circle class="measurement-overlay__candidate-marker is-hidden" r="8" />
        </svg>
        <div class="measurement-overlay__pin is-hidden">✕</div>
        <div class="measurement-overlay__label is-hidden"></div>
        <div class="measurement-overlay__controls is-hidden">
          <label class="measurement-overlay__snap-toggle">
            <input type="checkbox" class="measurement-overlay__snap-checkbox" />
            Snap
          </label>
          <button type="button" class="measurement-overlay__confirm">Confirm</button>
          <button type="button" class="measurement-overlay__cancel">Cancel</button>
        </div>
      </div>
    `;

    this.#rootEl = this.#require(".measurement-overlay");
    this.#lineEl = this.#require(".measurement-overlay__line");
    this.#startMarkerEl = this.#require(".measurement-overlay__start-marker");
    this.#endMarkerEl = this.#require(".measurement-overlay__end-marker");
    this.#candidateMarkerEl = this.#require(".measurement-overlay__candidate-marker");
    this.#labelEl = this.#require(".measurement-overlay__label");
    this.#controlsEl = this.#require(".measurement-overlay__controls");
    this.#confirmButton = this.#require(".measurement-overlay__confirm");
    this.#cancelButton = this.#require(".measurement-overlay__cancel");
    this.#snapCheckbox = this.#require(".measurement-overlay__snap-checkbox");
    this.#snapToggleEl = this.#require(".measurement-overlay__snap-toggle");

    this.#confirmButton.addEventListener("click", () => {
      this.dispatchEvent(new CustomEvent("confirm", { bubbles: true }));
    });
    this.#cancelButton.addEventListener("click", () => {
      this.dispatchEvent(new CustomEvent("cancel", { bubbles: true }));
    });
    this.#snapCheckbox.addEventListener("change", () => {
      this.dispatchEvent(new CustomEvent("toggle-snap", { bubbles: true }));
    });
  }

  setActive(active: boolean): void {
    this.#rootEl.classList.toggle("is-hidden", !active);
  }

  /** Matches `.viewer__plan`'s own has-selection-strip sizing (see viewerScreen.ts) for the measurement bar. */
  setHasBar(hasBar: boolean): void {
    this.#rootEl.classList.toggle("has-bar", hasBar);
  }

  render(input: MeasurementOverlayRenderInput): void {
    const { placing, liveDistanceText, startPx, endPx, candidatePx, snapEnabled } = input;

    this.#controlsEl.classList.toggle("is-hidden", placing === null);
    this.#require(".measurement-overlay__pin").classList.toggle("is-hidden", placing === null);
    this.#labelEl.classList.toggle("is-hidden", placing === null);
    this.#labelEl.textContent =
      placing === "start"
        ? "Pan to the start point, then Confirm"
        : placing === "end"
          ? `Pan to the end point, then Confirm${liveDistanceText ? ` — ${liveDistanceText}` : ""}`
          : "";

    this.#snapToggleEl.classList.toggle("is-hidden", placing === null);
    this.#snapCheckbox.checked = snapEnabled ?? false;

    this.#candidateMarkerEl.classList.toggle("is-hidden", candidatePx === null);
    if (candidatePx) {
      this.#candidateMarkerEl.setAttribute("cx", String(candidatePx.x));
      this.#candidateMarkerEl.setAttribute("cy", String(candidatePx.y));
    }

    this.#startMarkerEl.classList.toggle("is-hidden", startPx === null);
    if (startPx) {
      this.#startMarkerEl.setAttribute("cx", String(startPx.x));
      this.#startMarkerEl.setAttribute("cy", String(startPx.y));
    }

    this.#endMarkerEl.classList.toggle("is-hidden", endPx === null);
    if (endPx) {
      this.#endMarkerEl.setAttribute("cx", String(endPx.x));
      this.#endMarkerEl.setAttribute("cy", String(endPx.y));
    }

    const movingEndPx = placing === "end" ? candidatePx : null;
    const lineEndPx = endPx ?? movingEndPx;
    const showLine = startPx !== null && lineEndPx !== null;
    this.#lineEl.classList.toggle("is-hidden", !showLine);
    if (startPx && lineEndPx) {
      this.#lineEl.setAttribute("x1", String(startPx.x));
      this.#lineEl.setAttribute("y1", String(startPx.y));
      this.#lineEl.setAttribute("x2", String(lineEndPx.x));
      this.#lineEl.setAttribute("y2", String(lineEndPx.y));
    }
  }

  #require<T extends Element>(selector: string): T {
    const el = this.querySelector<T>(selector);
    if (!el) throw new Error(`MeasurementOverlay: missing ${selector}`);
    return el;
  }
}

customElements.define("measurement-overlay", MeasurementOverlay);

declare global {
  interface HTMLElementTagNameMap {
    "measurement-overlay": MeasurementOverlay;
  }
}
