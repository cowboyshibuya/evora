import { useEffect, useRef } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import {
  CELL,
  HEIGHT,
  WIDTH,
  Halftone,
  density,
  hash,
  isWood,
  mark,
  toneOf,
} from "./halftone";

/*
 * The oak from `halftone.tsx`, drawn frame by frame for the sign-in panel and
 * the landing page.
 * It resolves from large pixels to printed marks, sways, and drops leaves
 * where the pointer brushes it. Reduced motion shows the printed oak instead.
 */

/** Matches the opacity of each tone in `.halftone-light`. */
const TONE_ALPHA = [0.85, 0.62, 0.42];
/** Pixel sizes, in cells, shown before the marks. */
const LEVELS = [8, 4, 2];
const LEVEL_MS = 130,
  SPREAD_MS = 850,
  GROUND = HEIGHT - 6,
  MAX_FALLING = 110,
  BRUSH = 62;

type Cell = {
  x: number;
  y: number;
  /** -1 is an empty cell, drawn only while it is part of a larger pixel. */
  tone: number;
  leaf: boolean;
  start: number;
  blocks: number[];
  /** When a dropped leaf begins to grow back. */
  regrow: number;
};
type Leaf = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tone: number;
  angle: number;
  spin: number;
  phase: number;
  floor: number;
  landed: number;
};

let grid: Cell[] | undefined;
function cells(): Cell[] {
  if (grid) return grid;
  const alphaAt = (x: number, y: number) => {
    const value = x < WIDTH && y < HEIGHT ? density(x, y) : 0;
    return value > 0 ? TONE_ALPHA[toneOf(value)] : 0;
  };
  const averages = new Map<string, number>();
  const average = (x: number, y: number, level: number) => {
    const size = level * CELL,
      left = Math.floor(x / size) * size,
      top = Math.floor(y / size) * size,
      key = `${level}:${left}:${top}`;
    let value = averages.get(key);
    if (value === undefined) {
      value = 0;
      for (let row = 0; row < level; row++)
        for (let column = 0; column < level; column++)
          value += alphaAt(left + column * CELL, top + row * CELL);
      averages.set(key, (value /= level * level));
    }
    return value;
  };
  const largest = LEVELS[0] * CELL;
  grid = [];
  for (let y = 0; y < HEIGHT; y += CELL)
    for (let x = 0; x < WIDTH; x += CELL) {
      const value = density(x, y),
        blocks = LEVELS.map((level) => average(x, y, level));
      if (!value && !blocks.some(Boolean)) continue;
      const column = Math.floor(x / largest),
        row = Math.floor(y / largest);
      // Grow from the foot of the trunk outwards, a little unevenly.
      const distance = Math.hypot(
        (column + 0.5) * largest - 330,
        (row + 0.5) * largest - HEIGHT,
      );
      grid.push({
        x,
        y,
        tone: value > 0 ? toneOf(value) : -1,
        leaf: value > 0 && !isWood(x, y),
        start:
          (distance / 640) * SPREAD_MS * 0.88 +
          hash(column + 3, row + 7) * SPREAD_MS * 0.12,
        blocks,
        regrow: 0,
      });
    }
  return grid;
}

