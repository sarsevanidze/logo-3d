import { Container3D, DirectionalLight, Material3D, Mesh3D, View3D } from '@pixi/3d';
import { OrbitCamera } from '@pixi/3d/extras';
import { Application } from 'pixi.js';
import '@fontsource/jost/400.css';
import { extrude } from './extrude';
import logo from './logo.svg?raw';
import { parseSvg } from './svg';

const BACKGROUND = 0xf1eee8;

/** depth range per layer, in SVG units */
const LAYERS: Record<string, { back: number; front: number }> = {
  default: { back: -3, front: 3 },
  disc: { back: -3, front: 0 },
  emblem: { back: -0.5, front: 4.5 },
};

const MATERIALS: Record<string, { metallic: number; roughness: number }> = {
  '#bf985c': { metallic: 0.55, roughness: 0.32 },
  '#4a4a49': { metallic: 0.15, roughness: 0.45 },
  '#e2023b': { metallic: 0.05, roughness: 0.35 },
  '#ffffff': { metallic: 0, roughness: 0.6 },
};

const app = new Application();
await app.init({ background: BACKGROUND, resizeTo: window, antialias: true, autoDensity: true, resolution: window.devicePixelRatio });
document.body.appendChild(app.canvas);

const view = new View3D({
  autoResize: true,
  environment: { skyColor: 0xe4e2e0, groundColor: 0x6f665c },
  shadowQuality: 'high',
});
app.stage.addChild(view);

// --- logo -------------------------------------------------------------------
const { width, height, shapes } = parseSvg(logo);
const group = new Container3D();
view.root.addChild(group);

const materials = new Map<string, Material3D>();
const pieces = shapes.map((shape) => {
  let material = materials.get(shape.color);
  if (!material) {
    material = new Material3D({ baseColor: shape.color, ...MATERIALS[shape.color] });
    materials.set(shape.color, material);
  }
  const { back, front } = LAYERS[shape.layer];
  const mesh = new Mesh3D({ geometry: extrude(shape, back, front, 0.18), material });
  group.addChild(mesh);
  // pieces appear from left to right
  const delay = ((shape.outer[0][0] + width / 2) / width) * 900;
  return { mesh, delay };
});

const sun = new DirectionalLight({ intensity: 1.15, castShadow: true });
sun.position.set(-60, 80, 150);
view.root.addChild(sun);
sun.lookAt(group.position);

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
  controls.minDistance = distance * 0.4;
  controls.maxDistance = distance * 2;
}
frame();
app.renderer.on('resize', frame);

// --- animation --------------------------------------------------------------
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const easeOutBack = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
let elapsed = reduceMotion ? 1e6 : 0;

app.ticker.add((ticker) => {
  elapsed += ticker.deltaMS;
  for (const { mesh, delay } of pieces) {
    const t = Math.min(Math.max((elapsed - delay) / 800, 0), 1);
    mesh.visible = t > 0;
    mesh.position.z = (1 - easeOutBack(t)) * 60;
  }
  if (!reduceMotion) {
    group.rotation.y = Math.sin(elapsed / 1800) * 0.16;
    group.rotation.x = Math.sin(elapsed / 2700) * 0.05;
  }
});

// click replays the intro
let downAt = 0;
app.canvas.addEventListener('pointerdown', () => (downAt = performance.now()));
app.canvas.addEventListener('pointerup', () => {
  if (performance.now() - downAt < 200 && !reduceMotion) elapsed = 0;
});
