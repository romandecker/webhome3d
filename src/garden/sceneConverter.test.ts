import { describe, expect, it } from "vitest";
import { mat4, vec2, vec3 } from "gl-matrix";
import * as THREE from "three";
import {
  Appearance3D,
  Group3D,
  IndexedTriangleArray3D,
  Link3D,
  Shape3D,
  SharedGroup3D,
  TransformGroup3D,
} from "sweethome3dts/scene3d";
import { SceneConverter } from "./sceneConverter.ts";

function triangle(withUv = false, withNormals = true) {
  const vertices = [vec3.fromValues(0, 0, 0), vec3.fromValues(100, 0, 0), vec3.fromValues(0, 100, 0)];
  const uvs = [vec2.fromValues(0, 0), vec2.fromValues(1, 0), vec2.fromValues(0, 1)];
  const normals = [vec3.fromValues(0, 0, 1)];
  return new IndexedTriangleArray3D(
    vertices,
    [0, 1, 2],
    withUv ? uvs : [],
    withUv ? [0, 1, 2] : [],
    withNormals ? normals : [],
    withNormals ? [0, 0, 0] : [],
  );
}

function shape(appearance = new Appearance3D(), geometry = triangle()) {
  const result = new Shape3D();
  result.setAppearance(appearance);
  result.addGeometry(geometry);
  return result;
}

function meshesOf(converter: SceneConverter): THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] {
  return converter.build().children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[];
}

const positions = (mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>) =>
  Array.from(mesh.geometry.getAttribute("position").array);

describe("SceneConverter", () => {
  it("applies the nested transforms of the scene graph to the vertices", () => {
    const outer = new TransformGroup3D(mat4.fromTranslation(mat4.create(), vec3.fromValues(10, 0, 0)));
    const inner = new TransformGroup3D(mat4.fromScaling(mat4.create(), vec3.fromValues(2, 2, 2)));
    inner.addChild(shape());
    outer.addChild(inner);

    const converter = new SceneConverter();
    converter.add(outer);

    expect(positions(meshesOf(converter)[0]!)).toEqual([10, 0, 0, 210, 0, 0, 10, 200, 0]);
  });

  it("follows links to shared groups", () => {
    const shared = new SharedGroup3D();
    shared.addChild(shape());
    const group = new Group3D();
    group.addChild(new Link3D(shared));

    const converter = new SceneConverter();
    converter.add(group);

    expect(meshesOf(converter)).toHaveLength(1);
  });

  it("merges shapes that look the same into one mesh", () => {
    const converter = new SceneConverter();
    converter.add(shape());
    converter.add(shape());

    const meshes = meshesOf(converter);

    expect(meshes).toHaveLength(1);
    expect(meshes[0]!.geometry.getAttribute("position").count).toBe(6);
  });

  it("skips hidden appearances", () => {
    const appearance = new Appearance3D();
    appearance.setVisible(false);
    const converter = new SceneConverter();
    converter.add(shape(appearance));

    expect(meshesOf(converter)).toHaveLength(0);
  });

  it("takes color and transparency from the appearance", () => {
    const appearance = new Appearance3D();
    appearance.setDiffuseColor(vec3.fromValues(1, 0, 0));
    appearance.setTransparency(0.25);
    const converter = new SceneConverter();
    converter.add(shape(appearance));

    const material = meshesOf(converter)[0]!.material as THREE.MeshStandardMaterial;

    expect(material.color.getHex()).toBe(0xff0000);
    expect(material.opacity).toBeCloseTo(0.75);
    expect(material.transparent).toBe(true);
  });

  it("can ignore transparency, for walls that the plan shows see-through", () => {
    const appearance = new Appearance3D();
    appearance.setTransparency(0.5);
    const converter = new SceneConverter();
    converter.add(shape(appearance), { opaque: true });

    expect(meshesOf(converter)[0]!.material.transparent).toBe(false);
  });

  it("draws shapes without normals unlit, as the engine does", () => {
    const converter = new SceneConverter();
    converter.add(shape(new Appearance3D(), triangle(false, false)));

    expect(meshesOf(converter)[0]!.material).toBeInstanceOf(THREE.MeshBasicMaterial);
  });

  it("maps cull faces to material sides", () => {
    const none = new Appearance3D();
    none.setCullFace(Appearance3D.CULL_NONE);
    const front = new Appearance3D();
    front.setCullFace(Appearance3D.CULL_FRONT);
    const converter = new SceneConverter();
    converter.add(shape());
    converter.add(shape(none));
    converter.add(shape(front));

    const sides = meshesOf(converter).map((mesh) => mesh.material.side);

    expect(sides).toEqual([THREE.FrontSide, THREE.DoubleSide, THREE.BackSide]);
  });

  it("bakes generated texture coordinates and the texture transform into the uvs", () => {
    const image = { complete: true, naturalWidth: 2, naturalHeight: 2 };
    const appearance = new Appearance3D();
    appearance.setTextureImage(image);
    appearance.setTextureCoordinatesGeneration({
      planeS: [1, 0, 0, 0],
      planeT: [0, 1, 0, 0],
    });
    // Column-major 3x3: scale by 1/100.
    appearance.setTextureTransform([0.01, 0, 0, 0, 0.01, 0, 0, 0, 1]);
    const converter = new SceneConverter();
    converter.add(shape(appearance));

    const mesh = meshesOf(converter)[0]!;
    const material = mesh.material as THREE.MeshStandardMaterial;

    expect(Array.from(mesh.geometry.getAttribute("uv").array)).toEqual([0, 0, 1, 0, 0, 1]);
    expect(material.map?.image).toBe(image);
  });

  it("uploads a texture only after its image has loaded, and reports the change", () => {
    const listeners: (() => void)[] = [];
    const image = {
      complete: false,
      naturalWidth: 0,
      naturalHeight: 0,
      addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
    };
    const appearance = new Appearance3D();
    appearance.setTextureImage(image);
    let changes = 0;
    const converter = new SceneConverter(() => changes++);
    converter.add(shape(appearance, triangle(true)));
    const map = (meshesOf(converter)[0]!.material as THREE.MeshStandardMaterial).map!;
    const versionBefore = map.version;

    image.complete = true;
    image.naturalWidth = image.naturalHeight = 2;
    listeners.forEach((listener) => listener());

    expect(map.version).toBeGreaterThan(versionBefore);
    expect(changes).toBe(1);
  });
});