function animate(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const tree = cells().map((cell) => ({ ...cell })),
    leaves = tree.filter((cell) => cell.leaf),
    falling: Leaf[] = [];
  let frame = 0,
    began = 0,
    previous = 0,
    nextLeaf = 0,
    visible = true,
    ratio = 1,
    scale = 0,
    left = 0,
    top = 0,
    color = "",
    sprites: HTMLCanvasElement[] = [];

  /** The whole tree leans together: still at the root, loosest at the crown. */
  const sway = (x: number, y: number, time: number) => {
    const height = Math.max(0, (HEIGHT - y) / HEIGHT);
    return (
      height ** 1.7 *
      (Math.sin(time / 1500) * 5 +
        Math.sin(time / 620 + x / 85 + y / 60) * 2.6 * height)
    );
  };

  /** Lands on a whole device pixel, so neighbors join without a seam. */
  const snap = (value: number, offset: number) =>
    (Math.round((value * scale + offset) * ratio) / ratio - offset) / scale;

  const drop = (cell: Cell, time: number, push = 0) => {
    if (falling.length >= MAX_FALLING || cell.regrow > time) return;
    falling.push({
      x: cell.x + sway(cell.x, cell.y, time),
      y: cell.y,
      vx: push + (Math.random() - 0.5) * 0.02,
      vy: 0.01 + Math.random() * 0.02,
      tone: cell.tone,
      angle: 0,
      spin: (Math.random() - 0.5) * 0.005,
      phase: Math.random() * Math.PI * 2,
      floor: GROUND - CELL + Math.random() * 6,
      landed: 0,
    });
    cell.regrow = time + 1800 + Math.random() * 2200;
  };

  const measure = () => {
    const { width, height } = canvas.getBoundingClientRect();
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    // The same fit as the printed oak: right and bottom aligned.
    scale = Math.min(width / WIDTH, height / HEIGHT);
    left = width - WIDTH * scale;
    top = height - HEIGHT * scale;
    color = getComputedStyle(canvas).color;
    sprites = TONE_ALPHA.map((_, tone) => {
      const sprite = document.createElement("canvas"),
        size = Math.max(1, Math.ceil(CELL * scale * ratio));
      sprite.width = sprite.height = size;
      const ink = sprite.getContext("2d")!;
      ink.scale(size / CELL, size / CELL);
      ink.fillStyle = color;
      ink.fill(new Path2D(mark(0, 0, tone)));
      return sprite;
    });
  };

  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    began ||= now;
    const time = now - began,
      // A hidden tab pauses frames; do not jump when it returns.
      step = Math.min(40, now - (previous || now));
    previous = now;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.setTransform(
      scale * ratio,
      0,
      0,
      scale * ratio,
      left * ratio,
      top * ratio,
    );
    context.fillStyle = color;
    for (const cell of tree) {
      const age = time - cell.start;
      if (age < 0) continue;
      const level = Math.floor(age / LEVEL_MS);
      if (level < LEVELS.length) {
        context.globalAlpha = cell.blocks[level];
        const x = snap(cell.x, left),
          y = snap(cell.y, top);
        context.fillRect(
          x,
          y,
          snap(cell.x + CELL, left) - x,
          snap(cell.y + CELL, top) - y,
        );
        continue;
      }
      if (cell.tone < 0 || cell.regrow > time) continue;
      const grown = cell.regrow ? Math.min(1, (time - cell.regrow) / 700) : 1;
      // Sway eases in once the marks have settled.
      const wind = Math.min(1, (age - LEVEL_MS * LEVELS.length) / 1400),
        light = cell.leaf
          ? 1 + 0.16 * wind * Math.sin(time / 900 - cell.x / 70 + cell.y / 110)
          : 1,
        size = CELL * (0.4 + 0.6 * grown);
      context.globalAlpha = Math.min(1, TONE_ALPHA[cell.tone] * light) * grown;
      context.drawImage(
        sprites[cell.tone],
        cell.x + wind * sway(cell.x, cell.y, time) + (CELL - size) / 2,
        cell.y + (CELL - size) / 2,
        size,
        size,
      );
    }
    if (time > SPREAD_MS + 1400 && time > nextLeaf) {
      if (nextLeaf)
        drop(leaves[Math.floor(Math.random() * leaves.length)], time, 0.015);
      nextLeaf = time + 700 + Math.random() * 1300;
    }
    for (let index = falling.length - 1; index >= 0; index--) {
      const leaf = falling[index];
      if (!leaf.landed) {
        leaf.vy = Math.min(0.095, leaf.vy + 0.00006 * step);
        leaf.vx *= 0.985 ** (step / 16);
        leaf.x += (leaf.vx + Math.sin(time / 420 + leaf.phase) * 0.035) * step;
        leaf.y += leaf.vy * step;
        leaf.angle += (leaf.spin + Math.cos(time / 420) * 0.0012) * step;
        if (leaf.y >= leaf.floor) leaf.landed = time;
      }
      const rest = leaf.landed ? time - leaf.landed : 0;
      if (rest > 2600) {
        falling.splice(index, 1);
        continue;
      }
      context.save();
      context.globalAlpha =
        Math.min(1, TONE_ALPHA[leaf.tone] + 0.2) *
        (1 - Math.max(0, rest - 1400) / 1200);
      context.translate(leaf.x + CELL / 2, leaf.y + CELL / 2);
      context.rotate(leaf.angle);
      context.drawImage(sprites[leaf.tone], -CELL / 2, -CELL / 2, CELL, CELL);
      context.restore();
    }
  };

  /** Leaves near the pointer come loose, pushed the way it is moving. */
  const brush = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect(),
      x = (event.clientX - box.left - left) / scale,
      y = (event.clientY - box.top - top) / scale,
      time = performance.now() - began,
      tap = event.type === "pointerdown",
      travel = Math.hypot(event.movementX, event.movementY);
    if (!began || time < SPREAD_MS + 500 || (!tap && !travel)) return;
    const chance = tap ? 0.3 : Math.min(0.09, 0.012 + travel * 0.003);
    for (const cell of leaves) {
      const near = Math.hypot(cell.x - x, cell.y - y);
      if (near < BRUSH && Math.random() < chance * (1 - near / BRUSH))
        drop(cell, time, Math.max(-0.12, Math.min(0.12, event.movementX / 90)));
    }
  };

  const observer = new ResizeObserver(() => {
    measure();
    cancelAnimationFrame(frame);
    // The panel is hidden on small screens; draw nothing there.
    if (scale > 0 && visible) frame = requestAnimationFrame(draw);
  });
  observer.observe(canvas);
  // Scrolled out of view, the tree rests.
  const viewport = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    cancelAnimationFrame(frame);
    if (scale > 0 && visible) frame = requestAnimationFrame(draw);
  });
  viewport.observe(canvas);
  canvas.addEventListener("pointermove", brush);
  canvas.addEventListener("pointerdown", brush);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    viewport.disconnect();
    canvas.removeEventListener("pointermove", brush);
    canvas.removeEventListener("pointerdown", brush);
  };
}

export function LivingTree() {
  const canvas = useRef<HTMLCanvasElement>(null),
    reduced = useReducedMotion();
  useEffect(() => {
    if (!reduced && canvas.current) return animate(canvas.current);
  }, [reduced]);
  if (reduced) return <Halftone tone="light" />;
  return <canvas ref={canvas} className="living-tree" aria-hidden="true" />;
}
