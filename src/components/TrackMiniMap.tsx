import React, { useEffect, useRef } from 'react';
import { GRID_SIZE, MinimapBlip, TileType, TrackData } from '../game/types';

interface TrackMiniMapProps {
  track: TrackData;
  blips?: MinimapBlip[];
  size?: number;
  className?: string;
}

const TILE_COLORS: Record<number, string> = {
  [TileType.Offroad]: '#1e3a2f',
  [TileType.Road]: '#94a3b8',
  [TileType.DirtShortcut]: '#c28243',
  [TileType.Boost]: '#f97316',
  [TileType.Jump]: '#06b6d4',
  [TileType.Abyss]: '#0b1020',
  [TileType.Wall]: '#475569',
  [TileType.LowWall]: '#eab308',
  [TileType.Start]: '#ffffff',
  [TileType.ItemBox]: '#ec4899',
  [TileType.Coin]: '#facc15',
  [TileType.Prop]: '#14532d',
};

export const TrackMiniMap: React.FC<TrackMiniMapProps> = ({
  track,
  blips,
  size = 136,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#090d1a';
    ctx.fillRect(0, 0, size, size);

    const cell = size / GRID_SIZE;
    for (let z = 0; z < GRID_SIZE; z++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = track.tiles[z * GRID_SIZE + x];
        ctx.fillStyle = TILE_COLORS[t] || '#1e293b';
        ctx.fillRect(x * cell, z * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }

    if (blips && blips.length > 0) {
      // Draw AI blips first, player on top
      const sorted = [...blips].sort((a, b) => (a.isPlayer ? 1 : b.isPlayer ? -1 : 0));
      for (const b of sorted) {
        const bx = b.x * size;
        const bz = b.z * size;
        ctx.beginPath();
        ctx.arc(bx, bz, b.isPlayer ? Math.max(4.5, size * 0.036) : Math.max(3, size * 0.025), 0, Math.PI * 2);
        ctx.fillStyle = b.color;
        ctx.fill();
        ctx.lineWidth = b.isPlayer ? 2 : 1;
        ctx.strokeStyle = b.isPlayer ? '#ffffff' : '#0f172a';
        ctx.stroke();
      }
    }
  }, [track, blips, size]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      className={`rounded-lg border border-white/20 ${className}`}
      style={{ width: size, height: size, imageRendering: 'pixelated' }}
    />
  );
};
