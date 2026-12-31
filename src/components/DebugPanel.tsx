import React from 'react';
import { Bug, Coins, FastForward, Flag, MapPin, ShieldAlert, X } from 'lucide-react';
import { DebugSettings, HudSnapshot, ITEM_LIST, ItemType } from '../game/types';

interface DebugPanelProps {
  settings: DebugSettings;
  hud: HudSnapshot;
  onChange: (next: DebugSettings) => void;
  onGiveItem: (item: ItemType) => void;
  onAddCoins: () => void;
  onSkipLap: () => void;
  onFinishFirst: () => void;
  onTeleportStart: () => void;
  onSpawnHazard: () => void;
  onClose: () => void;
}

export const DebugPanel: React.FC<DebugPanelProps> = ({
  settings,
  hud,
  onChange,
  onGiveItem,
  onAddCoins,
  onSkipLap,
  onFinishFirst,
  onTeleportStart,
  onSpawnHazard,
  onClose,
}) => {
  const toggle = (key: keyof DebugSettings) => {
    onChange({ ...settings, [key]: !settings[key] });
  };

  return (
    <div className="fixed top-14 right-3 z-40 w-72 max-h-[82vh] overflow-y-auto bg-[#0c1224]/95 border border-sky-400/40 rounded-xl shadow-2xl p-3 text-xs text-slate-100">
      <div className="flex items-center justify-between border-b border-white/10 pb-2 mb-2.5">
        <div className="flex items-center gap-1.5 font-display font-bold text-sky-300">
          <Bug size={14} />
          デバッグモード (F1)
        </div>
        <button onClick={onClose} className="p-1 hover:bg-white/10 rounded">
          <X size={14} />
        </button>
      </div>

      {/* Live telemetry */}
      <div className="grid grid-cols-2 gap-x-2 gap-y-1 font-mono-num text-[11px] bg-black/40 rounded-lg p-2 mb-2.5 border border-white/10">
        <span className="text-slate-400">FPS</span>
        <span className="text-right text-emerald-300">{hud.debugInfo.fps}</span>
        <span className="text-slate-400">座標 XYZ</span>
        <span className="text-right">{hud.debugInfo.x}, {hud.debugInfo.y}, {hud.debugInfo.z}</span>
        <span className="text-slate-400">タイル</span>
        <span className="text-right truncate">{hud.debugInfo.gx},{hud.debugInfo.gz} ({hud.debugInfo.tileName})</span>
        <span className="text-slate-400">向き</span>
        <span className="text-right">{hud.debugInfo.headingDeg}°</span>
        <span className="text-slate-400">進行WP</span>
        <span className="text-right">{hud.debugInfo.checkpoint}/{hud.debugInfo.totalCheckpoints}</span>
        <span className="text-slate-400">設置/甲羅</span>
        <span className="text-right">{hud.debugInfo.hazardsCount} / {hud.debugInfo.shellsCount}</span>
      </div>

      {/* Toggles */}
      <div className="grid grid-cols-2 gap-1.5 mb-3">
        {(
          [
            ['showWaypoints', 'AIルート表示'],
            ['showHitboxes', '当たり判定'],
            ['noAbyss', '奈落落下無効'],
            ['autoDrive', 'AI自動運転'],
            ['infiniteItems', 'アイテム無限'],
          ] as [keyof DebugSettings, string][]
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => toggle(k)}
            className={`px-2 py-1.5 rounded-md text-[11px] font-medium border transition-colors ${
              settings[k]
                ? 'bg-sky-600/40 border-sky-400 text-white'
                : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Physics sliders */}
      <div className="space-y-2 mb-3 bg-white/5 rounded-lg p-2">
        <label className="block">
          <div className="flex justify-between text-[10px] text-slate-300 font-mono-num">
            <span>速度倍率</span>
            <span>{settings.speedMult.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min="0.5"
            max="2.5"
            step="0.1"
            value={settings.speedMult}
            onChange={(e) => onChange({ ...settings, speedMult: Number(e.target.value) })}
            className="w-full accent-sky-400"
          />
        </label>
        <label className="block">
          <div className="flex justify-between text-[10px] text-slate-300 font-mono-num">
            <span>重力倍率</span>
            <span>{settings.gravityMult.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min="0.4"
            max="2.0"
            step="0.1"
            value={settings.gravityMult}
            onChange={(e) => onChange({ ...settings, gravityMult: Number(e.target.value) })}
            className="w-full accent-sky-400"
          />
        </label>
        <label className="block">
          <div className="flex justify-between text-[10px] text-slate-300 font-mono-num">
            <span>ドリフト旋回</span>
            <span>{settings.driftGrip.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min="0.5"
            max="2.0"
            step="0.1"
            value={settings.driftGrip}
            onChange={(e) => onChange({ ...settings, driftGrip: Number(e.target.value) })}
            className="w-full accent-sky-400"
          />
        </label>
      </div>

      {/* Instant item spawner */}
      <div className="text-[11px] text-slate-400 mb-1.5">アイテム即時付与</div>
      <div className="grid grid-cols-3 gap-1 mb-3">
        {ITEM_LIST.map((item) => (
          <button
            key={item.id}
            onClick={() => onGiveItem(item.id)}
            className="px-1.5 py-1 rounded text-[10px] font-medium bg-white/5 hover:bg-white/15 border border-white/10 truncate"
            title={item.name}
          >
            {item.shortName}
          </button>
        ))}
      </div>

      {/* Actions */}
      <div className="grid grid-cols-2 gap-1.5">
        <button onClick={onAddCoins} className="flex items-center justify-center gap-1 px-2 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 rounded text-[11px]">
          <Coins size={12} />コインMAX
        </button>
        <button onClick={onSkipLap} className="flex items-center justify-center gap-1 px-2 py-1.5 bg-white/5 hover:bg-white/15 border border-white/10 rounded text-[11px]">
          <FastForward size={12} />ラップ+1
        </button>
        <button onClick={onFinishFirst} className="flex items-center justify-center gap-1 px-2 py-1.5 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 rounded text-[11px]">
          <Flag size={12} />1位ゴール
        </button>
        <button onClick={onTeleportStart} className="flex items-center justify-center gap-1 px-2 py-1.5 bg-white/5 hover:bg-white/15 border border-white/10 rounded text-[11px]">
          <MapPin size={12} />S/Fへ戻る
        </button>
        <button onClick={onSpawnHazard} className="col-span-2 flex items-center justify-center gap-1 px-2 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 rounded text-[11px]">
          <ShieldAlert size={12} />前方にテスト障害物(バナナ＆緑コウラ)
        </button>
      </div>
    </div>
  );
};
