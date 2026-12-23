/** The parts of ez-tree (MIT, see public/license-texts/ez-tree.txt) that Garden view uses. */
import type * as THREE from "three";

export interface TreeOptions {
  seed: number;
  bark: { textured: boolean };
  branch: {
    levels: number;
    angle: Record<number, number>;
    children: Record<number, number>;
    force: { direction: { x: number; y: number; z: number }; strength: number };
    gnarliness: Record<number, number>;
    length: Record<number, number>;
    radius: Record<number, number>;
    sections: Record<number, number>;
    segments: Record<number, number>;
    start: Record<number, number>;
    taper: Record<number, number>;
    twist: Record<number, number>;
  };
  leaves: {
    billboard: string;
    angle: number;
    count: number;
    start: number;
    size: number;
    sizeVariance: number;
  };
}

export class Tree extends THREE.Group {
  options: TreeOptions;
  branchesMesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  leavesMesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  generate(): void;
}
