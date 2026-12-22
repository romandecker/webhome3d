/**
 * Simple own models for the plan objects that the conversion adds. Each model is
 * one OBJ file in one colour. SweetHome3D scales a model to the size of the
 * piece. Units are centimetres, y is up and the front is +z.
 */
import { crc32, deflateSync } from "node:zlib";

export interface Model {
  obj: string;
  width: number;
  depth: number;
  height: number;
  /** AARRGGBB, as in Home.xml. */
  color: string;
  /** Moves the centre of the piece from the old position, before rotation. */
  offsetY: number;
  /** A plain box, because there is no model for the type. */
  placeholder: boolean;
}

type Box = [x: number, z: number, width: number, depth: number, bottom: number, top: number];

/** Boxes are given by their centre in x and z. */
function model(color: string, boxes: Box[]): Model {
  const lines: string[] = [];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let vertices = 0;
  for (const [x, z, width, depth, bottom, top] of boxes) {
    const low = [x - width / 2, bottom, z - depth / 2];
    const high = [x + width / 2, top, z + depth / 2];
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i]!, low[i]!);
      max[i] = Math.max(max[i]!, high[i]!);
    }
    for (let corner = 0; corner < 8; corner++) {
      const vertex = [0, 1, 2].map((axis) => (corner & (1 << axis) ? high[axis] : low[axis]));
      lines.push(`v ${vertex.join(" ")}`);
    }
    // Counter-clockwise from outside. Corner bits: 1 = x, 2 = y, 4 = z.
    for (const face of [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]]) {
      lines.push(`f ${face.map((corner) => vertices + corner + 1).join(" ")}`);
    }
    vertices += 8;
  }
  const [width, height, depth] = [0, 1, 2].map((i) => Math.round(max[i]! - min[i]!)) as [number, number, number];
  return {
    obj: lines.join("\n") + "\n",
    width,
    depth,
    height,
    color,
    offsetY: Math.round((max[2]! + min[2]!) / 2),
    placeholder: false,
  };
}

function diningTable(): Model {
  const boxes: Box[] = [[0, 0, 200, 95, 72, 76]];
  for (const x of [-88, 88]) for (const z of [-38, 38]) boxes.push([x, z, 6, 6, 0, 72]);
  for (const x of [-60, 2, 62]) {
    for (const side of [-1, 1]) {
      boxes.push([x, side * 72, 48, 46, 0, 47]);
      boxes.push([x, side * 93, 48, 4, 47, 91]);
    }
  }
  return model("FF8E6F4E", boxes);
}

/** An L-shaped sofa with a low table. */
function lounge(): Model {
  return model("FFB8B0A0", [
    [0, -50, 220, 80, 0, 42],
    [-70, 60, 80, 150, 0, 42],
    [0, -92, 220, 6, 42, 80],
    [-107, 25, 6, 220, 42, 80],
    [45, 45, 90, 60, 0, 38],
  ]);
}

/** The front is +x. */
function car(): Model {
  const boxes: Box[] = [
    [0, 0, 412, 176, 30, 98],
    [-45, 0, 230, 150, 98, 150],
  ];
  for (const x of [-128, 128]) for (const z of [-80, 80]) boxes.push([x, z, 66, 20, 0, 66]);
  return model("FF7E2F2B", boxes);
}

/** A round lid, built from strips. */
function cover(): Model {
  const boxes: Box[] = [];
  for (let z = -35; z <= 35; z += 10) {
    boxes.push([0, z, 2 * Math.round(Math.sqrt(40 ** 2 - z ** 2)), 10, 0, 5]);
  }
  return model("FF8F918F", boxes);
}

export function modelFor(type: string, width = 50, depth = 50, height = 100): Model {
  switch (type) {
    case "diningTable":
      return diningTable();
    case "lounge":
      return lounge();
    case "car":
      return car();
    case "cover":
      return cover();
    default:
      return { ...model("FFC9B9A2", [[0, 0, width, depth, 0, height]]), placeholder: true };
  }
}

/** A one-colour PNG, for the icon in the furniture list of SweetHome3D. */
export function iconFor(color: string): Buffer {
  const size = 32;
  const rgb = Buffer.from(color.slice(2), "hex");
  const row = Buffer.concat([Buffer.from([0]), ...Array<Buffer>(size).fill(rgb)]);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // colour type RGB
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const frame = Buffer.alloc(8);
    frame.writeUInt32BE(data.length, 0);
    frame.writeUInt32BE(crc32(body), 4);
    return Buffer.concat([frame.subarray(0, 4), body, frame.subarray(4)]);
  };
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(Array<Buffer>(size).fill(row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
