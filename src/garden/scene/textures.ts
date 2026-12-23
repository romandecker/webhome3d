/**
 * The textures of Garden view. The files are part of the app, so they work
 * offline later. See public/license-texts/README.md for their origin.
 */
import * as THREE from "three";
import bark from "../assets/bark.jpg";
import boards from "../assets/boards.jpg";
import concrete from "../assets/concrete.jpg";
import crushedStone from "../assets/crushed-stone.jpg";
import gravel from "../assets/gravel.jpg";
import leafAsh from "../assets/leaf-ash.png";
import leafAspen from "../assets/leaf-aspen.png";
import leafMaple from "../assets/leaf-maple.png";
import paving from "../assets/paving.jpg";
import plaster from "../assets/plaster.jpg";
import slabs from "../assets/slabs.jpg";
import terraceTiles from "../assets/terrace-tiles.jpg";
import wood from "../assets/wood.jpg";
import { seededRandom } from "../geometry.ts";

const FILES = {
  bark,
  boards,
  concrete,
  crushedStone,
  gravel,
  leafAsh,
  leafAspen,
  leafMaple,
  paving,
  plaster,
  slabs,
  terraceTiles,
  wood,
};

export type Textures = Record<keyof typeof FILES | "lawn" | "mulch", THREE.Texture>;

/** Loads all textures. A file that fails stays white, so the view still opens. */
export async function loadTextures(anisotropy: number): Promise<Textures> {
  const loader = new THREE.TextureLoader();
  const prepare = (texture: THREE.Texture): THREE.Texture => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = anisotropy;
    return texture;
  };
  const loaded = await Promise.all(
    Object.entries(FILES).map(async ([name, url]) => {
      const texture = await loader.loadAsync(url).catch((error: unknown) => {
        console.warn(`Garden view: could not load the texture ${name}`, error);
        return new THREE.Texture();
      });
      return [name, prepare(texture)] as const;
    }),
  );
  return {
    ...(Object.fromEntries(loaded) as Record<keyof typeof FILES, THREE.Texture>),
    lawn: prepare(lawnTexture()),
    mulch: prepare(mulchTexture()),
  };
}

export function disposeTextures(textures: Textures): void {
  for (const texture of Object.values(textures)) texture.dispose();
}

/** Short strokes on a canvas that repeats without a seam. */
function strokes(
  size: number,
  background: string,
  count: number,
  seed: number,
  draw: (context: CanvasRenderingContext2D, random: () => number) => void,
): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d")!;
  context.fillStyle = background;
  context.fillRect(0, 0, size, size);
  const random = seededRandom(seed);
  for (let i = 0; i < count; i++) {
    const x = random() * size;
    const y = random() * size;
    const state = random() * 0x7fffffff;
    // Near an edge, the stroke also appears on the other side.
    for (const dx of x < 32 ? [0, size] : x > size - 32 ? [0, -size] : [0]) {
      for (const dy of y < 32 ? [0, size] : y > size - 32 ? [0, -size] : [0]) {
        context.save();
        context.translate(x + dx, y + dy);
        draw(context, seededRandom(state));
        context.restore();
      }
    }
  }
  return new THREE.CanvasTexture(canvas);
}

/** Grey blades. The ground shader gives them the colour of the season. */
function lawnTexture(): THREE.Texture {
  return strokes(512, "rgb(70,70,70)", 9000, 3, (context, random) => {
    const shade = Math.round(40 + 130 * random() ** 1.5);
    context.strokeStyle = `rgb(${shade},${shade},${shade})`;
    context.lineWidth = 1.2 + 1.6 * random();
    context.rotate(random() * Math.PI * 2);
    context.beginPath();
    context.moveTo(0, 0);
    context.quadraticCurveTo(3, 6, 6 * (random() - 0.5), 8 + 10 * random());
    context.stroke();
  });
}

/** Wood chips on dark soil. */
function mulchTexture(): THREE.Texture {
  const colors = ["#4f382b", "#5c4434", "#3f2c22", "#66503f", "#372720", "#705a47"];
  return strokes(512, "#2a1f19", 7000, 5, (context, random) => {
    context.rotate(random() * Math.PI);
    const length = 6 + 13 * random();
    const width = 2.5 + 5 * random();
    context.fillStyle = "rgba(0,0,0,0.45)";
    context.fillRect(-length / 2 + 2, -width / 2 + 2, length, width);
    context.fillStyle = colors[Math.floor(random() * colors.length)]!;
    context.beginPath();
    context.moveTo(-length / 2, -width / 2);
    context.lineTo(length / 2, -width / 3);
    context.lineTo(length / 3, width / 2);
    context.lineTo(-length / 2, width / 3);
    context.fill();
  });
}
