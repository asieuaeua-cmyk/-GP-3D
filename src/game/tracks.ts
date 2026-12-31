import {
  CourseTheme,
  CupData,
  GRID_SIZE,
  StartDirection,
  TILE_SIZE,
  TileType,
  TrackData,
  WORLD_SIZE,
  Waypoint,
} from './types';

const CUSTOM_STORAGE_KEY = 'retrokart_gp3d_custom_tracks_v1';

export function gridToWorld(gx: number, gz: number): { x: number; z: number } {
  return {
    x: (gx + 0.5) * TILE_SIZE - WORLD_SIZE / 2,
    z: (gz + 0.5) * TILE_SIZE - WORLD_SIZE / 2,
  };
}

export function worldToGrid(x: number, z: number): { gx: number; gz: number } {
  return {
    gx: Math.floor((x + WORLD_SIZE / 2) / TILE_SIZE),
    gz: Math.floor((z + WORLD_SIZE / 2) / TILE_SIZE),
  };
}

export function getTile(tiles: number[], gx: number, gz: number): TileType {
  if (gx < 0 || gz < 0 || gx >= GRID_SIZE || gz >= GRID_SIZE) return TileType.Abyss;
  return tiles[gz * GRID_SIZE + gx] as TileType;
}

export function setTile(tiles: number[], gx: number, gz: number, t: TileType): void {
  if (gx < 0 || gz < 0 || gx >= GRID_SIZE || gz >= GRID_SIZE) return;
  tiles[gz * GRID_SIZE + gx] = t;
}

export function isDrivableTile(t: TileType): boolean {
  return (
    t === TileType.Road ||
    t === TileType.Start ||
    t === TileType.Boost ||
    t === TileType.Jump ||
    t === TileType.ItemBox ||
    t === TileType.Coin ||
    t === TileType.DirtShortcut
  );
}

export function startDirToHeading(dir: StartDirection): number {
  // Kart forward is local -Z; yaw = 0 faces -Z (North)
  switch (dir) {
    case 'N': return 0;
    case 'W': return Math.PI / 2;
    case 'S': return Math.PI;
    case 'E': return -Math.PI / 2;
  }
}

export function startDirToVec(dir: StartDirection): { x: number; z: number } {
  switch (dir) {
    case 'N': return { x: 0, z: -1 };
    case 'E': return { x: 1, z: 0 };
    case 'S': return { x: 0, z: 1 };
    case 'W': return { x: -1, z: 0 };
  }
}

function emptyGrid(fill: TileType = TileType.Offroad): number[] {
  return new Array(GRID_SIZE * GRID_SIZE).fill(fill);
}

function fillRect(tiles: number[], x0: number, z0: number, x1: number, z1: number, t: TileType) {
  for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) {
      setTile(tiles, x, z, t);
    }
  }
}

function drawBorderWalls(tiles: number[], t: TileType = TileType.Wall) {
  for (let i = 0; i < GRID_SIZE; i++) {
    setTile(tiles, i, 0, t);
    setTile(tiles, i, GRID_SIZE - 1, t);
    setTile(tiles, 0, i, t);
    setTile(tiles, GRID_SIZE - 1, i, t);
  }
}

/** Paint a wide road corridor along a polyline of grid points */
function paintLoop(
  tiles: number[],
  pts: { gx: number; gz: number }[],
  halfWidth = 1,
  tileType: TileType = TileType.Road,
) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const steps = Math.max(Math.abs(b.gx - a.gx), Math.abs(b.gz - a.gz)) * 2 + 1;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.round(a.gx + (b.gx - a.gx) * t);
      const cz = Math.round(a.gz + (b.gz - a.gz) * t);
      for (let dz = -halfWidth; dz <= halfWidth; dz++) {
        for (let dx = -halfWidth; dx <= halfWidth; dx++) {
          setTile(tiles, cx + dx, cz + dz, tileType);
        }
      }
    }
  }
}

function placeStartLineHorizontal(tiles: number[], gx0: number, gx1: number, gz: number) {
  for (let x = gx0; x <= gx1; x++) {
    setTile(tiles, x, gz, TileType.Start);
  }
}

function placeStartLineVertical(tiles: number[], gx: number, gz0: number, gz1: number) {
  for (let z = gz0; z <= gz1; z++) {
    setTile(tiles, gx, z, TileType.Start);
  }
}

function placeItemRow(tiles: number[], coords: [number, number][]) {
  for (const [x, z] of coords) setTile(tiles, x, z, TileType.ItemBox);
}

function placeCoins(tiles: number[], coords: [number, number][]) {
  for (const [x, z] of coords) setTile(tiles, x, z, TileType.Coin);
}

// ---------- BUILT-IN TRACKS (9 courses across 3 cups!) ----------

function buildCircuit1(): TrackData {
  const tiles = emptyGrid(TileType.Offroad);
  drawBorderWalls(tiles, TileType.Wall);
  const wps = [
    { gx: 22, gz: 16 },
    { gx: 22, gz: 6 },
    { gx: 15, gz: 5 },
    { gx: 6, gz: 5 },
    { gx: 5, gz: 12 },
    { gx: 12, gz: 13 },
    { gx: 12, gz: 19 },
    { gx: 5, gz: 21 },
    { gx: 7, gz: 23 },
    { gx: 21, gz: 23 },
  ];
  paintLoop(tiles, wps, 1, TileType.Road);
  // Widen straightaway near start
  fillRect(tiles, 21, 10, 24, 21, TileType.Road);
  placeStartLineHorizontal(tiles, 21, 24, 16);

  // Dirt shortcut cutting the inner chicane!
  fillRect(tiles, 14, 14, 18, 17, TileType.DirtShortcut);
  // Boost pads
  setTile(tiles, 22, 8, TileType.Boost);
  setTile(tiles, 23, 8, TileType.Boost);
  setTile(tiles, 14, 23, TileType.Boost);
  // Low shortcut wall that Feather can jump over
  fillRect(tiles, 17, 11, 17, 13, TileType.LowWall);
  setTile(tiles, 16, 12, TileType.Boost);

  // Jump pad over small grass corner
  setTile(tiles, 6, 16, TileType.Jump);
  setTile(tiles, 6, 17, TileType.Offroad);

  placeItemRow(tiles, [[21, 11], [22, 11], [23, 11], [9, 5], [10, 5], [10, 22], [10, 23]]);
  placeCoins(tiles, [[22, 13], [22, 12], [19, 5], [17, 5], [5, 9], [12, 16], [16, 23], [18, 23], [16, 15]]);

  // Decorative trees
  const trees: [number, number][] = [[18, 8], [18, 9], [8, 9], [8, 18], [17, 19], [2, 3], [2, 14], [2, 24]];
  for (const [x, z] of trees) setTile(tiles, x, z, TileType.Prop);

  return {
    id: 'mushroom_1',
    name: 'サーキット1',
    subtitle: '王道ループと近道ダート',
    theme: 'grass',
    laps: 3,
    startDir: 'N',
    difficulty: 1,
    tiles,
    waypoints: wps,
  };
}

