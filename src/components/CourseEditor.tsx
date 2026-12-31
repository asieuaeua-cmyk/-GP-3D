import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Eraser,
  FlipHorizontal2,
  Grid,
  Play,
  Plus,
  Save,
  Square,
  Trash2,
  Upload,
  Pencil,
  Route,
} from 'lucide-react';
import {
  BUILTIN_TRACKS,
  buildTrackWaypoints,
  createBlankTemplate,
  getTile,
  setTile,
} from '../game/tracks';
import {
  CourseTheme,
  GRID_SIZE,
  StartDirection,
  TILE_LABELS,
  THEME_INFO,
  TileType,
  TrackData,
  WORLD_SIZE,
} from '../game/types';

interface CourseEditorProps {
  customTracks: TrackData[];
  initialTrack?: TrackData;
  onSaveTracks: (tracks: TrackData[]) => void;
  onTestDrive: (track: TrackData) => void;
  onBack: () => void;
}

type ToolMode = 'brush' | 'rect' | 'eraser';

const EDITOR_PALETTE: TileType[] = [
  TileType.Road,
  TileType.Offroad,
  TileType.DirtShortcut,
  TileType.Boost,
  TileType.Jump,
  TileType.Abyss,
  TileType.Wall,
  TileType.LowWall,
  TileType.Start,
  TileType.ItemBox,
  TileType.Coin,
  TileType.Prop,
];

const CANVAS_PX = 560;
const CELL_PX = CANVAS_PX / GRID_SIZE;

const DRAW_COLORS: Record<number, string> = {
  [TileType.Offroad]: '#2d7a47',
  [TileType.Road]: '#64748b',
  [TileType.DirtShortcut]: '#b45309',
  [TileType.Boost]: '#f97316',
  [TileType.Jump]: '#06b6d4',
  [TileType.Abyss]: '#0b1020',
  [TileType.Wall]: '#cbd5e1',
  [TileType.LowWall]: '#eab308',
  [TileType.Start]: '#f8fafc',
  [TileType.ItemBox]: '#ec4899',
  [TileType.Coin]: '#facc15',
  [TileType.Prop]: '#14532d',
};

