import "@flyskypie/j4ts-swingundo";
import { describe, expect, it } from "vitest";
import type { Home, UndoableEditSupport } from "sweethome3dts/SweetHome3D";
import { setPropertyUndoably } from "./propertyEdit.ts";

const swing = () => (globalThis as unknown as { javax: { swing: { undo: Record<string, new () => unknown> } } }).javax.swing.undo;

function setup() {
  const properties = new Map<string, string>([["data", "old"]]);
  const home = {
    getProperty: (name: string) => properties.get(name) ?? null,
    setProperty: (name: string, value: string | null) =>
      value === null ? properties.delete(name) : properties.set(name, value),
  } as unknown as Home;
  const manager = new (swing()["UndoManager"]!)() as {
    addEdit(edit: unknown): void;
    undo(): void;
    redo(): void;
    canUndo(): boolean;
    getUndoPresentationName(): string;
  };
  const support = { postEdit: (edit: unknown) => manager.addEdit(edit) } as unknown as UndoableEditSupport;
  return { home, manager, support };
}

describe("setPropertyUndoably", () => {
  it("sets the property, and undo and redo restore it", () => {
    const { home, manager, support } = setup();

    setPropertyUndoably(support, home, "data", "new");
    expect(home.getProperty("data")).toBe("new");
    expect(manager.getUndoPresentationName()).toContain("Undo");
    manager.undo();
    expect(home.getProperty("data")).toBe("old");
    manager.redo();
    expect(home.getProperty("data")).toBe("new");
  });

  it("removes a property that was not there before", () => {
    const { home, manager, support } = setup();

    setPropertyUndoably(support, home, "other", "value");
    manager.undo();

    expect(home.getProperty("other")).toBeNull();
    expect(manager.canUndo()).toBe(false);
  });
});