function buildDonutPlains(): TrackData {
  const tiles = emptyGrid(TileType.Offroad);
  drawBorderWalls(tiles, TileType.Wall);
  const wps = [
    { gx: 22, gz: 15 },
    { gx: 22, gz: 6 },
    { gx: 14, gz: 4 },
    { gx: 5, gz: 6 },
    { gx: 5, gz: 15 },
    { gx: 8, gz: 22 },
    { gx: 17, gz: 22 },
    { gx: 22, gz: 19 },
  ];
  paintLoop(tiles, wps, 2, TileType.Road);
  // Central lake abyss
  fillRect(tiles, 10, 10, 17, 16, TileType.Abyss);
  // Narrow shortcut bridge across the lake with a jump pad!
  fillRect(tiles, 13, 10, 14, 16, TileType.DirtShortcut);
  setTile(tiles, 13, 13, TileType.Abyss);
  setTile(tiles, 14, 13, TileType.Abyss);
  setTile(tiles, 13, 11, TileType.Jump);
  setTile(tiles, 14, 15, TileType.Jump);

  placeStartLineHorizontal(tiles, 20, 24, 15);
  setTile(tiles, 13, 4, TileType.Boost);
  setTile(tiles, 14, 4, TileType.Boost);
  setTile(tiles, 13, 22, TileType.Boost);
  setTile(tiles, 5, 11, TileType.Boost);

  placeItemRow(tiles, [[21, 9], [22, 9], [23, 9], [6, 10], [5, 10], [10, 22], [11, 22]]);
  placeCoins(tiles, [[22, 12], [18, 4], [10, 4], [4, 14], [13, 9], [14, 17], [18, 22], [22, 20]]);

  const trees: [number, number][] = [[2, 2], [25, 2], [2, 25], [25, 25], [9, 9], [18, 9], [9, 17], [18, 17]];
  for (const [x, z] of trees) setTile(tiles, x, z, TileType.Prop);

  return {
    id: 'mushroom_2',
    name: 'ドーナツ湖畔',
    subtitle: '中央の湖をジャンプで横断',
    theme: 'donut',
    laps: 3,
    startDir: 'N',
    difficulty: 1,
    tiles,
    waypoints: wps,
  };
}

function buildGhostHouse(): TrackData {
  const tiles = emptyGrid(TileType.Abyss);
  drawBorderWalls(tiles, TileType.Wall);
  const wps = [
    { gx: 22, gz: 15 },
    { gx: 22, gz: 5 },
    { gx: 15, gz: 5 },
    { gx: 15, gz: 11 },
    { gx: 6, gz: 11 },
    { gx: 6, gz: 5 },
    { gx: 4, gz: 22 },
    { gx: 14, gz: 22 },
    { gx: 14, gz: 17 },
    { gx: 22, gz: 19 },
  ];
  paintLoop(tiles, wps, 1, TileType.Road);
  fillRect(tiles, 21, 12, 24, 18, TileType.Road);
  placeStartLineHorizontal(tiles, 21, 24, 15);

  // Jump shortcut across the abyss gap!
  fillRect(tiles, 10, 5, 11, 5, TileType.Jump);
  setTile(tiles, 10, 5, TileType.Jump);
  setTile(tiles, 11, 5, TileType.Abyss);
  setTile(tiles, 12, 5, TileType.Road);
  setTile(tiles, 13, 5, TileType.Road);
  // Feather low walls guarding outer bend
  fillRect(tiles, 18, 14, 18, 16, TileType.LowWall);
  setTile(tiles, 19, 15, TileType.Boost);
  setTile(tiles, 10, 22, TileType.Boost);
  setTile(tiles, 22, 8, TileType.Boost);

  placeItemRow(tiles, [[21, 10], [22, 10], [23, 10], [6, 15], [5, 15], [16, 20], [17, 20]]);
  placeCoins(tiles, [[22, 13], [19, 5], [12, 11], [4, 16], [8, 22], [18, 19]]);

  return {
    id: 'mushroom_3',
    name: 'ゴースト屋敷',
    subtitle: '奈落に浮かぶ木橋と跳躍ショートカット',
    theme: 'ghost',
    laps: 3,
    startDir: 'N',
    difficulty: 2,
    tiles,
    waypoints: wps,
  };
}

