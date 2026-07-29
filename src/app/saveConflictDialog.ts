/**
 * The blocking conflict dialog docs/adr/0012 requires when a Save's
 * `modifiedTime` check (viewerScreen.ts's `#handleSave`) finds the Drive
 * file changed since this session opened it. Wraps a native <dialog>, same
 * reasoning as settingsDialog.ts (modal semantics for free). All three
 * choices are explicit, user-initiated acts — none of them is a silent
 * overwrite.
 */
export class SaveConflictDialog extends HTMLElement {
  #dialog!: HTMLDialogElement;
  #discardButton!: HTMLButtonElement;
  #saveAsNewButton!: HTMLButtonElement;
  #overwriteButton!: HTMLButtonElement;

  connectedCallback(): void {
    this.innerHTML = `
      <style>
        dialog.save-conflict-dialog {
          border: none;
          border-radius: 0.5rem;
          padding: 1rem 1.5rem 1.5rem;
          max-width: 320px;
          font-family: system-ui, sans-serif;
        }
        dialog.save-conflict-dialog::backdrop {
          background: rgba(0, 0, 0, 0.4);
        }
        dialog.save-conflict-dialog p {
          font-size: 0.9rem;
        }
        dialog.save-conflict-dialog .choices {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }
        dialog.save-conflict-dialog button {
          padding: 0.5rem 0.75rem;
        }
        dialog.save-conflict-dialog .overwrite {
          color: #b00020;
        }
      </style>
      <dialog class="save-conflict-dialog">
        <p>This file changed on Google Drive since you opened it. Overwriting it would lose those changes.</p>
        <div class="choices">
          <button type="button" class="discard">Discard my edits and reload the latest version</button>
          <button type="button" class="save-as-new">Save my edits as a new file</button>
          <button type="button" class="overwrite">Overwrite the Drive file with my edits anyway</button>
        </div>
      </dialog>
    `;

    this.#dialog = this.#require("dialog");
    this.#discardButton = this.#require(".discard");
    this.#saveAsNewButton = this.#require(".save-as-new");
    this.#overwriteButton = this.#require(".overwrite");
  }

  /** Presents the three docs/adr/0012 conflict choices — reassigned per call since only one dialog is ever open at a time. */
  open(choices: {
    onDiscardAndReload: () => void;
    onSaveAsNewFile: () => void;
    onOverwriteAnyway: () => void;
  }): void {
    this.#discardButton.onclick = () => {
      this.#dialog.close();
      choices.onDiscardAndReload();
    };
    this.#saveAsNewButton.onclick = () => {
      this.#dialog.close();
      choices.onSaveAsNewFile();
    };
    this.#overwriteButton.onclick = () => {
      this.#dialog.close();
      choices.onOverwriteAnyway();
    };
    this.#dialog.showModal();
  }

  #require<T extends Element>(selector: string): T {
    const el = this.querySelector<T>(selector);
    if (!el) throw new Error(`SaveConflictDialog: missing ${selector}`);
    return el;
  }
}

customElements.define("save-conflict-dialog", SaveConflictDialog);

declare global {
  interface HTMLElementTagNameMap {
    "save-conflict-dialog": SaveConflictDialog;
  }
}