export const CourseEditor: React.FC<CourseEditorProps> = ({
  customTracks,
  initialTrack,
  onSaveTracks,
  onTestDrive,
  onBack,
}) => {
  const [draft, setDraft] = useState<TrackData>(() =>
    initialTrack
      ? { ...initialTrack, tiles: [...initialTrack.tiles], waypoints: undefined, isCustom: true }
      : { ...customTracks[0], tiles: [...customTracks[0].tiles], waypoints: undefined, isCustom: true },
  );
  const [selectedTile, setSelectedTile] = useState<TileType>(TileType.Road);
  const [tool, setTool] = useState<ToolMode>('brush');
  const [brushSize, setBrushSize] = useState<1 | 2 | 3>(2);
  const [mirrorX, setMirrorX] = useState(false);
  const [showAiPath, setShowAiPath] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const rectStartRef = useRef<{ gx: number; gz: number } | null>(null);
  const hoverCellRef = useRef<{ gx: number; gz: number } | null>(null);

  const previewWaypoints = useMemo(() => buildTrackWaypoints(draft), [draft]);

  const flashMsg = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg((cur) => (cur === msg ? null : cur)), 2400);
  };

  // Draw the 28x28 tile grid canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_PX, CANVAS_PX);
    for (let gz = 0; gz < GRID_SIZE; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const t = getTile(draft.tiles, gx, gz);
        ctx.fillStyle = DRAW_COLORS[t] || '#1e293b';
        ctx.fillRect(gx * CELL_PX, gz * CELL_PX, CELL_PX, CELL_PX);

        // Micro glyph cues for special tiles
        if (t === TileType.Start) {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(gx * CELL_PX, gz * CELL_PX + CELL_PX / 2 - 2, CELL_PX / 2, 4);
          ctx.fillRect(gx * CELL_PX + CELL_PX / 2, gz * CELL_PX, CELL_PX / 2, 4);
        } else if (t === TileType.Boost) {
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.moveTo(gx * CELL_PX + 3, gz * CELL_PX + CELL_PX - 4);
          ctx.lineTo(gx * CELL_PX + CELL_PX / 2, gz * CELL_PX + 4);
          ctx.lineTo(gx * CELL_PX + CELL_PX - 3, gz * CELL_PX + CELL_PX - 4);
          ctx.closePath();
          ctx.fill();
        } else if (t === TileType.Jump) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(gx * CELL_PX + 4, gz * CELL_PX + CELL_PX - 5);
          ctx.lineTo(gx * CELL_PX + CELL_PX / 2, gz * CELL_PX + 4);
          ctx.lineTo(gx * CELL_PX + CELL_PX - 4, gz * CELL_PX + CELL_PX - 5);
          ctx.stroke();
        } else if (t === TileType.LowWall) {
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(gx * CELL_PX, gz * CELL_PX + CELL_PX);
          ctx.lineTo(gx * CELL_PX + CELL_PX, gz * CELL_PX);
          ctx.stroke();
        } else if (t === TileType.ItemBox) {
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('?', gx * CELL_PX + CELL_PX / 2, gz * CELL_PX + CELL_PX / 2 + 1);
        } else if (t === TileType.Coin) {
          ctx.fillStyle = '#b45309';
          ctx.beginPath();
          ctx.arc(gx * CELL_PX + CELL_PX / 2, gz * CELL_PX + CELL_PX / 2, 4, 0, Math.PI * 2);
          ctx.fill();
        } else if (t === TileType.Prop) {
          ctx.fillStyle = '#22c55e';
          ctx.beginPath();
          ctx.arc(gx * CELL_PX + CELL_PX / 2, gz * CELL_PX + CELL_PX / 2, 5.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    if (showGrid) {
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 0.75;
      for (let i = 0; i <= GRID_SIZE; i++) {
        ctx.beginPath();
        ctx.moveTo(i * CELL_PX, 0);
        ctx.lineTo(i * CELL_PX, CANVAS_PX);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i * CELL_PX);
        ctx.lineTo(CANVAS_PX, i * CELL_PX);
        ctx.stroke();
      }
    }

    // AI preview loop
    if (showAiPath && previewWaypoints.length >= 2) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      previewWaypoints.forEach((wp, i) => {
        const px = ((wp.x + WORLD_SIZE / 2) / WORLD_SIZE) * CANVAS_PX;
        const pz = ((wp.z + WORLD_SIZE / 2) / WORLD_SIZE) * CANVAS_PX;
        if (i === 0) ctx.moveTo(px, pz);
        else ctx.lineTo(px, pz);
      });
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [draft.tiles, showAiPath, showGrid, previewWaypoints]);

  const getCellFromEvent = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const gx = Math.floor(((e.clientX - rect.left) / rect.width) * GRID_SIZE);
    const gz = Math.floor(((e.clientY - rect.top) / rect.height) * GRID_SIZE);
    return {
      gx: Math.max(0, Math.min(GRID_SIZE - 1, gx)),
      gz: Math.max(0, Math.min(GRID_SIZE - 1, gz)),
    };
  };

  const applyBrush = (gx: number, gz: number, tileVal: TileType) => {
    setDraft((prev) => {
      const next = [...prev.tiles];
      const offset = brushSize === 1 ? 0 : brushSize === 2 ? 0 : 1;
      const span = brushSize === 1 ? 1 : brushSize === 2 ? 2 : 3;
      for (let dz = -offset; dz < span - offset; dz++) {
        for (let dx = -offset; dx < span - offset; dx++) {
          const tx = gx + dx;
          const tz = gz + dz;
          setTile(next, tx, tz, tileVal);
          if (mirrorX) {
            setTile(next, GRID_SIZE - 1 - tx, tz, tileVal);
          }
        }
      }
      return { ...prev, tiles: next, waypoints: undefined };
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const cell = getCellFromEvent(e);
    hoverCellRef.current = cell;
    isDrawingRef.current = true;
    if (tool === 'rect') {
      rectStartRef.current = cell;
    } else {
      applyBrush(cell.gx, cell.gz, tool === 'eraser' ? TileType.Offroad : selectedTile);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const cell = getCellFromEvent(e);
    if (tool !== 'rect') {
      if (hoverCellRef.current?.gx === cell.gx && hoverCellRef.current?.gz === cell.gz) return;
      hoverCellRef.current = cell;
      applyBrush(cell.gx, cell.gz, tool === 'eraser' ? TileType.Offroad : selectedTile);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool === 'rect' && rectStartRef.current) {
      const end = getCellFromEvent(e);
      const start = rectStartRef.current;
      const tileVal = selectedTile;
      setDraft((prev) => {
        const next = [...prev.tiles];
        for (let z = Math.min(start.gz, end.gz); z <= Math.max(start.gz, end.gz); z++) {
          for (let x = Math.min(start.gx, end.gx); x <= Math.max(start.gx, end.gx); x++) {
            setTile(next, x, z, tileVal);
            if (mirrorX) setTile(next, GRID_SIZE - 1 - x, z, tileVal);
          }
        }
        return { ...prev, tiles: next, waypoints: undefined };
      });
    }
    isDrawingRef.current = false;
    rectStartRef.current = null;
    hoverCellRef.current = null;
  };

  const handleSave = () => {
    const clean: TrackData = {
      ...draft,
      name: draft.name.trim() || 'カスタムコース',
      isCustom: true,
      waypoints: undefined,
      createdAt: Date.now(),
    };
    const exists = customTracks.some((t) => t.id === clean.id);
    const updated = exists
      ? customTracks.map((t) => (t.id === clean.id ? clean : t))
      : [...customTracks, clean];
    onSaveTracks(updated);
    setDraft(clean);
    flashMsg('カスタムコースを保存しました！');
  };

  const handleNew = (kind: 'oval' | 'figure' | 'chasm' | 'empty') => {
    const fresh = createBlankTemplate(kind);
    fresh.name = `マイコース ${customTracks.length + 1}`;
    setDraft(fresh);
    flashMsg('テンプレートを読み込みました');
  };

  const handleDelete = () => {
    if (customTracks.length <= 1) {
      flashMsg('最低1コースは必要です');
      return;
    }
    const updated = customTracks.filter((t) => t.id !== draft.id);
    onSaveTracks(updated);
    setDraft({ ...updated[0], tiles: [...updated[0].tiles], waypoints: undefined });
    flashMsg('コースを削除しました');
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${draft.name || 'custom_course'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    flashMsg('JSONを出力しました');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const item: TrackData = Array.isArray(parsed) ? parsed[0] : parsed;
        if (item && Array.isArray(item.tiles) && item.tiles.length === GRID_SIZE * GRID_SIZE) {
          setDraft({ ...item, id: `custom_${Date.now()}`, isCustom: true, waypoints: undefined });
          flashMsg('JSONコースを読み込みました');
        } else {
          flashMsg('無効なコースJSONです');
        }
      } catch {
        flashMsg('読み込みに失敗しました');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const startCount = draft.tiles.filter((t) => t === TileType.Start).length;

  return (
    <div className="fixed inset-0 z-30 bg-[#0b1020] text-slate-100 flex flex-col overflow-hidden">
      {/* Editor Top Bar */}
      <header className="flex items-center justify-between gap-4 px-5 py-3 bg-[#111827] border-b border-white/10 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-white/5 hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft size={16} />
            戻る
          </button>
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            コース作成エディター
          </span>
          {statusMsg && (
            <span className="text-xs font-medium text-emerald-300 bg-emerald-950/70 border border-emerald-500/30 px-2.5 py-1 rounded-md truncate">
              {statusMsg}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleExportJson}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/5 hover:bg-white/10 rounded-lg whitespace-nowrap"
          >
            <Download size={14} />
            JSON出力
          </button>
          <label className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/5 hover:bg-white/10 rounded-lg cursor-pointer whitespace-nowrap">
            <Upload size={14} />
            JSON読込
            <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
          </label>
          <button
            onClick={handleSave}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg whitespace-nowrap"
          >
            <Save size={14} />
            保存
          </button>
          <button
            onClick={() => {
              handleSave();
              onTestDrive({ ...draft, waypoints: undefined, isCustom: true });
            }}
            className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg whitespace-nowrap"
          >
            <Play size={14} fill="currentColor" />
            テスト走行
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Left: Saved courses & Track settings */}
        <aside className="w-full lg:w-72 bg-[#0f1629] border-b lg:border-b-0 lg:border-r border-white/10 p-4 flex flex-col gap-4 overflow-y-auto shrink-0">
          <div>
            <div className="text-xs text-slate-400 mb-2">保存済みコース</div>
            <div className="flex flex-col gap-1.5 max-h-36 overflow-y-auto">
              {customTracks.map((ct) => (
                <button
                  key={ct.id}
                  onClick={() => setDraft({ ...ct, tiles: [...ct.tiles], waypoints: undefined, isCustom: true })}
                  className={`text-left px-3 py-2 rounded-lg text-xs font-medium transition-colors flex items-center justify-between ${
                    draft.id === ct.id ? 'bg-sky-600 text-white' : 'bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <span className="truncate">{ct.name}</span>
                  <span className="text-[11px] opacity-75 shrink-0 ml-2">{THEME_INFO[ct.theme].name.slice(0, 4)}</span>
                </button>
              ))}
            </div>
            <div className="flex gap-1.5 mt-2">
              <button
                onClick={() => handleNew('oval')}
                className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium bg-white/5 hover:bg-white/10 rounded-md"
              >
                <Plus size={12} />新規
              </button>
              <button
                onClick={handleDelete}
                className="px-2.5 py-1.5 text-[11px] font-medium bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 rounded-md"
                title="削除"
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>

          <div className="border-t border-white/10 pt-3 flex flex-col gap-2.5">
            <label className="text-xs text-slate-400">
              コース名
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="mt-1 w-full bg-slate-900 border border-white/15 rounded-lg px-2.5 py-1.5 text-sm text-white focus:outline-none focus:border-sky-500"
              />
            </label>

            <label className="text-xs text-slate-400">
              テーマ
              <select
                value={draft.theme}
                onChange={(e) => setDraft({ ...draft, theme: e.target.value as CourseTheme })}
                className="mt-1 w-full bg-slate-900 border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white"
              >
                {(Object.keys(THEME_INFO) as CourseTheme[]).map((k) => (
                  <option key={k} value={k}>{THEME_INFO[k].name}</option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-slate-400">
                周回数
                <select
                  value={draft.laps}
                  onChange={(e) => setDraft({ ...draft, laps: Number(e.target.value) })}
                  className="mt-1 w-full bg-slate-900 border border-white/15 rounded-lg px-2 py-1.5 text-xs text-white"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>{n} 周</option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-slate-400">
                開始方向
                <select
                  value={draft.startDir}
                  onChange={(e) => setDraft({ ...draft, startDir: e.target.value as StartDirection })}
                  className="mt-1 w-full bg-slate-900 border border-white/15 rounded-lg px-2 py-1.5 text-xs text-white"
                >
                  <option value="N">北 (上)</option>
                  <option value="E">東 (右)</option>
                  <option value="S">南 (下)</option>
                  <option value="W">西 (左)</option>
                </select>
              </label>
            </div>
          </div>

          <div className="border-t border-white/10 pt-3">
            <div className="text-xs text-slate-400 mb-1.5">テンプレート / リミックス</div>
            <div className="grid grid-cols-2 gap-1.5">
              <button onClick={() => handleNew('oval')} className="px-2 py-1.5 text-[11px] bg-white/5 hover:bg-white/10 rounded-md">オーバル</button>
              <button onClick={() => handleNew('figure')} className="px-2 py-1.5 text-[11px] bg-white/5 hover:bg-white/10 rounded-md">テクニカル</button>
              <button onClick={() => handleNew('chasm')} className="px-2 py-1.5 text-[11px] bg-white/5 hover:bg-white/10 rounded-md">奈落ジャンプ</button>
              <button onClick={() => handleNew('empty')} className="px-2 py-1.5 text-[11px] bg-white/5 hover:bg-white/10 rounded-md">ほぼ空白</button>
            </div>
            <select
              defaultValue=""
              onChange={(e) => {
                const found = BUILTIN_TRACKS.find((t) => t.id === e.target.value);
                if (found) {
                  setDraft({
                    ...found,
                    id: `custom_${Date.now()}`,
                    name: `${found.name} 改`,
                    tiles: [...found.tiles],
                    isCustom: true,
                    waypoints: undefined,
                  });
                  flashMsg(`${found.name} をコピーしました`);
                }
                e.target.value = '';
              }}
              className="mt-2 w-full bg-slate-900 border border-white/15 rounded-lg px-2 py-1.5 text-[11px] text-slate-300"
            >
              <option value="">公式コースをコピーして改造...</option>
              {BUILTIN_TRACKS.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>
        </aside>

        {/* Center: Interactive Grid Canvas */}
        <main className="flex-1 flex flex-col items-center justify-center p-4 min-h-0 overflow-auto">
          {/* Tool strip */}
          <div className="flex flex-wrap items-center justify-center gap-2 mb-3">
            <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-white/10">
              <button
                onClick={() => setTool('brush')}
                className={`flex items-center gap-1 px-2.5 py-1 text-xs rounded-md ${tool === 'brush' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                <Pencil size={13} />ペン
              </button>
              <button
                onClick={() => setTool('rect')}
                className={`flex items-center gap-1 px-2.5 py-1 text-xs rounded-md ${tool === 'rect' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                <Square size={13} />四角
              </button>
              <button
                onClick={() => setTool('eraser')}
                className={`flex items-center gap-1 px-2.5 py-1 text-xs rounded-md ${tool === 'eraser' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                <Eraser size={13} />消しゴム
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-white/10 text-xs">
              {([1, 2, 3] as const).map((sz) => (
                <button
                  key={sz}
                  onClick={() => setBrushSize(sz)}
                  className={`px-2 py-1 rounded-md tabular-nums ${brushSize === sz ? 'bg-white/15 text-white' : 'text-slate-400'}`}
                >
                  {sz}x{sz}
                </button>
              ))}
            </div>

            <button
              onClick={() => setMirrorX((v) => !v)}
              className={`flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border ${mirrorX ? 'bg-amber-500/20 border-amber-400 text-amber-200' : 'bg-slate-900 border-white/10 text-slate-400'}`}
            >
              <FlipHorizontal2 size={13} />左右対称
            </button>
            <button
              onClick={() => setShowAiPath((v) => !v)}
              className={`flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border ${showAiPath ? 'bg-sky-500/20 border-sky-400 text-sky-200' : 'bg-slate-900 border-white/10 text-slate-400'}`}
            >
              <Route size={13} />AIルート
            </button>
            <button
              onClick={() => setShowGrid((v) => !v)}
              className={`flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border ${showGrid ? 'bg-white/15 border-white/25 text-white' : 'bg-slate-900 border-white/10 text-slate-400'}`}
            >
              <Grid size={13} />グリッド
            </button>
          </div>

          <div className="relative rounded-xl overflow-hidden border-2 border-white/20 shadow-2xl max-w-full">
            <canvas
              ref={canvasRef}
              width={CANVAS_PX}
              height={CANVAS_PX}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="block touch-none cursor-crosshair max-w-[92vw] max-h-[60vh] lg:max-h-[72vh] w-auto h-auto aspect-square"
            />
          </div>

          <div className="mt-2 flex items-center gap-4 text-xs text-slate-400 tabular-nums">
            <span>28 × 28 タイル</span>
            <span>·</span>
            <span className={startCount > 0 ? 'text-emerald-400' : 'text-rose-400'}>
              スタートライン: {startCount}マス {startCount === 0 ? '（配置してください）' : ''}
            </span>
            <span>·</span>
            <span>AIポイント: {previewWaypoints.length}</span>
          </div>
        </main>

        {/* Right: Tile Palette */}
        <aside className="w-full lg:w-64 bg-[#0f1629] border-t lg:border-t-0 lg:border-l border-white/10 p-4 overflow-y-auto shrink-0">
          <div className="text-xs text-slate-400 mb-2">タイルパレット</div>
          <div className="grid grid-cols-3 lg:grid-cols-2 gap-2">
            {EDITOR_PALETTE.map((t) => {
              const info = TILE_LABELS[t];
              const active = selectedTile === t && tool !== 'eraser';
              return (
                <button
                  key={t}
                  onClick={() => {
                    setSelectedTile(t);
                    if (tool === 'eraser') setTool('brush');
                  }}
                  className={`p-2 rounded-lg text-left border transition-colors ${
                    active
                      ? 'bg-sky-600/30 border-sky-400 text-white'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-4 h-4 rounded-sm shrink-0 border border-white/30"
                      style={{ backgroundColor: DRAW_COLORS[t] }}
                    />
                    <span className="text-[11px] font-bold truncate">{info.short}</span>
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5 truncate">{info.label}</div>
                </button>
              );
            })}
          </div>
          <div className="mt-4 p-3 rounded-lg bg-slate-900/90 border border-white/10 text-[11px] text-slate-300 leading-relaxed">
            <div className="font-bold text-white mb-1">{TILE_LABELS[selectedTile]?.label}</div>
            {TILE_LABELS[selectedTile]?.desc}
          </div>
        </aside>
      </div>
    </div>
  );
};
