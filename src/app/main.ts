// Must be evaluated before any module that transitively imports the engine
// (viewerScreen.ts does). See index.html's stroke.min.js comment for why —
// same underlying "assumed-global" pattern, just on the module side.
import "@flyskypie/j4ts-awtgeom";
import "@flyskypie/j4ts-batik-svgpathparser";
import "@flyskypie/j4ts-swingundo";

import "./theme.css";
import "./pickerScreen.ts";
import "./viewerScreen.ts";
import type { FileSelectedDetail } from "./driveProvenance.ts";

interface AppHistoryState {
  screen: "picker" | "viewer";
}

const appElOrNull = document.getElementById("app");
if (!appElOrNull) throw new Error("main: missing #app");
const appEl: HTMLElement = appElOrNull;

function showPicker(): void {
  appEl.replaceChildren(document.createElement("file-picker-screen"));
}

function showViewer({ file, driveProvenance, freshness }: FileSelectedDetail): void {
  const viewer = document.createElement("plan-viewer-screen");
  appEl.replaceChildren(viewer);
  viewer.loadFile(file, driveProvenance, freshness);
}

appEl.addEventListener("file-selected", (event) => {
  history.pushState({ screen: "viewer" } satisfies AppHistoryState, "");
  showViewer((event as CustomEvent<FileSelectedDetail>).detail);
});

// A reload of the open plan: a fresh viewer, and no new history entry.
appEl.addEventListener("plan-reload", (event) => {
  showViewer((event as CustomEvent<FileSelectedDetail>).detail);
});

window.addEventListener("popstate", (event) => {
  const state = event.state as AppHistoryState | null;
  if ((state?.screen ?? "picker") === "picker") showPicker();
});

history.replaceState({ screen: "picker" } satisfies AppHistoryState, "");
showPicker();
