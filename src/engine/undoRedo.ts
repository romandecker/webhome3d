import { HomeView, type HomeController } from "sweethome3dts/SweetHome3D";

/**
 * Reactive undo/redo state derived purely from the setEnabled()/
 * setUndoRedoName() calls HomeController.undo()/redo() and its own
 * UndoableEditSupport listener make on our stubbed HomeView (see ADR-0010) —
 * never by reading the controller's private undoManager field directly (see
 * ADR-0001's rejected "drive the UndoManager directly" option).
 */
export interface UndoRedoController {
  canUndo(): boolean;
  canRedo(): boolean;
  // True once the plan is back at its "clean baseline" — originally the
  // plan's loaded state (see docs/adr/0001), and since docs/adr/0012, also
  // whatever state markClean() was last called at (a successful Drive
  // save). Every new edit sets this false; unwinding the real undo stack
  // all the way back to the load (setEnabled(UNDO, false)) also clears it,
  // matching pre-#31 behavior. Undoing past a saved baseline back toward the
  // original load is not specially detected — out of scope for the "happy
  // path" save this indicator was extended for.
  isClean(): boolean;
  undo(): void;
  redo(): void;
  /** Marks the current state as the new clean baseline — called after a successful Drive save (docs/adr/0012). */
  markClean(): void;
  subscribe(listener: () => void): () => void;
}

/**
 * Builds the minimal HomeView stub ADR-0010 calls for, plus the
 * UndoRedoController our app's UI reads from. One instance per mounted
 * HomeController — see WebHome3DViewFactory.createHomeView, the only place
 * this is constructed from.
 */
export function createUndoRedoController(controller: HomeController): {
  homeView: HomeView;
  undoRedo: UndoRedoController;
} {
  let canUndoFlag = false;
  let canRedoFlag = false;
  // Baseline-relative dirtiness (see UndoRedoController.isClean): tracked
  // separately from canUndoFlag so markClean() can clear it without
  // pretending the real undo stack is empty.
  let dirty = false;
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of listeners) listener();
  };

  const noop = (): undefined => undefined;

  const homeView: HomeView = {
    setEnabled(actionType, enabled) {
      if (actionType === HomeView.ActionType.UNDO) {
        canUndoFlag = enabled;
        dirty = enabled;
      } else if (actionType === HomeView.ActionType.REDO) {
        canRedoFlag = enabled;
      } else {
        return;
      }
      notify();
    },
    setUndoRedoName() {
      // Menu-item text for a desktop-style Edit menu this app has none of;
      // nothing reads it.
    },
    // The rest of the real HomeView interface (see vendor-types.d.ts) —
    // menus/dialogs/export/print this app's UI never triggers, but which
    // HomeController.enableDefaultActions() and its reactive listeners still
    // call unconditionally, so every one of them must at least exist.
    attachView: noop,
    confirmDeleteCatalogSelection: noop,
    confirmExit: noop,
    confirmOpenDamagedHome: noop,
    confirmReplaceFurnitureLibrary: noop,
    confirmReplaceLanguageLibrary: noop,
    confirmReplacePlugin: noop,
    confirmReplaceTexturesLibrary: noop,
    confirmSave: noop,
    confirmSaveNewerHome: noop,
    detachView: noop,
    exportToCSV: noop,
    exportToOBJ: noop,
    exportToSVG: noop,
    getClipboardItems: () => [],
    invokeLater: (runnable: unknown) => {
      if (typeof runnable === "function") runnable();
    },
    isClipboardEmpty: () => true,
    printToPDF: noop,
    setActionEnabled: noop,
    setTransferEnabled: noop,
    showAboutDialog: noop,
    showActionTipMessage: noop,
    showDeletedCamerasDialog: noop,
    showError: noop,
    showExportToCSVDialog: noop,
    showExportToOBJDialog: noop,
    showExportToSVGDialog: noop,
    showImportFurnitureLibraryDialog: noop,
    showImportLanguageLibraryDialog: noop,
    showImportTexturesLibraryDialog: noop,
    showMessage: noop,
    showNewHomeFromExampleDialog: noop,
    showOpenDialog: noop,
    showPrintDialog: noop,
    showPrintToPDFDialog: noop,
    showSaveDialog: noop,
    showStoreCameraDialog: noop,
    showUpdatesMessage: noop,
  };

  // The source of truth for "a new edit landed" (see ADR-0001: this must be
  // our own listener on getUndoableEditSupport(), not something contingent
  // on HomeController.getView() ever having run). HomeController's own
  // internal HomeController$8 listener — reachable only via addListeners(),
  // itself only reachable via getView() — does the equivalent setEnabled()
  // calls too once registered, but this app must not depend on that
  // happening; this listener alone is enough to keep canUndo/isClean correct.
  controller.getUndoableEditSupport().addUndoableEditListener({
    undoableEditHappened: () => {
      canUndoFlag = true;
      canRedoFlag = false;
      dirty = true;
      notify();
    },
  });

  const undoRedo: UndoRedoController = {
    canUndo: () => canUndoFlag,
    canRedo: () => canRedoFlag,
    isClean: () => !dirty,
    undo: () => controller.undo(),
    redo: () => controller.redo(),
    markClean: () => {
      dirty = false;
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };

  return { homeView, undoRedo };
}

/** Plain event shape the matchers below need — never a live KeyboardEvent. */
export interface ShortcutEvent {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
}

/** Cmd+Z (Mac) / Ctrl+Z (Windows/Linux) — see #20/#21. */
export function isUndoShortcut(event: ShortcutEvent, isMac: boolean): boolean {
  if (event.key.toLowerCase() !== "z" || event.shiftKey) return false;
  return isMac ? event.metaKey : event.ctrlKey;
}

/**
 * Cmd+Shift+Z (Mac) / Ctrl+Shift+Z or Ctrl+Y (Windows/Linux) — the Ctrl+Y
 * alias has no Mac equivalent (see #20/#21).
 */
export function isRedoShortcut(event: ShortcutEvent, isMac: boolean): boolean {
  const key = event.key.toLowerCase();
  if (isMac) {
    return event.metaKey && event.shiftKey && key === "z";
  }
  return event.ctrlKey && ((event.shiftKey && key === "z") || key === "y");
}

/** Plain shape so this stays DOM-free, like ShortcutEvent above. */
export interface FocusedElementLike {
  tagName: string;
  type?: string;
}

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "radio",
  "range",
  "reset",
  "submit",
]);

/**
 * Guards the undo/redo shortcut so it doesn't hijack a text/number field's
 * native undo (e.g. an object-inspector or settings-dialog input) — see #21.
 */
export function isEditableElementFocused(element: FocusedElementLike | null): boolean {
  if (!element) return false;
  const tag = element.tagName.toUpperCase();
  if (tag === "TEXTAREA") return true;
  if (tag !== "INPUT") return false;
  return !NON_TEXT_INPUT_TYPES.has((element.type ?? "text").toLowerCase());
}
