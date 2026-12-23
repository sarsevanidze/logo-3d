import { Geometry3D } from '@pixi/3d';
import earcut from 'earcut';
import type { Point, Ring, Shape } from './svg';

const CREASE = Math.cos((35 * Math.PI) / 180); // smoother than this angle = smooth shading

const edgeNormal = (a: Point, b: Point): Point => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy) || 1;
  return [dy / length, -dx / length]; // points out of the solid
};

/** moves every vertex into the solid along its miter, to make room for the bevel */
function inset(ring: Ring, amount: number): Ring {
  return ring.map((p, i) => {
    const a = edgeNormal(ring[(i + ring.length - 1) % ring.length], p);
    const b = edgeNormal(p, ring[(i + 1) % ring.length]);
    const k = amount / Math.max(1 + a[0] * b[0] + a[1] * b[1], 0.6);
    return [p[0] - (a[0] + b[0]) * k, p[1] - (a[1] + b[1]) * k];
  });
}

/**
 * Builds a closed, bevelled prism from a 2D shape, spanning z = back .. front.
 */
export function extrude(shape: Shape, back: number, front: number, bevel: number): Geometry3D {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const vertex = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    const length = Math.hypot(nx, ny, nz) || 1;
    positions.push(x, y, z);
    normals.push(nx / length, ny / length, nz / length);
    return positions.length / 3 - 1;
  };

  const rings = [shape.outer, ...shape.holes];
  const caps = rings.map((ring) => inset(ring, bevel));

  // front and back faces
  const flat: number[] = [];
  const holeStarts: number[] = [];
  caps.forEach((ring, i) => {
    if (i) holeStarts.push(flat.length / 2);
    ring.forEach(([x, y]) => flat.push(x, y));
  });
  const triangles = earcut(flat, holeStarts);

  for (const [z, nz] of [[front, 1], [back, -1]]) {
    const base = positions.length / 3;
    for (let i = 0; i < flat.length; i += 2) vertex(flat[i], flat[i + 1], z, 0, 0, nz);
    for (let i = 0; i < triangles.length; i += 3) {
      let [a, b, c] = [triangles[i], triangles[i + 1], triangles[i + 2]];
      const cross = (flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1])
        - (flat[b * 2 + 1] - flat[a * 2 + 1]) * (flat[c * 2] - flat[a * 2]);
      if (cross * nz < 0) [b, c] = [c, b]; // counter-clockwise seen from outside
      indices.push(base + a, base + b, base + c);
    }
  }

  // side walls and bevels
  rings.forEach((ring, r) => {
    const cap = caps[r];
    const count = ring.length;
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const n = edgeNormal(ring[i], ring[j]);
      const smooth = (other: Point): Point =>
        n[0] * other[0] + n[1] * other[1] > CREASE ? [n[0] + other[0], n[1] + other[1]] : n;
      const ni = smooth(edgeNormal(ring[(i + count - 1) % count], ring[i]));
      const nj = smooth(edgeNormal(ring[j], ring[(j + 1) % count]));

      // [outline at i, outline at j, z, normal z], listed from back to front
      const rows: [Point, Point, number, number][] = [
        [cap[i], cap[j], back, -1],
        [ring[i], ring[j], back + bevel, 0],
        [ring[i], ring[j], front - bevel, 0],
        [cap[i], cap[j], front, 1],
      ];
      for (let k = 0; k < rows.length - 1; k++) {
        const [a0, b0, z0, up0] = rows[k];
        const [a1, b1, z1, up1] = rows[k + 1];
        // the bevel strips are flat at 45 degrees, the middle wall is vertical
        const nz = up0 + up1;
        const v0 = vertex(a0[0], a0[1], z0, ni[0], ni[1], nz * Math.hypot(...ni));
        const v1 = vertex(b0[0], b0[1], z0, nj[0], nj[1], nz * Math.hypot(...nj));
        const v2 = vertex(b1[0], b1[1], z1, nj[0], nj[1], nz * Math.hypot(...nj));
        const v3 = vertex(a1[0], a1[1], z1, ni[0], ni[1], nz * Math.hypot(...ni));
        indices.push(v0, v1, v2, v0, v2, v3);
      }
    }
  });

  return new Geometry3D({
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint32Array(indices),
  });
}
