import { describe, expect, it, vi } from "vitest";

// PlanComponent/HomeComponent3D transitively import vendor modules (e.g.
// Label3D.js) that touch `document` at module-load time, which the "node"
// vitest environment doesn't provide. Only createPlanView/createView3D need
// the real classes, and this test doesn't exercise either.
vi.mock("sweethome3dts/PlanComponent", () => ({ PlanComponent: class {} }));
vi.mock("sweethome3dts/HomeComponent3D", () => ({ HomeComponent3D: class {} }));

const { WebHome3DViewFactory } = await import("./viewFactory.js");

describe("WebHome3DViewFactory no-op dialog views", () => {
  const factory = new WebHome3DViewFactory("home-plan", "home-3d-view");

  it.each([
    ["createPolylineView", () => factory.createPolylineView()],
    ["createDimensionLineView", () => factory.createDimensionLineView()],
    ["createLabelView", () => factory.createLabelView()],
    ["createCompassView", () => factory.createCompassView()],
    ["createObserverCameraView", () => factory.createObserverCameraView()],
  ] as const)("%s returns a view whose displayView() is a no-op", (_name, createView) => {
    const view = createView();
    expect(() => view.displayView(null)).not.toThrow();
  });
});
