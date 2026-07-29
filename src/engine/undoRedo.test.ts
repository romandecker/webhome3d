import { describe, expect, it, vi } from "vitest";
import { HomeView, type HomeController, type UndoableEditListener } from "sweethome3dts/SweetHome3D";
import {
  createUndoRedoController,
  isEditableElementFocused,
  isRedoShortcut,
  isUndoShortcut,
} from "./undoRedo.js";

function mockController(overrides: Partial<HomeController> = {}): HomeController {
  return {
    getUndoableEditSupport: () => ({ addUndoableEditListener: vi.fn() }),
    undo: vi.fn(),
    redo: vi.fn(),
    ...overrides,
  } as unknown as HomeController;
}

describe("createUndoRedoController", () => {
  it("starts clean, with neither undo nor redo available", () => {
    const { undoRedo } = createUndoRedoController(mockController());

    expect(undoRedo.canUndo()).toBe(false);
    expect(undoRedo.canRedo()).toBe(false);
    expect(undoRedo.isClean()).toBe(true);
  });

  it("becomes dirty and undoable once the stubbed HomeView reports UNDO enabled", () => {
    const { homeView, undoRedo } = createUndoRedoController(mockController());

    homeView.setEnabled(HomeView.ActionType.UNDO, true);

    expect(undoRedo.canUndo()).toBe(true);
    expect(undoRedo.isClean()).toBe(false);
  });

  it("becomes clean again once UNDO is disabled (undone back to the loaded state)", () => {
    const { homeView, undoRedo } = createUndoRedoController(mockController());

    homeView.setEnabled(HomeView.ActionType.UNDO, true);
    homeView.setEnabled(HomeView.ActionType.UNDO, false);

    expect(undoRedo.canUndo()).toBe(false);
    expect(undoRedo.isClean()).toBe(true);
  });

  it("tracks REDO independently of UNDO", () => {
    const { homeView, undoRedo } = createUndoRedoController(mockController());

    homeView.setEnabled(HomeView.ActionType.REDO, true);

    expect(undoRedo.canRedo()).toBe(true);
    expect(undoRedo.canUndo()).toBe(false);
  });

  it("ignores setEnabled calls for action types other than UNDO/REDO", () => {
    const { homeView, undoRedo } = createUndoRedoController(mockController());
    const listener = vi.fn();
    undoRedo.subscribe(listener);

    // Our ambient HomeView.ActionType only declares UNDO/REDO (see
    // vendor-types.d.ts) — the real enum has ~150 members that
    // enableDefaultActions() also calls setEnabled() with; any of those
    // must be a silent no-op here.
    homeView.setEnabled(999 as HomeView.ActionType, true);

    expect(listener).not.toHaveBeenCalled();
  });

  it("notifies subscribers on change, and stops once unsubscribed", () => {
    const { homeView, undoRedo } = createUndoRedoController(mockController());
    const listener = vi.fn();
    const unsubscribe = undoRedo.subscribe(listener);

    homeView.setEnabled(HomeView.ActionType.UNDO, true);
    expect(listener).toHaveBeenCalledOnce();

    unsubscribe();
    homeView.setEnabled(HomeView.ActionType.UNDO, false);
    expect(listener).toHaveBeenCalledOnce();
  });

  it("delegates undo()/redo() to the real controller, not a local stack", () => {
    const controller = mockController();
    const { undoRedo } = createUndoRedoController(controller);

    undoRedo.undo();
    undoRedo.redo();

    expect(controller.undo).toHaveBeenCalledOnce();
    expect(controller.redo).toHaveBeenCalledOnce();
  });

  it("marks canUndo true and canRedo false as soon as its own UndoableEditSupport listener fires — independent of HomeController.getView() ever having run (see ADR-0001)", () => {
    let capturedListener: UndoableEditListener | undefined;
    const controller = mockController({
      getUndoableEditSupport: () => ({
        addUndoableEditListener: (listener) => {
          capturedListener = listener;
        },
      }),
    });
    const { undoRedo } = createUndoRedoController(controller);
    const listener = vi.fn();
    undoRedo.subscribe(listener);

    capturedListener?.undoableEditHappened(undefined);

    expect(undoRedo.canUndo()).toBe(true);
    expect(undoRedo.canRedo()).toBe(false);
    expect(undoRedo.isClean()).toBe(false);
    expect(listener).toHaveBeenCalledOnce();
  });

  it("markClean() clears isClean() without touching canUndo/canRedo (docs/adr/0012's new baseline)", () => {
    let capturedListener: UndoableEditListener | undefined;
    const controller = mockController({
      getUndoableEditSupport: () => ({
        addUndoableEditListener: (listener) => {
          capturedListener = listener;
        },
      }),
    });
    const { undoRedo } = createUndoRedoController(controller);

    capturedListener?.undoableEditHappened(undefined);
    expect(undoRedo.isClean()).toBe(false);

    undoRedo.markClean();

    expect(undoRedo.isClean()).toBe(true);
    expect(undoRedo.canUndo()).toBe(true);
  });

  it("markClean() notifies subscribers", () => {
    const { undoRedo } = createUndoRedoController(mockController());
    const listener = vi.fn();
    undoRedo.subscribe(listener);

    undoRedo.markClean();

    expect(listener).toHaveBeenCalledOnce();
  });

  it("a further edit after markClean() marks it dirty again", () => {
    let capturedListener: UndoableEditListener | undefined;
    const controller = mockController({
      getUndoableEditSupport: () => ({
        addUndoableEditListener: (listener) => {
          capturedListener = listener;
        },
      }),
    });
    const { undoRedo } = createUndoRedoController(controller);

    capturedListener?.undoableEditHappened(undefined);
    undoRedo.markClean();
    capturedListener?.undoableEditHappened(undefined);

    expect(undoRedo.isClean()).toBe(false);
  });
});

