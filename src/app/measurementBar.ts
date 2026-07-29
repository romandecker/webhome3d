import { SELECTION_STRIP_HEIGHT_PX } from "./selectionStrip.ts";

/**
 * Bottom bar shown once a measurement completes (#26) — same screen
 * position/style as `selection-strip`, and mutually exclusive with it
 * (selection is cleared for the whole Measurement mode session, so the two
 * never compete for the same real estate). "Measure again" discards the
 * current line and restarts at placing-start; viewerScreen.ts owns that
 * transition, this element only reports the tap.
 */
export class MeasurementBar extends HTMLElement {
  #barEl!: HTMLElement;
  #distanceEl!: HTMLElement;

  connectedCallback(): void {
    this.innerHTML = `
      <style>
        .measurement-bar {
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
        .measurement-bar.is-hidden {
          display: none;
        }
        .measurement-bar__distance {
          flex: 1;
          font-weight: 600;
        }
        .measurement-bar button {
          font-size: 13px;
          padding: 6px 12px;
        }
      </style>
      <div class="measurement-bar is-hidden">
        <span class="measurement-bar__distance"></span>
        <button type="button" class="measurement-bar__again">Measure again</button>
      </div>
    `;

    this.#barEl = this.#require(".measurement-bar");
    this.#distanceEl = this.#require(".measurement-bar__distance");

    this.#require(".measurement-bar__again").addEventListener("click", () => {
      this.dispatchEvent(new CustomEvent("measure-again", { bubbles: true }));
    });
  }

  /** Hidden when `distanceText` is null (no completed measurement to show). */
  update(distanceText: string | null): void {
    this.#barEl.classList.toggle("is-hidden", distanceText === null);
    this.#distanceEl.textContent = distanceText ?? "";
  }

  #require<T extends Element>(selector: string): T {
    const el = this.querySelector<T>(selector);
    if (!el) throw new Error(`MeasurementBar: missing ${selector}`);
    return el;
  }
}

customElements.define("measurement-bar", MeasurementBar);

declare global {
  interface HTMLElementTagNameMap {
    "measurement-bar": MeasurementBar;
  }
}
