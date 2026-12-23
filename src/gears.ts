import type { Point, Ring, Shape } from './svg';

const TAU = Math.PI * 2;

export const circle = (radius: number, segments = 32, cx = 0, cy = 0): Ring =>
  Array.from({ length: segments }, (_, i): Point => [cx + radius * Math.cos((i / segments) * TAU), cy + radius * Math.sin((i / segments) * TAU)]);

const shape = (outer: Ring, holes: Ring[] = []): Shape => ({
  color: '',
  layer: '',
  outer,
  holes: holes.map((hole) => [...hole].reverse()), // holes run clockwise
});

export const disc = (radius: number): Shape => shape(circle(radius));
export const ring = (outer: number, inner: number): Shape => shape(circle(outer, 48), [circle(inner, 48)]);

/** a sector of an annulus, used for the windows between spokes */
function sector(from: number, to: number, inner: number, outer: number): Ring {
  const arc = (r: number, a: number, b: number) =>
    Array.from({ length: 7 }, (_, i): Point => {
      const angle = a + ((b - a) * i) / 6;
      return [r * Math.cos(angle), r * Math.sin(angle)];
    });
  return [...arc(outer, from, to), ...arc(inner, to, from)];
}

/** spur gear with a tooth centred on angle 0; the pitch radius is teeth * module / 2 */
export function gear(teeth: number, module: number, spokes = 5): Shape {
  const pitch = (teeth * module) / 2;
  const tip = pitch + module * 0.85;
  const root = pitch - module;
  const step = TAU / teeth;
  const outline: Ring = [];
  for (let i = 0; i < teeth; i++) {
    for (const [offset, r] of [[-0.32, root], [-0.15, tip], [0.15, tip], [0.32, root]]) {
      const angle = (i + offset) * step;
      outline.push([r * Math.cos(angle), r * Math.sin(angle)]);
    }
  }
  const windows = Array.from({ length: spokes }, (_, i) => {
    const gap = 0.16;
    return sector((i / spokes) * TAU + gap, ((i + 1) / spokes) * TAU - gap, root * 0.34, root * 0.76);
  });
  return shape(outline, windows);
}

/** flat Archimedean spiral strip */
export function spiral(inner: number, outer: number, turns: number, width: number): Shape {
  const steps = turns * 40;
  const side = (offset: number) =>
    Array.from({ length: steps + 1 }, (_, i): Point => {
      const t = i / steps;
      const r = inner + (outer - inner) * t + offset;
      return [r * Math.cos(t * turns * TAU), r * Math.sin(t * turns * TAU)];
    });
  return shape([...side(width / 2), ...side(-width / 2).reverse()].reverse());
}

/** tapered watch hand pointing up, pivot at the origin */
export const hand = (length: number, width: number, tail: number): Shape =>
  shape([[-width / 2, -tail], [width / 2, -tail], [width / 2, 0], [width * 0.18, length], [-width * 0.18, length], [-width / 2, 0]]);