function buildDesertValley(): TrackData {
  const tiles = emptyGrid(TileType.Offroad);
  drawBorderWalls(tiles, TileType.Wall);
  const wps = [
    { gx: 23, gz: 16 },
    { gx: 23, gz: 5 },
    { gx: 11, gz: 5 },
    { gx: 11, gz: 12 },
    { gx: 5, gz: 12 },
    { gx: 5, gz: 22 },
    { gx: 14, gz: 22 },
    { gx: 14, gz: 16 },
    { gx: 23, gz: 22 },
  ];
  paintLoop(tiles, wps, 1, TileType.Road);
  fillRect(tiles, 22, 12, 25, 20, TileType.Road);
  placeStartLineHorizontal(tiles, 22, 25, 16);

  // Huge dirt shortcut through desert dunes
  fillRect(tiles, 14, 7, 19, 13, TileType.DirtShortcut);
  setTile(tiles, 18, 10, TileType.Boost);
  setTile(tiles, 16, 9, TileType.Boost);
  // Sand abyss pit
  fillRect(tiles, 18, 18, 20, 19, TileType.Abyss);
  setTile(tiles, 17, 18, TileType.Jump);
  setTile(tiles, 17, 19, TileType.Jump);

  setTile(tiles, 23, 8, TileType.Boost);
  setTile(tiles, 8, 22, TileType.Boost);
  setTile(tiles, 14, 19, TileType.LowWall);

  placeItemRow(tiles, [[22, 11], [23, 11], [24, 11], [11, 8], [10, 8], [9, 22], [10, 22]]);
  placeCoins(tiles, [[23, 13], [17, 5], [16, 11], [5, 16], [11, 22], [19, 22]]);
  const pillars: [number, number][] = [[16, 2], [2, 6], [2, 18], [8, 16], [19, 15]];
  for (const [x, z] of pillars) setTile(tiles, x, z, TileType.Prop);

  return {
    id: 'flower_1',
    name: 'デザート砂漠',
    subtitle: '砂丘ショートカットと底なし砂沼',
    theme: 'desert',
    laps: 3,
    startDir: 'N',
    difficulty: 2,
    tiles,
    waypoints: wps,
  };
}

function buildSnowLand(): TrackData {
  const tiles = emptyGrid(TileType.Offroad);
  drawBorderWalls(tiles, TileType.Wall);
  const wps = [
    { gx: 22, gz: 16 },
    { gx: 22, gz: 5 },
    { gx: 5, gz: 5 },
    { gx: 5, gz: 15 },
    { gx: 13, gz: 15 },
    { gx: 13, gz: 22 },
    { gx: 22, gz: 22 },
  ];
  paintLoop(tiles, wps, 2, TileType.Road);
  placeStartLineHorizontal(tiles, 20, 24, 16);

  // Frozen lake abyss gaps
  fillRect(tiles, 11, 4, 14, 6, TileType.Abyss);
  setTile(tiles, 15, 4, TileType.Jump);
  setTile(tiles, 15, 5, TileType.Jump);
  setTile(tiles, 15, 6, TileType.Jump);

  // Shortcut across icy corner
  fillRect(tiles, 17, 10, 19, 13, TileType.DirtShortcut);
  setTile(tiles, 18, 11, TileType.Boost);
  setTile(tiles, 6, 10, TileType.Boost);
  setTile(tiles, 17, 22, TileType.Boost);
  setTile(tiles, 18, 22, TileType.Boost);

  placeItemRow(tiles, [[21, 10], [22, 10], [23, 10], [5, 11], [6, 11], [15, 22], [16, 22]]);
  placeCoins(tiles, [[22, 13], [18, 5], [8, 5], [9, 15], [13, 19], [20, 22]]);
  const pines: [number, number][] = [[10, 10], [12, 10], [9, 20], [3, 3], [25, 25], [8, 23]];
  for (const [x, z] of pines) setTile(tiles, x, z, TileType.Prop);

  return {
    id: 'flower_2',
    name: 'スノーゲレンデ',
    subtitle: '滑る氷面と氷河ジャンプ',
    theme: 'snow',
    laps: 3,
    startDir: 'N',
    difficulty: 2,
    tiles,
    waypoints: wps,
  };
}

function buildSkyBridge(): TrackData {
  const tiles = emptyGrid(TileType.Abyss);
  const wps = [
    { gx: 22, gz: 16 },
    { gx: 22, gz: 5 },
    { gx: 14, gz: 5 },
    { gx: 6, gz: 5 },
    { gx: 6, gz: 14 },
    { gx: 14, gz: 14 },
    { gx: 14, gz: 22 },
    { gx: 22, gz: 22 },
  ];
  paintLoop(tiles, wps, 1, TileType.Road);
  fillRect(tiles, 21, 12, 24, 20, TileType.Road);
  placeStartLineHorizontal(tiles, 21, 24, 16);

  // Mid-air island shortcut!
  fillRect(tiles, 5, 19, 9, 23, TileType.DirtShortcut);
  setTile(tiles, 6, 16, TileType.Jump);
  setTile(tiles, 9, 22, TileType.Boost);
  setTile(tiles, 10, 22, TileType.Jump);

  // Twin boosts on sky straight
  setTile(tiles, 14, 5, TileType.Boost);
  setTile(tiles, 13, 5, TileType.Boost);
  setTile(tiles, 22, 9, TileType.Boost);
  setTile(tiles, 18, 22, TileType.Boost);

  // Low guard wall shortcut
  fillRect(tiles, 18, 12, 18, 14, TileType.LowWall);
  setTile(tiles, 19, 13, TileType.Boost);

  placeItemRow(tiles, [[21, 11], [22, 11], [23, 11], [6, 9], [7, 9], [14, 18], [15, 18]]);
  placeCoins(tiles, [[22, 14], [18, 5], [10, 5], [6, 21], [17, 22]]);

  return {
    id: 'flower_3',
    name: 'スカイガーデン',
    subtitle: '雲の上の浮島と大胆な奈落ジャンプ',
    theme: 'sky',
    laps: 3,
    startDir: 'N',
    difficulty: 2,
    tiles,
    waypoints: wps,
  };
}

