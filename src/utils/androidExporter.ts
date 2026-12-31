import JSZip from 'jszip';
import { TrackData } from '../game/types';

export interface AndroidExportOptions {
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  lockLandscape: boolean;
  includeCustomTracks: boolean;
  customTracks: TrackData[];
}

export interface AndroidExportResult {
  fileName: string;
  bundledAssetsCount: number;
  sizeKb: number;
}

function sanitizePackage(pkg: string): string {
  const cleaned = pkg
    .toLowerCase()
    .replace(/[^a-z0-9.]/g, '')
    .replace(/\.+/g, '.')
    .replace(/^\.|\.$/g, '');
  if (!cleaned.includes('.')) return 'com.retrokart.gp3d';
  return cleaned;
}

function xmlEscape(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildMainActivityKt(pkg: string, lockLandscape: boolean): string {
  return `package ${pkg}

import android.annotation.SuppressLint
import android.content.pm.ActivityInfo
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewAssetLoader

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var assetLoader: WebViewAssetLoader

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        ${lockLandscape ? 'requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE' : '// Flexible orientation'}
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        webView = WebView(this).apply {
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            isFocusable = true
            isFocusableInTouchMode = true
            setBackgroundColor(0xFF0B1020.toInt())
        }
        setContentView(webView)
        enableImmersiveFullscreen()

        assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
            useWideViewPort = true
            loadWithOverviewMode = true
        }

        webView.webChromeClient = WebChromeClient()
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }
        }

        webView.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    private fun enableImmersiveFullscreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.let { controller ->
                controller.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                controller.systemBarsBehavior =
                    WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    or View.SYSTEM_UI_FLAG_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            )
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) enableImmersiveFullscreen()
    }

    override fun onPause() {
        super.onPause()
        webView.onPause()
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        enableImmersiveFullscreen()
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }
}
`;
}

/**
 * Generates and downloads a complete Android Studio (Kotlin + Gradle) project ZIP
 * ready to open directly in Android Studio, including bundled web assets if reachable.
 */
export async function exportAndroidStudioProject(
  options: AndroidExportOptions,
): Promise<AndroidExportResult> {
  const zip = new JSZip();
  const pkg = sanitizePackage(options.packageName);
  const pkgPath = pkg.replace(/\./g, '/');
  const appNameSafe = xmlEscape(options.appName.trim() || 'レトロカートGP 3D');

  // 1. Root Gradle files
  zip.file(
    'settings.gradle.kts',
    `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "RetroKartGP3D"
include(":app")
`,
  );

  zip.file(
    'build.gradle.kts',
    `plugins {
    id("com.android.application") version "8.7.2" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}
`,
  );

  zip.file(
    'gradle.properties',
    `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`,
  );

  // 2. App module Gradle config
  zip.file(
    'app/build.gradle.kts',
    `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "${pkg}"
    compileSdk = 35

    defaultConfig {
        applicationId = "${pkg}"
        minSdk = 24
        targetSdk = 35
        versionCode = ${Math.max(1, Math.floor(options.versionCode))}
        versionName = "${options.versionName.trim() || '1.0.0'}"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
}
`,
  );

  zip.file('app/proguard-rules.pro', `# Keep WebView JS interfaces\n-keepattributes *Annotation*\n`);

  // 3. AndroidManifest.xml
  zip.file(
    'app/src/main/AndroidManifest.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-feature android:glEsVersion="0x00020000" android:required="true" />

    <application
        android:allowBackup="true"
        android:hardwareAccelerated="true"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/Theme.RetroKartGP">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:hardwareAccelerated="true"
            android:configChanges="orientation|screenSize|screenLayout|keyboardHidden|smallestScreenSize"
            ${options.lockLandscape ? 'android:screenOrientation="sensorLandscape"' : ''}>
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
  );

  // 4. MainActivity.kt
  zip.file(`app/src/main/java/${pkgPath}/MainActivity.kt`, buildMainActivityKt(pkg, options.lockLandscape));

  // 5. Resources (strings, colors, themes, adaptive launcher icon)
  zip.file(
    'app/src/main/res/values/strings.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${appNameSafe}</string>
</resources>
`,
  );

  zip.file(
    'app/src/main/res/values/colors.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#0B1020</color>
    <color name="surface_dark">#0B1020</color>
</resources>
`,
  );

  zip.file(
    'app/src/main/res/values/themes.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.RetroKartGP" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="android:windowBackground">@color/surface_dark</item>
        <item name="android:statusBarColor">@color/surface_dark</item>
        <item name="android:navigationBarColor">@color/surface_dark</item>
        <item name="android:windowFullscreen">true</item>
    </style>
</resources>
`,
  );

  zip.file(
    'app/src/main/res/drawable/ic_launcher_foreground.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#EF4444"
        android:pathData="M28,64 L40,42 L68,42 L80,64 Z" />
    <path
        android:fillColor="#FACC15"
        android:pathData="M42,42 L66,42 L62,54 L46,54 Z" />
    <path
        android:fillColor="#1E293B"
        android:pathData="M34,64 m-9,0 a9,9 0 1,0 18,0 a9,9 0 1,0 -18,0" />
    <path
        android:fillColor="#1E293B"
        android:pathData="M74,64 m-9,0 a9,9 0 1,0 18,0 a9,9 0 1,0 -18,0" />
</vector>
`,
  );

  zip.file(
    'app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`,
  );

  // 6. Capacitor config (for optional CLI sync workflow)
  zip.file(
    'capacitor.config.json',
    JSON.stringify(
      {
        appId: pkg,
        appName: options.appName.trim() || 'レトロカートGP 3D',
        webDir: 'dist',
        server: { androidScheme: 'https' },
      },
      null,
      2,
    ),
  );

  // 7. Bundle custom tracks backup if requested
  if (options.includeCustomTracks) {
    zip.file(
      'app/src/main/assets/www/custom_tracks_backup.json',
      JSON.stringify(options.customTracks, null, 2),
    );
  }

  // 8. Attempt to bundle live web build assets from current origin
  let bundledAssetsCount = 0;
  try {
    const htmlRes = await fetch('./index.html', { cache: 'no-store' });
    if (htmlRes.ok) {
      let html = await htmlRes.text();
      // Rewrite root-relative asset paths (/assets/...) to relative (./assets/...) for WebViewAssetLoader
      const assetMatches = new Set<string>();
      const attrRegex = /(?:src|href)=["'](\/?assets\/[^"']+)["']/g;
      let m: RegExpExecArray | null;
      while ((m = attrRegex.exec(html)) !== null) {
        assetMatches.add(m[1]);
      }

      if (assetMatches.size > 0) {
        for (const rawPath of assetMatches) {
          const clean = rawPath.replace(/^\//, '');
          try {
            const res = await fetch(`./${clean}`, { cache: 'no-store' });
            if (res.ok) {
              const buf = await res.arrayBuffer();
              zip.file(`app/src/main/assets/www/${clean}`, buf);
              bundledAssetsCount++;
              // Ensure relative path in HTML
              html = html.split(rawPath).join(`./${clean}`);
            }
          } catch {
            // Skip individual unreachable asset
          }
        }
        zip.file('app/src/main/assets/www/index.html', html);
      } else {
        // Likely running inside Vite dev server; provide clear placeholder HTML + README
        zip.file('app/src/main/assets/www/index.html', buildSetupPlaceholderHtml(options.appName));
      }
    } else {
      zip.file('app/src/main/assets/www/index.html', buildSetupPlaceholderHtml(options.appName));
    }
  } catch {
    zip.file('app/src/main/assets/www/index.html', buildSetupPlaceholderHtml(options.appName));
  }

  // 9. README with exact Japanese steps for Android Studio
  zip.file(
    'README_ANDROID_STUDIO.md',
    `# ${options.appName} — Android Studio プロジェクト

このZIPは Android Studio（Kotlin + Gradle + WebViewAssetLoader）でそのまま開けるプロジェクトです。
Three.js 3D WebGL レンダリング、タッチ操作、コース保存（localStorage）、効果音再生に対応しています。

## 構成
- パッケージ名: \`${pkg}\`
- バージョン: \`${options.versionName}\` (code: ${options.versionCode})
- 画面向き: ${options.lockLandscape ? '横画面固定 (Landscape)' : '自動回転'}
- Webアセット同梱数: ${bundledAssetsCount} ファイル${bundledAssetsCount === 0 ? '（※開発モードからの出力のため、下記のビルド手順を実施してください）' : '（そのまま起動可能！）'}

## Android Studio での手順
1. このZIPを展開し、Android Studio で **Open** → 展開したフォルダを選択します。
2. Gradle Sync が完了するまで待ちます（初回は数分かかります）。
${
  bundledAssetsCount === 0
    ? `3. 元のWebプロジェクトで \`npm run build\` を実行し、生成された \`dist/\` の中身すべてを
   このプロジェクトの \`app/src/main/assets/www/\` フォルダへコピーしてください。
4. Android Studio 上部の **Run (▶)** を押してエミュレータまたは実機で起動します。`
    : `3. Android Studio 上部の **Run (▶)** を押すだけでエミュレータまたは実機で起動します！`
}

## APK / AAB ビルド方法
- メニュー **Build → Generate Signed App Bundle / APK...** からリリース用 APK または Google Play 用 AAB を生成できます。

## カスタムコースについて
- \`app/src/main/assets/www/custom_tracks_backup.json\` に、出力時点のカスタムコースがバックアップされています。
- ゲーム内の「コース作成 → JSON読込」から復元できます。

## 推奨端末環境
- Android 7.0 (API 24) 以上
- WebGL 2.0 対応の最新 Android System WebView
`,
  );

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const fileName = `RetroKartGP3D-AndroidStudio-v${options.versionName || '1.0.0'}.zip`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);

  return {
    fileName,
    bundledAssetsCount,
    sizeKb: Math.max(1, Math.round(blob.size / 1024)),
  };
}

function buildSetupPlaceholderHtml(appName: string): string {
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${appName}</title>
<style>
  body { margin:0; font-family: sans-serif; background:#0b1020; color:#f8fafc; display:flex; align-items:center; justify-content:center; min-height:100vh; padding:24px; text-align:center; }
  .card { max-width:520px; background:#111827; border:1px solid #334155; border-radius:16px; padding:28px; }
  code { background:#1e293b; padding:2px 6px; border-radius:6px; color:#38bdf8; }
</style>
</head>
<body>
  <div class="card">
    <h1>${appName}</h1>
    <p>Webプロジェクトで <code>npm run build</code> を実行し、生成された <code>dist/</code> の中身を <code>app/src/main/assets/www/</code> に上書きコピーしてください。</p>
  </div>
</body>
</html>`;
}
