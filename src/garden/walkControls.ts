/**
 * Input of Garden view.
 * Touch: walk on the left half, look on the right half, at the same time. A tap
 * walks there or explains a thing. In the view from above, two fingers that
 * touch the picture together and swipe up or down change the height.
 * Mouse and keyboard: a click captures the mouse, as in a game. Dragging works
 * if the browser refuses that.
 */
import type { MotionInput } from "./motion.ts";

/** Finger travel for full walking speed, in pixels. */
const STICK_RADIUS_PX = 52;
/** A touch that moves less than this is a tap. */
const TAP_SLOP_PX = 8;
/** A captured mouse turns slower than a drag. */
const CAPTURED_LOOK = 0.44;

const KEYS: Record<string, readonly [forward: number, strafe: number]> = {
  KeyW: [1, 0],
  ArrowUp: [1, 0],
  KeyS: [-1, 0],
  ArrowDown: [-1, 0],
  KeyA: [0, -1],
  KeyD: [0, 1],
};
const TURN_KEYS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, KeyQ: -1, KeyE: 1 };

export interface ControlHandlers {
  /** A change to the view direction, in pixels of a drag. */
  look(dx: number, dy: number): void;
  /** A tap or click at a point of the window. */
  tap(clientX: number, clientY: number): void;
  /** A click while the mouse is captured: explain the thing in the middle. */
  inspect(): void;
  viewpoint(index: number): void;
  toggleNames(): void;
  jump(): void;
  /** The wheel: -1 or 1. */
  zoom(direction: number): void;
  /** True in the view from above. */
  flying(): boolean;
  /** A swipe with two fingers in the view from above, in pixels. Up is positive. */
  climb(pixels: number): void;
  /** Escape was pressed. */
  close(): void;
  captured(captured: boolean): void;
  /** Where the joystick shows. Null puts it back to its place. */
  stick(state: { x: number; y: number; dx: number; dy: number } | null): void;
  /** Something changed that needs a new frame. */
  changed(): void;
  /** The visitor started to walk or look. */
  used(): void;
}

export interface WalkControls {
  input(): MotionInput;
  dispose(): void;
}

interface Finger {
  x: number;
  y: number;
  startX: number;
  startY: number;
  travel: number;
  walks: boolean;
  /** Touches the joystick, not the picture. */
  onStick: boolean;
  /** One of two fingers that change the height. It does nothing else until it lifts. */
  climbs: boolean;
}

