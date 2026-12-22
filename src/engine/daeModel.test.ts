// Issue #41: .dae models showed as a red box. This test loads a small model
// through ModelManager, the same way that 3D and Garden view do.
import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import { ModelManager } from "sweethome3dts/ModelManager";
import { URLContent, ZIPTools } from "sweethome3dts/URLContent";
import {
  Group3D,
  Link3D,
  Shape3D,
  TransformGroup3D,
  type Node3D,
} from "sweethome3dts/scene3d";
import { mat4, vec3 } from "gl-matrix";
import { CRATE_DAE, WOOD_PNG_BASE64 } from "./testModels/crateDae.ts";

vi.hoisted(() => {
  const globals = globalThis as unknown as Record<string, unknown>;
  globals["window"] = globalThis;
  globals["Image"] = class {
    src = "";
  };
});

await import("./modelLoaderCompat.ts");

function load(entries: Record<string, string>): Promise<Node3D> {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(entries)) {
    zip.file(name, content, { binary: true });
  }
  vi.spyOn(ZIPTools, "getZIP").mockImplementation((_url, _sync, observer) =>
    observer.zipReady(zip),
  );
  return new Promise((resolve, reject) => {
    ModelManager.getInstance().load(new URLContent("jar:blob:plan!/1/model.dae"), true, {
      modelLoaded: resolve,
      modelError: (error: unknown) => reject(new Error(String(error))),
      progression: () => {},
    });
  });
}

/** All shapes, with their vertices in the coordinates of the loaded model. */
function shapesOf(node: Node3D, transform = mat4.create()) {
  const shapes: { shape: Shape3D; points: number[][] }[] = [];
  if (node instanceof Group3D) {
    let childTransform = transform;
    if (node instanceof TransformGroup3D) {
      const local = mat4.create();
      node.getTransform(local);
      childTransform = mat4.mul(mat4.create(), transform, local);
    }
    for (const child of node.getChildren()) shapes.push(...shapesOf(child, childTransform));
  } else if (node instanceof Link3D) {
    shapes.push(...shapesOf(node.getSharedGroup(), transform));
  } else if (node instanceof Shape3D) {
    const points = node.getGeometries().flatMap((geometry) =>
      (geometry as unknown as { vertices: vec3[] }).vertices.map((vertex) =>
        Array.from(vec3.transformMat4(vec3.create(), vertex, transform)),
      ),
    );
    shapes.push({ shape: node, points });
  }
  return shapes;
}

function extent(points: number[][]) {
  return [0, 1, 2].map((axis) => {
    const values = points.map((point) => point[axis]!);
    return [Math.min(...values), Math.max(...values)];
  });
}

function expectExtent(points: number[][], expected: [number, number][]) {
  extent(points).forEach(([min, max], axis) => {
    expect(min).toBeCloseTo(expected[axis]![0], 2);
    expect(max).toBeCloseTo(expected[axis]![1], 2);
  });
}

describe("a .dae model", () => {
  const files = {
    "1/model.dae": CRATE_DAE,
    "1/model/wood.png": atob(WOOD_PNG_BASE64),
  };

  it("loads in centimetres, with Y up and centred", async () => {
    const shapes = shapesOf(await load(files));

    // 40 x 20 x 10 inches with Z up is 101.6 wide, 25.4 high and 50.8 deep.
    expectExtent(
      shapes.flatMap(({ points }) => points),
      [
        [-50.8, 50.8],
        [-12.7, 12.7],
        [-25.4, 25.4],
      ],
    );
    // The top of the file (z = 10) is the top of the model, not its bottom.
    expectExtent(shapes[1]!.points, [
      [-50.8, 50.8],
      [12.7, 12.7],
      [-25.4, 25.4],
    ]);
  });

  it("keeps its colours and its texture", async () => {
    const [sides, top] = shapesOf(await load(files));

    const red = Array.from(sides!.shape.getAppearance()!.getDiffuseColor()!);
    [0.8, 0.1, 0.2].forEach((value, i) => expect(red[i]).toBeCloseTo(value, 4));

    const image = top!.shape.getAppearance()!.getTextureImage() as unknown as {
      url: string;
      src: string;
    };
    expect(image.url).toBe("jar:blob:plan!/1/model/wood.png");
    expect(image.src).toBe(`data:image/png;base64,${WOOD_PNG_BASE64}`);
    const geometry = top!.shape.getGeometries()[0] as unknown as {
      textureCoordinates: ArrayLike<number>[];
    };
    expect(geometry.textureCoordinates.map((uv) => Array.from(uv))).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]);
  });

  it("is still reported as unsupported when it is broken", async () => {
    await expect(load({ "1/model.dae": "<COLLADA version=" })).rejects.toThrow(
      "Unsupported 3D format",
    );
  });
});