function buildMagmaCastle(): TrackData {
  const tiles = emptyGrid(TileType.Abyss);
  drawBorderWalls(tiles, TileType.Wall);
  const wps = [
    { gx: 22, gz: 15 },
    { gx: 22, gz: 5 },
    { gx: 12, gz: 5 },
    { gx: 12, gz: 9 },
    { gx: 5, gz: 9 },
    { gx: 5, gz: 22 },
    { gx: 11, gz: 22 },
    { gx: 11, gz: 16 },
    { gx: 17, gz: 16 },
    { gx: 17, gz: 22 },
    { gx: 22, gz: 22 },
  ];
  paintLoop(tiles, wps, 1, TileType.Road);
  fillRect(tiles, 21, 11, 24, 19, TileType.Road);
  placeStartLineHorizontal(tiles, 21, 24, 15);

  // Low walls for brave Feather leaps over lava
  setTile(tiles, 16, 11, TileType.Jump);
  fillRect(tiles, 16, 12, 16, 13, TileType.Abyss);
  setTile(tiles, 14, 16, TileType.LowWall);
  setTile(tiles, 14, 15, TileType.LowWall);

  setTile(tiles, 22, 8, TileType.Boost);
  setTile(tiles, 23, 8, TileType.Boost);
  setTile(tiles, 5, 15, TileType.Boost);
  setTile(tiles, 19, 22, TileType.Boost);
  setTile(tiles, 15, 5, TileType.Jump);
  setTile(tiles, 14, 5, TileType.Abyss);

  placeItemRow(tiles, [[21, 10], [22, 10], [23, 10], [5, 18], [6, 18], [13, 16], [14, 17]]);
  placeCoins(tiles, [[22, 12], [18, 5], [8, 9], [5, 12], [8, 22], [17, 19]]);

  return {
    id: 'star_1',
    name: 'マグマ砦',
    subtitle: '溶岩の淵と連続ヘアピン',
    theme: 'castle',
    laps: 3,
    startDir: 'N',
    difficulty: 3,
    tiles,
    waypoints: wps,
  };
}

function buildSkyAbyssGauntlet(): TrackData {
  const tiles = emptyGrid(TileType.Abyss);
  const wps = [
    { gx: 23, gz: 16 },
    { gx: 23, gz: 4 },
    { gx: 14, gz: 4 },
    { gx: 4, gz: 4 },
    { gx: 4, gz: 13 },
    { gx: 11, gz: 13 },
    { gx: 11, gz: 20 },
    { gx: 4, gz: 20 },
    { gx: 4, gz: 24 },
    { gx: 23, gz: 24 },
  ];
  paintLoop(tiles, wps, 1, TileType.Road);
  fillRect(tiles, 22, 12, 25, 20, TileType.Road);
  placeStartLineHorizontal(tiles, 22, 25, 16);

  // Massive diagonal speedway shortcut with boost + jump pads
  for (let i = 0; i < 6; i++) {
    setTile(tiles, 18 - i, 9 + i, TileType.Road);
    setTile(tiles, 17 - i, 9 + i, TileType.Road);
  }
  setTile(tiles, 19, 8, TileType.Jump);
  setTile(tiles, 14, 13, TileType.Boost);
  setTile(tiles, 13, 14, TileType.Boost);
  setTile(tiles, 17, 24, TileType.Boost);
  setTile(tiles, 18, 24, TileType.Boost);
  setTile(tiles, 8, 4, TileType.Boost);
  setTile(tiles, 23, 8, TileType.Boost);

  // Low walls on center crossing
  setTile(tiles, 15, 20, TileType.LowWall);
  setTile(tiles, 15, 19, TileType.LowWall);

  placeItemRow(tiles, [[22, 11], [23, 11], [24, 11], [4, 9], [5, 9], [10, 24], [11, 24]]);
  placeCoins(tiles, [[23, 13], [19, 4], [12, 4], [11, 16], [14, 24], [21, 24]]);

  return {
    id: 'star_2',
    name: 'スターブリッジ',
    subtitle: '対角線ショートカットで一気に逆転',
    theme: 'sky',
    laps: 3,
    startDir: 'N',
    difficulty: 3,
    tiles,
    waypoints: wps,
  };
}

function buildRainbowRoad(): TrackData {
  const tiles = emptyGrid(TileType.Abyss);
  const wps = [
    { gx: 23, gz: 16 },
    { gx: 23, gz: 5 },
    { gx: 15, gz: 3 },
    { gx: 6, gz: 5 },
    { gx: 4, gz: 14 },
    { gx: 10, gz: 17 },
    { gx: 10, gz: 22 },
    { gx: 17, gz: 24 },
    { gx: 23, gz: 22 },
  ];
  paintLoop(tiles, wps, 1, TileType.Road);
  fillRect(tiles, 21, 11, 25, 20, TileType.Road);
  placeStartLineHorizontal(tiles, 21, 25, 16);

  // High-speed turbo chains!
  setTile(tiles, 23, 9, TileType.Boost);
  setTile(tiles, 22, 9, TileType.Boost);
  setTile(tiles, 16, 3, TileType.Boost);
  setTile(tiles, 15, 3, TileType.Boost);
  setTile(tiles, 14, 3, TileType.Boost);
  setTile(tiles, 4, 10, TileType.Boost);
  setTile(tiles, 13, 24, TileType.Boost);
  setTile(tiles, 17, 24, TileType.Boost);

  // Thrilling rainbow chasm jump shortcut
  setTile(tiles, 18, 9, TileType.Jump);
  setTile(tiles, 18, 12, TileType.Road);
  setTile(tiles, 18, 13, TileType.Road);
  setTile(tiles, 18, 14, TileType.Boost);
  setTile(tiles, 18, 15, TileType.Jump);
  setTile(tiles, 18, 18, TileType.Road);
  setTile(tiles, 18, 19, TileType.Road);
  setTile(tiles, 18, 20, TileType.Boost);

  placeItemRow(tiles, [[21, 12], [23, 12], [24, 12], [8, 4], [8, 5], [14, 23], [14, 24]]);
  placeCoins(tiles, [[23, 14], [20, 4], [12, 3], [5, 13], [10, 20], [18, 13], [21, 23]]);

  return {
    id: 'star_3',
    name: 'レインボーサーキット',
    subtitle: '壁なし超高速コース・最難関',
    theme: 'rainbow',
    laps: 3,
    startDir: 'N',
    difficulty: 3,
    tiles,
    waypoints: wps,
  };
}

