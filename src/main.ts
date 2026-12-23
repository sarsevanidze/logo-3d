import { Container3D, DirectionalLight, Material3D, Mesh3D, View3D } from '@pixi/3d';
import { OrbitCamera } from '@pixi/3d/extras';
import { Application } from 'pixi.js';
import '@fontsource/jost/400.css';
import { extrude } from './extrude';
import logo from './logo.svg?raw';
import { createMovement } from './movement';
import { createParticles, FLIGHT, type Source } from './particles';
import { createStudio } from './studio';
import { area, parseSvg, type Point } from './svg';

/** depth range per layer, in SVG units */
const LAYERS: Record<string, { back: number; front: number }> = {
  default: { back: -3, front: 3 },
  disc: { back: -3, front: 0 },
  emblem: { back: -0.5, front: 4.5 },
};

const MATERIALS: Record<string, { metallic: number; roughness: number }> = {
  '#bf985c': { metallic: 0.95, roughness: 0.3 },
  '#4a4a49': { metallic: 0.55, roughness: 0.32 },
  '#e2023b': { metallic: 0.1, roughness: 0.22 }, // lacquer
  '#ffffff': { metallic: 0.15, roughness: 0.42 }, // dial
};

/** centre of the dial in logo.svg coordinates */
const DIAL: Point = [23.6, 23.5];

const hero = document.querySelector<HTMLElement>('#hero')!;
const app = new Application();
await app.init({ backgroundAlpha: 0, resizeTo: hero, antialias: true, autoDensity: true, resolution: Math.min(window.devicePixelRatio, 2) });
hero.prepend(app.canvas);

const view = new View3D({ autoResize: true, environment: createStudio(), shadowQuality: 'high' });
app.stage.addChild(view);

// --- logo -------------------------------------------------------------------
const { width, height, shapes } = parseSvg(logo);
const group = new Container3D();
view.root.addChild(group);

const materials = new Map<string, Material3D>();
const sources: Source[] = [];
const pieces = shapes.map((shape) => {
  let material = materials.get(shape.color);
  if (!material) {
    material = new Material3D({ baseColor: shape.color, ...MATERIALS[shape.color] });
    materials.set(shape.color, material);
  }
  const { back, front } = LAYERS[shape.layer];
  const mesh = new Mesh3D({ geometry: extrude(shape, back, front, 0.22), material });
  group.addChild(mesh);

  const xs = shape.outer.map(([x]) => x);
  const ys = shape.outer.map(([, y]) => y);
  const centre: Point = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  // pieces turn solid from left to right, as the particles land
  const solidAt = FLIGHT * 0.8 + ((centre[0] + width / 2) / width) * 900;
  const size = Math.abs(area(shape.outer)) - shape.holes.reduce((sum, hole) => sum + Math.abs(area(hole)), 0);
  if (shape.layer !== 'disc') sources.push({ shape, material, front, area: size, solidAt });

  return { mesh, centre, solidAt, lifts: shape.layer === 'default' && centre[0] > -width / 2 + 50, lift: 0 };
});

const movement = createMovement(DIAL[0] - width / 2, height / 2 - DIAL[1]);
group.addChild(movement.node);

const particles = createParticles(sources, 1100, [
  new Material3D({ baseColor: '#d9b676', metallic: 1, roughness: 0.28 }),
  new Material3D({ baseColor: '#c9c9cc', metallic: 1, roughness: 0.3 }),
]);
group.addChild(particles.node);

// --- lights -----------------------------------------------------------------
const sun = new DirectionalLight({ intensity: 0.9, castShadow: true });
sun.position.set(-60, 80, 150);
view.root.addChild(sun);
sun.lookAt(group.position);

// a second light that drifts past, so a glint travels across the metal
const glint = new DirectionalLight({ intensity: 0.7, color: 0xfff1d6 });
view.root.addChild(glint);

// --- camera -----------------------------------------------------------------
view.camera.fov = 30;
view.camera.near = 1;
view.camera.far = 3000;

const controls = new OrbitCamera({
  view,
  enableDamping: true,
  enablePan: false,
  rotateSpeed: 0.5,
  minAzimuthAngle: -Math.PI / 3,
  maxAzimuthAngle: Math.PI / 3,
  minPolarAngle: Math.PI / 3,
  maxPolarAngle: (Math.PI * 2) / 3,
});

