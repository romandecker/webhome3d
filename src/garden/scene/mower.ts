/** The body of the robot mower. Front to +z, in metres. */
import * as THREE from "three";
import { box, cylinder, group, mesh, type Kit } from "./kit.ts";

export function buildMower(kit: Kit): THREE.Group {
  const shell = mesh(
    new THREE.SphereGeometry(0.27, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    kit.material("#30363a"),
    0,
    0.07,
    0,
  );
  shell.scale.set(1, 0.6, 1.25);
  const result = group(shell, box(0.1, 0.03, 0.2, kit.material("#e06a2a"), 0, 0.22, 0));
  for (const x of [-0.24, 0.24]) {
    const wheel = cylinder(0.1, 0.1, 0.06, kit.material("#17191b"), x, 0.1, -0.1, 18);
    wheel.rotation.z = Math.PI / 2;
    result.add(wheel);
  }
  // It moves, but shadows are drawn only now and then.
  result.traverse((object) => {
    object.receiveShadow = true;
  });
  return result;
}

/** The materials are those of the kit, so only the shapes are its own. */
export function disposeMower(body: THREE.Group): void {
  body.traverse((object) => {
    if (object instanceof THREE.Mesh) object.geometry.dispose();
  });
}
