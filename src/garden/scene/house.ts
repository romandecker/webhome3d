/** The parts of the house that the plan does not hold: roofs, canopies, panels, chimneys. */
import * as THREE from "three";
import type { House, Point } from "../gardenData.ts";
import { boundsOf, isInside, offsetOutline } from "../geometry.ts";
import type { Roof } from "../site.ts";
import { box, group, M, mesh, prism, scaleUv, sheet, type Kit } from "./kit.ts";

const TRIM = "#33383d";
const WHITE = "#f3f1ec";
/** The walls reach this far below the floor, down into the ground. In cm. */
const PLINTH = 90;
/** Depth of the raised edge around a flat roof, and width of that edge. In cm. */
const PARAPET = 22;
const PARAPET_WIDTH = 30;

function plaster(kit: Kit, color: string): THREE.Material {
  return kit.material(color, { map: kit.textures.plaster });
}

/** A metal strip along the edge of a flat roof. `top` in metres. */
function edgeTrim(kit: Kit, outline: readonly Point[], top: number, width: number): THREE.Group {
  const result = group();
  const metal = kit.material(TRIM);
  const middle = offsetOutline(outline, -width / 2 + 3);
  outline.forEach((a, i) => {
    const next = (i + 1) % outline.length;
    const b = outline[next]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // Each strip is as long as the wall, so that the corners stay covered.
    const across: Point = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
    const inwards = (middle[i]![0] - a[0]) * across[0] + (middle[i]![1] - a[1]) * across[1];
    const x = ((a[0] + b[0]) / 2 + across[0] * inwards) * M;
    const z = ((a[1] + b[1]) / 2 + across[1] * inwards) * M;
    const strip = box(length * M + 0.06, 0.1, width * M, metal, x, top, z);
    strip.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    result.add(strip);
  });
  return result;
}

export function buildRoof(kit: Kit, roof: Roof, facade: string): THREE.Group {
  const color = roof.color ?? facade;
  const inner = offsetOutline(roof.outline, -PARAPET_WIDTH);
  const top = roof.top * M;
  const wallTop = roof.wallTop * M;
  const gravel = kit.material("#d9d6cf", { map: kit.textures.gravel });
  const surface = sheet(roof.outline, top - (Math.min(PARAPET, roof.top - roof.wallTop) - 2) * M, gravel);
  scaleUv(surface.geometry, 0.8);
  const result = group(surface, edgeTrim(kit, roof.outline, top + 0.03, 42));
  if (roof.top - roof.wallTop > 1) {
    const band = prism(roof.outline, wallTop, top, plaster(kit, color), inner);
    scaleUv(band.geometry, 0.7);
    result.add(band);
  }
  // The ceiling also covers places without a room, and the plinth closes the
  // step down to the ground.
  result.add(sheet(roof.outline, wallTop + 0.006, kit.material("#f4f2ee", { emissive: "#2a2a28" }), true));
  const plinth = prism(offsetOutline(roof.outline, -0.3), -PLINTH * M, -0.006, plaster(kit, color),
    offsetOutline(roof.outline, -20));
  scaleUv(plinth.geometry, 0.7);
  result.add(plinth, sheet(roof.outline, -0.012, kit.material("#a9a8a4", { map: kit.textures.concrete })));
  return result;
}

export function buildCanopy(kit: Kit, canopy: NonNullable<House["canopies"]>[number]): THREE.Group {
  const body = prism(canopy.outline, canopy.bottom * M, canopy.top * M, plaster(kit, WHITE));
  scaleUv(body.geometry, 0.7);
  const roof = sheet(canopy.outline, canopy.top * M + 0.006, kit.material("#d9d6cf", { map: kit.textures.gravel }));
  return group(body, roof, edgeTrim(kit, canopy.outline, canopy.top * M + 0.02, 10));
}

/** Modules in columns, tilted a little. `roofTop` in cm. */
export function buildSolarPanels(
  kit: Kit,
  panels: NonNullable<House["solarPanels"]>[number],
  roofTop: number,
): THREE.InstancedMesh {
  const { minX, minY, maxY } = boundsOf(panels.outline);
  const inRow = Math.max(1, Math.floor(((maxY - minY) * M - 0.6) / 1.8));
  const geometry = new THREE.BoxGeometry(1, 0.04, 1.72);
  const modules = new THREE.InstancedMesh(geometry, kit.material("#141c2c", { roughness: 0.18, metalness: 0.5 }), panels.moduleCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < panels.moduleCount; i++) {
    dummy.position.set(
      (minX + 120) * M + Math.floor(i / inRow) * 1.9,
      roofTop * M + 0.06,
      (minY + 130) * M + (i % inRow) * 1.8,
    );
    dummy.rotation.set(0, 0, 0.2);
    dummy.updateMatrix();
    modules.setMatrixAt(i, dummy.matrix);
  }
  modules.computeBoundingSphere();
  return modules;
}

export function buildChimney(
  kit: Kit,
  chimney: NonNullable<House["chimneys"]>[number],
  roofTop: number,
): THREE.Mesh {
  return mesh(new THREE.BoxGeometry(0.5, 0.9, 0.5), kit.material("#9b9c9f"), chimney.x * M, roofTop * M + 0.35, chimney.y * M);
}

/** The top of the highest roof over a point, or of the highest roof at all. In cm. */
export function roofTopAt(roofs: readonly Roof[], x: number, y: number): number {
  const over = roofs.filter((roof) => isInside(roof.outline, x, y));
  return Math.max(0, ...(over.length > 0 ? over : roofs).map((roof) => roof.top));
}