export function attachWalkControls(
  element: HTMLElement,
  /** The joystick on screen. A drag on it walks from its middle. */
  joystick: HTMLElement,
  handlers: ControlHandlers,
): WalkControls {
  const abort = new AbortController();
  const { signal } = abort;
  const pressed = new Set<string>();
  const fingers = new Map<number, Finger>();
  let running = false;
  let push = { forward: 0, strafe: 0 };
  let releasedAt = -Infinity;
  let captureRefused = false;

  const captured = (): boolean => document.pointerLockElement === element;

  const reset = (): void => {
    pressed.clear();
    fingers.clear();
    running = false;
    push = { forward: 0, strafe: 0 };
    handlers.stick(null);
  };

  const steer = (finger: Finger): void => {
    let dx = (finger.x - finger.startX) / STICK_RADIUS_PX;
    let dy = (finger.y - finger.startY) / STICK_RADIUS_PX;
    const length = Math.hypot(dx, dy);
    if (length > 1) [dx, dy] = [dx / length, dy / length];
    push = { forward: -dy, strafe: dx };
    handlers.stick({ x: finger.startX, y: finger.startY, dx, dy });
    handlers.changed();
  };

  const capture = async (finger: Finger): Promise<void> => {
    try {
      await element.requestPointerLock();
    } catch {
      // Browsers refuse a new capture right after Escape. That is no reason to
      // give up.
      if (performance.now() - releasedAt > 2000) {
        captureRefused = true;
        if (!signal.aborted) handlers.tap(finger.x, finger.y);
      }
    }
    if (signal.aborted && captured()) document.exitPointerLock();
  };

  const down = (event: PointerEvent, onStick: boolean): void => {
    event.preventDefault();
    // Keys go to the picture again, after a slider or a stage switch had them.
    element.focus({ preventScroll: true });
    if (captured()) {
      if (event.button === 0) handlers.inspect();
      return;
    }
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const target = event.currentTarget as HTMLElement;
    try {
      target.setPointerCapture(event.pointerId);
    } catch {
      // A synthetic pointer of a test cannot be captured.
    }
    // A finger that already walks or looks goes on with that.
    const partner =
      onStick || !handlers.flying()
        ? undefined
        : [...fingers.values()].find((finger) => finger.climbs || (!finger.onStick && finger.travel < TAP_SLOP_PX));
    if (partner) {
      partner.climbs = true;
      partner.walks = false;
    }
    const rect = element.getBoundingClientRect();
    const walks =
      !partner &&
      event.pointerType !== "mouse" &&
      (onStick || event.clientX < rect.left + rect.width / 2) &&
      ![...fingers.values()].some((finger) => finger.walks);
    const middle = onStick ? joystick.getBoundingClientRect() : null;
    const finger: Finger = {
      x: event.clientX,
      y: event.clientY,
      startX: middle ? middle.left + middle.width / 2 : event.clientX,
      startY: middle ? middle.top + middle.height / 2 : event.clientY,
      travel: onStick ? TAP_SLOP_PX : 0,
      walks,
      onStick,
      climbs: partner !== undefined,
    };
    fingers.set(event.pointerId, finger);
    if (onStick && walks) {
      steer(finger);
      handlers.used();
    }
  };

  const move = (event: PointerEvent): void => {
    const finger = fingers.get(event.pointerId);
    if (!finger || captured()) return;
    const [dx, dy] = [event.clientX - finger.x, event.clientY - finger.y];
    finger.x = event.clientX;
    finger.y = event.clientY;
    finger.travel += Math.abs(dx) + Math.abs(dy);
    if (finger.climbs) {
      const climbing = [...fingers.values()].filter((other) => other.climbs).length;
      // Each finger moves on its own, so each one counts for its share.
      if (climbing > 1) handlers.climb(-dy / climbing);
    } else if (finger.walks) {
      if (finger.travel < TAP_SLOP_PX) return;
      steer(finger);
    } else {
      handlers.look(dx, dy);
      if (finger.travel < TAP_SLOP_PX) return;
    }
    handlers.used();
  };

  const release = (event: PointerEvent, cancelled: boolean): void => {
    const finger = fingers.get(event.pointerId);
    if (!finger) return;
    fingers.delete(event.pointerId);
    if (finger.walks) {
      push = { forward: 0, strafe: 0 };
      handlers.stick(null);
    }
    if (cancelled || finger.climbs || finger.travel >= TAP_SLOP_PX) return;
    if (event.pointerType === "mouse" && !captureRefused && "requestPointerLock" in element) void capture(finger);
    else handlers.tap(finger.x, finger.y);
  };

  for (const target of [element, joystick]) {
    target.addEventListener("pointerdown", (event) => down(event, target === joystick), { signal });
    target.addEventListener("pointermove", move, { signal });
    target.addEventListener("pointerup", (event) => release(event, false), { signal });
    target.addEventListener("pointercancel", (event) => release(event, true), { signal });
    target.addEventListener("contextmenu", (event) => event.preventDefault(), { signal });
  }
  element.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      handlers.zoom(Math.sign(event.deltaY));
    },
    { signal, passive: false },
  );

  document.addEventListener(
    "pointerlockchange",
    () => {
      if (!captured()) {
        releasedAt = performance.now();
        pressed.clear();
      }
      handlers.captured(captured());
    },
    { signal },
  );
  document.addEventListener(
    "mousemove",
    (event) => {
      // Some browsers report a jump when the capture starts.
      if (!captured() || Math.abs(event.movementX) > 400 || Math.abs(event.movementY) > 400) return;
      handlers.look(event.movementX * CAPTURED_LOOK, event.movementY * CAPTURED_LOOK);
      handlers.used();
    },
    { signal },
  );

  window.addEventListener(
    "keydown",
    (event) => {
      running = event.shiftKey;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest("dialog")) return;
      // A slider keeps its arrow keys. The letters still walk.
      const slider = target instanceof HTMLInputElement && target.type === "range";
      if (slider && event.code.startsWith("Arrow")) return;
      if (!slider && target?.matches("input, textarea, select")) return;

      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code);
      if (digit) {
        if (!event.repeat) handlers.viewpoint(Number(digit[1]) - 1);
      } else if (event.code === "KeyN") {
        if (!event.repeat) handlers.toggleNames();
      } else if (event.code === "Escape") {
        handlers.close();
      } else if (event.code === "Space") {
        // Space presses a focused button.
        if (target?.matches("button")) return;
        event.preventDefault();
        handlers.jump();
      } else if (event.code in KEYS || event.code in TURN_KEYS) {
        event.preventDefault();
        pressed.add(event.code);
        handlers.used();
      } else return;
      handlers.changed();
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
  window.addEventListener("blur", reset, { signal });

  return {
    input() {
      let { forward, strafe } = push;
      let turn = 0;
      for (const code of pressed) {
        const step = KEYS[code];
        if (step) {
          forward += step[0];
          strafe += step[1];
        } else if (captured() && code.startsWith("Arrow")) {
          // With the captured mouse, the arrows step aside as A and D do.
          strafe += TURN_KEYS[code]!;
        } else turn += TURN_KEYS[code]!;
      }
      return { forward: clamp(forward), strafe: clamp(strafe), turn: clamp(turn), run: running };
    },
    dispose() {
      abort.abort();
      if (captured()) document.exitPointerLock();
    },
  };
}

function clamp(value: number): number {
  return Math.min(1, Math.max(-1, value));
}
