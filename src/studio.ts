import { CubeTexture, Texture } from 'pixi.js';

const SIZE = 256;

/** one wall of a photo studio: a soft gradient with a few light boxes, so metal has something to reflect */
function face(top: string, bottom: string, boxes: [number, number, number, number, number][] = []): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createLinearGradient(0, 0, 0, SIZE);
  gradient.addColorStop(0, top);
  gradient.addColorStop(1, bottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.filter = 'blur(10px)';
  for (const [x, y, w, h, alpha] of boxes) {
    ctx.fillStyle = `rgba(255,255,255,${alpha})`;
    ctx.fillRect(x * SIZE, y * SIZE, w * SIZE, h * SIZE);
  }
  return Texture.from(canvas);
}

export function createStudio(): CubeTexture {
  return CubeTexture.from({
    faces: {
      right: face('#d9d5cf', '#5d554b', [[0.2, 0.1, 0.18, 0.7, 1]]),
      left: face('#cfcac3', '#4b453e', [[0.62, 0.15, 0.1, 0.6, 0.9]]),
      top: face('#ffffff', '#d8d4ce', [[0.2, 0.3, 0.6, 0.25, 1]]),
      bottom: face('#6f665c', '#4a443d'),
      front: face('#e9e6e1', '#8d857a', [[0.08, 0.12, 0.2, 0.3, 1], [0.7, 0.5, 0.25, 0.12, 0.8]]),
      back: face('#c4bfb7', '#574f46', [[0.3, 0.1, 0.4, 0.15, 0.8]]),
    },
  });
}
