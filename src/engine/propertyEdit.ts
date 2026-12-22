import type { Home, UndoableEditSupport } from "sweethome3dts/SweetHome3D";

/** The base class of the engine edits. The swingundo package makes it a global. */
type EditClass = new () => { undo(): void; redo(): void };

/**
 * Sets a property of the plan as one edit of the plan's undo stack, so that
 * undo, redo, the modified note and Save treat it as any other edit.
 */
export function setPropertyUndoably(
  support: UndoableEditSupport,
  home: Home,
  name: string,
  value: string | null,
): void {
  const { AbstractUndoableEdit } = (
    globalThis as unknown as { javax: { swing: { undo: { AbstractUndoableEdit: EditClass } } } }
  ).javax.swing.undo;
  const before = home.getProperty(name);

  class PropertyEdit extends AbstractUndoableEdit {
    override undo(): void {
      super.undo();
      home.setProperty(name, before);
    }

    override redo(): void {
      super.redo();
      home.setProperty(name, value);
    }
  }

  home.setProperty(name, value);
  // The type of the app declares only what it listens to.
  (support as unknown as { postEdit(edit: object): void }).postEdit(new PropertyEdit());
}
