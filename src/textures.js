import * as THREE from 'three';

// All surfaces are painted at load time, so the game ships no image files.

function seeded(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

// Tileable fractal value noise, 0..1. Different cx/cy stretch it into wood grain.
function noiseField(size, cx, cy, octaves, seed) {
  const rnd = seeded(seed);
  const out = new Float32Array(size * size);
  let amp = 0.5;
  let total = 0;
  for (let o = 0; o < octaves; o++, cx *= 2, cy *= 2, amp /= 2) {
    const grid = Float32Array.from({ length: cx * cy }, rnd);
    total += amp;
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * cy;
      const y0 = Math.floor(gy);
      const fy = gy - y0;
      const sy = fy * fy * (3 - 2 * fy);
      const rowA = y0 * cx;
      const rowB = ((y0 + 1) % cy) * cx;
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * cx;
        const x0 = Math.floor(gx);
        const fx = gx - x0;
        const sx = fx * fx * (3 - 2 * fx);
        const x1 = (x0 + 1) % cx;
        const a = grid[rowA + x0] + (grid[rowA + x1] - grid[rowA + x0]) * sx;
        const b = grid[rowB + x0] + (grid[rowB + x1] - grid[rowB + x0]) * sx;
        out[y * size + x] += (a + (b - a) * sy) * amp;
      }
    }
  }
  return out.map((v) => v / total);
}

function canvas(w, h = w, options) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', options)];
}

// shade(i, x, y) returns [r, g, b] in 0..255
function paint(size, shade) {
  const [c, ctx] = canvas(size);
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const [r, g, b] = shade(i, i % size, Math.floor(i / size));
    img.data.set([r, g, b, 255], i * 4);
  }
  ctx.putImageData(img, 0, 0);
  return [c, ctx];
}

function texture(source, repeatX = 1, repeatY = repeatX, color = true) {
  const t = new THREE.CanvasTexture(source);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const mix = (a, b, t) => a + (b - a) * t;

export function woodTexture(dark, light, planks, seed) {
  const size = 512;
  const broad = noiseField(size, 2, 10, 4, seed);
  const fine = noiseField(size, 4, 64, 3, seed + 1);
  const rnd = seeded(seed + 2);
  const tones = Array.from({ length: planks }, () => rnd() * 0.3 - 0.15);
  const [base] = paint(size, (i, x, y) => {
    const plank = Math.floor((y / size) * planks);
    const ring = 0.5 + 0.5 * Math.sin((broad[i] * 9 + plank * 1.7) * Math.PI);
    const t = Math.min(1, Math.max(0, ring * 0.45 + fine[i] * 0.6 + tones[plank]));
    return [mix(dark[0], light[0], t), mix(dark[1], light[1], t), mix(dark[2], light[2], t)];
  });
  const [c, ctx] = canvas(1024);
  ctx.drawImage(base, 0, 0, 1024, 1024);
  for (let i = 0; i < 1400; i++) {
    ctx.strokeStyle = `rgba(${rnd() > 0.35 ? '15,8,3' : '190,140,90'},${rnd() * 0.16})`;
    ctx.lineWidth = 0.5 + rnd();
    const x = rnd() * 1024;
    const y = rnd() * 1024;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 40 + rnd() * 260, y + rnd() * 4 - 2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(8,4,2,.85)';
  for (let p = 0; planks > 1 && p < planks; p++) ctx.fillRect(0, (p * 1024) / planks, 1024, 3);
  return (rx, ry) => texture(c, rx, ry);
}

export function concreteTexture(seams) {
  const size = 512;
  const stains = noiseField(size, 3, 3, 5, 11);
  const grit = noiseField(size, 64, 64, 3, 23);
  const [c, ctx] = paint(size, (i) => {
    const v = 48 + stains[i] * 85 + grit[i] * 34;
    return [v * 1.02, v, v * 0.95];
  });
  const rnd = seeded(5);
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = `rgba(10,10,10,${rnd() * 0.5})`;
    ctx.beginPath();
    ctx.arc(rnd() * size, rnd() * size, rnd() * 1.6, 0, 7);
    ctx.fill();
  }
  if (seams) {
    ctx.fillStyle = 'rgba(0,0,0,.5)';
    ctx.fillRect(0, 0, size, 2);
    ctx.fillRect(0, 0, 2, size);
    for (const [x, y] of [[60, 60], [452, 60], [60, 452], [452, 452]]) {
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, 7);
      ctx.fill();
    }
  }
  return (rx, ry) => texture(c, rx, ry);
}

export function gritTexture() {
  const n = noiseField(256, 40, 40, 2, 77);
  const [c] = paint(256, (i) => Array(3).fill(n[i] * 255));
  return (r) => texture(c, r, r, false);
}