export function createStarterCustomTrack(): TrackData {
  const tiles = emptyGrid(TileType.Offroad);
  drawBorderWalls(tiles, TileType.Wall);
  const wps = [
    { gx: 21, gz: 16 },
    { gx: 21, gz: 6 },
    { gx: 6, gz: 6 },
    { gx: 6, gz: 21 },
    { gx: 21, gz: 21 },
  ];
  paintLoop(tiles, wps, 2, TileType.Road);
  placeStartLineHorizontal(tiles, 19, 23, 16);
  setTile(tiles, 21, 9, TileType.Boost);
  setTile(tiles, 14, 6, TileType.Boost);
  setTile(tiles, 6, 13, TileType.Boost);
  setTile(tiles, 14, 21, TileType.Boost);
  fillRect(tiles, 13, 11, 15, 14, TileType.Abyss);
  setTile(tiles, 12, 12, TileType.Jump);
  setTile(tiles, 16, 12, TileType.DirtShortcut);
  placeItemRow(tiles, [[20, 12], [21, 12], [22, 12], [6, 16], [7, 16]]);
  placeCoins(tiles, [[21, 14], [17, 6], [11, 6], [11, 21], [17, 21]]);

  return {
    id: 'custom_sample_1',
    name: 'マイサーキット1',
    subtitle: '自由に編集・保存できるカスタムコース',
    theme: 'grass',
    laps: 3,
    startDir: 'N',
    difficulty: 1,
    isCustom: true,
    tiles,
    createdAt: Date.now(),
  };
}

export function createBlankTemplate(kind: 'oval' | 'figure' | 'chasm' | 'empty'): TrackData {
  const tiles = emptyGrid(kind === 'chasm' ? TileType.Abyss : TileType.Offroad);
  if (kind !== 'chasm') drawBorderWalls(tiles, TileType.Wall);

  if (kind === 'empty') {
    fillRect(tiles, 20, 14, 23, 18, TileType.Road);
    placeStartLineHorizontal(tiles, 20, 23, 16);
  } else if (kind === 'oval') {
    const wps = [
      { gx: 22, gz: 16 },
      { gx: 22, gz: 6 },
      { gx: 6, gz: 6 },
      { gx: 6, gz: 22 },
      { gx: 22, gz: 22 },
    ];
    paintLoop(tiles, wps, 2, TileType.Road);
    placeStartLineHorizontal(tiles, 20, 24, 16);
    setTile(tiles, 22, 9, TileType.Boost);
    setTile(tiles, 14, 22, TileType.Boost);
    placeItemRow(tiles, [[21, 11], [22, 11], [23, 11]]);
  } else if (kind === 'figure') {
    const wps = [
      { gx: 22, gz: 15 },
      { gx: 22, gz: 5 },
      { gx: 14, gz: 5 },
      { gx: 14, gz: 14 },
      { gx: 6, gz: 14 },
      { gx: 6, gz: 22 },
      { gx: 14, gz: 22 },
      { gx: 22, gz: 22 },
    ];
    paintLoop(tiles, wps, 1, TileType.Road);
    fillRect(tiles, 21, 12, 24, 18, TileType.Road);
    placeStartLineHorizontal(tiles, 21, 24, 15);
    fillRect(tiles, 17, 10, 19, 12, TileType.DirtShortcut);
    setTile(tiles, 10, 14, TileType.Boost);
    placeItemRow(tiles, [[21, 10], [22, 10], [23, 10]]);
  } else if (kind === 'chasm') {
    const wps = [
      { gx: 22, gz: 16 },
      { gx: 22, gz: 6 },
      { gx: 6, gz: 6 },
      { gx: 6, gz: 22 },
      { gx: 22, gz: 22 },
    ];
    paintLoop(tiles, wps, 1, TileType.Road);
    fillRect(tiles, 21, 13, 24, 19, TileType.Road);
    placeStartLineHorizontal(tiles, 21, 24, 16);
    setTile(tiles, 14, 6, TileType.Abyss);
    setTile(tiles, 13, 6, TileType.Abyss);
    setTile(tiles, 15, 5, TileType.Jump);
    setTile(tiles, 15, 6, TileType.Jump);
    setTile(tiles, 15, 7, TileType.Jump);
    setTile(tiles, 14, 22, TileType.Boost);
    placeItemRow(tiles, [[21, 11], [22, 11], [23, 11]]);
  }

  return {
    id: `custom_${Date.now()}`,
    name: `カスタムコース`,
    subtitle: 'オリジナルサーキット',
    theme: kind === 'chasm' ? 'sky' : 'grass',
    laps: 3,
    startDir: 'N',
    difficulty: 1,
    isCustom: true,
    tiles,
    createdAt: Date.now(),
  };
}

export const BUILTIN_TRACKS: TrackData[] = [
  buildCircuit1(),
  buildDonutPlains(),
  buildGhostHouse(),
  buildDesertValley(),
  buildSnowLand(),
  buildSkyBridge(),
  buildMagmaCastle(),
  buildSkyAbyssGauntlet(),
  buildRainbowRoad(),
];

export const BUILTIN_CUPS: CupData[] = [
  {
    id: 'mushroom',
    name: 'キノコカップ',
    color: '#ef4444',
    accent: '#fef08a',
    description: '入門から王道ショートカットまでの3コース',
    trackIds: ['mushroom_1', 'mushroom_2', 'mushroom_3'],
  },
  {
    id: 'flower',
    name: 'フラワーカップ',
    color: '#f59e0b',
    accent: '#fed7aa',
    description: '砂漠・氷河・天空のギミック満載3コース',
    trackIds: ['flower_1', 'flower_2', 'flower_3'],
  },
  {
    id: 'star',
    name: 'スターカップ',
    color: '#8b5cf6',
    accent: '#facc15',
    description: '溶岩とレインボーを制する上級3コース',
    trackIds: ['star_1', 'star_2', 'star_3'],
  },
];

// ---------- LocalStorage persistence for custom tracks ----------

export function loadCustomTracks(): TrackData[] {
  try {
    const raw = localStorage.getItem(CUSTOM_STORAGE_KEY);
    if (!raw) {
      const sample = createStarterCustomTrack();
      saveCustomTracks([sample]);
      return [sample];
    }
    const parsed = JSON.parse(raw) as TrackData[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      const sample = createStarterCustomTrack();
      saveCustomTracks([sample]);
      return [sample];
    }
    return parsed.map((t) => ({
      ...t,
      isCustom: true,
      tiles: Array.isArray(t.tiles) && t.tiles.length === GRID_SIZE * GRID_SIZE ? t.tiles : createStarterCustomTrack().tiles,
    }));
  } catch {
    return [createStarterCustomTrack()];
  }
}

