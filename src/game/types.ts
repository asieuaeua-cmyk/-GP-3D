export const GRID_SIZE = 28;
export const TILE_SIZE = 10;
export const WORLD_SIZE = GRID_SIZE * TILE_SIZE; // 280 x 280

export const enum TileType {
  Offroad = 0,     // Grass / Sand / Snow (slows down without boost/star)
  Road = 1,        // Paved racing surface
  DirtShortcut = 2,// Rough shortcut strip (slight slowdown normally, full speed on boost)
  Boost = 3,       // Speed-up dash panel
  Jump = 4,        // Jump ramp (launches kart high over abyss or walls)
  Abyss = 5,       // Bottomless pit / water / lava / void (Lakitu rescue)
  Wall = 6,        // Solid tall barrier wall
  LowWall = 7,     // Shortcut barrier (can be jumped over with Feather or Jump Pad!)
  Start = 8,       // Start / Finish checkered line
  ItemBox = 9,     // Road tile with floating Item Box
  Coin = 10,       // Road tile with collectible Coin
  Prop = 11,       // Offroad tile with decorative tree/pillar obstacle
}

export type CourseTheme = 'grass' | 'donut' | 'ghost' | 'desert' | 'snow' | 'castle' | 'sky' | 'rainbow';

export type StartDirection = 'N' | 'E' | 'S' | 'W'; // N=-Z, E=+X, S=+Z, W=-X

export interface Waypoint {
  x: number;
  z: number;
  isShortcut?: boolean;
}

export interface TrackData {
  id: string;
  name: string;
  subtitle: string;
  theme: CourseTheme;
  laps: number;
  startDir: StartDirection;
  difficulty: 1 | 2 | 3;
  isCustom?: boolean;
  /** Row-major GRID_SIZE * GRID_SIZE array of TileType */
  tiles: number[];
  /** Optional explicit AI/progress loop waypoints in grid coordinates (gx, gz). If omitted, auto-computed. */
  waypoints?: { gx: number; gz: number }[];
  createdAt?: number;
}

export interface CupData {
  id: string;
  name: string;
  color: string;
  accent: string;
  description: string;
  trackIds: string[];
  isCustom?: boolean;
  isRandom?: boolean;
  totalRaces?: number;
}

export type EngineClass = 50 | 100 | 150;

export interface RacerConfig {
  id: string;
  name: string;
  bodyColor: string;
  accentColor: string;
  helmetColor: string;
  visorColor: string;
  topSpeed: number;   // 1..5
  accel: number;      // 1..5
  handling: number;   // 1..5
  weight: number;     // 1..5
  code: string;
}

export type ItemType =
  | 'mushroom'        // Self-buff: speed boost + offroad ignore
  | 'triple_mushroom' // Self-buff: 3x mushroom
  | 'star'            // Self-buff: invincibility + turbo + ram rivals
  | 'feather'         // Self-buff: super high jump (clear walls & abyss shortcuts)
  | 'green_shell'     // Hazard: straight bouncing shell
  | 'red_shell'       // Hazard: homing shell
  | 'banana'          // Hazard: dropped spin-out trap
  | 'oil'             // Hazard: dropped wide slick trap
  | 'lightning';      // Hazard: shrinks & slows all rivals

export interface ItemMeta {
  id: ItemType;
  name: string;
  shortName: string;
  category: 'buff' | 'hazard';
  color: string;
  bg: string;
  charges: number;
}

export interface DebugSettings {
  enabled: boolean;
  showWaypoints: boolean;
  showHitboxes: boolean;
  noAbyss: boolean;
  autoDrive: boolean;
  speedMult: number;
  gravityMult: number;
  driftGrip: number;
  infiniteItems: boolean;
}

export interface KartResult {
  racerId: string;
  name: string;
  code: string;
  bodyColor: string;
  isPlayer: boolean;
  rank: number;
  finishTime: number | null;
  pointsEarned: number;
  totalPoints: number;
  coins: number;
  lapsDone: number;
}

export interface MinimapBlip {
  x: number; // 0..1 normalized
  z: number; // 0..1 normalized
  color: string;
  isPlayer: boolean;
  rank: number;
}