export function folderTexture(label) {
  const n = noiseField(256, 6, 6, 5, 31);
  const [base] = paint(256, (i) => [150 + n[i] * 50, 118 + n[i] * 42, 70 + n[i] * 30]);
  const [c, ctx] = canvas(512, 700);
  ctx.drawImage(base, 0, 0, 512, 700);
  ctx.strokeStyle = ctx.fillStyle = 'rgba(110,22,16,.85)';
  ctx.lineWidth = 8;
  ctx.translate(256, 300);
  ctx.rotate(-0.12);
  ctx.font = '700 92px Oswald';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(label).width + 60;
  ctx.strokeRect(-w / 2, -70, w, 140);
  ctx.fillText(label, 0, 6);
  return texture(c);
}

export function glowTexture() {
  const [c, ctx] = canvas(128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,.75)');
  g.addColorStop(0.12, 'rgba(255,255,255,.3)');
  g.addColorStop(0.45, 'rgba(255,255,255,.1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return texture(c);
}

export function plateTexture(text) {
  const [c, ctx] = canvas(600, 80);
  ctx.font = '700 56px Oswald';
  ctx.letterSpacing = '6px';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1a1208';
  ctx.fillText(text, 300, 44);
  return texture(c);
}

export const METER = { w: 3, h: 1.75, pivotY: -0.66, radius: 1.16, swing: 0.9 };

export function meterTexture() {
  const s = 1024 / METER.w;
  const h = Math.round(METER.h * s);
  const [c, ctx] = canvas(1024, h);
  const px = 512;
  const py = h / 2 - METER.pivotY * s;
  const r = METER.radius * s;
  const glow = ctx.createRadialGradient(px, py - 120, 40, px, py - 120, 620);
  glow.addColorStop(0, '#fff0c8');
  glow.addColorStop(0.55, '#ecd29a');
  glow.addColorStop(1, '#a9854a');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1024, h);

  const at = (v) => -Math.PI / 2 + mix(-METER.swing, METER.swing, v);
  const band = (from, to, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 30;
    ctx.beginPath();
    ctx.arc(px, py, r - 24, at(from), at(to));
    ctx.stroke();
  };
  band(0, 0.25, '#2c7a45');
  band(0.68, 1, '#b02a20');
  ctx.strokeStyle = '#1d1710';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(px, py, r, at(0), at(1));
  ctx.stroke();
  for (let i = 0; i <= 40; i++) {
    const a = at(i / 40);
    const len = i % 10 === 0 ? 44 : i % 5 === 0 ? 30 : 16;
    ctx.lineWidth = i % 10 === 0 ? 7 : 3;
    ctx.beginPath();
    ctx.moveTo(px + Math.cos(a) * r, py + Math.sin(a) * r);
    ctx.lineTo(px + Math.cos(a) * (r + len), py + Math.sin(a) * (r + len));
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.font = '700 62px Oswald';
  ctx.fillStyle = '#1f5f35';
  ctx.fillText('✓ TRUE', 138, h - 96);
  ctx.fillStyle = '#96211a';
  ctx.fillText('✗ FALSE', 880, h - 96);
  ctx.fillStyle = '#1d1710';
  ctx.font = "700 38px 'Courier Prime'";
  ctx.fillText('STRESS RESPONSE', px, 72);
  return texture(c);
}

export const CHART = { w: 4.54, h: 1.75, penU: 0.83 };

// The moving chart. history holds [main, breath, pulse] samples, newest last.
export function chartPaper(samples) {
  const s = 1024 / CHART.w;
  // Kept in main memory: copying a GPU canvas into WebGL every frame stalls weak graphics chips
  const [c, ctx] = canvas(1024, Math.round(CHART.h * s), { willReadFrequently: true });
  const tex = texture(c);
  // Uploaded many times per second, and mipmaps would double that cost
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  const step = (CHART.penU * 1024) / (samples - 1);
  const cell = 32;
  const draw = (history, scrolled) => {
    ctx.fillStyle = '#e6d6b0';
    ctx.fillRect(0, 0, c.width, c.height);
    const offset = (scrolled * step) % (cell * 4);
    for (let x = -offset, i = 0; x < c.width; x += cell, i++) {
      ctx.fillStyle = i % 4 === 0 ? 'rgba(120,70,40,.5)' : 'rgba(120,70,40,.2)';
      ctx.fillRect(x, 0, 1.6, c.height);
    }
    ctx.fillStyle = 'rgba(120,70,40,.2)';
    for (let y = (c.height / 2) % cell; y < c.height; y += cell) ctx.fillRect(0, y, c.width, 1.6);
    ['#8c1a14', '#2b2d38', '#2b2d38'].forEach((color, k) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = k === 0 ? 5 : 2.6;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      history.forEach((h, i) => ctx.lineTo(i * step, c.height / 2 - h[k] * s));
      ctx.stroke();
    });
    tex.needsUpdate = true;
  };
  return { tex, draw };
}
