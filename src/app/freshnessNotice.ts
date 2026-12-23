import type { Freshness } from "./freshness.ts";

/** How long "This is the latest version." shows. */
const CURRENT_NOTE_MS = 3000;

export interface FreshnessHandlers {
  /** True if the open plan has unsaved edits. */
  isDirty(): boolean;
  /** Called in a tap. Downloads the newer version and returns the step that shows it. */
  download(): Promise<() => void>;
  /** The file is no longer on Drive. */
  onGone(): void;
}

/**
 * The banner of docs/adr/0015: it shows that the open plan is a cached copy,
 * and offers a reload if Drive has a newer version. It never reloads by
 * itself, only after a tap on Reload here or in the toolbar (`refresh()`). Results that arrive after the viewer left the page, or after
 * `dismiss()`, are ignored.
 */
export class FreshnessNotice extends HTMLElement {
  #generation = 0;
  #handlers: FreshnessHandlers | null = null;

  watch(check: Promise<Freshness>, handlers: FreshnessHandlers): void {
    const generation = ++this.#generation;
    this.#handlers = handlers;
    this.#show("Cached copy. Checking for a newer version…");

    void check.then((freshness) => {
      if (this.#isStale(generation)) return;
      if (freshness === "current") this.#hide();
      if (freshness === "newer") this.#showNewer();
      if (freshness === "unknown") {
        this.#show("Cached copy. Could not check for a newer version.", this.#closeAction());
      }
      if (freshness === "gone") this.#showGone();
    });
  }

  /** The user asked for the latest version. A newer one loads without another tap. */
  refresh(check: Promise<Freshness>, handlers: FreshnessHandlers): void {
    const generation = ++this.#generation;
    this.#handlers = handlers;
    this.#show("Checking for a newer version…");

    void check.then((freshness) => {
      if (this.#isStale(generation)) return;
      if (freshness === "current") {
        this.#show("This is the latest version.");
        setTimeout(() => {
          if (!this.#isStale(generation)) this.#hide();
        }, CURRENT_NOTE_MS);
      }
      if (freshness === "newer") this.#requestReload();
      if (freshness === "unknown") this.#show("Could not check for a newer version.", this.#closeAction());
      if (freshness === "gone") this.#showGone();
    });
  }

  /** Call after a Save: the open plan is then the latest version. */
  dismiss(): void {
    this.#generation++;
    this.#hide();
  }

  #showNewer(problem?: string): void {
    this.#show(problem ?? "Newer version available.", {
      className: "reload",
      label: "Reload",
      run: () => this.#requestReload(),
    });
  }

  #showGone(): void {
    this.#handlers?.onGone();
    this.#show("This plan is no longer on Google Drive. It was removed from Recent.", this.#closeAction());
  }

  #requestReload(): void {
    if (this.#handlers?.isDirty()) {
      this.#showDiscardWarning(() => void this.#reload(true));
    } else {
      void this.#reload(false);
    }
  }

  #showDiscardWarning(onConfirm: () => void): void {
    this.#show(
      "A reload discards your unsaved edits.",
      { className: "discard", label: "Discard and reload", run: onConfirm },
      { className: "keep", label: "Keep my edits", run: () => this.#showNewer() },
    );
  }

  async #reload(discardConfirmed: boolean): Promise<void> {
    const handlers = this.#handlers;
    if (!handlers) return;
    const generation = this.#generation;
    this.#show("Loading the newer version…");
    try {
      const apply = await handlers.download();
      if (this.#isStale(generation)) return;
      // The user can edit while a large plan downloads.
      if (!discardConfirmed && handlers.isDirty()) {
        this.#showDiscardWarning(apply);
      } else {
        apply();
      }
    } catch (error) {
      if (this.#isStale(generation)) return;
      console.error(error);
      const message = error instanceof Error ? error.message : String(error);
      this.#showNewer(`Could not load the newer version: ${message}`);
    }
  }

  #isStale(generation: number): boolean {
    return generation !== this.#generation || !this.isConnected;
  }

  #closeAction(): Action {
    return { className: "close", label: "OK", run: () => this.#hide() };
  }

  #hide(): void {
    this.replaceChildren();
  }

  #show(message: string, ...actions: Action[]): void {
    const style = document.createElement("style");
    style.textContent = `
      /* Hangs below the viewer bar, whatever height the bar wraps to. */
      .freshness {
        position: absolute;
        top: calc(100% + 8px);
        left: 8px;
        right: 8px;
        max-width: 560px;
        margin: 0 auto;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: 0.5rem;
        padding: 8px 10px 8px 14px;
        border-radius: var(--radius);
        background: var(--notice);
        color: var(--ink);
        box-shadow: var(--shadow);
        font-size: 14px;
      }
      .freshness span {
        flex: 1 1 12rem;
      }
    `;
    const bar = document.createElement("div");
    bar.className = "freshness";
    bar.setAttribute("role", "status");
    const text = document.createElement("span");
    text.textContent = message;
    bar.append(text);
    for (const { className, label, run } of actions) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `${className} ui-button ui-button--outline`;
      button.textContent = label;
      button.addEventListener("click", run);
      bar.append(button);
    }
    this.replaceChildren(style, bar);
  }
}

interface Action {
  className: string;
  label: string;
  run: () => void;
}

customElements.define("freshness-notice", FreshnessNotice);

declare global {
  interface HTMLElementTagNameMap {
    "freshness-notice": FreshnessNotice;
  }
}