export function saveCustomTracks(tracks: TrackData[]): void {
  try {
    localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(tracks));
  } catch {
    // Ignore storage quota issues
  }
}

export function getAllTracks(customTracks: TrackData[]): TrackData[] {
  return [...BUILTIN_TRACKS, ...customTracks];
}

export function getAllCups(customTracks: TrackData[]): CupData[] {
  return [
    ...BUILTIN_CUPS,
    {
      id: 'random',
      name: 'ランダム生成カップ',
      color: '#ec4899',
      accent: '#fbcfe8',
      description: 'ゴールするたびにコースが自動で造り変えられる4連戦！',
      trackIds: [],
      isRandom: true,
      totalRaces: 4,
    },
    {
      id: 'custom',
      name: 'カスタムカップ',
      color: '#06b6d4',
      accent: '#cffafe',
      description: '自分で作ったオリジナルコースで競うカップ',
      trackIds: customTracks.map((t) => t.id),
      isCustom: true,
    },
  ];
}

const RANDOM_THEMES: CourseTheme[] = [
  'grass',
  'donut',
  'desert',
  'snow',
  'ghost',
  'sky',
  'castle',
  'rainbow',
];

const RANDOM_PREFIXES = ['メビウス', 'カオス', 'ネオ', 'ミラクル', 'サンダー', 'ミラージュ', 'ハイパー', 'クリスタル', 'ワイルド', 'ギャラクシー'];
const RANDOM_SUFFIXES = ['サーキット', 'ループ', 'バレー', 'ブリッジ', 'アリーナ', 'ハイウェイ', 'ガーデン', 'ケイブ'];

/**
 * Generates a fresh, guaranteed-playable closed-loop 28x28 track with explicit
 * waypoints, start/finish line, boost pads, jump ramps, abyss hazards, shortcuts,
 * low feather-jump walls, item boxes, coins, and decorative props.
 */