export interface HudSnapshot {
  phase: 'demo' | 'countdown' | 'racing' | 'finished';
  countdownValue: number; // 3, 2, 1, 0 (GO)
  rank: number;
  totalRacers: number;
  lap: number;
  maxLaps: number;
  raceTime: number;
  lapTime: number;
  bestLap: number | null;
  speedKmh: number;
  coins: number;
  item: ItemType | null;
  itemCharges: number;
  rouletteActive: boolean;
  rouletteDisplay: ItemType | null;
  driftLevel: 0 | 1 | 2;
  driftCharge: number; // 0..1
  isBoosting: boolean;
  isStar: boolean;
  isShrunk: boolean;
  isWrongWay: boolean;
  isRescuing: boolean;
  isAirborne: boolean;
  statusBanner: string | null;
  playerSurface: string;
  minimapBlips: MinimapBlip[];
  results: KartResult[];
  // Debug telemetry
  debugInfo: {
    fps: number;
    x: number;
    y: number;
    z: number;
    gx: number;
    gz: number;
    headingDeg: number;
    tileName: string;
    checkpoint: number;
    totalCheckpoints: number;
    hazardsCount: number;
    shellsCount: number;
    progress: number;
  };
}

export type GameMode = 'title' | 'cup_select' | 'free_select' | 'racing' | 'editor' | 'results' | 'cup_podium';

export interface TouchInputState {
  left: boolean;
  right: boolean;
  accel: boolean;
  brake: boolean;
  drift: boolean;
  item: boolean;
}

export const POINTS_TABLE = [15, 12, 10, 8, 6, 4, 2, 1];

export const ITEM_LIST: ItemMeta[] = [
  { id: 'mushroom', name: 'ダッシュキノコ', shortName: 'キノコ', category: 'buff', color: '#ff5252', bg: '#7f1d1d', charges: 1 },
  { id: 'triple_mushroom', name: 'トリプルキノコ', shortName: '3xキノコ', category: 'buff', color: '#fb7185', bg: '#881337', charges: 3 },
  { id: 'star', name: 'スーパースター', shortName: 'スター', category: 'buff', color: '#facc15', bg: '#713f12', charges: 1 },
  { id: 'feather', name: 'ジャンプハネ', shortName: 'ハネ', category: 'buff', color: '#60a5fa', bg: '#1e3a8a', charges: 1 },
  { id: 'green_shell', name: 'ミドリこうら', shortName: '緑コウラ', category: 'hazard', color: '#4ade80', bg: '#14532d', charges: 1 },
  { id: 'red_shell', name: 'アカこうら', shortName: '赤コウラ', category: 'hazard', color: '#ef4444', bg: '#7f1d1d', charges: 1 },
  { id: 'banana', name: 'バナナのかわ', shortName: 'バナナ', category: 'hazard', color: '#fde047', bg: '#713f12', charges: 1 },
  { id: 'oil', name: 'オイルトラップ', shortName: 'オイル', category: 'hazard', color: '#a78bfa', bg: '#3b0764', charges: 1 },
  { id: 'lightning', name: 'サンダー', shortName: 'サンダー', category: 'hazard', color: '#38bdf8', bg: '#0c4a6e', charges: 1 },
];

export const ITEM_MAP: Record<ItemType, ItemMeta> = ITEM_LIST.reduce((acc, m) => {
  acc[m.id] = m;
  return acc;
}, {} as Record<ItemType, ItemMeta>);

export const RACERS: RacerConfig[] = [
  { id: 'red',    name: 'レッドエース',   code: 'R1', bodyColor: '#e11d48', accentColor: '#fef08a', helmetColor: '#dc2626', visorColor: '#1e293b', topSpeed: 4, accel: 4, handling: 3, weight: 3 },
  { id: 'green',  name: 'グリーンボルト', code: 'G2', bodyColor: '#16a34a', accentColor: '#bbf7d0', helmetColor: '#15803d', visorColor: '#0f172a', topSpeed: 4, accel: 3, handling: 4, weight: 3 },
  { id: 'pink',   name: 'ピンククラウン', code: 'P3', bodyColor: '#ec4899', accentColor: '#fde68a', helmetColor: '#db2777', visorColor: '#1e1b4b', topSpeed: 3, accel: 5, handling: 5, weight: 2 },
  { id: 'yellow', name: 'イエロースター', code: 'Y4', bodyColor: '#eab308', accentColor: '#ffffff', helmetColor: '#ca8a04', visorColor: '#0f172a', topSpeed: 3, accel: 5, handling: 4, weight: 2 },
  { id: 'blue',   name: 'ブルーターボ',   code: 'B5', bodyColor: '#2563eb', accentColor: '#bae6fd', helmetColor: '#1d4ed8', visorColor: '#0f172a', topSpeed: 4, accel: 3, handling: 4, weight: 4 },
  { id: 'orange', name: 'オレンジタンク', code: 'O6', bodyColor: '#f97316', accentColor: '#fed7aa', helmetColor: '#c2410c', visorColor: '#1e293b', topSpeed: 5, accel: 2, handling: 3, weight: 5 },
  { id: 'purple', name: 'パープルナイト', code: 'V7', bodyColor: '#9333ea', accentColor: '#f5d0fe', helmetColor: '#7e22ce', visorColor: '#0f172a', topSpeed: 5, accel: 3, handling: 2, weight: 5 },
  { id: 'cyan',   name: 'シアンドリフト', code: 'C8', bodyColor: '#06b6d4', accentColor: '#cffafe', helmetColor: '#0891b2', visorColor: '#0f172a', topSpeed: 3, accel: 4, handling: 5, weight: 2 },
];