/** keeps the whole logo in frame on any window shape */
function frame(): void {
  const aspect = app.screen.width / app.screen.height;
  const tan = Math.tan((view.camera.fov * Math.PI) / 360);
  const distance = Math.max((width * 1.2) / (2 * tan * aspect), (height * 2) / (2 * tan));
  view.camera.position.set(0, 0, distance);
  controls.minDistance = distance * 0.2;
  controls.maxDistance = distance * 2;
}
frame();
app.renderer.on('resize', frame);

// --- pointer ----------------------------------------------------------------
let screen: { x: number; y: number } | null = null;
/** where the logo leans towards, -1..1 on each axis */
const lean = { x: 0, y: 0 };

/** the cursor's position on the logo's front plane, in the swaying group's own coordinates */
function pointerOnLogo(): Point | null {
  if (!screen) return null;
  const { origin, direction } = view.screenToRay(screen);
  // undo the group's rotation: first about X, then about Y
  const unrotate = (x: number, y: number, z: number): [number, number, number] => {
    const [a, b] = [-group.rotation.x, -group.rotation.y];
    const y1 = y * Math.cos(a) - z * Math.sin(a);
    const z1 = y * Math.sin(a) + z * Math.cos(a);
    return [x * Math.cos(b) + z1 * Math.sin(b), y1, -x * Math.sin(b) + z1 * Math.cos(b)];
  };
  const o = unrotate(origin.x, origin.y, origin.z);
  const d = unrotate(direction.x, direction.y, direction.z);
  if (Math.abs(d[2]) < 1e-6) return null;
  const t = (3 - o[2]) / d[2];
  return [o[0] + d[0] * t, o[1] + d[1] * t];
}

// --- animation --------------------------------------------------------------
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let elapsed = reduceMotion ? 1e6 : 0;

app.ticker.add((ticker) => {
  const dt = Math.min(ticker.deltaMS, 50) / 1000;
  elapsed += dt * 1000;
  const now = performance.now() / 1000;
  const pointer = pointerOnLogo();

  for (const piece of pieces) {
    const t = Math.min(Math.max((elapsed - piece.solidAt) / 600, 0), 1);
    const grow = 1 - (1 - t) ** 3;
    piece.mesh.visible = t > 0;
    const near = piece.lifts && pointer ? Math.max(0, 1 - Math.hypot(piece.centre[0] - pointer[0], piece.centre[1] - pointer[1]) / 14) : 0;
    piece.lift += (near * 5 - piece.lift) * Math.min(1, dt * 8);
    piece.mesh.scale.set(1, 1, Math.max(grow, 0.02));
    piece.mesh.position.z = piece.lift;
  }

  // the movement winds up once the dial has formed
  const wound = Math.min(Math.max((elapsed - FLIGHT) / 900, 0), 1);
  movement.node.visible = wound > 0;
  movement.node.scale.set(1, 1, Math.max(wound, 0.02));
  movement.update(now);

  particles.update(elapsed, dt, pointer);

  if (!reduceMotion) {
    // sway on its own, and lean towards the cursor
    const tx = screen ? (screen.x / app.screen.width) * 2 - 1 : 0;
    const ty = screen ? (screen.y / app.screen.height) * 2 - 1 : 0;
    const ease = Math.min(1, dt * 3);
    lean.x += (tx - lean.x) * ease;
    lean.y += (ty - lean.y) * ease;
    group.rotation.y = Math.sin(now / 2.2) * 0.08 + lean.x * 0.14;
    group.rotation.x = Math.sin(now / 3.1) * 0.03 + lean.y * 0.12;
    glint.position.set(Math.sin(now / 1.7) * 200, 60, 120);
    glint.lookAt(group.position);
  }
});

app.canvas.addEventListener('pointermove', (event) => (screen = { x: event.offsetX, y: event.offsetY }));
app.canvas.addEventListener('pointerleave', () => (screen = null));

// a click (not a drag) replays the intro
let down = { time: 0, x: 0, y: 0 };
app.canvas.addEventListener('pointerdown', (e) => (down = { time: performance.now(), x: e.clientX, y: e.clientY }));
app.canvas.addEventListener('pointerup', (e) => {
  const still = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6;
  if (still && performance.now() - down.time < 300 && !reduceMotion) elapsed = 0;
});
