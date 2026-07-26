/**
 * Interim local-file picker. Google Drive (OAuth `drive.file` + Picker) will
 * be added later as a second, additive file source alongside this one — see
 * HANDOFF.md decision #5/#6. Recent-files support is deliberately deferred
 * until then rather than built twice.
 */
export class FilePickerScreen extends HTMLElement {
  connectedCallback(): void {
    this.innerHTML = `
      <style>
        .picker {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 1.5rem;
          height: 100%;
        }
        .picker__button {
          padding: 0.75rem 1.5rem;
          font-size: 1rem;
          border: 1px solid #ccc;
          border-radius: 0.5rem;
          background: #fff;
        }
      </style>
      <div class="picker">
        <h1>webhome3d</h1>
        <label class="picker__button">
          Choose a .sh3d file
          <input type="file" accept=".sh3d" hidden />
        </label>
      </div>
    `;

    const input = this.querySelector("input");
    if (!input) throw new Error("FilePickerScreen: missing file input");

    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) return;
      this.dispatchEvent(
        new CustomEvent<File>("file-selected", { detail: file, bubbles: true }),
      );
    });
  }
}

customElements.define("file-picker-screen", FilePickerScreen);

declare global {
  interface HTMLElementTagNameMap {
    "file-picker-screen": FilePickerScreen;
  }
}