export const DEFAULT_DEBUG_SETTINGS: DebugSettings = {
  enabled: false,
  showWaypoints: false,
  showHitboxes: false,
  noAbyss: false,
  autoDrive: false,
  speedMult: 1.0,
  gravityMult: 1.0,
  driftGrip: 1.0,
  infiniteItems: false,
};

export const TILE_LABELS: Record<number, { label: string; short: string; color: string; desc: string }> = {
  [TileType.Road]:         { label: '舗装路',       short: '道',   color: '#475569', desc: '通常の高速コース路面' },
  [TileType.Offroad]:      { label: 'オフロード',   short: '芝',   color: '#22c55e', desc: '減速する路面（キノコ・スターで無視可）' },
  [TileType.DirtShortcut]: { label: '近道ダート',   short: '近道', color: '#b45309', desc: '少し減速するショートカット路面' },
  [TileType.Boost]:        { label: 'スピードアップ', short: '加速', color: '#f97316', desc: '踏むと強力ダッシュ' },
  [TileType.Jump]:         { label: 'ジャンプ台',   short: '跳',   color: '#06b6d4', desc: '高く跳び奈落や壁をショートカット' },
  [TileType.Abyss]:        { label: '奈落',         short: '奈落', color: '#0f172a', desc: '落ちると救助ドローンで復帰' },
  [TileType.Wall]:         { label: 'ブロック壁',   short: '壁',   color: '#94a3b8', desc: '衝突して跳ね返る高い壁' },
  [TileType.LowWall]:      { label: '低い壁(飛越可)', short: '低壁', color: '#eab308', desc: 'ハネやジャンプ台で飛び越えられる壁' },
  [TileType.Start]:        { label: 'スタートライン', short: 'S/F',  color: '#f8fafc', desc: 'レースの開始・周回ライン' },
  [TileType.ItemBox]:      { label: 'アイテムBOX',  short: '箱',   color: '#ec4899', desc: '邪魔・強化アイテムを獲得' },
  [TileType.Coin]:         { label: 'コイン',       short: '金',   color: '#facc15', desc: '最大10枚で最高速度アップ' },
  [TileType.Prop]:         { label: '木・柱',       short: '障害', color: '#166534', desc: '当たると跳ね返るオブジェクト' },
};

export const THEME_INFO: Record<CourseTheme, { name: string; sky: string; fog: string; ground: string }> = {
  grass:   { name: 'サーキット草原', sky: '#5ca9f5', fog: '#8bc4fb', ground: '#2d8a4e' },
  donut:   { name: 'ドーナツ湖畔',   sky: '#4a90d9', fog: '#85bef2', ground: '#3b9b59' },
  ghost:   { name: 'ゴースト屋敷',   sky: '#22213d', fog: '#323059', ground: '#4a3f35' },
  desert:  { name: 'デザート砂漠',   sky: '#f3b36d', fog: '#f7c98f', ground: '#d49a4c' },
  snow:    { name: 'スノーゲレンデ', sky: '#7cc4fa', fog: '#b5dffb', ground: '#dbeafe' },
  castle:  { name: 'マグマ砦',       sky: '#3b151a', fog: '#5c2020', ground: '#3f3f46' },
  sky:     { name: 'スカイガーデン', sky: '#38bdf8', fog: '#93dcfb', ground: '#7dd3fc' },
  rainbow: { name: 'レインボー',     sky: '#0c1026', fog: '#14193b', ground: '#1e1b4b' },
};