export function generateRandomTrack(stageNumber = 1, seedInput?: number): TrackData {
  let seed = (seedInput ?? Math.floor(Math.random() * 1_000_000)) >>> 0;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const randInt = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;

  const theme = RANDOM_THEMES[randInt(0, RANDOM_THEMES.length - 1)];
  const isVoidTheme = theme === 'ghost' || theme === 'castle' || theme === 'sky' || theme === 'rainbow';
  const tiles = emptyGrid(isVoidTheme ? TileType.Abyss : TileType.Offroad);
  if (!isVoidTheme) {
    drawBorderWalls(tiles, TileType.Wall);
  }

  // Generate perturbed counter-clockwise/clockwise loop waypoints around center (13.5, 13.5)
  const numPts = randInt(8, 11);
  const cx = 13.5;
  const cz = 13.5;
  const phase = rand() * Math.PI * 2;
  const lobeFreq = randInt(2, 4);
  const lobeAmp = 1.6 + rand() * 2.2;
  const clockwise = rand() < 0.5 ? -1 : 1;

  const wps: { gx: number; gz: number }[] = [];
  for (let i = 0; i < numPts; i++) {
    const t = i / numPts;
    const ang = t * Math.PI * 2 * clockwise;
    const baseR = 8.4 + Math.sin(t * Math.PI * 2 * lobeFreq + phase) * lobeAmp;
    const r = Math.max(5.5, Math.min(10.6, baseR + (rand() - 0.5) * 2.0));
    const gx = Math.max(4, Math.min(GRID_SIZE - 5, Math.round(cx + Math.cos(ang) * r)));
    const gz = Math.max(4, Math.min(GRID_SIZE - 5, Math.round(cz + Math.sin(ang) * r)));
    // Avoid duplicate consecutive waypoints
    const prev = wps[wps.length - 1];
    if (!prev || Math.hypot(gx - prev.gx, gz - prev.gz) >= 3) {
      wps.push({ gx, gz });
    }
  }
  if (wps.length < 5) {
    wps.length = 0;
    wps.push(
      { gx: 22, gz: 14 },
      { gx: 20, gz: 6 },
      { gx: 13, gz: 5 },
      { gx: 6, gz: 7 },
      { gx: 5, gz: 15 },
      { gx: 8, gz: 22 },
      { gx: 16, gz: 22 },
      { gx: 22, gz: 19 },
    );
  }

  // Paint main road corridor
  const halfWidth = rand() < 0.55 ? 1 : 2;
  paintLoop(tiles, wps, halfWidth, TileType.Road);

  // Place Start/Finish line at wp[0], oriented toward wp[1]
  const sPt = wps[0];
  const nPt = wps[1];
  const dx0 = nPt.gx - sPt.gx;
  const dz0 = nPt.gz - sPt.gz;
  let startDir: StartDirection = 'N';
  if (Math.abs(dz0) >= Math.abs(dx0)) {
    startDir = dz0 < 0 ? 'N' : 'S';
    placeStartLineHorizontal(tiles, Math.max(2, sPt.gx - 2), Math.min(GRID_SIZE - 3, sPt.gx + 2), sPt.gz);
  } else {
    startDir = dx0 > 0 ? 'E' : 'W';
    placeStartLineVertical(tiles, sPt.gx, Math.max(2, sPt.gz - 2), Math.min(GRID_SIZE - 3, sPt.gz + 2));
  }

  // Ensure clear straight road space right around start line
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = sPt.gx + dx;
      const tz = sPt.gz + dz;
      if (getTile(tiles, tx, tz) !== TileType.Start && getTile(tiles, tx, tz) !== TileType.Wall) {
        setTile(tiles, tx, tz, TileType.Road);
      }
    }
  }

  // Central abyss pond shortcut on non-void themes
  if (!isVoidTheme && rand() < 0.75) {
    const px0 = randInt(11, 13);
    const pz0 = randInt(11, 13);
    fillRect(tiles, px0, pz0, px0 + 2, pz0 + 2, TileType.Abyss);
  }

  // Add a diagonal dirt shortcut linking two non-adjacent waypoints!
  if (wps.length >= 6) {
    const aIdx = 1;
    const bIdx = Math.floor(wps.length / 2);
    const a = wps[aIdx];
    const b = wps[bIdx];
    const steps = Math.max(Math.abs(b.gx - a.gx), Math.abs(b.gz - a.gz));
    for (let s = 1; s < steps; s++) {
      const fx = Math.round(a.gx + ((b.gx - a.gx) * s) / steps);
      const fz = Math.round(a.gz + ((b.gz - a.gz) * s) / steps);
      if (getTile(tiles, fx, fz) !== TileType.Start) {
        setTile(tiles, fx, fz, s === Math.floor(steps / 2) ? TileType.Boost : TileType.DirtShortcut);
      }
    }
  }

  // Place Boost Pads, Jump Pads, Low Walls, Item Boxes, and Coins along track segments
  for (let i = 1; i < wps.length; i++) {
    const a = wps[i];
    const b = wps[(i + 1) % wps.length];
    const mx = Math.round((a.gx + b.gx) / 2);
    const mz = Math.round((a.gz + b.gz) / 2);

    if (i % 3 === 1) {
      // Boost pad
      setTile(tiles, mx, mz, TileType.Boost);
    } else if (i % 3 === 2) {
      // Jump pad (with optional small abyss gap ahead on non-start tile!)
      setTile(tiles, a.gx, a.gz, TileType.Jump);
      if (rand() < 0.55) {
        const gxGap = Math.round(a.gx + Math.sign(b.gx - a.gx));
        const gzGap = Math.round(a.gz + Math.sign(b.gz - a.gz));
        if (getTile(tiles, gxGap, gzGap) === TileType.Road && Math.hypot(gxGap - sPt.gx, gzGap - sPt.gz) > 4) {
          setTile(tiles, gxGap, gzGap, TileType.Abyss);
        }
      }
    }

    // Item box rows every few segments
    if (i === 2 || i === Math.floor(wps.length * 0.65) || (i === 1 && wps.length >= 6)) {
      const offsets: [number, number][] = [
        [0, 0],
        [Math.abs(b.gz - a.gz) > Math.abs(b.gx - a.gx) ? 1 : 0, Math.abs(b.gx - a.gx) >= Math.abs(b.gz - a.gz) ? 1 : 0],
        [Math.abs(b.gz - a.gz) > Math.abs(b.gx - a.gx) ? -1 : 0, Math.abs(b.gx - a.gx) >= Math.abs(b.gz - a.gz) ? -1 : 0],
      ];
      for (const [ox, oz] of offsets) {
        const tx = mx + ox;
        const tz = mz + oz;
        if (getTile(tiles, tx, tz) === TileType.Road) {
          setTile(tiles, tx, tz, TileType.ItemBox);
        }
      }
    } else if (getTile(tiles, mx, mz) === TileType.Road) {
      setTile(tiles, mx, mz, TileType.Coin);
    }

    // Occasional Feather-jumpable Low Wall near inner edge of corner
    if (i === 4 && rand() < 0.7) {
      const lx = Math.max(3, Math.min(GRID_SIZE - 4, a.gx + Math.sign(cx - a.gx)));
      const lz = Math.max(3, Math.min(GRID_SIZE - 4, a.gz + Math.sign(cz - a.gz)));
      if (getTile(tiles, lx, lz) === TileType.Offroad || getTile(tiles, lx, lz) === TileType.DirtShortcut) {
        setTile(tiles, lx, lz, TileType.LowWall);
      }
    }
  }

  // Scatter coins along additional road tiles
  for (let i = 0; i < 10; i++) {
    const wp = wps[randInt(1, wps.length - 1)];
    const tx = wp.gx + randInt(-1, 1);
    const tz = wp.gz + randInt(-1, 1);
    if (getTile(tiles, tx, tz) === TileType.Road) {
      setTile(tiles, tx, tz, TileType.Coin);
    }
  }

  // Decorative props safely on offroad away from the track
  if (!isVoidTheme) {
    let placed = 0;
    for (let attempt = 0; attempt < 40 && placed < 9; attempt++) {
      const tx = randInt(2, GRID_SIZE - 3);
      const tz = randInt(2, GRID_SIZE - 3);
      if (getTile(tiles, tx, tz) !== TileType.Offroad) continue;
      const nearRoad =
        isDrivableTile(getTile(tiles, tx + 1, tz)) ||
        isDrivableTile(getTile(tiles, tx - 1, tz)) ||
        isDrivableTile(getTile(tiles, tx, tz + 1)) ||
        isDrivableTile(getTile(tiles, tx, tz - 1));
      if (!nearRoad) {
        setTile(tiles, tx, tz, TileType.Prop);
        placed++;
      }
    }
  }

  const name = `${RANDOM_PREFIXES[randInt(0, RANDOM_PREFIXES.length - 1)]}${RANDOM_SUFFIXES[randInt(0, RANDOM_SUFFIXES.length - 1)]} #${stageNumber}`;
  const difficulty: 1 | 2 | 3 = stageNumber <= 1 ? 1 : stageNumber === 2 ? 2 : 3;

  return {
    id: `random_${Date.now()}_${stageNumber}`,
    name,
    subtitle: `自動生成ステージ ${stageNumber}（${THEME_INFO_LABEL(theme)}）`,
    theme,
    laps: 3,
    startDir,
    difficulty,
    isCustom: false,
    tiles,
    waypoints: wps,
    createdAt: Date.now(),
  };
}

function THEME_INFO_LABEL(theme: CourseTheme): string {
  switch (theme) {
    case 'grass': return '草原';
    case 'donut': return '湖畔';
    case 'ghost': return '屋敷';
    case 'desert': return '砂漠';
    case 'snow': return '氷河';
    case 'castle': return 'マグマ砦';
    case 'sky': return '天空';
    case 'rainbow': return 'レインボー';
  }
}

// ---------- Start line & automatic AI waypoint extraction ----------

