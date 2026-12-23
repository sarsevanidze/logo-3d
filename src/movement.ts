import { Container3D, Material3D, Mesh3D } from '@pixi/3d';
import { extrude } from './extrude';
import { disc, gear, hand, ring, spiral } from './gears';
import type { Shape } from './svg';

const TAU = Math.PI * 2;
const MODULE = 0.5;
const BEAT = 6; // ticks per second

const metal = (baseColor: string, roughness: number, metallic = 1) => new Material3D({ baseColor, roughness, metallic });

/** a skeleton watch movement with hands showing the local time, centred on the emblem's dial */
export function createMovement(cx: number, cy: number) {
  const node = new Container3D();
  node.position.set(cx, cy, 0);

  const gold = metal('#d9b676', 0.3);
  const steel = metal('#c9c9cc', 0.34);
  const dark = metal('#35353a', 0.28);
  const ruby = metal('#d0103f', 0.15, 0.3);
  const blued = metal('#24468f', 0.22);

  const add = (shape: Shape, material: Material3D, x: number, y: number, back: number, front: number) => {
    const mesh = new Mesh3D({ geometry: extrude(shape, back, front, Math.min(0.1, (front - back) / 4)), material });
    mesh.position.set(x, y, 0);
    node.addChild(mesh);
    return mesh;
  };

  // gear train: each wheel meshes with its parent at the given angle
  const wheels = [
    { teeth: 28, parent: -1, angle: 0, material: gold, z: 0.1 },
    { teeth: 20, parent: 0, angle: 70, material: steel, z: 0.15 },
    { teeth: 16, parent: 0, angle: -10, material: steel, z: 0.15 },
    { teeth: 12, parent: 1, angle: -25, material: gold, z: 0.1 },
  ];
  const train: { mesh: Mesh3D; teeth: number; parent: number; angle: number; x: number; y: number }[] = [];
  for (const wheel of wheels) {
    const angle = (wheel.angle * Math.PI) / 180;
    const parent = train[wheel.parent];
    const distance = parent ? ((parent.teeth + wheel.teeth) * MODULE) / 2 : 0;
    const x = parent ? parent.x + distance * Math.cos(angle) : 2;
    const y = parent ? parent.y + distance * Math.sin(angle) : -2;
    const mesh = add(gear(wheel.teeth, MODULE), wheel.material, x, y, wheel.z, wheel.z + 1);
    add(disc(1.15), ruby, x, y, wheel.z + 1, wheel.z + 1.7);
    train.push({ mesh, teeth: wheel.teeth, parent: wheel.parent, angle, x, y });
  }

  // balance wheel and hairspring
  const balance = add(ring(4.6, 3.8), gold, 7.5, -10, 2.1, 2.9);
  const spokes = add(
    { color: '', layer: '', outer: [[-4, -0.3], [4, -0.3], [4, 0.3], [-4, 0.3]], holes: [] },
    gold, 7.5, -10, 2.2, 2.7,
  );
  const spring = add(spiral(0.7, 3.2, 4, 0.16), blued, 7.5, -10, 2.8, 3.1);
  add(disc(0.8), ruby, 7.5, -10, 3, 3.6);

  for (const [x, y] of [[-2, 15.5], [15.5, -10], [12, 13.5], [-7, -15]]) {
    add(disc(0.9), blued, x, y, 0, 0.8);
    add({ color: '', layer: '', outer: [[-0.7, -0.12], [0.7, -0.12], [0.7, 0.12], [-0.7, 0.12]], holes: [] }, dark, x, y, 0.8, 0.95);
  }

  // hour markers, longer at 12, 3, 6 and 9
  for (let i = 0; i < 12; i++) {
    const long = i % 3 === 0;
    const length = long ? 2.6 : 1.4;
    const half = long ? 0.35 : 0.2;
    const marker = add(
      { color: '', layer: '', outer: [[-half, -length / 2], [half, -length / 2], [half, length / 2], [-half, length / 2]], holes: [] },
      long ? gold : dark, 0, 0, 0, 0.7,
    );
    const angle = (i / 12) * TAU;
    const radius = 18.2 - length / 2;
    marker.position.set(Math.sin(angle) * radius, Math.cos(angle) * radius, 0);
    marker.rotation.z = -angle;
  }

  const hour = add(hand(8.5, 1.5, 2), dark, 0, 0, 5, 5.5);
  const minute = add(hand(13, 1.1, 2.5), dark, 0, 0, 5.7, 6.2);
  const second = add(hand(15.5, 0.6, 4.5), blued, 0, 0, 6.4, 6.8);
  add(disc(1.4), gold, 0, 0, 5, 7.2);

  function update(seconds: number): void {
    // the drive wheel advances in small beats, like an escapement
    const beats = seconds * BEAT;
    const step = Math.floor(beats) + Math.min(1, (beats % 1) * 4);
    const rotation: number[] = [];
    train.forEach((wheel, i) => {
      if (wheel.parent < 0) rotation[i] = (step * TAU) / (wheel.teeth * 8);
      else {
        // phase the teeth so that a tooth of one wheel sits in a gap of the other
        const parent = train[wheel.parent];
        const phase = ((wheel.angle - rotation[wheel.parent]) * parent.teeth) / TAU;
        rotation[i] = wheel.angle + Math.PI - ((0.5 - phase) * TAU) / wheel.teeth;
      }
      wheel.mesh.rotation.z = rotation[i];
    });

    const swing = Math.sin(seconds * TAU * (BEAT / 4)) * 2.2;
    balance.rotation.z = spokes.rotation.z = swing;
    spring.rotation.z = swing * 0.35;
    spring.scale.set(1 + swing * 0.035, 1 + swing * 0.035, 1);

    const now = new Date();
    const s = now.getSeconds() + Math.min(1, now.getMilliseconds() / 120) - 1;
    const m = now.getMinutes() + now.getSeconds() / 60;
    second.rotation.z = (-s / 60) * TAU;
    minute.rotation.z = (-m / 60) * TAU;
    hour.rotation.z = (-((now.getHours() % 12) + m / 60) / 12) * TAU;
  }

  return { node, update };
}
