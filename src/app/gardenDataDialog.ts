/**
 * The messages of export and import of garden data. The texts can come from a
 * file of the user, so they are always set as text.
 */
export interface GardenDataMessage {
  title: string;
  text: string[];
  errors?: string[];
  warnings?: string[];
  /** Buttons besides the one that only closes. */
  actions?: { label: string; run: () => void }[];
  closeLabel?: string;
  /** The actions answer a question, so they are the green buttons. */
  question?: boolean;
}

export class GardenDataDialog extends HTMLElement {
  #dialog!: HTMLDialogElement;

  connectedCallback(): void {
    this.innerHTML = `
      <style>
        dialog.garden-data-dialog {
          overflow-wrap: anywhere;
        }
        dialog.garden-data-dialog[open] {
          display: flex;
          flex-direction: column;
        }
        dialog.garden-data-dialog h2 {
          margin: 0 0 10px;
          font-size: 24px;
          line-height: 1.1;
        }
        dialog.garden-data-dialog p {
          margin: 0 0 10px;
        }
        /* Only the list scrolls, so that the buttons stay in reach. */
        dialog.garden-data-dialog .problems {
          flex: 1 1 auto;
          min-height: 0;
          overflow-y: auto;
        }
        dialog.garden-data-dialog h3 {
          margin: 6px 0 4px;
          font-size: 15px;
        }
        dialog.garden-data-dialog h3.errors {
          color: var(--danger);
        }
        dialog.garden-data-dialog ul {
          margin: 0 0 10px;
          padding-left: 20px;
          font-size: 14px;
        }
        dialog.garden-data-dialog .choices {
          display: flex;
          justify-content: flex-end;
          flex-wrap: wrap;
          gap: 8px;
          margin-top: 6px;
        }
      </style>
      <dialog class="garden-data-dialog ui-dialog" aria-labelledby="garden-data-title"></dialog>
    `;
    this.#dialog = this.querySelector("dialog")!;
  }

  open(message: GardenDataMessage): void {
    const element = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") => {
      const result = document.createElement(tag);
      result.textContent = text;
      result.className = className;
      return result;
    };
    const title = element("h2", message.title);
    title.id = "garden-data-title";

    const problems = element("div", "", "problems");
    for (const [heading, list] of [
      ["Errors", message.errors],
      ["Warnings", message.warnings],
    ] as const) {
      if (!list?.length) continue;
      const items = element("ul");
      items.append(...list.map((entry) => element("li", entry)));
      problems.append(element("h3", `${heading} (${list.length})`, heading.toLowerCase()), items);
    }

    const choices = element("div", "", "choices");
    const button = (label: string, primary: boolean, run?: () => void): void => {
      const result = element("button", label, `ui-button ui-button--${primary ? "primary" : "outline"}`);
      result.type = "button";
      result.addEventListener("click", () => {
        this.#dialog.close();
        run?.();
      });
      choices.append(result);
    };
    const actions = message.actions ?? [];
    // With a question, the action is the green button. Undo after success is not.
    const question = message.question === true;
    button(message.closeLabel ?? "Close", !question);
    for (const action of actions) button(action.label, question, action.run);

    this.#dialog.replaceChildren(title, ...message.text.map((line) => element("p", line)), problems, choices);
    if (!this.#dialog.open) this.#dialog.showModal();
  }
}

customElements.define("garden-data-dialog", GardenDataDialog);

declare global {
  interface HTMLElementTagNameMap {
    "garden-data-dialog": GardenDataDialog;
  }
}