export function findStartInfo(track: TrackData): {
  gx: number;
  gz: number;
  center: { x: number; z: number };
  startTiles: { gx: number; gz: number }[];
} {
  const startTiles: { gx: number; gz: number }[] = [];
  for (let z = 0; z < GRID_SIZE; z++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (getTile(track.tiles, x, z) === TileType.Start) {
        startTiles.push({ gx: x, gz: z });
      }
    }
  }
  if (startTiles.length === 0) {
    return {
      gx: 22,
      gz: 16,
      center: gridToWorld(22, 16),
      startTiles: [{ gx: 22, gz: 16 }],
    };
  }
  const avgX = startTiles.reduce((s, p) => s + p.gx, 0) / startTiles.length;
  const avgZ = startTiles.reduce((s, p) => s + p.gz, 0) / startTiles.length;
  const w = gridToWorld(avgX, avgZ);
  return { gx: Math.round(avgX), gz: Math.round(avgZ), center: w, startTiles };
}

/**
 * Generates an ordered closed loop of world-space waypoints for AI & race lap progress.
 * Uses explicit waypoints for built-in tracks, or traces the connected road tiles around
 * the start line for custom user-drawn tracks (so ANY drawn loop works automatically!).
 */
export function buildTrackWaypoints(track: TrackData): Waypoint[] {
  if (track.waypoints && track.waypoints.length >= 3) {
    const dense: Waypoint[] = [];
    for (let i = 0; i < track.waypoints.length; i++) {
      const a = gridToWorld(track.waypoints[i].gx, track.waypoints[i].gz);
      const b = gridToWorld(
        track.waypoints[(i + 1) % track.waypoints.length].gx,
        track.waypoints[(i + 1) % track.waypoints.length].gz,
      );
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      const segs = Math.max(1, Math.round(dist / (TILE_SIZE * 1.6)));
      for (let s = 0; s < segs; s++) {
        const t = s / segs;
        dense.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      }
    }
    return dense;
  }

  // Automatic loop extraction for custom courses
  const { gx: sx, gz: sz } = findStartInfo(track);
  const fvec = startDirToVec(track.startDir);

  // Collect road/drivable tile clusters via BFS from start
  const visited = new Set<number>();
  const key = (x: number, z: number) => z * GRID_SIZE + x;
  const roadCells: { x: number; z: number }[] = [];
  const queue: { x: number; z: number }[] = [{ x: sx, z: sz }];
  visited.add(key(sx, sz));

  const dirs = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [-1, 1], [1, -1], [-1, -1],
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    roadCells.push(cur);
    for (const [dx, dz] of dirs) {
      const nx = cur.x + dx;
      const nz = cur.z + dz;
      if (nx < 0 || nz < 0 || nx >= GRID_SIZE || nz >= GRID_SIZE) continue;
      const k = key(nx, nz);
      if (visited.has(k)) continue;
      const t = getTile(track.tiles, nx, nz);
      if (isDrivableTile(t)) {
        visited.add(k);
        queue.push({ x: nx, z: nz });
      }
    }
  }

  if (roadCells.length < 4) {
    const s = gridToWorld(sx, sz);
    return [
      { x: s.x, z: s.z },
      { x: s.x + fvec.x * 40, z: s.z + fvec.z * 40 },
      { x: s.x + fvec.x * 40 - fvec.z * 40, z: s.z + fvec.z * 40 + fvec.x * 40 },
      { x: s.x - fvec.z * 40, z: s.z + fvec.x * 40 },
    ];
  }

  // Greedy forward-momentum chain around the loop using angular sweep + distance bias
  let cx = 0;
  let cz = 0;
  for (const c of roadCells) {
    cx += c.x;
    cz += c.z;
  }
  cx /= roadCells.length;
  cz /= roadCells.length;

  // Bucket cells into radial sectors around centroid to trace clean outer loop
  const NUM_SECTORS = 20;
  const sectors: { x: number; z: number; count: number }[] = Array.from(
    { length: NUM_SECTORS },
    () => ({ x: 0, z: 0, count: 0 }),
  );
  const startAngle = Math.atan2(sz - cz, sx - cx);
  // Determine winding from start direction vector
  const tangentX = -Math.sin(startAngle);
  const tangentZ = Math.cos(startAngle);
  const dot = tangentX * fvec.x + tangentZ * fvec.z;
  const winding = dot >= 0 ? 1 : -1;

  for (const c of roadCells) {
    const ang = Math.atan2(c.z - cz, c.x - cx);
    let rel = (ang - startAngle) * winding;
    rel = ((rel % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const idx = Math.floor((rel / (Math.PI * 2)) * NUM_SECTORS) % NUM_SECTORS;
    sectors[idx].x += c.x;
    sectors[idx].z += c.z;
    sectors[idx].count += 1;
  }

  const out: Waypoint[] = [];
  for (let i = 0; i < NUM_SECTORS; i++) {
    const s = sectors[i];
    if (s.count > 0) {
      out.push(gridToWorld(s.x / s.count, s.z / s.count));
    }
  }
  if (out.length < 3) {
    return [gridToWorld(sx, sz), gridToWorld(cx, cz)];
  }
  // Ensure first waypoint sits right at the start line
  out[0] = gridToWorld(sx, sz);
  return out;
}

export function getThemeSkyColor(theme: CourseTheme): number {
  switch (theme) {
    case 'grass': return 0x5ca9f5;
    case 'donut': return 0x4a90d9;
    case 'ghost': return 0x22213d;
    case 'desert': return 0xf3b36d;
    case 'snow': return 0x7cc4fa;
    case 'castle': return 0x3b151a;
    case 'sky': return 0x38bdf8;
    case 'rainbow': return 0x0c1026;
  }
}

export function getThemeFogColor(theme: CourseTheme): number {
  switch (theme) {
    case 'grass': return 0x8bc4fb;
    case 'donut': return 0x85bef2;
    case 'ghost': return 0x323059;
    case 'desert': return 0xf7c98f;
    case 'snow': return 0xb5dffb;
    case 'castle': return 0x5c2020;
    case 'sky': return 0x93dcfb;
    case 'rainbow': return 0x14193b;
  }
}
