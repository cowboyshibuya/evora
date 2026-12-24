import { cn } from "@/lib/utils";

/*
 * Evora's one illustration: a cork oak, drawn from small printed marks.
 * Marks sit on a fixed grid and are merged into three paths, one for each tone.
 */
type Tones = [string, string, string];
export const CELL = 10,
  WIDTH = 640,
  HEIGHT = 520;

/** Repeatable value from 0 to 1, so the server and browser draw the same marks. */
export const hash = (x: number, y: number) => {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
};
const noise = (x: number, y: number) => {
  const column = Math.floor(x),
    row = Math.floor(y),
    ease = (v: number) => v * v * (3 - 2 * v),
    across = ease(x - column),
    down = ease(y - row),
    mix = (a: number, b: number, amount: number) => a + (b - a) * amount;
  return mix(
    mix(hash(column, row), hash(column + 1, row), across),
    mix(hash(column, row + 1), hash(column + 1, row + 1), across),
    down,
  );
};

/** The trunk and its two branches; every other mark is a leaf. */
export function isWood(x: number, y: number) {
  const trunk =
    y > 335 &&
    Math.abs(x - 330 - Math.sin(y / 70) * 9) < 13 + Math.max(0, y - 470) * 0.25;
  const branch =
    y > 270 &&
    y <= 385 &&
    (Math.abs(x - 330 - (385 - y) * 0.85) < 8 ||
      Math.abs(x - 326 + (385 - y) * 1.05) < 8);
  return trunk || branch;
}

/** How dark the oak is at a point; 0 leaves the cell empty. */
export function density(x: number, y: number) {
  if (isWood(x, y)) return 1;
  // Wide, uneven crowns: center x, center y, radius x, radius y.
  const crown = Math.max(
    ...[
      [325, 175, 190, 135],
      [165, 235, 125, 88],
      [495, 225, 120, 92],
      [250, 115, 120, 80],
      [410, 120, 125, 82],
    ].map(([cx, cy, rx, ry]) => 1 - Math.hypot((x - cx) / rx, (y - cy) / ry)),
  );
  const edge = crown + (noise(x / 26, y / 26) - 0.5) * 0.42;
  if (crown < 0 || edge < 0.06 || noise(x / 34 + 9, y / 24 + 4) < 0.24)
    return 0;
  // Light comes from the upper left; the underside is densest.
  return Math.min(
    1,
    Math.max(0.12, 0.2 + (x - 120) / 900 + (y - 60) / 420 + (edge - 0.3) * 0.3),
  );
}

export const toneOf = (value: number) =>
  value < 0.42 ? 0 : value < 0.72 ? 1 : 2;

/** The mark changes shape with density, like the cells of a printed screen. */
export function mark(x: number, y: number, tone: number) {
  if (tone === 0)
    return `M${x + 2} ${y}h4a2 2 0 0 1 2 2v2a4 4 0 0 1-4 4h-4v-4a4 4 0 0 1 2-4z`;
  if (tone === 1)
    return `M${x + 0.8} ${y + 4}a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0-6.4 0z`;
  return `M${x + 1} ${y + 7}v-6a6 6 0 0 1 6 6z`;
}

let drawn: Tones | undefined;
function draw(): Tones {
  if (drawn) return drawn;
  const tones: Tones = ["", "", ""];
  for (let y = 0; y < HEIGHT; y += CELL)
    for (let x = 0; x < WIDTH; x += CELL) {
      const value = density(x, y);
      if (value > 0) tones[toneOf(value)] += mark(x, y, toneOf(value));
    }
  return (drawn = tones);
}

export function Halftone({
  tone = "color",
  className,
}: {
  /** `light` sits on the brand color; `color` sits on a page or panel. */
  tone?: "light" | "color";
  className?: string;
}) {
  return (
    <svg
      className={cn("halftone", `halftone-${tone}`, className)}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="xMaxYMax"
      aria-hidden="true"
    >
      {draw().map((path, index) => (
        <path key={index} d={path} />
      ))}
    </svg>
  );
}

/** Fills the area under a chart line with the same printed marks. */
export function HalftoneFill({ id }: { id: string }) {
  return (
    <defs>
      <pattern
        id={id}
        width="7"
        height="7"
        patternUnits="userSpaceOnUse"
        className="halftone-fill"
      >
        <circle cx="3.5" cy="3.5" r="1.35" />
      </pattern>
    </defs>
  );
}
