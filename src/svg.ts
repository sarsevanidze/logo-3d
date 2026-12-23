import { SVGPathData, SVGPathDataTransformer as T } from 'svg-pathdata';

export type Point = [number, number];
export type Ring = Point[];

export interface Shape {
  color: string;
  layer: string;
  /** outer ring is counter-clockwise, holes are clockwise (y axis points up) */
  outer: Ring;
  holes: Ring[];
}

const SEGMENT = 0.3; // target length of a flattened curve segment, in SVG units
const MIN_EDGE = 0.08;

function cubic(a: Point, b: Point, c: Point, d: Point, out: Ring): void {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1]) + Math.hypot(d[0] - c[0], d[1] - c[1]);
  const steps = Math.min(48, Math.max(3, Math.ceil(length / SEGMENT)));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    out.push([
      w[0] * a[0] + w[1] * b[0] + w[2] * c[0] + w[3] * d[0],
      w[0] * a[1] + w[1] * b[1] + w[2] * c[1] + w[3] * d[1],
    ]);
  }
}

function pathToRings(d: string): Ring[] {
  const { commands } = new SVGPathData(d).toAbs().transform(T.NORMALIZE_HVZ()).transform(T.NORMALIZE_ST()).transform(T.QT_TO_C()).aToC();
  const rings: Ring[] = [];
  let ring: Ring = [];
  let start: Point = [0, 0];
  let pen: Point = [0, 0];
  const flush = () => {
    if (ring.length > 2) rings.push(ring);
    ring = [];
  };

  for (const cmd of commands) {
    if (cmd.type === SVGPathData.MOVE_TO) {
      flush();
      start = pen = [cmd.x, cmd.y];
      ring = [pen];
    } else if (cmd.type === SVGPathData.LINE_TO) {
      if (!ring.length) ring = [pen];
      pen = [cmd.x, cmd.y];
      ring.push(pen);
    } else if (cmd.type === SVGPathData.CURVE_TO) {
      if (!ring.length) ring = [pen];
      const end: Point = [cmd.x, cmd.y];
      cubic(pen, [cmd.x1, cmd.y1], [cmd.x2, cmd.y2], end, ring);
      pen = end;
    } else if (cmd.type === SVGPathData.CLOSE_PATH) {
      flush();
      pen = start;
    }
  }
  flush();
  return rings;
}

export function area(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

/** drops near-duplicate neighbours, including a closing point equal to the first one */
function clean(ring: Ring): Ring {
  const out: Ring = [];
  for (const p of ring) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > MIN_EDGE) out.push(p);
  }
  while (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= MIN_EDGE) out.pop();
  return out;
}

function contains(ring: Ring, [x, y]: Point): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function parseSvg(source: string): { width: number; height: number; shapes: Shape[] } {
  const svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
  const [, , width, height] = svg.getAttribute('viewBox')!.split(/\s+/).map(Number);
  const shapes: Shape[] = [];

  for (const path of svg.querySelectorAll('path')) {
    // only translate() is used by this logo
    const match = path.closest('g')?.getAttribute('transform')?.match(/translate\(([\d.-]+)[ ,]+([\d.-]+)\)/);
    const tx = match ? Number(match[1]) : 0;
    const ty = match ? Number(match[2]) : 0;

    // move to a centred, y-up coordinate system
    const rings = pathToRings(path.getAttribute('d')!)
      .map((ring) => clean(ring.map(([x, y]): Point => [x + tx - width / 2, height / 2 - (y + ty)])))
      .filter((ring) => ring.length > 2);

    // even-odd fill: a ring nested inside an odd number of rings is a hole
    const depth = rings.map((ring) => rings.filter((other) => other !== ring && contains(other, ring[0])).length);

    rings.forEach((ring, i) => {
      if (depth[i] % 2) return;
      const holes = rings
        .filter((hole, j) => depth[j] === depth[i] + 1 && contains(ring, hole[0]))
        .map((hole) => (area(hole) > 0 ? [...hole].reverse() : hole));
      shapes.push({
        color: path.getAttribute('fill')!,
        layer: path.getAttribute('data-layer') ?? 'default',
        outer: area(ring) < 0 ? [...ring].reverse() : ring,
        holes,
      });
    });
  }
  return { width, height, shapes };
}
