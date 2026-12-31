import * as THREE from 'three';
import { CourseTheme } from './types';

function makeCanvas(size = 128): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

function finalizeTexture(canvas: HTMLCanvasElement, anisotropy: number, pixelCrisp = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (pixelCrisp) {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

export interface ThemeTextures {
  road: THREE.CanvasTexture;
  offroad: THREE.CanvasTexture;
  dirt: THREE.CanvasTexture;
  boost: THREE.CanvasTexture;
  jump: THREE.CanvasTexture;
  start: THREE.CanvasTexture;
  wall: THREE.CanvasTexture;
  lowWall: THREE.CanvasTexture;
  abyss: THREE.CanvasTexture;
  curb: THREE.CanvasTexture;
  dispose: () => void;
}

const THEME_PALETTES: Record<
  CourseTheme,
  {
    roadA: string;
    roadB: string;
    offA: string;
    offB: string;
    dirtA: string;
    dirtB: string;
    wallA: string;
    wallB: string;
    abyssA: string;
    abyssB: string;
    curbA: string;
    curbB: string;
  }
> = {
  grass: {
    roadA: '#545b68', roadB: '#4a515d',
    offA: '#3ba655', offB: '#329148',
    dirtA: '#c98a4b', dirtB: '#b5783d',
    wallA: '#cbd5e1', wallB: '#64748b',
    abyssA: '#0f172a', abyssB: '#1e293b',
    curbA: '#ef4444', curbB: '#f8fafc',
  },
  donut: {
    roadA: '#5b606e', roadB: '#505563',
    offA: '#43b35c', offB: '#389b4e',
    dirtA: '#d49a52', dirtB: '#bf8540',
    wallA: '#d6d3d1', wallB: '#78716c',
    abyssA: '#0284c7', abyssB: '#0ea5e9',
    curbA: '#f59e0b', curbB: '#f8fafc',
  },
  ghost: {
    roadA: '#8b6343', roadB: '#735034',
    offA: '#4e3c2e', offB: '#403125',
    dirtA: '#6b4f3a', dirtB: '#58402f',
    wallA: '#94a3b8', wallB: '#334155',
    abyssA: '#0c0a1a', abyssB: '#1e1b4b',
    curbA: '#a855f7', curbB: '#e2e8f0',
  },
  desert: {
    roadA: '#b58d5a', roadB: '#a37e4e',
    offA: '#e5b869', offB: '#d6a656',
    dirtA: '#c87d3f', dirtB: '#b26b32',
    wallA: '#d97706', wallB: '#78350f',
    abyssA: '#451a03', abyssB: '#78350f',
    curbA: '#ef4444', curbB: '#fef3c7',
  },
  snow: {
    roadA: '#93c5fd', roadB: '#7ab3f8',
    offA: '#eff6ff', offB: '#dbeafe',
    dirtA: '#bfdbfe', dirtB: '#93c5fd',
    wallA: '#e0f2fe', wallB: '#38bdf8',
    abyssA: '#0c4a6e', abyssB: '#0369a1',
    curbA: '#2563eb', curbB: '#ffffff',
  },
  castle: {
    roadA: '#52525b', roadB: '#44444c',
    offA: '#3f3f46', offB: '#27272a',
    dirtA: '#71717a', dirtB: '#52525b',
    wallA: '#a1a1aa', wallB: '#27272a',
    abyssA: '#dc2626', abyssB: '#f97316',
    curbA: '#f97316', curbB: '#18181b',
  },
  sky: {
    roadA: '#e2e8f0', roadB: '#cbd5e1',
    offA: '#bae6fd', offB: '#93c5fd',
    dirtA: '#fde68a', dirtB: '#fcd34d',
    wallA: '#f8fafc', wallB: '#60a5fa',
    abyssA: '#0284c7', abyssB: '#38bdf8',
    curbA: '#0ea5e9', curbB: '#ffffff',
  },
  rainbow: {
    roadA: '#ec4899', roadB: '#38bdf8',
    offA: '#1e1b4b', offB: '#0f172a',
    dirtA: '#facc15', dirtB: '#a855f7',
    wallA: '#38bdf8', wallB: '#a855f7',
    abyssA: '#050816', abyssB: '#0f172a',
    curbA: '#facc15', curbB: '#ec4899',
  },
};

export function createThemeTextures(theme: CourseTheme, anisotropy: number): ThemeTextures {
  const p = THEME_PALETTES[theme];

  // Road
  const roadC = makeCanvas(128);
  {
    const { ctx } = roadC;
    if (theme === 'rainbow') {
      const bands = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#38bdf8', '#a855f7', '#ec4899'];
      for (let i = 0; i < bands.length; i++) {
        ctx.fillStyle = bands[i];
        ctx.fillRect(0, (i * 128) / bands.length, 128, 128 / bands.length + 1);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 124, 124);
    } else if (theme === 'ghost') {
      // Wooden planks
      ctx.fillStyle = p.roadA;
      ctx.fillRect(0, 0, 128, 128);
      for (let y = 0; y < 128; y += 16) {
        ctx.fillStyle = y % 32 === 0 ? p.roadA : p.roadB;
        ctx.fillRect(0, y, 128, 14);
        ctx.fillStyle = '#3b2416';
        ctx.fillRect(0, y + 14, 128, 2);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(62, 0, 4, 128);
    } else {
      ctx.fillStyle = p.roadA;
      ctx.fillRect(0, 0, 128, 128);
      // Retro speckle grain
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = i % 2 === 0 ? p.roadB : 'rgba(255,255,255,0.06)';
        const x = (i * 37) % 128;
        const y = (i * 71) % 128;
        ctx.fillRect(x, y, 4, 4);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, 126, 126);
    }
  }

  // Offroad
  const offC = makeCanvas(128);
  {
    const { ctx } = offC;
    // Classic SFC checkerboard offroad grass/sand/snow!
    for (let y = 0; y < 128; y += 32) {
      for (let x = 0; x < 128; x += 32) {
        ctx.fillStyle = ((x / 32) + (y / 32)) % 2 === 0 ? p.offA : p.offB;
        ctx.fillRect(x, y, 32, 32);
      }
    }
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = theme === 'snow' ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.09)';
      ctx.fillRect((i * 43) % 124, (i * 59) % 124, 4, 4);
    }
  }

  // Dirt shortcut
  const dirtC = makeCanvas(128);
  {
    const { ctx } = dirtC;
    ctx.fillStyle = p.dirtA;
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 240; i++) {
      ctx.fillStyle = i % 2 === 0 ? p.dirtB : 'rgba(255,245,220,0.18)';
      ctx.fillRect((i * 29) % 124, (i * 53) % 124, 6, 4);
    }
    // Subtle chevron hint for shortcut
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 5;
    ctx.strokeRect(6, 6, 116, 116);
  }

  // Boost Pad
  const boostC = makeCanvas(128);
  {
    const { ctx } = boostC;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 128, 128);
    const stripes = ['#facc15', '#f97316', '#ef4444', '#facc15', '#38bdf8'];
    for (let i = 0; i < 5; i++) {
      const y = i * 26;
      ctx.fillStyle = stripes[i];
      ctx.beginPath();
      ctx.moveTo(0, y + 20);
      ctx.lineTo(64, y);
      ctx.lineTo(128, y + 20);
      ctx.lineTo(128, y + 32);
      ctx.lineTo(64, y + 12);
      ctx.lineTo(0, y + 32);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 124, 124);
  }

  // Jump Ramp
  const jumpC = makeCanvas(128);
  {
    const { ctx } = jumpC;
    const g = ctx.createLinearGradient(0, 128, 0, 0);
    g.addColorStop(0, '#0284c7');
    g.addColorStop(0.55, '#06b6d4');
    g.addColorStop(1, '#facc15');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 3; i++) {
      const oy = i * 38 + 8;
      ctx.beginPath();
      ctx.moveTo(22, oy + 26);
      ctx.lineTo(64, oy);
      ctx.lineTo(106, oy + 26);
      ctx.lineTo(90, oy + 32);
      ctx.lineTo(64, oy + 14);
      ctx.lineTo(38, oy + 32);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 124, 124);
  }

  // Start / Finish Checkered Line
  const startC = makeCanvas(128);
  {
    const { ctx } = startC;
    ctx.fillStyle = p.roadA;
    ctx.fillRect(0, 0, 128, 128);
    const cell = 16;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 8; col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#f8fafc' : '#0f172a';
        ctx.fillRect(col * cell, 32 + row * cell, cell, cell);
      }
    }
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(0, 26, 128, 6);
    ctx.fillRect(0, 96, 128, 6);
  }

  // Solid Wall
  const wallC = makeCanvas(128);
  {
    const { ctx } = wallC;
    ctx.fillStyle = p.wallB;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = p.wallA;
    ctx.fillRect(6, 6, 116, 116);
    // Bevel & rivets
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, 100, 100);
    ctx.fillStyle = p.curbA;
    ctx.fillRect(6, 52, 116, 24);
    ctx.fillStyle = p.curbB;
    for (let x = 14; x < 116; x += 28) {
      ctx.fillRect(x, 52, 14, 24);
    }
  }

  // Low Shortcut Wall (jumpable with Feather!)
  const lowWallC = makeCanvas(128);
  {
    const { ctx } = lowWallC;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 128, 128);
    // Diagonal yellow/black warning stripes
    ctx.fillStyle = '#facc15';
    for (let x = -128; x < 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 16, 0);
      ctx.lineTo(x - 112, 128);
      ctx.lineTo(x - 128, 128);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 122, 122);
  }

  // Abyss / Lava / Water
  const abyssC = makeCanvas(128);
  {
    const { ctx } = abyssC;
    ctx.fillStyle = p.abyssA;
    ctx.fillRect(0, 0, 128, 128);
    if (theme === 'castle') {
      // Glowing lava ripples
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#f97316' : '#facc15';
        ctx.beginPath();
        ctx.ellipse((i * 41) % 128, (i * 29) % 128, 18, 6, 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (theme === 'donut' || theme === 'snow') {
      // Water ripples
      for (let y = 12; y < 128; y += 24) {
        ctx.fillStyle = p.abyssB;
        ctx.fillRect((y * 2) % 40, y, 56, 6);
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(((y * 3) % 60) + 10, y + 8, 28, 3);
      }
    } else {
      // Deep abyss grid/stars
      ctx.strokeStyle = 'rgba(148,163,184,0.16)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 128; i += 32) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 128); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(128, i); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (let i = 0; i < 12; i++) {
        ctx.fillRect((i * 37) % 124, (i * 61) % 124, 3, 3);
      }
    }
  }

  // Curb edge
  const curbC = makeCanvas(64);
  {
    const { ctx } = curbC;
    ctx.fillStyle = p.curbA;
    ctx.fillRect(0, 0, 32, 64);
    ctx.fillStyle = p.curbB;
    ctx.fillRect(32, 0, 32, 64);
  }

  const textures: ThemeTextures = {
    road: finalizeTexture(roadC.canvas, anisotropy, true),
    offroad: finalizeTexture(offC.canvas, anisotropy, true),
    dirt: finalizeTexture(dirtC.canvas, anisotropy, true),
    boost: finalizeTexture(boostC.canvas, anisotropy, true),
    jump: finalizeTexture(jumpC.canvas, anisotropy, true),
    start: finalizeTexture(startC.canvas, anisotropy, true),
    wall: finalizeTexture(wallC.canvas, anisotropy, true),
    lowWall: finalizeTexture(lowWallC.canvas, anisotropy, true),
    abyss: finalizeTexture(abyssC.canvas, anisotropy, true),
    curb: finalizeTexture(curbC.canvas, anisotropy, true),
    dispose() {
      this.road.dispose();
      this.offroad.dispose();
      this.dirt.dispose();
      this.boost.dispose();
      this.jump.dispose();
      this.start.dispose();
      this.wall.dispose();
      this.lowWall.dispose();
      this.abyss.dispose();
      this.curb.dispose();
    },
  };
  return textures;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(64);
  const grad = ctx.createRadialGradient(32, 32, 6, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0,0,0,0.65)');
  grad.addColorStop(0.6, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createItemBoxTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(128);
  const g = ctx.createLinearGradient(0, 0, 128, 128);
  g.addColorStop(0, '#f43f5e');
  g.addColorStop(0.3, '#facc15');
  g.addColorStop(0.6, '#22d3ee');
  g.addColorStop(1, '#a855f7');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 112, 112);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 78px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 64, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
