import { Container3D, type Geometry3D, type Material3D, Mesh3D } from '@pixi/3d';
import earcut from 'earcut';
import { extrude } from './extrude';
import { gear } from './gears';
import type { Point, Shape } from './svg';

/** evenly distributed random points inside a shape */
function sample(shape: Shape, count: number): Point[] {
  const points = [shape.outer, ...shape.holes].flat();
  const holes: number[] = [];
  let offset = shape.outer.length;
  for (const hole of shape.holes) {
    holes.push(offset);
    offset += hole.length;
  }
  const indices = earcut(points.flat(), holes);
  const triangles: { a: Point; b: Point; c: Point; total: number }[] = [];
  let total = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]];
    total += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    triangles.push({ a, b, c, total });
  }
  return Array.from({ length: count }, () => {
    const pick = Math.random() * total;
    const { a, b, c } = triangles.find((t) => t.total >= pick) ?? triangles[triangles.length - 1];
    let u = Math.random();
    let v = Math.random();
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    return [a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v, a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v];
  });
}

export interface Source {
  shape: Shape;
  material: Material3D;
  front: number;
  area: number;
  /** when the solid piece starts to form, in ms */
  solidAt: number;
}

interface Particle {
  mesh: Mesh3D;
  home: [number, number, number];
  from: [number, number, number];
  offset: [number, number, number];
  velocity: [number, number, number];
  energy: number;
  size: number;
  spin: number;
  delay: number;
  solidAt: number;
  own: Material3D;
  loose: Material3D;
  /** only some particles break loose under the cursor */
  reacts: boolean;
}

export const FLIGHT = 1800;
const REACH = 10;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (t: number) => Math.min(1, Math.max(0, t));

/** @param loose materials the gears take on when the cursor knocks them out of the logo */
export function createParticles(sources: Source[], count: number, loose: Material3D[]) {
  const node = new Container3D();
  const geometry: Geometry3D = extrude(gear(9, 0.22, 3), -0.2, 0.2, 0.04);
  const totalArea = sources.reduce((sum, s) => sum + s.area, 0);

  const particles: Particle[] = sources.flatMap(({ shape, material, front, area, solidAt }) =>
    sample(shape, Math.max(6, Math.round((area / totalArea) * count))).map(([x, y]): Particle => {
      const mesh = new Mesh3D({ geometry, material, castShadow: false });
      node.addChild(mesh);
      const angle = Math.random() * Math.PI * 2;
      const radius = 50 + Math.random() * 120;
      return {
        mesh,
        home: [x, y, front],
        from: [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius * 0.7, -80 + Math.random() * 220],
        offset: [0, 0, 0],
        velocity: [0, 0, 0],
        energy: 0,
        size: 0.6 + Math.random() * 0.8,
        spin: (Math.random() - 0.5) * 6,
        delay: Math.random() * 500,
        solidAt,
        own: material,
        loose: loose[Math.floor(Math.random() * loose.length)],
        reacts: Math.random() < 0.22,
      };
    }),
  );

  /**
   * @param elapsed ms since the intro started
   * @param pointer where the cursor's ray crosses the logo plane, or null
   */
  function update(elapsed: number, dt: number, pointer: Point | null): void {
    for (const p of particles) {
      const flight = smooth(clamp((elapsed - p.delay) / FLIGHT));
      const solid = clamp((elapsed - p.solidAt) / 500);
      const formed = solid >= 1;

      if (formed && pointer && p.reacts) {
        const dx = p.home[0] - pointer[0];
        const dy = p.home[1] - pointer[1];
        const distance = Math.hypot(dx, dy);
        if (distance < REACH) {
          const push = (1 - distance / REACH) * 340 * dt;
          p.velocity[0] += (dx / (distance || 1)) * push + p.spin * push * 0.12;
          p.velocity[1] += (dy / (distance || 1)) * push;
          p.velocity[2] += push * p.size * 1.3;
          p.energy = 1;
        }
      }

      for (let k = 0; k < 3; k++) {
        p.velocity[k] += (-p.offset[k] * 22 - p.velocity[k] * 4.5) * dt;
        p.offset[k] += p.velocity[k] * dt;
      }
      p.energy = Math.max(0, p.energy - dt * 0.55);

      const visible = Math.max(flight > 0 ? 1 - solid : 0, Math.min(1, p.energy * 1.6));
      p.mesh.visible = visible > 0.02;
      if (!p.mesh.visible) continue;

      const swirl = (1 - flight) * 30;
      p.mesh.position.set(
        p.from[0] + (p.home[0] - p.from[0]) * flight + p.offset[0] + Math.sin(flight * 6 + p.spin) * swirl,
        p.from[1] + (p.home[1] - p.from[1]) * flight + p.offset[1] + Math.cos(flight * 6 + p.spin) * swirl,
        p.from[2] + (p.home[2] - p.from[2]) * flight + p.offset[2],
      );
      const turn = elapsed * 0.001 * p.spin;
      p.mesh.rotation.set(turn * 0.7 * (1 - flight + p.energy), turn * (1 - flight + p.energy), turn);
      const material = formed ? p.loose : p.own;
      if (p.mesh.material !== material) p.mesh.material = material;
      const size = p.size * visible * (formed ? 1.7 : 1);
      p.mesh.scale.set(size, size, size);
    }
  }

  return { node, update };
}
