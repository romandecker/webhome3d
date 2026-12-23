/**
 * The controls of Garden view, as HTML over the picture. Names and texts come
 * from the plan and the garden data, so they are always set as text.
 */
import { REDO_ICON, UNDO_ICON } from "../../app/icons.ts";
import type { Stage, Viewpoint } from "../gardenData.ts";
import { overlayCss } from "./overlayCss.ts";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const HINT_KEY = "webhome3d.gardenHintSeen";

export interface OverlayOptions {
  stages: Stage[];
  viewpoints: Viewpoint[];
  /** A phone or a tablet. */
  touch: boolean;
}

export interface OverlayHandlers {
  stage(id: string): void;
  month(month: number): void;
  hour(hour: number): void;
  viewpoint(index: number): void;
  names(shown: boolean): void;
  child(child: boolean): void;
  /** A tap on the map, as shares of its width and height. */
  map(u: number, v: number): void;
  exportData(): void;
  importData(): void;
  undo(): void;
  redo(): void;
}

export interface Label {
  name: string;
  x: number;
  y: number;
}

export type Overlay = ReturnType<typeof createOverlay>;

export function createOverlay(container: HTMLElement, options: OverlayOptions, handlers: OverlayHandlers) {
  const abort = new AbortController();
  const { signal } = abort;
  const root = element("div", "gv");
  root.classList.toggle("gv--touch", options.touch);
  const style = element("style");
  style.textContent = overlayCss();
  root.append(style);

  const button = (className: string, text: string, onClick?: () => void): HTMLButtonElement => {
    const result = element("button", className, text);
    result.type = "button";
    if (onClick) result.addEventListener("click", onClick, { signal });
    return result;
  };

  // ---------- Top row ----------
  const top = element("div", "gv-top");
  const stages = element("fieldset", "gv-card gv-stages");
  stages.append(element("legend", "gv-hidden", "Stage"));
  const radios = options.stages.map((stage) => {
    const label = element("label");
    const radio = element("input");
    radio.type = "radio";
    radio.name = "gv-stage";
    radio.value = stage.id;
    radio.addEventListener("change", () => handlers.stage(stage.id), { signal });
    label.append(radio, element("span", undefined, stage.label));
    stages.append(label);
    return radio;
  });
  stages.hidden = options.stages.length === 0;
  const namesButton = button("gv-card gv-button gv-names", "Names", () => setNames(!namesShown));
  const moreButton = button("gv-card gv-button gv-more", "More", () => dialog.showModal());
  top.append(stages, namesButton, moreButton);

  // ---------- Map ----------
  const map = button("gv-card gv-map", "");
  map.setAttribute("aria-label", "Map. Tap a place to go there.");
  const mapInner = element("span");
  // A picture, not a canvas: the Garden view holds only the canvas of the scene.
  const picture = element("img");
  picture.alt = "";
  picture.draggable = false;
  const me = element("i", "gv-me");
  mapInner.append(picture, me);
  map.append(mapInner);
  map.addEventListener(
    "click",
    (event) => {
      const rect = picture.getBoundingClientRect();
      if (rect.width === 0) return;
      handlers.map((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height);
    },
    { signal },
  );

  // ---------- Info card ----------
  const info = element("div", "gv-card gv-info");
  info.setAttribute("role", "status");
  info.hidden = true;
  const infoName = element("b");
  const infoText = element("p");
  const infoClose = button("gv-close", "×", () => {
    info.hidden = true;
  });
  infoClose.setAttribute("aria-label", "Close");
  info.append(infoName, infoText, infoClose);

  // ---------- Bottom panel ----------
  const bottom = element("div", "gv-bottom");
  const stick = element("div", "gv-stick");
  stick.setAttribute("aria-hidden", "true");
  const knob = element("i");
  stick.append(knob, element("span", undefined, "Walk"));
  const tip = element("div", "gv-tip");
  tip.setAttribute("role", "status");
  const start = element("div", "gv-card gv-start", "Click into the picture, then control it like a game");
  start.hidden = options.touch;

  const panel = element("div", "gv-card gv-panel");
  const views = element("nav", "gv-views");
  views.setAttribute("aria-label", "Viewpoints");
  options.viewpoints.forEach((view, i) => views.append(button("gv-view", view.name, () => handlers.viewpoint(i))));
  views.hidden = options.viewpoints.length === 0;
  const time = element("div", "gv-sliders");
  const slider = (name: string, min: number, max: number, step: number, onInput: (value: number) => void) => {
    const label = element("label");
    const head = element("span", undefined, name);
    const output = element("output");
    head.append(output);
    const input = element("input");
    input.type = "range";
    // The label holds the value too. Without this, the value takes the label.
    input.setAttribute("aria-label", name);
    input.className = `gv-${name.toLowerCase()}`;
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.addEventListener("input", () => onInput(Number(input.value)), { signal });
    label.append(head, input);
    time.append(label);
    return { input, output };
  };
  const month = slider("Month", 1, 12, 1, (value) => {
    showMonth(value);
    handlers.month(value);
  });
  const hour = slider("Time", 5, 23, 0.25, (value) => {
    showHour(value);
    handlers.hour(value);
  });
  panel.append(views, time);

  // ---------- Undo and redo of plan edits ----------
  const history = element("div", "gv-history");
  const historyButton = (name: string, icon: string, onClick: () => void): HTMLButtonElement => {
    const result = button("gv-card gv-button", "", onClick);
    result.innerHTML = icon;
    result.title = name;
    result.setAttribute("aria-label", name);
    history.append(result);
    return result;
  };
  const undoButton = historyButton("Undo", UNDO_ICON, () => handlers.undo());
  const redoButton = historyButton("Redo", REDO_ICON, () => handlers.redo());
  history.hidden = true;
  const corners = element("div", "gv-corners");
  corners.append(stick, history);
  bottom.append(tip, start, corners, panel);

  // ---------- While the mouse is captured ----------
  const crosshair = element("div", "gv-crosshair");
  crosshair.setAttribute("aria-hidden", "true");
  const keys = element(
    "div",
    "gv-keys",
    "W A S D walk · Shift run · Space jump · Click explains · " +
      (options.viewpoints.length > 0 ? `1 to ${Math.min(9, options.viewpoints.length)} viewpoints · ` : "") +
      "N names · Esc free the mouse",
  );

  const labels = element("div", "gv-labels");
  labels.setAttribute("aria-hidden", "true");
  const busy = element("div", "gv-busy");

  // ---------- Dialog ----------
  const dialog = element("dialog", "gv-dialog");
  const dialogClose = button("gv-close", "×", () => dialog.close());
  dialogClose.setAttribute("aria-label", "Close");
  const childButton = button("gv-action", "See from a child's eyes (1 m)", () => {
    const child = childButton.getAttribute("aria-pressed") !== "true";
    childButton.setAttribute("aria-pressed", String(child));
    handlers.child(child);
  });
  childButton.setAttribute("aria-pressed", "false");
  const menuButton = (text: string, onClick: () => void): HTMLButtonElement =>
    button("gv-action", text, () => {
      dialog.close();
      onClick();
    });
  const dataActions = element("div", "gv-data");
  dataActions.append(
    menuButton("Export garden data", () => handlers.exportData()),
    menuButton("Import garden data", () => handlers.importData()),
  );
  dialog.append(
    dialogClose,
    element("h2", undefined, "How Garden view works"),
    childButton,
    element("h3", undefined, "Garden data"),
    element("p", undefined, "Export the data as a JSON file, change it, and import it again."),
    dataActions,
    element(
      "p",
      undefined,
      "Phone and tablet: walk with a thumb on the left side, drag on the right side to look around, both at the " +
        "same time. Tap a thing to learn about it, or tap the ground to walk there. In a view from above, swipe up or down " +
        "with two fingers to change the height.",
    ),
    element(
      "p",
      undefined,
      "Computer: click into the picture, then look around with the mouse and walk with W A S D or the arrow keys. " +
        "Shift runs, Space jumps, a click explains what is in the crosshair. Keys 1 to 9 jump to the viewpoints, " +
        "N shows the names, Esc frees the mouse. In a view from above, the mouse wheel changes the height.",
    ),
    element("p", undefined, "The sun stands where it stands at the place of the plan in the chosen month and time."),
    element(
      "small",
      undefined,
      "Neighbour houses and landscape are invented. Built with three.js, ez-tree (both MIT) and the Figtree font (OFL).",
    ),
  );

  // ---------- Hint at the first use ----------
  const hint = element("div", "gv-card gv-hint");
  hint.hidden = !options.touch || seenHint();
  const dismissHint = (): void => {
    if (hint.hidden) return;
    hint.hidden = true;
    try {
      localStorage.setItem(HINT_KEY, "1");
    } catch {
      // Without storage, the hint shows again next time.
    }
  };
  hint.append(
    element("b", undefined, "Walk through the garden"),
    element("p", undefined, "Left thumb: walk. Right thumb: look around. Tap the ground to go there."),
    button("gv-action gv-action--full", "Got it", dismissHint),
  );

  root.append(labels, crosshair, keys, top, map, info, bottom, hint, busy, dialog);
  container.append(root);

  let namesShown = false;
  const setNames = (shown: boolean): void => {
    namesShown = shown;
    namesButton.setAttribute("aria-pressed", String(shown));
    if (!shown) labelNodes.clear(), labels.replaceChildren();
    handlers.names(shown);
  };
  namesButton.setAttribute("aria-pressed", "false");

  const showMonth = (value: number): void => {
    month.output.textContent = MONTHS[value - 1]!;
    month.input.setAttribute("aria-valuetext", MONTHS[value - 1]!);
  };
  const showHour = (value: number): void => {
    const text = `${Math.floor(value)}:${String(Math.round((value % 1) * 60)).padStart(2, "0")}`;
    hour.output.textContent = text;
    hour.input.setAttribute("aria-valuetext", text);
  };

  const labelNodes = new Map<string, HTMLElement>();

  return {
    root,
    joystick: stick,
    /** Shows a drawing of the plot on the map. */ setMap(drawing: HTMLCanvasElement) {
      picture.src = drawing.toDataURL();
    },
    dialog,
    /** Takes over the settings of an earlier view. */
    restore(state: { child: boolean; names: boolean }): void {
      childButton.setAttribute("aria-pressed", String(state.child));
      if (state.names) setNames(true);
    },
    setHistory(canUndo: boolean, canRedo: boolean): void {
      history.hidden = !canUndo && !canRedo;
      undoButton.disabled = !canUndo;
      redoButton.disabled = !canRedo;
    },
    show(state: { stage: string; month: number; hour: number }): void {
      for (const radio of radios) radio.checked = radio.value === state.stage;
      month.input.value = String(state.month);
      hour.input.value = String(state.hour);
      showMonth(state.month);
      showHour(state.hour);
    },
    toggleNames: (): void => setNames(!namesShown),
    namesShown: (): boolean => namesShown,
    setLabels(next: readonly Label[]): void {
      const names = new Set(next.map((label) => label.name));
      for (const [name, node] of labelNodes) {
        if (names.has(name)) continue;
        node.remove();
        labelNodes.delete(name);
      }
      for (const { name, x, y } of next) {
        let node = labelNodes.get(name);
        if (!node) {
          node = element("span", undefined, name);
          labels.append(node);
          labelNodes.set(name, node);
        }
        node.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      }
    },
    showInfo(name: string, text: string): void {
      infoName.textContent = name;
      infoText.textContent = text;
      info.hidden = false;
    },
    hideInfo(): void {
      info.hidden = true;
    },
    setTip(text: string): void {
      tip.textContent = text;
    },
    setBusy(on: boolean): void {
      root.classList.toggle("gv--busy", on);
      busy.textContent = on ? "Building the garden…" : "";
    },
    setCaptured(captured: boolean): void {
      root.classList.toggle("gv--captured", captured);
      if (captured) start.hidden = true;
    },
    /** Position and direction of the visitor on the map, as shares of it. */
    setPosition(u: number, v: number, yaw: number): void {
      me.style.left = `${u * 100}%`;
      me.style.top = `${v * 100}%`;
      me.style.transform = `translate(-50%, -50%) rotate(${-yaw}rad)`;
    },
    /** The joystick follows the finger, or goes back to its place. */
    setStick(state: { x: number; y: number; dx: number; dy: number } | null): void {
      if (state) {
        stick.classList.add("gv-stick--held");
        stick.style.left = `${state.x - stick.offsetWidth / 2}px`;
        stick.style.top = `${state.y - stick.offsetHeight / 2}px`;
        knob.style.transform = `translate(${state.dx * 34}px, ${state.dy * 34}px)`;
      } else {
        stick.classList.remove("gv-stick--held");
        stick.style.left = stick.style.top = knob.style.transform = "";
      }
    },
    /** The visitor knows how to walk now. */
    used: dismissHint,
    dispose(): void {
      abort.abort();
      if (dialog.open) dialog.close();
      root.remove();
    },
  };
}

function seenHint(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) !== null;
  } catch {
    return false;
  }
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (text !== undefined) result.textContent = text;
  return result;
}
