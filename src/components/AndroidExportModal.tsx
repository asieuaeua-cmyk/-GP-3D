import React, { useState } from 'react';
import { CheckCircle2, Download, Smartphone, X } from 'lucide-react';
import { TrackData } from '../game/types';
import { AndroidExportResult, exportAndroidStudioProject } from '../utils/androidExporter';

interface AndroidExportModalProps {
  customTracks: TrackData[];
  onClose: () => void;
}

export const AndroidExportModal: React.FC<AndroidExportModalProps> = ({
  customTracks,
  onClose,
}) => {
  const [appName, setAppName] = useState('レトロカートGP 3D');
  const [packageName, setPackageName] = useState('com.retrokart.gp3d');
  const [versionName, setVersionName] = useState('1.0.0');
  const [versionCode, setVersionCode] = useState(1);
  const [lockLandscape, setLockLandscape] = useState(true);
  const [includeCustomTracks, setIncludeCustomTracks] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [result, setResult] = useState<AndroidExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    setResult(null);
    try {
      const res = await exportAndroidStudioProject({
        appName,
        packageName,
        versionName,
        versionCode,
        lockLandscape,
        includeCustomTracks,
        customTracks,
      });
      setResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ZIP生成に失敗しました');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-lg bg-[#111827] border border-white/15 rounded-2xl shadow-2xl p-6 text-slate-100">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/20 text-emerald-400">
              <Smartphone size={20} />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold leading-tight">Android Studio プロジェクト出力</h2>
              <p className="text-xs text-slate-400">Kotlin + Gradle + WebViewAssetLoader ZIP</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-3 text-sm">
          <label className="block">
            <span className="text-xs text-slate-400">アプリ名</span>
            <input
              type="text"
              value={appName}
              onChange={(e) => setAppName(e.target.value)}
              className="mt-1 w-full bg-slate-900 border border-white/15 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
            />
          </label>

          <label className="block">
            <span className="text-xs text-slate-400">パッケージ名 (applicationId)</span>
            <input
              type="text"
              value={packageName}
              onChange={(e) => setPackageName(e.target.value)}
              placeholder="com.example.retrokart"
              className="mt-1 w-full bg-slate-900 border border-white/15 rounded-lg px-3 py-2 text-sm font-mono-num focus:outline-none focus:border-emerald-500"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-slate-400">バージョン名</span>
              <input
                type="text"
                value={versionName}
                onChange={(e) => setVersionName(e.target.value)}
                className="mt-1 w-full bg-slate-900 border border-white/15 rounded-lg px-3 py-2 text-sm font-mono-num"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-400">バージョンコード</span>
              <input
                type="number"
                min={1}
                value={versionCode}
                onChange={(e) => setVersionCode(Math.max(1, Number(e.target.value)))}
                className="mt-1 w-full bg-slate-900 border border-white/15 rounded-lg px-3 py-2 text-sm font-mono-num"
              />
            </label>
          </div>

          <div className="flex flex-col gap-2 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={lockLandscape}
                onChange={(e) => setLockLandscape(e.target.checked)}
                className="accent-emerald-500"
              />
              横画面固定 (Sensor Landscape) に設定する
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCustomTracks}
                onChange={(e) => setIncludeCustomTracks(e.target.checked)}
                className="accent-emerald-500"
              />
              作成したカスタムコース ({customTracks.length}件) のバックアップを同梱する
            </label>
          </div>
        </div>

        {result && (
          <div className="mt-4 p-3 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200 flex items-start gap-2">
            <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-400" />
            <div>
              <div className="font-bold">{result.fileName} を出力しました ({result.sizeKb} KB)</div>
              <div className="mt-1 text-emerald-300/90">
                {result.bundledAssetsCount > 0
                  ? `Webアセット ${result.bundledAssetsCount} ファイルを同梱済みです。展開して Android Studio で Open → Run ですぐに動きます。`
                  : '開発モードからの出力のため、ZIP内の README_ANDROID_STUDIO.md の手順に沿って dist/ を assets/www/ へコピーしてご利用ください。'}
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
            エラー: {error}
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium bg-white/5 hover:bg-white/10 rounded-lg"
          >
            閉じる
          </button>
          <button
            onClick={handleExport}
            disabled={exporting}
            className="flex items-center gap-2 px-5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-lg"
          >
            <Download size={14} />
            {exporting ? 'ZIP生成中...' : 'ZIPをダウンロード'}
          </button>
        </div>
      </div>
    </div>
  );
};
