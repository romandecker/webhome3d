/** The small plan in the corner, with the plot, the ground and the large things. */
import type { Point } from "../gardenData.ts";
import { boundsOf } from "../geometry.ts";
import type { FullPlant } from "../plants.ts";
import type { Site, StageSite } from "../site.ts";

/** The part of the plan that the map shows, in cm. */
export interface MapFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

const WIDTH_PX = 396;
const SURFACE_COLORS: Record<string, string> = {
  gravel: "#d2ccbd",
  crushedStone: "#c4beb0",
  paving: "#bdb9b1",
  slabs: "#dedbd2",
  concrete: "#cfcfca",
  terraceTiles: "#d5c8b3",
};

export function mapFrame(site: Site): MapFrame {
  const { minX, minY, maxX, maxY } = boundsOf(site.boundary);
  const margin = Math.max(maxX - minX, maxY - minY) * 0.04;
  let width = maxX - minX + 2 * margin;
  let height = maxY - minY + 2 * margin;
  // Not too narrow and not too tall, so that it stays a small card.
  width = Math.max(width, height / 1.4);
  height = Math.max(height, width / 1.4);
  return { x: (minX + maxX - width) / 2, y: (minY + maxY - height) / 2, width, height };
}

export function paintMap(
  canvas: HTMLCanvasElement,
  site: Site,
  stage: StageSite,
  plants: Map<string, FullPlant>,
  frame: MapFrame,
): void {
  const scale = WIDTH_PX / frame.width;
  canvas.width = WIDTH_PX;
  canvas.height = Math.round(frame.height * scale);
  const context = canvas.getContext("2d")!;
  context.setTransform(scale, 0, 0, scale, -frame.x * scale, -frame.y * scale);
  const outline = (points: readonly Point[]): void => {
    context.beginPath();
    for (const point of points) context.lineTo(...point);
    context.closePath();
  };
  const fill = (points: readonly Point[], color: string): void => {
    outline(points);
    context.fillStyle = color;
    context.fill();
  };

  fill(site.boundary, "#9dbb72");
  for (const room of site.plan.rooms) {
    const ground = stage.grounds.get(room.id)!;
    if (ground.kind === "bed") fill(room.points, "#7a6a92");
    else if (ground.kind === "slab") fill(room.points, SURFACE_COLORS[ground.surface]!);
    else if (ground.kind === "floor") fill(room.points, "#cfcfca");
    else if (ground.kind === "paint" && ground.paint !== "lawn") {
      const { paint } = ground;
      fill(
        room.points,
        typeof paint === "object"
          ? `#${(paint.color & 0xffffff).toString(16).padStart(6, "0")}`
          : (SURFACE_COLORS[paint] ?? "#8a7560"),
      );
    }
  }
  for (const building of site.buildings) fill(building, "#fbfaf6");
  context.lineWidth = 3 / scale;
  context.strokeStyle = "#3b4a3a";
  outline(site.boundary);
  context.stroke();

  for (const piece of site.plan.pieces) {
    const look = stage.looks.get(piece.id)!;
    if (look.kind !== "plant" && look.kind !== "garden") continue;
    context.save();
    context.translate(piece.x, piece.y);
    if (look.kind === "plant") {
      const plant = plants.get(look.species);
      context.fillStyle = look.species === "Fächerahorn" ? "#c0492f" : "#4f7d3a";
      context.globalAlpha = 0.85;
      context.beginPath();
      context.arc(0, 0, ((plant ? piece.width : 100) / 2) * look.scale, 0, Math.PI * 2);
      context.fill();
    } else {
      context.fillStyle = "#5b5148";
      context.rotate(piece.angle);
      if (look.type === "trampoline" || look.type === "clothesDryer") {
        context.globalAlpha = 0.55;
        context.beginPath();
        context.arc(0, 0, look.width / 2, 0, Math.PI * 2);
        context.fill();
      } else context.fillRect(-look.width / 2, -look.depth / 2, look.width, look.depth);
    }
    context.restore();
  }
}
