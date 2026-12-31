import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bug,
  Coins,
  Flag,
  Gamepad2,
  Hammer,
  Pause,
  Play,
  RotateCcw,
  Save,
  Shuffle,
  Smartphone,
  Trophy,
  Volume2,
  VolumeX,
  ArrowLeft,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react';
import { AndroidExportModal } from './components/AndroidExportModal';
import { CourseEditor } from './components/CourseEditor';
import { DebugPanel } from './components/DebugPanel';
import { ItemIcon } from './components/ItemIcon';
import { TrackMiniMap } from './components/TrackMiniMap';
import { soundEngine } from './game/audio';
import { KartGameEngine } from './game/engine';
import {
  BUILTIN_TRACKS,
  generateRandomTrack,
  getAllCups,
  getAllTracks,
  loadCustomTracks,
  saveCustomTracks,
} from './game/tracks';
import {
  CupData,
  DEFAULT_DEBUG_SETTINGS,
  DebugSettings,
  EngineClass,
  GameMode,
  HudSnapshot,
  ITEM_MAP,
  ItemType,
  KartResult,
  RACERS,
  THEME_INFO,
  TrackData,
} from './game/types';

function formatTime(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec)) return '--:--.--';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const cs = Math.floor((sec % 1) * 100);
  return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<KartGameEngine | null>(null);

  const [customTracks, setCustomTracks] = useState<TrackData[]>(() => loadCustomTracks());
  const allTracks = useMemo(() => getAllTracks(customTracks), [customTracks]);
  const allCups = useMemo(() => getAllCups(customTracks), [customTracks]);

  const [mode, setMode] = useState<GameMode>('title');
  const [selectedRacerId, setSelectedRacerId] = useState<string>('red');
  const [engineClass, setEngineClass] = useState<EngineClass>(100);
  const [activeCup, setActiveCup] = useState<CupData | null>(null);
  const [cupTrackIndex, setCupTrackIndex] = useState<number>(0);
  const [cupPoints, setCupPoints] = useState<Record<string, number>>({});
  const [activeTrack, setActiveTrack] = useState<TrackData>(BUILTIN_TRACKS[0]);
  const [isTestDrive, setIsTestDrive] = useState(false);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [results, setResults] = useState<KartResult[]>([]);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [debugSettings, setDebugSettings] = useState<DebugSettings>(DEFAULT_DEBUG_SETTINGS);
  const [showAndroidModal, setShowAndroidModal] = useState(false);
  const [showTouchControls, setShowTouchControls] = useState(() => {
    if (typeof window === 'undefined') return false;
    return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  });

  // Store latest finish handler in ref so engine never tears down
  const finishHandlerRef = useRef<(res: KartResult[]) => void>(() => {});
  finishHandlerRef.current = (res: KartResult[]) => {
    setResults(res);
    // Update cumulative points during Grand Prix Cup mode
    if (activeCup) {
      const nextPts: Record<string, number> = {};
      for (const r of res) {
        nextPts[r.racerId] = r.totalPoints;
      }
      setCupPoints(nextPts);
    }
    setMode('results');
  };

  // Mount Three.js engine once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const engine = new KartGameEngine(
      mount,
      BUILTIN_TRACKS[0],
      DEFAULT_DEBUG_SETTINGS,
      (snapshot) => setHud(snapshot),
      (res) => finishHandlerRef.current(res),
    );
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Global F1 hotkey to toggle Debug Mode
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'F1') {
        e.preventDefault();
        setDebugSettings((prev) => {
          const next = { ...prev, enabled: !prev.enabled };
          engineRef.current?.setDebugSettings(next);
          return next;
        });
      } else if (e.code === 'Escape' && mode === 'racing') {
        setPaused((p) => {
          const np = !p;
          engineRef.current?.setPaused(np);
          return np;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);

  const updateDebug = useCallback((next: DebugSettings) => {
    setDebugSettings(next);
    engineRef.current?.setDebugSettings(next);
  }, []);

  const toggleMute = () => {
    soundEngine.unlock();
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const handleSaveCustomTracks = (tracks: TrackData[]) => {
    setCustomTracks(tracks);
    saveCustomTracks(tracks);
  };

  const startRaceOnTrack = (
    track: TrackData,
    cup: CupData | null,
    trackIdx: number,
    ptsMap: Record<string, number>,
    testDrive = false,
  ) => {
    soundEngine.unlock();
    setActiveTrack(track);
    setActiveCup(cup);
    setCupTrackIndex(trackIdx);
    setCupPoints(ptsMap);
    setIsTestDrive(testDrive);
    setPaused(false);
    setResults([]);
    setMode('racing');
    engineRef.current?.loadTrack(track, 'countdown', selectedRacerId, engineClass, ptsMap);
  };

  const [savedRandomId, setSavedRandomId] = useState<string | null>(null);

  const startCup = (cup: CupData) => {
    if (cup.isRandom) {
      const firstRandom = generateRandomTrack(1);
      setSavedRandomId(null);
      startRaceOnTrack(firstRandom, cup, 0, {});
      return;
    }
    if (cup.trackIds.length === 0) return;
    const first = allTracks.find((t) => t.id === cup.trackIds[0]);
    if (!first) return;
    setSavedRandomId(null);
    startRaceOnTrack(first, cup, 0, {});
  };

  const handleSaveRandomTrack = (tr: TrackData) => {
    const saved: TrackData = {
      ...tr,
      id: `custom_${Date.now()}`,
      isCustom: true,
      waypoints: undefined,
      createdAt: Date.now(),
    };
    handleSaveCustomTracks([...customTracks, saved]);
    setSavedRandomId(tr.id);
  };

  const handleNextRace = () => {
    if (!activeCup) {
      startRaceOnTrack(
        activeTrack.id.startsWith('random_') ? generateRandomTrack(1) : activeTrack,
        null,
        0,
        {},
        isTestDrive,
      );
      return;
    }
    if (activeCup.isRandom) {
      const total = activeCup.totalRaces ?? 4;
      const nextIdx = cupTrackIndex + 1;
      if (nextIdx >= total) {
        setMode('cup_podium');
        return;
      }
      const nextRandom = generateRandomTrack(nextIdx + 1);
      setSavedRandomId(null);
      startRaceOnTrack(nextRandom, activeCup, nextIdx, cupPoints);
      return;
    }
    const nextIdx = cupTrackIndex + 1;
    if (nextIdx >= activeCup.trackIds.length) {
      setMode('cup_podium');
      return;
    }
    const nextTrack = allTracks.find((t) => t.id === activeCup.trackIds[nextIdx]);
    if (nextTrack) {
      startRaceOnTrack(nextTrack, activeCup, nextIdx, cupPoints);
    } else {
      setMode('cup_podium');
    }
  };

  const returnToTitle = () => {
    setPaused(false);
    setActiveCup(null);
    setIsTestDrive(false);
    setMode('title');
    engineRef.current?.loadTrack(BUILTIN_TRACKS[0], 'demo', selectedRacerId, engineClass, {});
  };

  const touchBind = (key: 'left' | 'right' | 'accel' | 'brake' | 'drift' | 'item') => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      engineRef.current?.setTouchInput({ [key]: true });
    },
    onPointerUp: () => engineRef.current?.setTouchInput({ [key]: false }),
    onPointerLeave: () => engineRef.current?.setTouchInput({ [key]: false }),
    onPointerCancel: () => engineRef.current?.setTouchInput({ [key]: false }),
  });

  const selectedRacer = RACERS.find((r) => r.id === selectedRacerId) || RACERS[0];
  const displayItem: ItemType | null = hud?.rouletteActive ? hud.rouletteDisplay : hud?.item ?? null;
  const flashAlpha = engineRef.current?.getLightningFlash() ?? 0;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b1020] text-slate-100">
      {/* Persistent Full-Viewport 3D WebGL Canvas */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0" />

      {/* Lightning screen flash */}
      {flashAlpha > 0.02 && (
        <div
          className="fixed inset-0 z-20 pointer-events-none bg-white"
          style={{ opacity: Math.min(0.7, flashAlpha * 0.7) }}
        />
      )}

      {/* ---------------- TITLE SCREEN ---------------- */}
      {mode === 'title' && (
        <div className="fixed inset-0 z-10 flex flex-col justify-between p-5 sm:p-8 bg-gradient-to-t from-[#0b1020]/90 via-[#0b1020]/35 to-[#0b1020]/55 pointer-events-none">
          {/* Minimal Top Bar */}
          <div className="flex items-center justify-between pointer-events-auto">
            <div className="flex items-center gap-3 text-xs text-slate-300">
              <span>8人対戦</span>
              <span aria-hidden="true">·</span>
              <span>全5カップ（自動生成あり）</span>
              <span aria-hidden="true">·</span>
              <span>コース作成対応</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowAndroidModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#111827]/90 hover:bg-emerald-700/80 border border-white/15 rounded-lg transition-colors whitespace-nowrap"
              >
                <Smartphone size={14} />
                Android Studio出力
              </button>
              <button
                onClick={() => updateDebug({ ...debugSettings, enabled: !debugSettings.enabled })}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap ${
                  debugSettings.enabled
                    ? 'bg-sky-600 border-sky-400 text-white'
                    : 'bg-[#111827]/90 hover:bg-white/15 border-white/15 text-slate-300'
                }`}
              >
                <Bug size={14} />
                デバッグ
              </button>
              <button
                onClick={toggleMute}
                className="p-2 bg-[#111827]/90 hover:bg-white/15 border border-white/15 rounded-lg"
                title={muted ? '音オン' : 'ミュート'}
              >
                {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
              </button>
            </div>
          </div>

          {/* Center Title & Actions */}
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pointer-events-auto">
            <div className="max-w-xl">
              <h1 className="font-display font-bold tracking-tight text-white drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)] text-4xl sm:text-6xl leading-none">
                レトロカートGP <span className="text-amber-400">3D</span>
              </h1>
              <p className="mt-3 text-sm sm:text-base text-slate-200 drop-shadow max-w-md leading-relaxed">
                ジャンプドリフト・ミニターボ・加速パネル・奈落ショートカット・9種のアイテムで競う8人カートレース。
              </p>

              {/* Primary Mode Buttons */}
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() => setMode('cup_select')}
                  className="flex items-center gap-2 px-6 py-3 bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-base rounded-xl shadow-lg transition-transform active:scale-95 whitespace-nowrap"
                >
                  <Trophy size={18} />
                  グランプリ
                </button>
                <button
                  onClick={() => setMode('free_select')}
                  className="flex items-center gap-2 px-5 py-3 bg-sky-600 hover:bg-sky-500 text-white font-display font-bold text-sm rounded-xl shadow-lg transition-colors whitespace-nowrap"
                >
                  <Flag size={16} />
                  フリーレース
                </button>
                <button
                  onClick={() => setMode('editor')}
                  className="flex items-center gap-2 px-5 py-3 bg-[#111827]/95 hover:bg-slate-800 text-white border border-white/20 font-display font-bold text-sm rounded-xl shadow-lg transition-colors whitespace-nowrap"
                >
                  <Hammer size={16} />
                  コース作成
                </button>
              </div>
            </div>

            {/* Compact Racer & CC Picker */}
            <div className="w-full lg:w-[400px] bg-[#0f1629]/92 border border-white/15 rounded-2xl p-4 shadow-2xl">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-slate-300">マシン選択</span>
                <div className="flex items-center gap-1 bg-black/40 p-0.5 rounded-lg">
                  {([50, 100, 150] as EngineClass[]).map((cc) => (
                    <button
                      key={cc}
                      onClick={() => setEngineClass(cc)}
                      className={`px-2.5 py-1 text-[11px] font-display font-bold rounded-md transition-colors ${
                        engineClass === cc ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {cc}cc
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5 mb-3">
                {RACERS.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setSelectedRacerId(r.id)}
                    className={`p-1.5 rounded-lg border text-center transition-colors ${
                      selectedRacerId === r.id
                        ? 'border-amber-400 bg-white/15'
                        : 'border-white/10 bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    <div
                      className="w-full h-3 rounded-sm mb-1"
                      style={{ backgroundColor: r.bodyColor }}
                    />
                    <div className="text-[10px] font-mono-num font-bold">{r.code}</div>
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-bold text-white">{selectedRacer.name}</span>
                <span className="text-[11px] text-slate-400 font-mono-num">{selectedRacer.code}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[10px] text-slate-400">
                <div>
                  <div className="flex justify-between mb-0.5"><span>最高速</span><span className="text-white">{selectedRacer.topSpeed}</span></div>
                  <div className="h-1.5 bg-white/10 rounded overflow-hidden">
                    <div className="h-full bg-rose-400" style={{ width: `${selectedRacer.topSpeed * 20}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between mb-0.5"><span>加速</span><span className="text-white">{selectedRacer.accel}</span></div>
                  <div className="h-1.5 bg-white/10 rounded overflow-hidden">
                    <div className="h-full bg-amber-400" style={{ width: `${selectedRacer.accel * 20}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between mb-0.5"><span>旋回</span><span className="text-white">{selectedRacer.handling}</span></div>
                  <div className="h-1.5 bg-white/10 rounded overflow-hidden">
                    <div className="h-full bg-sky-400" style={{ width: `${selectedRacer.handling * 20}%` }} />
                  </div>
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-white/10 text-[10px] text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                <span>W/↑: アクセル</span>
                <span>A/D/←→: ハンドル</span>
                <span>Shift/Space: ジャンプ・ドリフト</span>
                <span>X/E/Enter: アイテム</span>
                <span>F1: デバッグ</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- GRAND PRIX CUP SELECT ---------------- */}
      {mode === 'cup_select' && (
        <div className="fixed inset-0 z-20 bg-[#0b1020]/92 flex flex-col p-5 sm:p-8 overflow-y-auto">
          <div className="max-w-5xl w-full mx-auto">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setMode('title')}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-white/10 hover:bg-white/15 rounded-lg"
                >
                  <ArrowLeft size={16} />戻る
                </button>
                <h2 className="font-display text-2xl sm:text-3xl font-bold">グランプリ カップ選択</h2>
              </div>
              <span className="text-xs font-display font-bold text-amber-400">{engineClass}cc / {selectedRacer.name}</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {allCups.map((cup) => {
                const tracks = cup.trackIds
                  .map((id) => allTracks.find((t) => t.id === id))
                  .filter(Boolean) as TrackData[];
                return (
                  <div
                    key={cup.id}
                    className="bg-[#111827] border border-white/15 rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <div
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-950 font-bold"
                            style={{ backgroundColor: cup.color }}
                          >
                            {cup.isRandom ? <Shuffle size={18} /> : <Trophy size={18} />}
                          </div>
                          <div>
                            <h3 className="font-display text-xl font-bold">{cup.name}</h3>
                            <p className="text-xs text-slate-400">{cup.description}</p>
                          </div>
                        </div>
                        <span className="text-xs text-slate-400 tabular-nums">
                          {cup.isRandom ? `${cup.totalRaces ?? 4} 連戦` : `${tracks.length} コース`}
                        </span>
                      </div>

                      <div className="mt-4 flex gap-3 overflow-x-auto pb-1">
                        {cup.isRandom ? (
                          <div className="w-full flex items-center justify-between gap-3 bg-pink-950/35 border border-pink-500/30 rounded-xl p-3.5 text-xs text-pink-100">
                            <div>
                              <div className="font-bold text-pink-300 mb-1">毎レース完全新規のコースを自動生成</div>
                              <div className="text-[11px] text-pink-100/80 leading-relaxed">
                                テーマ・レイアウト・奈落・ジャンプ台・近道ダート・加速パネルがゴールするたびに造り変えられます。気に入ったコースは結果画面からカスタムカップに保存できます。
                              </div>
                            </div>
                          </div>
                        ) : (
                          tracks.map((tr, i) => (
                            <div key={tr.id} className="shrink-0">
                              <TrackMiniMap track={tr} size={86} />
                              <div className="mt-1 text-[11px] font-medium truncate max-w-[86px]">
                                {i + 1}. {tr.name}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-white/10">
                      <span className="text-[11px] text-slate-400">優勝ポイント制 (15/12/10/8/6/4/2/1)</span>
                      <button
                        onClick={() => startCup(cup)}
                        disabled={!cup.isRandom && tracks.length === 0}
                        className="flex items-center gap-1.5 px-5 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-display font-bold text-xs rounded-lg whitespace-nowrap"
                      >
                        {cup.isRandom ? <Shuffle size={14} /> : <Play size={14} fill="currentColor" />}
                        {cup.isRandom ? 'ランダム参戦' : '参戦する'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- FREE RACE SELECT ---------------- */}
      {mode === 'free_select' && (
        <div className="fixed inset-0 z-20 bg-[#0b1020]/92 flex flex-col p-5 sm:p-8 overflow-y-auto">
          <div className="max-w-6xl w-full mx-auto">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setMode('title')}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-white/10 hover:bg-white/15 rounded-lg"
                >
                  <ArrowLeft size={16} />戻る
                </button>
                <h2 className="font-display text-2xl font-bold">フリーレース コース選択</h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => startRaceOnTrack(generateRandomTrack(1), null, 0, {})}
                  className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-pink-600 hover:bg-pink-500 rounded-lg"
                >
                  <Shuffle size={14} />ランダム生成して走る
                </button>
                <button
                  onClick={() => setMode('editor')}
                  className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-sky-600 hover:bg-sky-500 rounded-lg"
                >
                  <Hammer size={14} />コース作成
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
              {allTracks.map((tr) => (
                <button
                  key={tr.id}
                  onClick={() => startRaceOnTrack(tr, null, 0, {})}
                  className="group text-left bg-[#111827] hover:bg-[#192338] border border-white/12 hover:border-amber-400/60 rounded-xl p-3 transition-colors"
                >
                  <div className="flex justify-center mb-2.5">
                    <TrackMiniMap track={tr} size={120} />
                  </div>
                  <div className="font-bold text-sm truncate group-hover:text-amber-300">{tr.name}</div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                    {tr.isCustom ? 'カスタム' : THEME_INFO[tr.theme].name} · {tr.laps}周
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- RACE HUD (No backdrop-blur over WebGL!) ---------------- */}
      {mode === 'racing' && hud && (
        <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
          {/* Top row */}
          <div className="flex items-start justify-between gap-2">
            {/* Top-left: Rank & Lap */}
            <div className="bg-[#0b1020]/82 border border-white/15 rounded-xl px-3.5 py-2 flex items-center gap-4">
              <div>
                <div className="text-[10px] text-slate-400 leading-none">順位</div>
                <div className="font-display font-bold leading-none mt-1">
                  <span className={`text-3xl sm:text-4xl tabular-nums ${hud.rank === 1 ? 'text-amber-400' : 'text-white'}`}>
                    {hud.rank}
                  </span>
                  <span className="text-sm text-slate-400">/{hud.totalRacers}</span>
                </div>
              </div>
              <div className="h-9 w-px bg-white/15" />
              <div>
                <div className="text-[10px] text-slate-400 leading-none">ラップ</div>
                <div className="font-display font-bold text-2xl leading-none mt-1 tabular-nums">
                  {hud.lap}<span className="text-sm text-slate-400">/{hud.maxLaps}</span>
                </div>
              </div>
            </div>

            {/* Top-center: Item Roulette Box */}
            <button
              onClick={() => engineRef.current?.setTouchInput({ item: true })}
              onPointerUp={() => engineRef.current?.setTouchInput({ item: false })}
              className="pointer-events-auto flex flex-col items-center bg-[#0b1020]/86 border-2 border-white/25 rounded-2xl px-4 py-2 min-w-[92px] shadow-lg active:scale-95 transition-transform"
              title="アイテム使用 (X / E / Enter)"
            >
              <div className="w-11 h-11 rounded-xl bg-slate-900/90 flex items-center justify-center border border-white/10">
                {displayItem ? (
                  <ItemIcon item={displayItem} size={28} />
                ) : (
                  <span className="text-slate-600 text-xs font-mono-num">---</span>
                )}
              </div>
              <span className="text-[10px] font-bold mt-1 text-slate-200 whitespace-nowrap">
                {displayItem
                  ? `${ITEM_MAP[displayItem].shortName}${hud.itemCharges > 1 && !hud.rouletteActive ? ` (${hud.itemCharges})` : ''}`
                  : 'アイテム'}
              </span>
            </button>

            {/* Top-right: Timer & quick buttons */}
            <div className="flex flex-col items-end gap-1.5 pointer-events-auto">
              <div className="bg-[#0b1020]/82 border border-white/15 rounded-xl px-3 py-1.5 font-mono-num text-sm sm:text-base font-bold text-white">
                {formatTime(hud.raceTime)}
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setShowTouchControls((v) => !v)}
                  className={`p-1.5 rounded-lg border ${showTouchControls ? 'bg-sky-600 border-sky-400 text-white' : 'bg-[#0b1020]/82 border-white/15 text-slate-300'}`}
                  title="タッチ操作切替"
                >
                  <Gamepad2 size={15} />
                </button>
                <button
                  onClick={() => updateDebug({ ...debugSettings, enabled: !debugSettings.enabled })}
                  className={`p-1.5 rounded-lg border ${debugSettings.enabled ? 'bg-sky-600 border-sky-400 text-white' : 'bg-[#0b1020]/82 border-white/15 text-slate-300'}`}
                  title="デバッグ (F1)"
                >
                  <Bug size={15} />
                </button>
                <button
                  onClick={toggleMute}
                  className="p-1.5 rounded-lg bg-[#0b1020]/82 border border-white/15 text-slate-300"
                  title="音量"
                >
                  {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                </button>
                <button
                  onClick={() => {
                    const np = !paused;
                    setPaused(np);
                    engineRef.current?.setPaused(np);
                  }}
                  className="p-1.5 rounded-lg bg-[#0b1020]/82 border border-white/15 text-slate-300"
                  title="一時停止 (Esc)"
                >
                  <Pause size={15} />
                </button>
              </div>
            </div>
          </div>

          {/* Center transient banners */}
          <div className="flex flex-col items-center justify-center gap-2">
            {hud.phase === 'countdown' && hud.countdownValue > 0 && (
              <div className="font-display font-bold text-7xl sm:text-8xl text-amber-400 drop-shadow-[0_8px_18px_rgba(0,0,0,0.85)]">
                {hud.countdownValue}
              </div>
            )}
            {hud.statusBanner && (
              <div className="font-display font-bold text-2xl sm:text-4xl text-white bg-[#0b1020]/80 border border-amber-400/50 px-6 py-2 rounded-xl shadow-2xl">
                {hud.statusBanner}
              </div>
            )}
            {hud.isWrongWay && hud.phase === 'racing' && (
              <div className="font-display font-bold text-xl text-rose-400 bg-[#0b1020]/90 border border-rose-500 px-4 py-1.5 rounded-lg">
                逆走注意！
              </div>
            )}
          </div>

          {/* Bottom row: Minimap & Speedometer + optional Touch controls */}
          <div className="flex items-end justify-between gap-3">
            {/* Minimap */}
            <div className="flex flex-col gap-1.5">
              <TrackMiniMap track={activeTrack} blips={hud.minimapBlips} size={118} />
              <div className="text-[11px] font-medium text-slate-200 bg-[#0b1020]/75 px-2 py-0.5 rounded w-fit">
                {activeTrack.name} · {hud.playerSurface}
              </div>
            </div>

            {/* Speed / Coins / Drift charge */}
            <div className="bg-[#0b1020]/82 border border-white/15 rounded-xl px-4 py-2.5 flex flex-col items-end min-w-[148px]">
              <div className="flex items-center gap-2 text-amber-400 text-xs font-mono-num font-bold mb-1">
                <Coins size={14} />
                <span>{String(hud.coins).padStart(2, '0')}</span>
              </div>
              <div className="font-display font-bold leading-none">
                <span className={`text-3xl sm:text-4xl tabular-nums ${hud.isBoosting || hud.isStar ? 'text-amber-300' : 'text-white'}`}>
                  {hud.speedKmh}
                </span>
                <span className="text-[11px] text-slate-400 ml-1">KM/H</span>
              </div>
              <div className="mt-2 w-full h-2 bg-white/10 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-colors ${
                    hud.driftLevel === 2 ? 'bg-orange-400' : hud.driftLevel === 1 ? 'bg-sky-400' : 'bg-slate-400'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, hud.driftCharge * 100))}%` }}
                />
              </div>
              <div className="text-[9px] text-slate-400 mt-0.5">
                {hud.driftLevel === 2 ? 'SUPER TURBO READY' : hud.driftLevel === 1 ? 'MINI TURBO READY' : 'DRIFT CHARGE'}
              </div>
            </div>
          </div>

          {/* Mobile / Android Touch Controls */}
          {showTouchControls && !paused && (
            <div className="fixed inset-x-3 bottom-24 sm:bottom-28 flex items-end justify-between pointer-events-none z-20">
              <div className="flex items-center gap-2 pointer-events-auto">
                <button
                  {...touchBind('left')}
                  className="w-16 h-16 rounded-2xl bg-[#111827]/75 border border-white/25 active:bg-sky-500/80 flex items-center justify-center text-white"
                >
                  <ChevronLeft size={32} />
                </button>
                <button
                  {...touchBind('right')}
                  className="w-16 h-16 rounded-2xl bg-[#111827]/75 border border-white/25 active:bg-sky-500/80 flex items-center justify-center text-white"
                >
                  <ChevronRight size={32} />
                </button>
              </div>
              <div className="flex items-center gap-2 pointer-events-auto">
                <button
                  {...touchBind('item')}
                  className="w-14 h-14 rounded-2xl bg-pink-600/75 border border-white/25 active:bg-pink-400 flex items-center justify-center text-xs font-bold"
                >
                  ITEM
                </button>
                <button
                  {...touchBind('drift')}
                  className="w-16 h-16 rounded-2xl bg-sky-600/75 border border-white/25 active:bg-sky-400 flex items-center justify-center text-xs font-bold"
                >
                  JUMP
                  <br />
                  DRIFT
                </button>
                <button
                  {...touchBind('accel')}
                  className="w-16 h-16 rounded-2xl bg-emerald-600/80 border border-white/25 active:bg-emerald-400 flex items-center justify-center text-xs font-bold"
                >
                  GAS
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------------- PAUSE MENU ---------------- */}
      {mode === 'racing' && paused && (
        <div className="fixed inset-0 z-30 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-xs bg-[#111827] border border-white/15 rounded-2xl p-6 text-center shadow-2xl space-y-3">
            <h2 className="font-display text-2xl font-bold">一時停止</h2>
            <p className="text-xs text-slate-400">{activeTrack.name}</p>
            <button
              onClick={() => {
                setPaused(false);
                engineRef.current?.setPaused(false);
              }}
              className="w-full py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm rounded-xl"
            >
              レース再開
            </button>
            <button
              onClick={() => startRaceOnTrack(activeTrack, activeCup, cupTrackIndex, cupPoints, isTestDrive)}
              className="w-full py-2.5 bg-white/10 hover:bg-white/15 text-sm font-medium rounded-xl flex items-center justify-center gap-1.5"
            >
              <RotateCcw size={14} />やり直す
            </button>
            {isTestDrive && (
              <button
                onClick={() => {
                  setPaused(false);
                  setMode('editor');
                }}
                className="w-full py-2.5 bg-sky-600 hover:bg-sky-500 text-sm font-bold rounded-xl"
              >
                エディターに戻る
              </button>
            )}
            <button
              onClick={returnToTitle}
              className="w-full py-2.5 bg-white/5 hover:bg-white/10 text-slate-300 text-sm rounded-xl"
            >
              タイトルへ戻る
            </button>
          </div>
        </div>
      )}

      {/* ---------------- RACE RESULTS ---------------- */}
      {mode === 'results' && (
        <div className="fixed inset-0 z-30 bg-[#0b1020]/90 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-[#111827] border border-white/15 rounded-2xl shadow-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="text-xs text-amber-400 font-bold">
                  {activeCup
                    ? `${activeCup.name} 第${cupTrackIndex + 1}戦 / ${activeCup.isRandom ? (activeCup.totalRaces ?? 4) : activeCup.trackIds.length}`
                    : 'フリーレース結果'}
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold">{activeTrack.name} ゴール！</h2>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-400">あなたの順位</div>
                <div className="font-display text-4xl font-bold text-amber-400 tabular-nums">
                  {results.find((r) => r.isPlayer)?.rank ?? '-'}位
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-white/10 mb-5">
              <table className="w-full text-sm">
                <thead className="bg-black/40 text-xs text-slate-400">
                  <tr>
                    <th className="py-2 px-3 text-left">順位</th>
                    <th className="py-2 px-3 text-left">レーサー</th>
                    <th className="py-2 px-3 text-right">タイム</th>
                    <th className="py-2 px-3 text-right">獲得</th>
                    {activeCup && <th className="py-2 px-3 text-right">合計Pt</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 tabular-nums">
                  {results.map((r) => (
                    <tr
                      key={r.racerId}
                      className={r.isPlayer ? 'bg-amber-400/15 font-bold' : 'bg-transparent'}
                    >
                      <td className="py-2 px-3 font-display font-bold">{r.rank}</td>
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2">
                          <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: r.bodyColor }} />
                          <span>{r.name}</span>
                          {r.isPlayer && <span className="text-[10px] text-amber-300">(YOU)</span>}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num text-xs">{formatTime(r.finishTime)}</td>
                      <td className="py-2 px-3 text-right text-emerald-400 font-mono-num">+{r.pointsEarned}</td>
                      {activeCup && <td className="py-2 px-3 text-right font-mono-num font-bold">{r.totalPoints}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              {activeTrack.id.startsWith('random_') && (
                <button
                  onClick={() => handleSaveRandomTrack(activeTrack)}
                  disabled={savedRandomId === activeTrack.id}
                  className="flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 rounded-xl"
                >
                  <Save size={14} />
                  {savedRandomId === activeTrack.id ? '保存済み' : 'このコースを保存'}
                </button>
              )}
              {isTestDrive && (
                <button
                  onClick={() => setMode('editor')}
                  className="px-4 py-2.5 text-xs font-bold bg-sky-600 hover:bg-sky-500 rounded-xl"
                >
                  エディターに戻る
                </button>
              )}
              <button
                onClick={returnToTitle}
                className="px-4 py-2.5 text-xs font-medium bg-white/10 hover:bg-white/15 rounded-xl"
              >
                タイトルへ
              </button>
              <button
                onClick={() => startRaceOnTrack(activeTrack, activeCup, cupTrackIndex, cupPoints, isTestDrive)}
                className="px-4 py-2.5 text-xs font-medium bg-white/10 hover:bg-white/15 rounded-xl"
              >
                同じコースで再戦
              </button>
              <button
                onClick={handleNextRace}
                className="flex items-center gap-1.5 px-5 py-2.5 text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-xl"
              >
                {activeCup?.isRandom && <Shuffle size={14} />}
                {activeCup
                  ? cupTrackIndex + 1 >= (activeCup.isRandom ? (activeCup.totalRaces ?? 4) : activeCup.trackIds.length)
                    ? '総合表彰式へ'
                    : activeCup.isRandom
                      ? '新コースを自動生成して次へ'
                      : '次のコースへ'
                  : activeTrack.id.startsWith('random_')
                    ? '別コースを自動生成'
                    : 'もう一度走る'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- GRAND PRIX CUP PODIUM ---------------- */}
      {mode === 'cup_podium' && activeCup && (
        <div className="fixed inset-0 z-30 bg-[#0b1020]/95 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-[#111827] border border-amber-400/40 rounded-2xl shadow-2xl p-6 text-center">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-amber-400 text-slate-950 mb-3">
              <Trophy size={30} />
            </div>
            <h2 className="font-display text-3xl font-bold">{activeCup.name} 総合結果</h2>
            <div className="mt-5 space-y-2 text-left">
              {[...RACERS]
                .map((r) => ({ ...r, pts: cupPoints[r.id] ?? 0 }))
                .sort((a, b) => b.pts - a.pts)
                .map((r, i) => (
                  <div
                    key={r.id}
                    className={`flex items-center justify-between px-4 py-2.5 rounded-xl border ${
                      r.id === selectedRacerId
                        ? 'bg-amber-400/15 border-amber-400/60 font-bold'
                        : 'bg-white/5 border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`font-display text-lg font-bold w-6 ${
                          i === 0 ? 'text-amber-400' : i === 1 ? 'text-slate-200' : i === 2 ? 'text-orange-400' : 'text-slate-400'
                        }`}
                      >
                        {i + 1}
                      </span>
                      <span className="w-3.5 h-3.5 rounded-sm" style={{ backgroundColor: r.bodyColor }} />
                      <span>{r.name}</span>
                      {r.id === selectedRacerId && <span className="text-[11px] text-amber-300">(YOU)</span>}
                    </div>
                    <span className="font-mono-num font-bold text-amber-300">{r.pts} pts</span>
                  </div>
                ))}
            </div>
            <div className="mt-6 flex justify-center gap-3">
              <button
                onClick={() => setMode('cup_select')}
                className="px-5 py-2.5 text-xs font-bold bg-sky-600 hover:bg-sky-500 rounded-xl"
              >
                別カップに挑戦
              </button>
              <button
                onClick={returnToTitle}
                className="px-5 py-2.5 text-xs font-medium bg-white/10 hover:bg-white/15 rounded-xl"
              >
                タイトルへ戻る
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- COURSE EDITOR ---------------- */}
      {mode === 'editor' && (
        <CourseEditor
          customTracks={customTracks}
          initialTrack={activeTrack.isCustom ? activeTrack : undefined}
          onSaveTracks={handleSaveCustomTracks}
          onTestDrive={(tr) => startRaceOnTrack(tr, null, 0, {}, true)}
          onBack={returnToTitle}
        />
      )}

      {/* ---------------- DEBUG OVERLAY ---------------- */}
      {debugSettings.enabled && hud && mode !== 'editor' && (
        <DebugPanel
          settings={debugSettings}
          hud={hud}
          onChange={updateDebug}
          onGiveItem={(item) => engineRef.current?.debugGiveItem(item)}
          onAddCoins={() => engineRef.current?.debugAddCoins()}
          onSkipLap={() => engineRef.current?.debugSkipLap()}
          onFinishFirst={() => engineRef.current?.debugFinishFirst()}
          onTeleportStart={() => engineRef.current?.debugTeleportToStart()}
          onSpawnHazard={() => engineRef.current?.debugSpawnTestHazard()}
          onClose={() => updateDebug({ ...debugSettings, enabled: false })}
        />
      )}

      {/* ---------------- ANDROID STUDIO EXPORT MODAL ---------------- */}
      {showAndroidModal && (
        <AndroidExportModal
          customTracks={customTracks}
          onClose={() => setShowAndroidModal(false)}
        />
      )}
    </div>
  );
}