describe("isUndoShortcut", () => {
  it("matches Cmd+Z on Mac", () => {
    expect(isUndoShortcut({ key: "z", metaKey: true, ctrlKey: false, shiftKey: false }, true)).toBe(true);
  });

  it("does not match Ctrl+Z on Mac", () => {
    expect(isUndoShortcut({ key: "z", metaKey: false, ctrlKey: true, shiftKey: false }, true)).toBe(false);
  });

  it("matches Ctrl+Z on non-Mac", () => {
    expect(isUndoShortcut({ key: "z", metaKey: false, ctrlKey: true, shiftKey: false }, false)).toBe(true);
  });

  it("does not match Cmd/Ctrl+Shift+Z (that's redo)", () => {
    expect(isUndoShortcut({ key: "z", metaKey: true, ctrlKey: false, shiftKey: true }, true)).toBe(false);
    expect(isUndoShortcut({ key: "z", metaKey: false, ctrlKey: true, shiftKey: true }, false)).toBe(false);
  });

  it("does not match a bare Z with no modifier", () => {
    expect(isUndoShortcut({ key: "z", metaKey: false, ctrlKey: false, shiftKey: false }, true)).toBe(false);
  });
});

describe("isRedoShortcut", () => {
  it("matches Cmd+Shift+Z on Mac", () => {
    expect(isRedoShortcut({ key: "Z", metaKey: true, ctrlKey: false, shiftKey: true }, true)).toBe(true);
  });

  it("does not match Ctrl+Y on Mac (no such alias)", () => {
    expect(isRedoShortcut({ key: "y", metaKey: false, ctrlKey: true, shiftKey: false }, true)).toBe(false);
  });

  it("matches Ctrl+Shift+Z on non-Mac", () => {
    expect(isRedoShortcut({ key: "z", metaKey: false, ctrlKey: true, shiftKey: true }, false)).toBe(true);
  });

  it("matches Ctrl+Y on non-Mac", () => {
    expect(isRedoShortcut({ key: "y", metaKey: false, ctrlKey: true, shiftKey: false }, false)).toBe(true);
  });

  it("does not match Cmd+Z alone on Mac (that's undo)", () => {
    expect(isRedoShortcut({ key: "z", metaKey: true, ctrlKey: false, shiftKey: false }, true)).toBe(false);
  });
});

describe("isEditableElementFocused", () => {
  it("is false for no focused element", () => {
    expect(isEditableElementFocused(null)).toBe(false);
  });

  it("is true for a textarea", () => {
    expect(isEditableElementFocused({ tagName: "TEXTAREA" })).toBe(true);
  });

  it("is true for a text input", () => {
    expect(isEditableElementFocused({ tagName: "INPUT", type: "text" })).toBe(true);
  });

  it("is true for a number input", () => {
    expect(isEditableElementFocused({ tagName: "INPUT", type: "number" })).toBe(true);
  });

  it("is false for a checkbox input", () => {
    expect(isEditableElementFocused({ tagName: "INPUT", type: "checkbox" })).toBe(false);
  });

  it("is false for a button", () => {
    expect(isEditableElementFocused({ tagName: "BUTTON" })).toBe(false);
  });
});
