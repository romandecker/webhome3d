import { isEditableElementFocused } from "../engine/undoRedo.ts";
import type { WalkInput } from "./walkCamera.ts";

/** Drag distance in pixels for full walking speed. */
const STICK_RADIUS_PX = 60;

const KEYS: Record<string, readonly [forward: number, strafe: number]> = {
  KeyW: [1, 0],
  ArrowUp: [1, 0],
  KeyS: [-1, 0],
  ArrowDown: [-1, 0],
  KeyA: [0, -1],
  ArrowLeft: [0, -1],
  KeyD: [0, 1],
  ArrowRight: [0, 1],
};

export interface WalkControls {
  input(): WalkInput;
  dispose(): void;
}

/**
 * Touch: drag on the left half to walk, on the right half to look around.
 * Mouse: drag to look. Keyboard: W A S D or arrow keys, Shift to run.
 */
export function attachWalkControls(
  element: HTMLElement,
  onLook: (dx: number, dy: number) => void,
  onInput: () => void,
): WalkControls {
  const abort = new AbortController();
  const { signal } = abort;
  const pressed = new Set<string>();
  let running = false;
  let stick: { id: number; x: number; y: number; forward: number; strafe: number } | null = null;
  const looking = new Map<number, { x: number; y: number }>();

  element.addEventListener(
    "pointerdown",
    (event) => {
      event.preventDefault();
      element.setPointerCapture?.(event.pointerId);
      const rect = element.getBoundingClientRect();
      if (event.pointerType !== "mouse" && !stick && event.clientX < rect.left + rect.width / 2) {
        stick = { id: event.pointerId, x: event.clientX, y: event.clientY, forward: 0, strafe: 0 };
      } else {
        looking.set(event.pointerId, { x: event.clientX, y: event.clientY });
      }
    },
    { signal },
  );

  element.addEventListener(
    "pointermove",
    (event) => {
      if (stick && event.pointerId === stick.id) {
        stick.strafe = clamp((event.clientX - stick.x) / STICK_RADIUS_PX);
        stick.forward = clamp((stick.y - event.clientY) / STICK_RADIUS_PX);
        onInput();
        return;
      }
      const last = looking.get(event.pointerId);
      if (!last) return;
      onLook(event.clientX - last.x, event.clientY - last.y);
      looking.set(event.pointerId, { x: event.clientX, y: event.clientY });
    },
    { signal },
  );

  const release = (event: PointerEvent): void => {
    if (stick?.id === event.pointerId) stick = null;
    looking.delete(event.pointerId);
  };
  element.addEventListener("pointerup", release, { signal });
  element.addEventListener("pointercancel", release, { signal });

  window.addEventListener(
    "keydown",
    (event) => {
      running = event.shiftKey;
      if (!(event.code in KEYS) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableElementFocused(document.activeElement)) return;
      event.preventDefault();
      pressed.add(event.code);
      onInput();
    },
    { signal },
  );
  window.addEventListener(
    "keyup",
    (event) => {
      running = event.shiftKey;
      pressed.delete(event.code);
    },
    { signal },
  );
  // The browser sends no release events to a window that lost the focus.
  window.addEventListener(
    "blur",
    () => {
      pressed.clear();
      looking.clear();
      stick = null;
      running = false;
    },
    { signal },
  );

  return {
    input() {
      let forward = stick?.forward ?? 0;
      let strafe = stick?.strafe ?? 0;
      for (const code of pressed) {
        forward += KEYS[code]![0];
        strafe += KEYS[code]![1];
      }
      return { forward: clamp(forward), strafe: clamp(strafe), run: running };
    },
    dispose: () => abort.abort(),
  };
}

function clamp(value: number): number {
  return Math.min(1, Math.max(-1, value));
}
