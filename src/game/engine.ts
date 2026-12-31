import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundEngine } from './audio';
import { KartVisual, buildKartVisual } from './kartModel';
import {
  ThemeTextures,
  createContactShadowTexture,
  createItemBoxTexture,
  createThemeTextures,
} from './textures';
import {
  buildTrackWaypoints,
  findStartInfo,
  getThemeFogColor,
  getThemeSkyColor,
  getTile,
  gridToWorld,
  isDrivableTile,
  startDirToHeading,
  startDirToVec,
  worldToGrid,
} from './tracks';
import {
  DebugSettings,
  EngineClass,
  GRID_SIZE,
  HudSnapshot,
  ITEM_MAP,
  ItemType,
  KartResult,
  POINTS_TABLE,
  RACERS,
  RacerConfig,
  TILE_LABELS,
  TILE_SIZE,
  TileType,
  TouchInputState,
  TrackData,
  WORLD_SIZE,
  Waypoint,
} from './types';

interface KartState {
  config: RacerConfig;
  isPlayer: boolean;
  visual: KartVisual;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number; // radians, 0 = -Z (North)
  speed: number;
  steerAngle: number;
  // Drift & hop
  drifting: boolean;
  driftDir: -1 | 0 | 1; // -1 left, 1 right
  driftCharge: number; // 0..2.2
  driftLevel: 0 | 1 | 2;
  visualSlideAngle: number;
  hopCooldown: number;
  // Buffs & hazards
  boostTimer: number;
  boostPower: number;
  starTimer: number;
  shrinkTimer: number;
  spinTimer: number;
  oilTimer: number;
  hitInvulnTimer: number;
  // Rescue
  rescuing: boolean;
  rescueTimer: number;
  lastSafeX: number;
  lastSafeZ: number;
  // Coins & items
  coins: number;
  item: ItemType | null;
  itemCharges: number;
  rouletteTimer: number;
  rouletteDisplay: ItemType | null;
  rouletteTickTimer: number;
  // Progress
  lap: number; // 1..maxLaps
  maxWaypointReached: number;
  nextWpIndex: number;
  progress: number; // lap * numWp + reached
  rank: number;
  finished: boolean;
  finishTime: number | null;
  lapStartTime: number;
  bestLap: number | null;
  wrongWay: boolean;
  // AI personality
  aiLaneOffset: number;
  aiSkill: number;
  aiItemDelay: number;
  // Last surface name
  surfaceLabel: string;
}

interface ItemBoxEntity {
  gx: number;
  gz: number;
  x: number;
  z: number;
  mesh: THREE.Mesh;
  respawnTimer: number;
}

interface CoinEntity {
  gx: number;
  gz: number;
  x: number;
  z: number;
  mesh: THREE.Mesh;
  respawnTimer: number;
}

interface HazardEntity {
  id: number;
  kind: 'banana' | 'oil';
  x: number;
  z: number;
  ownerId: string;
  age: number;
  mesh: THREE.Mesh;
}

interface ShellEntity {
  id: number;
  kind: 'green' | 'red';
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  ownerId: string;
  targetId: string | null;
  age: number;
  bounces: number;
  mesh: THREE.Group;
}

const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

export class KartGameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private maxAnisotropy: number;

  private trackGroup = new THREE.Group();
  private entityGroup = new THREE.Group();
  private debugGroup = new THREE.Group();
  private kartGroup = new THREE.Group();

  private themeTextures: ThemeTextures | null = null;
  private shadowTexture: THREE.CanvasTexture;
  private itemBoxTexture: THREE.CanvasTexture;

  private track!: TrackData;
  private waypoints: Waypoint[] = [];
  private engineClass: EngineClass = 100;
  private playerRacerId = 'red';
  private karts: KartState[] = [];
  private itemBoxes: ItemBoxEntity[] = [];
  private coins: CoinEntity[] = [];
  private hazards: HazardEntity[] = [];
  private shells: ShellEntity[] = [];
  private nextEntityId = 1;

  private phase: 'demo' | 'countdown' | 'racing' | 'finished' = 'demo';
  private countdownTimer = 0;
  private lastCountdownInt = 4;
  private raceTime = 0;
  private paused = false;
  private lightningFlash = 0;
  private screenShake = 0;
  private statusBanner: string | null = null;
  private statusBannerTimer = 0;

  private debugSettings: DebugSettings;
  private cumulativePoints: Record<string, number> = {};

  // Input state
  private keys = new Set<string>();
  private prevDriftPressed = false;
  private prevItemPressed = false;
  private touchInput: TouchInputState = {
    left: false, right: false, accel: false, brake: false, drift: false, item: false,
  };

  // Camera smoothing
  private camPos = new THREE.Vector3(0, 18, 40);
  private camLook = new THREE.Vector3(0, 0, 0);
  private demoAngle = 0;

  // Loop & perf
  private frameId = 0;
  private lastTime = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private fpsDisplay = 60;
  private hudEmitAccum = 0;
  private disposed = false;

  // Callbacks
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onRaceFinish?: (results: KartResult[]) => void;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundResize: () => void;
  private boundContextLost: (e: Event) => void;
  private boundContextRestored: () => void;

  constructor(
    container: HTMLElement,
    initialTrack: TrackData,
    debugSettings: DebugSettings,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onRaceFinish?: (results: KartResult[]) => void,
  ) {
    this.container = container;
    this.debugSettings = { ...debugSettings };
    this.onHudUpdate = onHudUpdate;
    this.onRaceFinish = onRaceFinish;

    // Detect software WebGL strictly via GPU renderer string
    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    this.scene = new THREE.Scene();

    // Mandatory studio reflection environment via RoomEnvironment
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.5, 650);

    // 3-point warm/cool studio outdoor rig
    const hemiLight = new THREE.HemisphereLight(0xcbe8ff, 0x3b4d3a, 0.9);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4d6, 1.85);
    keyLight.position.set(110, 155, 85);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 20;
    keyLight.shadow.camera.far = 420;
    const d = 145;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.04;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
    rimLight.position.set(-100, 70, -110);
    this.scene.add(rimLight);

    this.scene.add(this.trackGroup);
    this.scene.add(this.entityGroup);
    this.scene.add(this.kartGroup);
    this.scene.add(this.debugGroup);

    this.shadowTexture = createContactShadowTexture();
    this.itemBoxTexture = createItemBoxTexture();

    // Events
    this.boundKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          e.preventDefault();
        }
      }
      this.keys.add(e.code);
      soundEngine.unlock();
    };
    this.boundKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };
    this.boundResize = () => this.handleResize();
    this.boundContextLost = (e: Event) => {
      e.preventDefault();
      this.stopLoop();
    };
    this.boundContextRestored = () => {
      this.startLoop();
    };

    window.addEventListener('keydown', this.boundKeyDown, { passive: false });
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('resize', this.boundResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.boundContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.boundContextRestored);

    this.loadTrack(initialTrack, 'demo', this.playerRacerId, 100, {});

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTime = performance.now();
    this.startLoop();
  }

  private handleResize() {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private startLoop() {
    if (this.disposed) return;
    this.stopLoop();
    this.lastTime = performance.now();
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      this.fpsAccum += rawDt;
      this.fpsFrames++;
      if (this.fpsAccum >= 0.4) {
        this.fpsDisplay = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      if (!this.paused) {
        this.update(dt);
      }
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    this.frameId = requestAnimationFrame(tick);
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private stopLoop() {
    if (this.frameId) {
      cancelAnimationFrame(this.frameId);
      window.clearTimeout(this.frameId);
      this.frameId = 0;
    }
  }

  // ---------- Public control API ----------

  public setTouchInput(next: Partial<TouchInputState>) {
    this.touchInput = { ...this.touchInput, ...next };
    soundEngine.unlock();
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      soundEngine.updateEngine(0, false, false, false);
    }
  }

  public setDebugSettings(settings: DebugSettings) {
    this.debugSettings = { ...settings };
    this.debugGroup.visible = settings.enabled && settings.showWaypoints;
    for (const k of this.karts) {
      k.visual.hitboxMesh.visible = settings.enabled && settings.showHitboxes;
    }
  }

  public setRaceFinishCallback(cb: (results: KartResult[]) => void) {
    this.onRaceFinish = cb;
  }

  public loadTrack(
    track: TrackData,
    mode: 'demo' | 'countdown',
    playerRacerId: string,
    engineClass: EngineClass,
    cumulativePoints: Record<string, number>,
  ) {
    this.track = track;
    this.playerRacerId = playerRacerId;
    this.engineClass = engineClass;
    this.cumulativePoints = { ...cumulativePoints };
    this.phase = mode;
    this.paused = false;
    this.countdownTimer = mode === 'countdown' ? 3.2 : 0;
    this.lastCountdownInt = 4;
    this.raceTime = 0;
    this.lightningFlash = 0;
    this.screenShake = 0;
    this.statusBanner = null;
    this.statusBannerTimer = 0;
    soundEngine.stopStarMusic();

    this.waypoints = buildTrackWaypoints(track);
    this.buildTrackGeometry();
    this.buildDebugVisuals();
    this.spawnKarts();
    this.emitHud();
  }

  public debugGiveItem(item: ItemType) {
    const player = this.getPlayer();
    if (!player) return;
    player.rouletteTimer = 0;
    player.rouletteDisplay = null;
    player.item = item;
    player.itemCharges = ITEM_MAP[item].charges;
    soundEngine.playItemReady();
    this.showBanner(`${ITEM_MAP[item].name} を取得`);
  }

  public debugAddCoins() {
    const player = this.getPlayer();
    if (!player) return;
    player.coins = 10;
    soundEngine.playCoin();
    this.showBanner('コイン MAX (10)');
  }

  public debugSkipLap() {
    const player = this.getPlayer();
    if (!player || this.phase === 'demo') return;
    if (player.lap < this.track.laps) {
      player.lap += 1;
      player.maxWaypointReached = 0;
      player.progress = player.lap * this.waypoints.length;
      soundEngine.playLap(player.lap === this.track.laps);
      this.showBanner(player.lap === this.track.laps ? 'ファイナルラップ！' : `ラップ ${player.lap}/${this.track.laps}`);
    } else {
      this.debugFinishFirst();
    }
  }

  public debugFinishFirst() {
    const player = this.getPlayer();
    if (!player || this.phase === 'demo' || this.phase === 'finished') return;
    player.lap = this.track.laps;
    player.progress = (this.track.laps + 10) * this.waypoints.length;
    player.finished = true;
    player.finishTime = this.raceTime;
    this.finishRace();
  }

  public debugTeleportToStart() {
    const player = this.getPlayer();
    if (!player) return;
    const start = findStartInfo(this.track);
    player.x = start.center.x;
    player.z = start.center.z;
    player.y = 0.5;
    player.vy = 0;
    player.vx = 0;
    player.vz = 0;
    player.speed = 0;
    player.heading = startDirToHeading(this.track.startDir);
    player.rescuing = false;
    this.showBanner('スタート地点に復帰');
  }

  public debugSpawnTestHazard() {
    const player = this.getPlayer();
    if (!player) return;
    const fx = -Math.sin(player.heading);
    const fz = -Math.cos(player.heading);
    this.spawnHazard('banana', player.x + fx * 12, player.z + fz * 12, 'debug');
    this.spawnShell('green', player.x + fx * 8 + fz * 4, player.z + fz * 8 - fx * 4, player.heading, 'debug');
    this.showBanner('テスト用バナナ＆緑コウラ配置');
  }

  private showBanner(text: string, duration = 1.6) {
    this.statusBanner = text;
    this.statusBannerTimer = duration;
  }

  private getPlayer(): KartState | undefined {
    return this.karts.find((k) => k.isPlayer);
  }

  // ---------- Scene building ----------

  private clearGroup(g: THREE.Group, disposeMaterials = true) {
    while (g.children.length > 0) {
      const child = g.children[0];
      g.remove(child);
      child.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry?.dispose();
          if (disposeMaterials && mesh.material) {
            if (Array.isArray(mesh.material)) {
              mesh.material.forEach((m) => m.dispose());
            } else {
              mesh.material.dispose();
            }
          }
        }
      });
    }
  }

  private buildTrackGeometry() {
    this.clearGroup(this.trackGroup);
    this.clearGroup(this.entityGroup);
    this.itemBoxes = [];
    this.coins = [];
    this.hazards = [];
    this.shells = [];

    if (this.themeTextures) {
      this.themeTextures.dispose();
    }
    this.themeTextures = createThemeTextures(this.track.theme, this.maxAnisotropy);
    const tex = this.themeTextures;

    const skyColor = getThemeSkyColor(this.track.theme);
    const fogColor = getThemeFogColor(this.track.theme);
    this.scene.background = new THREE.Color(skyColor);
    this.scene.fog = new THREE.Fog(fogColor, 125, 340);

    // Infinite surrounding backdrop plane beneath abyss for horizon depth
    const underGeo = new THREE.PlaneGeometry(1400, 1400);
    underGeo.rotateX(-Math.PI / 2);
    const underColor =
      this.track.theme === 'castle' ? 0x7f1d1d :
      this.track.theme === 'rainbow' ? 0x050816 :
      this.track.theme === 'ghost' ? 0x0f0e1f :
      this.track.theme === 'sky' ? 0x0ea5e9 :
      this.track.theme === 'donut' ? 0x0284c7 :
      this.track.theme === 'snow' ? 0x93c5fd :
      this.track.theme === 'desert' ? 0xc28a42 : 0x226e3b;
    const underMesh = new THREE.Mesh(
      underGeo,
      new THREE.MeshBasicMaterial({ color: underColor }),
    );
    underMesh.position.y = -18;
    this.trackGroup.add(underMesh);

    // Count tiles per visual category for InstancedMesh batching
    const buckets: Record<string, { gx: number; gz: number }[]> = {
      road: [],
      offroad: [],
      dirt: [],
      boost: [],
      jump: [],
      start: [],
      wall: [],
      lowWall: [],
      abyss: [],
      prop: [],
    };

    for (let gz = 0; gz < GRID_SIZE; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const t = getTile(this.track.tiles, gx, gz);
        if (t === TileType.Road || t === TileType.ItemBox || t === TileType.Coin) {
          buckets.road.push({ gx, gz });
        } else if (t === TileType.Offroad) {
          buckets.offroad.push({ gx, gz });
        } else if (t === TileType.DirtShortcut) {
          buckets.dirt.push({ gx, gz });
        } else if (t === TileType.Boost) {
          buckets.boost.push({ gx, gz });
        } else if (t === TileType.Jump) {
          buckets.jump.push({ gx, gz });
        } else if (t === TileType.Start) {
          buckets.start.push({ gx, gz });
        } else if (t === TileType.Wall) {
          buckets.wall.push({ gx, gz });
        } else if (t === TileType.LowWall) {
          buckets.lowWall.push({ gx, gz });
        } else if (t === TileType.Abyss) {
          buckets.abyss.push({ gx, gz });
        } else if (t === TileType.Prop) {
          buckets.offroad.push({ gx, gz });
          buckets.prop.push({ gx, gz });
        }
      }
    }

    const slabGeo = new THREE.BoxGeometry(TILE_SIZE, 2.0, TILE_SIZE);
    const makeFlatInst = (
      list: { gx: number; gz: number }[],
      map: THREE.Texture,
      yTop: number,
      roughness = 0.82,
      emissive = 0x000000,
      emissiveIntensity = 0,
      metalness = 0.05,
    ) => {
      if (list.length === 0) return;
      const mat = new THREE.MeshStandardMaterial({
        map,
        roughness,
        metalness,
        emissive,
        emissiveIntensity,
      });
      const inst = new THREE.InstancedMesh(slabGeo.clone(), mat, list.length);
      inst.receiveShadow = true;
      list.forEach(({ gx, gz }, idx) => {
        const w = gridToWorld(gx, gz);
        _pos.set(w.x, yTop - 1.0, w.z);
        _quat.identity();
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        inst.setMatrixAt(idx, _mat4);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.trackGroup.add(inst);
    };

    makeFlatInst(buckets.road, tex.road, 0, 0.72, 0x000000, 0, 0.08);
    makeFlatInst(buckets.offroad, tex.offroad, -0.04, 0.94, 0x000000, 0, 0.02);
    makeFlatInst(buckets.dirt, tex.dirt, -0.02, 0.9, 0x000000, 0, 0.02);
    makeFlatInst(buckets.start, tex.start, 0.01, 0.65, 0x000000, 0, 0.1);
    makeFlatInst(buckets.boost, tex.boost, 0.03, 0.35, 0xf97316, 0.42, 0.35);
    makeFlatInst(buckets.abyss, tex.abyss, -6.5, 0.4, this.track.theme === 'castle' ? 0xea580c : 0x000000, this.track.theme === 'castle' ? 0.55 : 0, 0.1);

    // Jump ramps (slightly elevated wedge visual)
    if (buckets.jump.length > 0) {
      const rampGeo = new THREE.BoxGeometry(TILE_SIZE * 0.96, 1.8, TILE_SIZE * 0.96);
      const rampMat = new THREE.MeshStandardMaterial({
        map: tex.jump,
        roughness: 0.32,
        metalness: 0.28,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.32,
      });
      const inst = new THREE.InstancedMesh(rampGeo, rampMat, buckets.jump.length);
      inst.castShadow = true;
      inst.receiveShadow = true;
      buckets.jump.forEach(({ gx, gz }, idx) => {
        const w = gridToWorld(gx, gz);
        _pos.set(w.x, 0.35, w.z);
        _euler.set(0.14, 0, 0);
        _quat.setFromEuler(_euler);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        inst.setMatrixAt(idx, _mat4);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.trackGroup.add(inst);
    }

    // Tall solid walls
    if (buckets.wall.length > 0) {
      const wallGeo = new THREE.BoxGeometry(TILE_SIZE, 5.4, TILE_SIZE);
      const wallMat = new THREE.MeshStandardMaterial({
        map: tex.wall,
        roughness: 0.55,
        metalness: 0.15,
      });
      const inst = new THREE.InstancedMesh(wallGeo, wallMat, buckets.wall.length);
      inst.castShadow = true;
      inst.receiveShadow = true;
      buckets.wall.forEach(({ gx, gz }, idx) => {
        const w = gridToWorld(gx, gz);
        _pos.set(w.x, 2.7, w.z);
        _quat.identity();
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        inst.setMatrixAt(idx, _mat4);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.trackGroup.add(inst);
    }

    // Low shortcut walls (jumpable with Feather!)
    if (buckets.lowWall.length > 0) {
      const lwGeo = new THREE.BoxGeometry(TILE_SIZE * 0.96, 2.2, TILE_SIZE * 0.96);
      const lwMat = new THREE.MeshStandardMaterial({
        map: tex.lowWall,
        roughness: 0.42,
        metalness: 0.25,
        emissive: 0xca8a04,
        emissiveIntensity: 0.18,
      });
      const inst = new THREE.InstancedMesh(lwGeo, lwMat, buckets.lowWall.length);
      inst.castShadow = true;
      inst.receiveShadow = true;
      buckets.lowWall.forEach(({ gx, gz }, idx) => {
        const w = gridToWorld(gx, gz);
        _pos.set(w.x, 1.1, w.z);
        _quat.identity();
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        inst.setMatrixAt(idx, _mat4);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.trackGroup.add(inst);
    }

    // Decorative composite trees / pillars
    if (buckets.prop.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.9, 1.25, 4.2, 8);
      const trunkMat = new THREE.MeshStandardMaterial({
        color: this.track.theme === 'desert' ? 0x16a34a : this.track.theme === 'castle' ? 0x52525b : 0x78350f,
        roughness: 0.9,
      });
      const crownGeo =
        this.track.theme === 'snow' ? new THREE.ConeGeometry(3.4, 7.2, 8) :
        this.track.theme === 'castle' ? new THREE.OctahedronGeometry(2.6, 0) :
        new THREE.DodecahedronGeometry(3.2, 0);
      const crownMat = new THREE.MeshStandardMaterial({
        color:
          this.track.theme === 'snow' ? 0xe0f2fe :
          this.track.theme === 'desert' ? 0x22c55e :
          this.track.theme === 'castle' ? 0xf97316 :
          this.track.theme === 'ghost' ? 0x6b21a8 : 0x16a34a,
        roughness: 0.78,
        emissive: this.track.theme === 'castle' ? 0xea580c : 0x000000,
        emissiveIntensity: this.track.theme === 'castle' ? 0.5 : 0,
      });

      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, buckets.prop.length);
      const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, buckets.prop.length);
      trunkInst.castShadow = true;
      crownInst.castShadow = true;

      buckets.prop.forEach(({ gx, gz }, idx) => {
        const w = gridToWorld(gx, gz);
        const s = 0.88 + ((gx * 7 + gz * 13) % 5) * 0.06;
        _pos.set(w.x, 2.1 * s, w.z);
        _quat.identity();
        _scale.set(s, s, s);
        _mat4.compose(_pos, _quat, _scale);
        trunkInst.setMatrixAt(idx, _mat4);

        _pos.set(w.x, 6.2 * s, w.z);
        _scale.set(s, s, s);
        _mat4.compose(_pos, _quat, _scale);
        crownInst.setMatrixAt(idx, _mat4);
        _color.setHSL(0.32 + ((idx % 3) - 1) * 0.03, 0.55, 0.48);
        if (this.track.theme === 'grass' || this.track.theme === 'donut') {
          crownInst.setColorAt(idx, _color);
        }
      });
      trunkInst.instanceMatrix.needsUpdate = true;
      crownInst.instanceMatrix.needsUpdate = true;
      trunkInst.computeBoundingSphere();
      crownInst.computeBoundingSphere();
      this.trackGroup.add(trunkInst, crownInst);
    }

    // Trackside checkered curb accents where Road borders Offroad/Abyss (visual guide!)
    const curbPos: { x: number; z: number; rotY: number }[] = [];
    for (let gz = 1; gz < GRID_SIZE - 1; gz++) {
      for (let gx = 1; gx < GRID_SIZE - 1; gx++) {
        const t = getTile(this.track.tiles, gx, gz);
        if (!isDrivableTile(t)) continue;
        const w = gridToWorld(gx, gz);
        if (getTile(this.track.tiles, gx + 1, gz) === TileType.Abyss) curbPos.push({ x: w.x + 4.8, z: w.z, rotY: Math.PI / 2 });
        if (getTile(this.track.tiles, gx - 1, gz) === TileType.Abyss) curbPos.push({ x: w.x - 4.8, z: w.z, rotY: Math.PI / 2 });
        if (getTile(this.track.tiles, gx, gz + 1) === TileType.Abyss) curbPos.push({ x: w.x, z: w.z + 4.8, rotY: 0 });
        if (getTile(this.track.tiles, gx, gz - 1) === TileType.Abyss) curbPos.push({ x: w.x, z: w.z - 4.8, rotY: 0 });
      }
    }
    if (curbPos.length > 0) {
      const curbGeo = new THREE.BoxGeometry(TILE_SIZE, 0.35, 0.7);
      const curbMat = new THREE.MeshStandardMaterial({ map: tex.curb, roughness: 0.6 });
      const inst = new THREE.InstancedMesh(curbGeo, curbMat, curbPos.length);
      curbPos.forEach((c, idx) => {
        _pos.set(c.x, 0.14, c.z);
        _euler.set(0, c.rotY, 0);
        _quat.setFromEuler(_euler);
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        inst.setMatrixAt(idx, _mat4);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.trackGroup.add(inst);
    }

    // Start/Finish overhead gantry arch
    const startInfo = findStartInfo(this.track);
    const startHeading = startDirToHeading(this.track.startDir);
    const archGroup = new THREE.Group();
    archGroup.position.set(startInfo.center.x, 0, startInfo.center.z);
    archGroup.rotation.y = startHeading;

    const span = Math.max(22, startInfo.startTiles.length * TILE_SIZE * 0.92);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.7 });
    const postGeo = new THREE.CylinderGeometry(0.7, 0.9, 13, 10);
    const leftPost = new THREE.Mesh(postGeo, postMat);
    leftPost.position.set(-span / 2, 6.5, 0);
    leftPost.castShadow = true;
    const rightPost = new THREE.Mesh(postGeo, postMat);
    rightPost.position.set(span / 2, 6.5, 0);
    rightPost.castShadow = true;
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(span + 2.4, 2.6, 1.4),
      new THREE.MeshStandardMaterial({
        map: tex.start,
        roughness: 0.35,
        metalness: 0.25,
        emissive: 0xffffff,
        emissiveIntensity: 0.08,
      }),
    );
    beam.position.set(0, 12.2, 0);
    beam.castShadow = true;
    archGroup.add(leftPost, rightPost, beam);
    this.trackGroup.add(archGroup);

    // Spawn Item Boxes & Coins
    const itemGeo = new THREE.BoxGeometry(2.6, 2.6, 2.6);
    const itemMat = new THREE.MeshStandardMaterial({
      map: this.itemBoxTexture,
      roughness: 0.15,
      metalness: 0.35,
      emissive: 0xffffff,
      emissiveIntensity: 0.18,
    });
    const coinGeo = new THREE.CylinderGeometry(1.15, 1.15, 0.35, 16);
    coinGeo.rotateX(Math.PI / 2);
    const coinMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.2,
      metalness: 0.9,
      emissive: 0xb45309,
      emissiveIntensity: 0.25,
    });

    for (let gz = 0; gz < GRID_SIZE; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const t = getTile(this.track.tiles, gx, gz);
        if (t === TileType.ItemBox) {
          const w = gridToWorld(gx, gz);
          const mesh = new THREE.Mesh(itemGeo, itemMat);
          mesh.position.set(w.x, 2.3, w.z);
          mesh.castShadow = true;
          this.entityGroup.add(mesh);
          this.itemBoxes.push({ gx, gz, x: w.x, z: w.z, mesh, respawnTimer: 0 });
        } else if (t === TileType.Coin) {
          const w = gridToWorld(gx, gz);
          const mesh = new THREE.Mesh(coinGeo, coinMat);
          mesh.position.set(w.x, 1.6, w.z);
          this.entityGroup.add(mesh);
          this.coins.push({ gx, gz, x: w.x, z: w.z, mesh, respawnTimer: 0 });
        }
      }
    }

    slabGeo.dispose();
  }

  private buildDebugVisuals() {
    this.clearGroup(this.debugGroup);
    if (this.waypoints.length < 2) return;

    const pts = this.waypoints.map((w) => new THREE.Vector3(w.x, 3.2, w.z));
    pts.push(pts[0].clone());
    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x22d3ee });
    this.debugGroup.add(new THREE.Line(lineGeo, lineMat));

    const sphGeo = new THREE.SphereGeometry(0.95, 8, 8);
    this.waypoints.forEach((wp, i) => {
      const mat = new THREE.MeshBasicMaterial({ color: i === 0 ? 0xfacc15 : 0x22d3ee });
      const m = new THREE.Mesh(sphGeo, mat);
      m.position.set(wp.x, 3.2, wp.z);
      this.debugGroup.add(m);
    });

    this.debugGroup.visible = this.debugSettings.enabled && this.debugSettings.showWaypoints;
  }

  private spawnKarts() {
    for (const k of this.karts) {
      k.visual.dispose();
      this.kartGroup.remove(k.visual.root);
    }
    this.karts = [];

    const startInfo = findStartInfo(this.track);
    const heading = startDirToHeading(this.track.startDir);
    const fvec = startDirToVec(this.track.startDir);
    const rvec = { x: -fvec.z, z: fvec.x };

    // Order racers so player starts at P8 (or P4 for exciting action!)
    const others = RACERS.filter((r) => r.id !== this.playerRacerId);
    const playerCfg = RACERS.find((r) => r.id === this.playerRacerId) || RACERS[0];
    const gridOrder = [...others.slice(0, 7), playerCfg];

    gridOrder.forEach((cfg, idx) => {
      const row = Math.floor(idx / 2);
      const col = idx % 2 === 0 ? -1 : 1;
      const sx = startInfo.center.x - fvec.x * (6 + row * 5.2) + rvec.x * (col * 4.2);
      const sz = startInfo.center.z - fvec.z * (6 + row * 5.2) + rvec.z * (col * 4.2);

      const visual = buildKartVisual(cfg, this.shadowTexture);
      visual.root.position.set(sx, 0, sz);
      visual.root.rotation.y = heading;
      visual.hitboxMesh.visible = this.debugSettings.enabled && this.debugSettings.showHitboxes;
      this.kartGroup.add(visual.root);

      const isPlayer = cfg.id === playerCfg.id && this.phase !== 'demo';
      this.karts.push({
        config: cfg,
        isPlayer: cfg.id === playerCfg.id,
        visual,
        x: sx,
        y: 0,
        z: sz,
        vx: 0,
        vy: 0,
        vz: 0,
        heading,
        speed: 0,
        steerAngle: 0,
        drifting: false,
        driftDir: 0,
        driftCharge: 0,
        driftLevel: 0,
        visualSlideAngle: 0,
        hopCooldown: 0,
        boostTimer: 0,
        boostPower: 0,
        starTimer: 0,
        shrinkTimer: 0,
        spinTimer: 0,
        oilTimer: 0,
        hitInvulnTimer: 0,
        rescuing: false,
        rescueTimer: 0,
        lastSafeX: sx,
        lastSafeZ: sz,
        coins: 0,
        item: null,
        itemCharges: 0,
        rouletteTimer: 0,
        rouletteDisplay: null,
        rouletteTickTimer: 0,
        lap: 1,
        maxWaypointReached: 0,
        nextWpIndex: 1 % this.waypoints.length,
        progress: -row * 0.05,
        rank: idx + 1,
        finished: false,
        finishTime: null,
        lapStartTime: 0,
        bestLap: null,
        wrongWay: false,
        aiLaneOffset: ((idx % 3) - 1) * 3.4,
        aiSkill: 0.88 + (7 - idx) * 0.018 + (isPlayer ? 0 : 0.02),
        aiItemDelay: 1.5 + Math.random() * 2.5,
        surfaceLabel: '舗装路',
      });
    });

    const p = this.getPlayer() || this.karts[0];
    const fx = -Math.sin(p.heading);
    const fz = -Math.cos(p.heading);
    this.camPos.set(p.x - fx * 17, 10.5, p.z - fz * 17);
    this.camLook.set(p.x + fx * 8, 1.5, p.z + fz * 8);
  }

  // ---------- Item spawning & logic ----------

  private rollItemForRank(rank: number): ItemType {
    const r = Math.random();
    if (rank === 1) {
      if (r < 0.35) return 'banana';
      if (r < 0.6) return 'green_shell';
      if (r < 0.78) return 'oil';
      if (r < 0.92) return 'mushroom';
      return 'feather';
    } else if (rank <= 3) {
      if (r < 0.25) return 'red_shell';
      if (r < 0.45) return 'green_shell';
      if (r < 0.65) return 'mushroom';
      if (r < 0.82) return 'banana';
      if (r < 0.93) return 'feather';
      return 'oil';
    } else if (rank <= 5) {
      if (r < 0.24) return 'mushroom';
      if (r < 0.44) return 'triple_mushroom';
      if (r < 0.64) return 'red_shell';
      if (r < 0.78) return 'feather';
      if (r < 0.9) return 'star';
      return 'green_shell';
    } else {
      // Lower ranks get exciting comeback items!
      if (r < 0.26) return 'triple_mushroom';
      if (r < 0.48) return 'star';
      if (r < 0.68) return 'lightning';
      if (r < 0.84) return 'red_shell';
      return 'feather';
    }
  }

  private useItem(kart: KartState) {
    if (!kart.item || kart.rouletteTimer > 0 || kart.rescuing) return;
    const item = kart.item;

    switch (item) {
      case 'mushroom':
      case 'triple_mushroom':
        kart.boostTimer = Math.max(kart.boostTimer, 1.55);
        kart.boostPower = 24;
        if (kart.isPlayer && this.phase === 'racing') {
          soundEngine.playBoost(2);
          this.screenShake = Math.max(this.screenShake, 0.35);
        }
        break;
      case 'star':
        kart.starTimer = 7.5;
        kart.boostTimer = Math.max(kart.boostTimer, 7.5);
        kart.boostPower = 18;
        kart.shrinkTimer = 0;
        if (kart.isPlayer && this.phase === 'racing') {
          soundEngine.startStarMusic();
          this.showBanner('スター無敵モード！', 2.0);
        }
        break;
      case 'feather':
        kart.vy = 26;
        kart.y = Math.max(kart.y, 0.2);
        kart.boostTimer = Math.max(kart.boostTimer, 0.65);
        kart.boostPower = 10;
        if (kart.isPlayer && this.phase === 'racing') {
          soundEngine.playFeather();
          this.showBanner('スーパージャンプ！', 1.1);
        }
        break;
      case 'green_shell': {
        const fx = -Math.sin(kart.heading);
        const fz = -Math.cos(kart.heading);
        this.spawnShell('green', kart.x + fx * 3.8, kart.z + fz * 3.8, kart.heading, kart.config.id);
        if (kart.isPlayer && this.phase === 'racing') soundEngine.playShellLaunch();
        break;
      }
      case 'red_shell': {
        const fx = -Math.sin(kart.heading);
        const fz = -Math.cos(kart.heading);
        const ahead = this.karts.find((k) => k.rank === Math.max(1, kart.rank - 1) && k.config.id !== kart.config.id) || null;
        this.spawnShell('red', kart.x + fx * 3.8, kart.z + fz * 3.8, kart.heading, kart.config.id, ahead?.config.id ?? null);
        if (kart.isPlayer && this.phase === 'racing') soundEngine.playShellLaunch();
        break;
      }
      case 'banana': {
        const fx = -Math.sin(kart.heading);
        const fz = -Math.cos(kart.heading);
        this.spawnHazard('banana', kart.x - fx * 3.8, kart.z - fz * 3.8, kart.config.id);
        if (kart.isPlayer && this.phase === 'racing') soundEngine.playDropHazard();
        break;
      }
      case 'oil': {
        const fx = -Math.sin(kart.heading);
        const fz = -Math.cos(kart.heading);
        this.spawnHazard('oil', kart.x - fx * 4.2, kart.z - fz * 4.2, kart.config.id);
        if (kart.isPlayer && this.phase === 'racing') soundEngine.playDropHazard();
        break;
      }
      case 'lightning': {
        this.lightningFlash = 0.85;
        this.screenShake = Math.max(this.screenShake, 0.7);
        if (this.phase === 'racing') {
          soundEngine.playLightning();
          this.showBanner(kart.isPlayer ? 'サンダー発動！全員縮小！' : `${kart.config.name} がサンダー！`, 2.2);
        }
        for (const other of this.karts) {
          if (other.config.id === kart.config.id || other.starTimer > 0) continue;
          other.shrinkTimer = 6.0;
          other.spinTimer = 0.65;
          other.speed *= 0.4;
          other.coins = Math.max(0, other.coins - 2);
        }
        break;
      }
    }

    if (!this.debugSettings.infiniteItems || !kart.isPlayer) {
      kart.itemCharges -= 1;
      if (kart.itemCharges <= 0) {
        kart.item = null;
        kart.itemCharges = 0;
      }
    }
  }

  private spawnHazard(kind: 'banana' | 'oil', x: number, z: number, ownerId: string) {
    let mesh: THREE.Mesh;
    if (kind === 'banana') {
      const geo = new THREE.ConeGeometry(1.15, 2.0, 8);
      const mat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.45 });
      mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, 1.0, z);
    } else {
      const geo = new THREE.CylinderGeometry(2.6, 2.8, 0.16, 16);
      const mat = new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.08, metalness: 0.8 });
      mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, 0.08, z);
    }
    mesh.castShadow = kind === 'banana';
    this.entityGroup.add(mesh);
    this.hazards.push({ id: this.nextEntityId++, kind, x, z, ownerId, age: 0, mesh });
  }

  private spawnShell(kind: 'green' | 'red', x: number, z: number, heading: number, ownerId: string, targetId: string | null = null) {
    const group = new THREE.Group();
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1.25, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.65),
      new THREE.MeshStandardMaterial({
        color: kind === 'red' ? 0xef4444 : 0x22c55e,
        roughness: 0.25,
        metalness: 0.25,
        emissive: kind === 'red' ? 0x7f1d1d : 0x14532d,
        emissiveIntensity: 0.25,
      }),
    );
    dome.position.y = 0.2;
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.26, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.35;
    group.add(dome, rim);
    group.position.set(x, 0.45, z);
    this.entityGroup.add(group);

    const speed = kind === 'red' ? 68 : 74;
    this.shells.push({
      id: this.nextEntityId++,
      kind,
      x,
      y: 0.45,
      z,
      vx: -Math.sin(heading) * speed,
      vz: -Math.cos(heading) * speed,
      ownerId,
      targetId,
      age: 0,
      bounces: 0,
      mesh: group,
    });
  }

  // ---------- Main Simulation Update ----------

  private update(dt: number) {
    if (this.statusBannerTimer > 0) {
      this.statusBannerTimer -= dt;
      if (this.statusBannerTimer <= 0) this.statusBanner = null;
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 1.9);
    }
    if (this.screenShake > 0) {
      this.screenShake = Math.max(0, this.screenShake - dt * 2.4);
    }

    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const curInt = Math.ceil(this.countdownTimer);
      if (curInt < this.lastCountdownInt && curInt >= 1 && curInt <= 3) {
        this.lastCountdownInt = curInt;
        soundEngine.playCountdown(false);
      }
      if (this.countdownTimer <= 0) {
        this.phase = 'racing';
        soundEngine.playCountdown(true);
        this.showBanner('GO!', 0.9);
      }
    } else if (this.phase === 'racing') {
      this.raceTime += dt;
    }

    // Animate collectibles
    const tNow = performance.now() * 0.003;
    for (const box of this.itemBoxes) {
      if (box.respawnTimer > 0) {
        box.respawnTimer -= dt;
        box.mesh.visible = box.respawnTimer <= 0;
      } else {
        box.mesh.rotation.y += dt * 1.8;
        box.mesh.rotation.x = Math.sin(tNow + box.gx) * 0.25;
        box.mesh.position.y = 2.4 + Math.sin(tNow * 1.6 + box.gz) * 0.45;
      }
    }
    for (const coin of this.coins) {
      if (coin.respawnTimer > 0) {
        coin.respawnTimer -= dt;
        coin.mesh.visible = coin.respawnTimer <= 0;
      } else {
        coin.mesh.rotation.y += dt * 3.1;
        coin.mesh.position.y = 1.65 + Math.sin(tNow * 2.1 + coin.gx) * 0.22;
      }
    }

    // Update all 8 karts
    const canMove = this.phase === 'racing' || this.phase === 'demo' || this.phase === 'finished';
    for (const kart of this.karts) {
      this.updateKart(kart, dt, canMove);
    }

    // Kart-to-kart collisions
    this.resolveKartCollisions();

    // Update shells
    this.updateShells(dt);

    // Update hazards
    this.updateHazards(dt);

    // Update ranks
    const sorted = [...this.karts].sort((a, b) => {
      if (a.finished && b.finished) return (a.finishTime ?? 999) - (b.finishTime ?? 999);
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    sorted.forEach((k, idx) => {
      k.rank = idx + 1;
    });

    // Update camera
    this.updateCamera(dt);

    // Update player audio engine
    const p = this.getPlayer();
    if (p && this.phase === 'racing') {
      soundEngine.updateEngine(Math.abs(p.speed) / 48, p.drifting, p.boostTimer > 0 || p.starTimer > 0, true);
    } else {
      soundEngine.updateEngine(0, false, false, false);
    }

    // Throttled HUD updates to React (20Hz is ultra crisp & light)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private updateKart(k: KartState, dt: number, canMove: boolean) {
    // Decrement timers
    if (k.hopCooldown > 0) k.hopCooldown -= dt;
    if (k.boostTimer > 0) k.boostTimer = Math.max(0, k.boostTimer - dt);
    if (k.starTimer > 0) {
      k.starTimer = Math.max(0, k.starTimer - dt);
      if (k.starTimer === 0 && k.isPlayer) soundEngine.stopStarMusic();
    }
    if (k.shrinkTimer > 0) k.shrinkTimer = Math.max(0, k.shrinkTimer - dt);
    if (k.oilTimer > 0) k.oilTimer = Math.max(0, k.oilTimer - dt);
    if (k.hitInvulnTimer > 0) k.hitInvulnTimer = Math.max(0, k.hitInvulnTimer - dt);

    // Item roulette animation
    if (k.rouletteTimer > 0) {
      k.rouletteTimer -= dt;
      k.rouletteTickTimer -= dt;
      const pool: ItemType[] = ['mushroom', 'triple_mushroom', 'star', 'feather', 'red_shell', 'green_shell', 'banana', 'oil', 'lightning'];
      if (k.rouletteTickTimer <= 0) {
        k.rouletteTickTimer = 0.08;
        k.rouletteDisplay = pool[Math.floor(Math.random() * pool.length)];
        if (k.isPlayer && this.phase === 'racing') soundEngine.playItemTick();
      }
      if (k.rouletteTimer <= 0) {
        const rolled = this.rollItemForRank(k.rank);
        k.item = rolled;
        k.itemCharges = ITEM_MAP[rolled].charges;
        k.rouletteDisplay = null;
        if (k.isPlayer && this.phase === 'racing') soundEngine.playItemReady();
      }
    }

    // Lakitu rescue state
    if (k.rescuing) {
      k.rescueTimer -= dt;
      k.y = Math.max(0, 12 * Math.max(0, k.rescueTimer / 1.1));
      k.speed = 0;
      k.vx = 0;
      k.vz = 0;
      if (k.rescueTimer <= 0) {
        k.rescuing = false;
        k.y = 0;
        k.vy = 0;
        k.x = k.lastSafeX;
        k.z = k.lastSafeZ;
        k.hitInvulnTimer = 1.6;
        // Aim kart at next waypoint
        const wp = this.waypoints[k.nextWpIndex] || this.waypoints[0];
        if (wp) {
          k.heading = Math.atan2(-(wp.x - k.x), -(wp.z - k.z));
        }
      }
      this.syncKartVisual(k, dt);
      return;
    }

    // Spinout state
    if (k.spinTimer > 0) {
      k.spinTimer -= dt;
      k.speed *= Math.max(0, 1 - dt * 2.5);
      k.drifting = false;
      k.driftCharge = 0;
      k.driftLevel = 0;
      k.x += -Math.sin(k.heading) * k.speed * dt;
      k.z += -Math.cos(k.heading) * k.speed * dt;
      this.syncKartVisual(k, dt);
      return;
    }

    // Determine controls (player vs AI)
    let accel = 0;
    let steer = 0;
    let driftHeld = false;
    let driftPressed = false;
    let itemPressed = false;

    const useAi = !k.isPlayer || this.phase === 'demo' || this.phase === 'finished' || k.finished || (this.debugSettings.enabled && this.debugSettings.autoDrive);

    if (canMove) {
      if (!useAi) {
        const up = this.keys.has('ArrowUp') || this.keys.has('KeyW') || this.touchInput.accel;
        const down = this.keys.has('ArrowDown') || this.keys.has('KeyS') || this.touchInput.brake;
        const left = this.keys.has('ArrowLeft') || this.keys.has('KeyA') || this.touchInput.left;
        const right = this.keys.has('ArrowRight') || this.keys.has('KeyD') || this.touchInput.right;
        driftHeld =
          this.keys.has('ShiftLeft') ||
          this.keys.has('ShiftRight') ||
          this.keys.has('Space') ||
          this.keys.has('KeyZ') ||
          this.keys.has('KeyK') ||
          this.touchInput.drift;
        const itemHeld =
          this.keys.has('KeyX') ||
          this.keys.has('KeyE') ||
          this.keys.has('KeyJ') ||
          this.keys.has('Enter') ||
          this.touchInput.item;

        accel = up ? 1 : down ? -0.6 : 0;
        steer = (left ? 1 : 0) - (right ? 1 : 0);
        driftPressed = driftHeld && !this.prevDriftPressed;
        itemPressed = itemHeld && !this.prevItemPressed;
        this.prevDriftPressed = driftHeld;
        this.prevItemPressed = itemHeld;
      } else {
        const ai = this.computeAiInput(k, dt);
        accel = ai.accel;
        steer = ai.steer;
        driftHeld = ai.driftHeld;
        itemPressed = ai.itemPressed;
      }
    }

    if (itemPressed && canMove) {
      this.useItem(k);
    }

    // Tile under kart
    const { gx, gz } = worldToGrid(k.x, k.z);
    const tile = getTile(this.track.tiles, gx, gz);
    const airborne = k.y > 0.35;

    // Remember safe tile for Lakitu rescue
    if (!airborne && isDrivableTile(tile) && tile !== TileType.Jump) {
      const w = gridToWorld(gx, gz);
      k.lastSafeX = w.x;
      k.lastSafeZ = w.z;
    }

    // Physics parameters scaled by EngineClass, racer stats, coins, buffs, debug sliders
    const ccScale = this.engineClass === 50 ? 0.84 : this.engineClass === 150 ? 1.15 : 1.0;
    const baseTopSpeed = (37 + k.config.topSpeed * 2.1 + k.coins * 0.48) * ccScale * this.debugSettings.speedMult;
    const accelRate = (26 + k.config.accel * 2.8) * ccScale;
    const handlingRate = (1.95 + k.config.handling * 0.22) * this.debugSettings.driftGrip;
    const isIce = this.track.theme === 'snow' && tile === TileType.Road;

    // Surface multiplier
    let surfaceMult = 1.0;
    if (!airborne) {
      if (tile === TileType.Offroad) {
        k.surfaceLabel = 'オフロード';
        if (k.boostTimer <= 0 && k.starTimer <= 0) surfaceMult = 0.56;
      } else if (tile === TileType.DirtShortcut) {
        k.surfaceLabel = '近道ダート';
        if (k.boostTimer <= 0 && k.starTimer <= 0) surfaceMult = 0.78;
      } else if (tile === TileType.Boost) {
        k.surfaceLabel = '加速パネル';
        if (k.boostTimer < 0.85) {
          k.boostTimer = 0.95;
          k.boostPower = 20;
          if (k.isPlayer && this.phase === 'racing') {
            soundEngine.playBoost(1);
            this.screenShake = Math.max(this.screenShake, 0.22);
          }
        }
      } else if (tile === TileType.Jump) {
        k.surfaceLabel = 'ジャンプ台';
        if (k.vy <= 2 && k.hopCooldown <= 0) {
          k.vy = 24.5;
          k.y = 0.5;
          k.hopCooldown = 0.45;
          k.boostTimer = Math.max(k.boostTimer, 0.55);
          k.boostPower = Math.max(k.boostPower, 10);
          if (k.isPlayer && this.phase === 'racing') soundEngine.playJumpPad();
        }
      } else if (tile === TileType.Start) {
        k.surfaceLabel = 'スタートライン';
      } else {
        k.surfaceLabel = isIce ? '氷上ロード' : '舗装路';
      }
    } else {
      k.surfaceLabel = 'ジャンプ中';
    }

    // AI rubber-banding so 8-racer races stay dramatic
    let aiMult = 1.0;
    if (useAi && this.phase === 'racing') {
      const player = this.getPlayer();
      if (player && !k.isPlayer) {
        const diff = k.progress - player.progress;
        aiMult = THREE.MathUtils.clamp(k.aiSkill - diff * 0.012, 0.78, 1.12);
      } else {
        aiMult = k.aiSkill;
      }
    }

    const shrinkMult = k.shrinkTimer > 0 ? 0.65 : 1.0;
    const oilMult = k.oilTimer > 0 ? 0.62 : 1.0;
    const boostBonus = k.boostTimer > 0 ? k.boostPower : 0;
    const maxSpeed = (baseTopSpeed * surfaceMult * shrinkMult * oilMult * aiMult) + boostBonus;

    // Acceleration & drag
    if (accel > 0) {
      k.speed += accelRate * accel * dt;
    } else if (accel < 0) {
      k.speed += accelRate * accel * 1.15 * dt;
    } else {
      const drag = isIce ? 0.9 : 2.1;
      k.speed *= Math.max(0, 1 - drag * dt);
    }

    if (k.boostTimer > 0 && k.speed < maxSpeed * 0.96) {
      k.speed += 52 * dt;
    }

    if (k.speed > maxSpeed) {
      k.speed = THREE.MathUtils.damp(k.speed, maxSpeed, 4.5, dt);
    }
    if (k.speed < -14) k.speed = -14;

    // Hop & Jump-Drift!
    if (driftPressed && !airborne && k.hopCooldown <= 0 && canMove) {
      k.vy = 10.5;
      k.y = 0.05;
      k.hopCooldown = 0.25;
      if (k.isPlayer && this.phase === 'racing') soundEngine.playHop();
      if (Math.abs(steer) > 0.1 && k.speed > 14) {
        k.drifting = true;
        k.driftDir = steer > 0 ? 1 : -1;
        k.driftCharge = 0;
        k.driftLevel = 0;
      }
    }

    // Sustain or release Drift
    if (k.drifting) {
      if (!driftHeld || k.speed < 12) {
        // Release Mini-Turbo!
        if (k.driftLevel === 2) {
          k.boostTimer = Math.max(k.boostTimer, 1.35);
          k.boostPower = 22;
          if (k.isPlayer && this.phase === 'racing') {
            soundEngine.playBoost(2);
            this.screenShake = Math.max(this.screenShake, 0.28);
            this.showBanner('スーパーミニターボ！', 0.85);
          }
        } else if (k.driftLevel === 1) {
          k.boostTimer = Math.max(k.boostTimer, 0.8);
          k.boostPower = 15;
          if (k.isPlayer && this.phase === 'racing') {
            soundEngine.playBoost(1);
            this.showBanner('ミニターボ！', 0.7);
          }
        }
        k.drifting = false;
        k.driftDir = 0;
        k.driftCharge = 0;
        k.driftLevel = 0;
      } else {
        // Charge mini-turbo faster when steering into the turn
        const turnBonus = steer * k.driftDir > 0 ? 1.55 : steer * k.driftDir < 0 ? 0.55 : 1.0;
        k.driftCharge = Math.min(2.2, k.driftCharge + dt * turnBonus);
        const prevLvl = k.driftLevel;
        if (k.driftCharge >= 1.5) k.driftLevel = 2;
        else if (k.driftCharge >= 0.65) k.driftLevel = 1;
        if (k.driftLevel > prevLvl && k.isPlayer && this.phase === 'racing') {
          soundEngine.playDriftSpark(k.driftLevel);
        }
      }
    } else if (driftHeld && !airborne && Math.abs(steer) > 0.2 && k.speed > 18) {
      // Allow smooth car drift even if player started holding drift before turning!
      k.drifting = true;
      k.driftDir = steer > 0 ? 1 : -1;
      k.driftCharge = 0;
      k.driftLevel = 0;
    }

    // Steering rotation
    const speedFactor = Math.min(1, Math.abs(k.speed) / 14);
    const reverseSign = k.speed < -0.5 ? -1 : 1;
    let turnRate = 0;
    if (k.drifting) {
      // Classic MK drift arc: base turn in driftDir, adjustable tighter or wider with steer
      const adjust = steer * k.driftDir; // +1 tighter, -1 wider
      turnRate = k.driftDir * handlingRate * (0.72 + adjust * 0.42);
    } else {
      turnRate = steer * handlingRate * (isIce ? 0.78 : 1.0);
    }
    if (k.oilTimer > 0) turnRate += Math.sin(performance.now() * 0.025) * 2.2;

    k.steerAngle = THREE.MathUtils.damp(k.steerAngle, steer * 0.45, 10, dt);
    k.heading += turnRate * speedFactor * reverseSign * dt;

    // Velocity vector with subtle ice/drift slip
    const targetVx = -Math.sin(k.heading) * k.speed;
    const targetVz = -Math.cos(k.heading) * k.speed;
    const grip = k.drifting ? 4.8 : isIce ? 2.4 : 10.5;
    k.vx = THREE.MathUtils.damp(k.vx, targetVx, grip, dt);
    k.vz = THREE.MathUtils.damp(k.vz, targetVz, grip, dt);

    // Move horizontally & test walls
    const nextX = k.x + k.vx * dt;
    const nextZ = k.z + k.vz * dt;
    const r = 1.65;

    const testWall = (tx: number, tz: number) => {
      const g = worldToGrid(tx, tz);
      const tt = getTile(this.track.tiles, g.gx, g.gz);
      if (tt === TileType.Wall) return true;
      if (tt === TileType.Prop) {
        const pw = gridToWorld(g.gx, g.gz);
        return Math.hypot(tx - pw.x, tz - pw.z) < 2.9;
      }
      if (tt === TileType.LowWall) {
        // Low shortcut wall can be jumped over with Feather or Jump Pad!
        return k.y < 1.9;
      }
      return false;
    };

    let hitWall = false;
    if (testWall(nextX + Math.sign(k.vx || 1) * r, k.z)) {
      k.vx = -k.vx * 0.4;
      k.speed *= 0.62;
      hitWall = true;
    } else {
      k.x = nextX;
    }

    if (testWall(k.x, nextZ + Math.sign(k.vz || 1) * r)) {
      k.vz = -k.vz * 0.4;
      k.speed *= 0.62;
      hitWall = true;
    } else {
      k.z = nextZ;
    }

    if (hitWall && k.isPlayer && this.phase === 'racing' && Math.abs(k.speed) > 8) {
      soundEngine.playWallBump();
      this.screenShake = Math.max(this.screenShake, 0.14);
    }

    // Clamp to world outer bounds
    const half = WORLD_SIZE / 2 - 4;
    k.x = THREE.MathUtils.clamp(k.x, -half, half);
    k.z = THREE.MathUtils.clamp(k.z, -half, half);

    // Vertical gravity & Abyss pit detection
    const gravity = 46 * this.debugSettings.gravityMult;
    k.vy -= gravity * dt;
    k.y += k.vy * dt;

    const newGrid = worldToGrid(k.x, k.z);
    const curTile = getTile(this.track.tiles, newGrid.gx, newGrid.gz);
    const overAbyss = curTile === TileType.Abyss && !(this.debugSettings.enabled && this.debugSettings.noAbyss);

    if (overAbyss) {
      if (k.y < -5.8) {
        k.rescuing = true;
        k.rescueTimer = 1.1;
        k.drifting = false;
        k.coins = Math.max(0, k.coins - 2);
        if (k.isPlayer && this.phase === 'racing') {
          soundEngine.playFall();
          soundEngine.playRescue();
          this.showBanner('コースアウト！救助中...', 1.1);
        }
      }
    } else {
      if (k.y <= 0) {
        k.y = 0;
        k.vy = 0;
      }
    }

    // Collect Item Boxes
    for (const box of this.itemBoxes) {
      if (box.respawnTimer > 0) continue;
      if (Math.hypot(k.x - box.x, k.z - box.z) < 3.4 && k.y < 5.0) {
        box.respawnTimer = 4.2;
        box.mesh.visible = false;
        if (!k.item && k.rouletteTimer <= 0) {
          k.rouletteTimer = 1.15;
          k.rouletteTickTimer = 0;
        }
      }
    }

    // Collect Coins
    for (const coin of this.coins) {
      if (coin.respawnTimer > 0) continue;
      if (Math.hypot(k.x - coin.x, k.z - coin.z) < 2.8 && k.y < 3.5) {
        coin.respawnTimer = 12;
        coin.mesh.visible = false;
        if (k.coins < 10) {
          k.coins += 1;
          k.speed = Math.min(maxSpeed + 4, k.speed + 2.2);
        }
        if (k.isPlayer && this.phase === 'racing') soundEngine.playCoin();
      }
    }

    // Waypoint & Lap progress tracking
    this.updateKartProgress(k);

    // Update 3D visual transforms
    this.syncKartVisual(k, dt);
  }

  private computeAiInput(k: KartState, dt: number) {
    const numWp = this.waypoints.length;
    if (numWp === 0) return { accel: 1, steer: 0, driftHeld: false, itemPressed: false };

    const wp = this.waypoints[k.nextWpIndex];
    const nextWp = this.waypoints[(k.nextWpIndex + 1) % numWp];
    const dx = wp.x - k.x;
    const dz = wp.z - k.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 16) {
      k.nextWpIndex = (k.nextWpIndex + 1) % numWp;
    }

    // Offset slightly for natural 8-kart racing lines
    const tx = nextWp.x - wp.x;
    const tz = nextWp.z - wp.z;
    const tlen = Math.hypot(tx, tz) || 1;
    const nx = -tz / tlen;
    const nz = tx / tlen;
    const targetX = wp.x + nx * k.aiLaneOffset;
    const targetZ = wp.z + nz * k.aiLaneOffset;

    const desiredHeading = Math.atan2(-(targetX - k.x), -(targetZ - k.z));
    let diff = desiredHeading - k.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    const steer = THREE.MathUtils.clamp(diff * 2.2, -1, 1);
    const sharpTurn = Math.abs(diff) > 0.55;
    const driftHeld = Math.abs(diff) > 0.65 && k.speed > 26;

    // Smart AI item usage
    let itemPressed = false;
    if (k.item && k.rouletteTimer <= 0) {
      k.aiItemDelay -= dt;
      if (k.aiItemDelay <= 0) {
        itemPressed = true;
        k.aiItemDelay = 1.6 + Math.random() * 2.8;
      }
    }

    return { accel: sharpTurn ? 0.85 : 1.0, steer, driftHeld, itemPressed };
  }

  private updateKartProgress(k: KartState) {
    const numWp = this.waypoints.length;
    if (numWp < 2) return;

    // Find closest waypoint
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < numWp; i++) {
      const d = Math.hypot(k.x - this.waypoints[i].x, k.z - this.waypoints[i].z);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }

    // Advance reached checkpoint generously so shortcuts work!
    const deltaForward = (bestIdx - k.maxWaypointReached + numWp) % numWp;
    if (deltaForward > 0 && deltaForward < Math.ceil(numWp * 0.65)) {
      k.maxWaypointReached = bestIdx;
    }

    // Check wrong-way indicator
    const nextIdx = (bestIdx + 1) % numWp;
    const wx = this.waypoints[nextIdx].x - this.waypoints[bestIdx].x;
    const wz = this.waypoints[nextIdx].z - this.waypoints[bestIdx].z;
    const fx = -Math.sin(k.heading);
    const fz = -Math.cos(k.heading);
    k.wrongWay = fx * wx + fz * wz < -0.35 && Math.hypot(wx, wz) > 0.1 && k.speed > 6;

    // Detect lap completion when crossing Start after passing >= 60% of track
    const g = worldToGrid(k.x, k.z);
    const onStart = getTile(this.track.tiles, g.gx, g.gz) === TileType.Start;
    if (onStart && k.maxWaypointReached >= Math.floor(numWp * 0.58) && this.phase === 'racing') {
      const lapDuration = this.raceTime - k.lapStartTime;
      if (k.bestLap === null || lapDuration < k.bestLap) k.bestLap = lapDuration;
      k.lapStartTime = this.raceTime;
      k.maxWaypointReached = 0;

      if (k.lap >= this.track.laps) {
        if (!k.finished) {
          k.finished = true;
          k.finishTime = this.raceTime;
          if (k.isPlayer) {
            this.finishRace();
          }
        }
      } else {
        k.lap += 1;
        if (k.isPlayer) {
          soundEngine.playLap(k.lap === this.track.laps);
          this.showBanner(
            k.lap === this.track.laps ? 'ファイナルラップ！' : `LAP ${k.lap} / ${this.track.laps}`,
            1.6,
          );
        }
      }
    }

    // Smooth continuous progress metric for ranking
    const distToNext = Math.hypot(this.waypoints[nextIdx].x - k.x, this.waypoints[nextIdx].z - k.z);
    k.progress = k.lap * numWp + k.maxWaypointReached + Math.max(0, 1 - distToNext / 60) * 0.4;
  }

  private resolveKartCollisions() {
    const minDist = 2.7;
    for (let i = 0; i < this.karts.length; i++) {
      for (let j = i + 1; j < this.karts.length; j++) {
        const a = this.karts[i];
        const b = this.karts[j];
        if (a.rescuing || b.rescuing || Math.abs(a.y - b.y) > 2.4) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < minDist) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = (minDist - dist) * 0.5;
          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;

          // Star ramming!
          if (a.starTimer > 0 && b.starTimer <= 0 && b.hitInvulnTimer <= 0) {
            this.hitKart(b, 'star');
          } else if (b.starTimer > 0 && a.starTimer <= 0 && a.hitInvulnTimer <= 0) {
            this.hitKart(a, 'star');
          }
        }
      }
    }
  }

  private hitKart(k: KartState, source: 'shell' | 'banana' | 'oil' | 'star') {
    if (k.starTimer > 0 || k.hitInvulnTimer > 0 || k.rescuing) return;
    k.hitInvulnTimer = 1.4;
    if (source === 'oil') {
      k.oilTimer = 2.6;
      k.speed *= 0.6;
      if (k.isPlayer && this.phase === 'racing') {
        soundEngine.playHit();
        this.screenShake = Math.max(this.screenShake, 0.35);
      }
      return;
    }
    k.spinTimer = source === 'star' ? 1.1 : 0.85;
    k.vy = source === 'shell' || source === 'star' ? 11.5 : 4.5;
    k.y = Math.max(k.y, 0.1);
    k.speed *= 0.25;
    k.coins = Math.max(0, k.coins - 2);
    k.drifting = false;
    k.driftCharge = 0;
    k.driftLevel = 0;
    if (k.isPlayer && this.phase === 'racing') {
      soundEngine.playHit();
      this.screenShake = Math.max(this.screenShake, 0.5);
    }
  }

  private updateShells(dt: number) {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.age += dt;
      s.mesh.rotation.y += dt * 16;

      // Red shell homing logic
      if (s.kind === 'red' && s.targetId) {
        const tgt = this.karts.find((k) => k.config.id === s.targetId && !k.rescuing);
        if (tgt) {
          const dx = tgt.x - s.x;
          const dz = tgt.z - s.z;
          const len = Math.hypot(dx, dz) || 1;
          const spd = 68;
          s.vx = THREE.MathUtils.damp(s.vx, (dx / len) * spd, 8, dt);
          s.vz = THREE.MathUtils.damp(s.vz, (dz / len) * spd, 8, dt);
        }
      }

      const nx = s.x + s.vx * dt;
      const nz = s.z + s.vz * dt;
      const g = worldToGrid(nx, nz);
      const t = getTile(this.track.tiles, g.gx, g.gz);
      let remove = s.age > 9.0;

      if (t === TileType.Wall || t === TileType.LowWall) {
        if (s.kind === 'red') {
          remove = true;
        } else {
          const og = worldToGrid(s.x, s.z);
          if (og.gx !== g.gx) s.vx = -s.vx;
          if (og.gz !== g.gz) s.vz = -s.vz;
          s.bounces += 1;
          if (s.bounces > 6) remove = true;
        }
      } else {
        s.x = nx;
        s.z = nz;
      }

      s.mesh.position.set(s.x, s.y, s.z);

      // Kart hit test
      if (!remove) {
        for (const k of this.karts) {
          if (k.rescuing) continue;
          if (s.ownerId === k.config.id && s.age < 0.45) continue;
          if (Math.hypot(k.x - s.x, k.z - s.z) < 2.6 && k.y < 2.8) {
            this.hitKart(k, 'shell');
            remove = true;
            break;
          }
        }
      }

      if (remove) {
        this.entityGroup.remove(s.mesh);
        s.mesh.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            m.geometry.dispose();
            (m.material as THREE.Material).dispose();
          }
        });
        this.shells.splice(i, 1);
      }
    }
  }

  private updateHazards(dt: number) {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.age += dt;
      let remove = h.age > 45;
      if (!remove) {
        for (const k of this.karts) {
          if (k.rescuing) continue;
          if (h.ownerId === k.config.id && h.age < 0.65) continue;
          const hitR = h.kind === 'oil' ? 3.2 : 2.1;
          if (Math.hypot(k.x - h.x, k.z - h.z) < hitR && k.y < 1.8) {
            this.hitKart(k, h.kind);
            remove = true;
            break;
          }
        }
      }
      if (remove) {
        this.entityGroup.remove(h.mesh);
        h.mesh.geometry.dispose();
        (h.mesh.material as THREE.Material).dispose();
        this.hazards.splice(i, 1);
      }
    }
  }

  private syncKartVisual(k: KartState, dt: number) {
    k.visual.root.position.set(k.x, k.y, k.z);
    k.visual.root.rotation.y = k.heading;

    // Shrink & star visual effects
    const targetScale = k.shrinkTimer > 0 ? 0.56 : 1.0;
    const s = THREE.MathUtils.damp(k.visual.tiltGroup.scale.x, targetScale, 10, dt);
    k.visual.tiltGroup.scale.set(s, s, s);

    if (k.starTimer > 0) {
      const hue = (performance.now() * 0.004) % 1;
      k.visual.bodyMat.emissive.setHSL(hue, 1, 0.45);
      k.visual.bodyMat.emissiveIntensity = 0.85;
    } else {
      k.visual.bodyMat.emissive.setHex(0x000000);
      k.visual.bodyMat.emissiveIntensity = 0;
    }

    // Blink on invulnerability after hit/rescue
    k.visual.tiltGroup.visible =
      k.hitInvulnTimer <= 0 || Math.floor(k.hitInvulnTimer * 18) % 2 === 0;

    // Drift slide yaw + jump pitch + roll + spinout
    const targetSlide = k.drifting ? k.driftDir * 0.42 : 0;
    k.visualSlideAngle = THREE.MathUtils.damp(k.visualSlideAngle, targetSlide, 10, dt);
    const spinRot = k.spinTimer > 0 ? k.spinTimer * 16 : 0;
    k.visual.tiltGroup.rotation.y = k.visualSlideAngle + spinRot;
    k.visual.tiltGroup.rotation.x = THREE.MathUtils.clamp(k.vy * 0.018, -0.35, 0.35);
    k.visual.tiltGroup.rotation.z = k.drifting ? -k.driftDir * 0.1 : k.steerAngle * 0.18;

    // Front wheel steering & tire spin
    k.visual.frontLeftWheel.rotation.y = k.steerAngle;
    k.visual.frontRightWheel.rotation.y = k.steerAngle;
    const spinDelta = k.speed * dt * 0.85;
    k.visual.frontLeftWheel.rotation.x -= spinDelta;
    k.visual.frontRightWheel.rotation.x -= spinDelta;
    k.visual.rearLeftWheel.rotation.x -= spinDelta;
    k.visual.rearRightWheel.rotation.x -= spinDelta;

    // Exhaust boost flames
    const boosting = k.boostTimer > 0 || k.starTimer > 0;
    k.visual.exhaustGlowL.visible = boosting;
    k.visual.exhaustGlowR.visible = boosting;
    if (boosting) {
      const f = 0.8 + Math.random() * 0.6;
      k.visual.exhaustGlowL.scale.set(1, 1, f);
      k.visual.exhaustGlowR.scale.set(1, 1, f);
      const col = k.starTimer > 0 ? 0xfacc15 : k.boostPower >= 20 ? 0xf97316 : 0x38bdf8;
      (k.visual.exhaustGlowL.material as THREE.MeshBasicMaterial).color.setHex(col);
      (k.visual.exhaustGlowR.material as THREE.MeshBasicMaterial).color.setHex(col);
    }

    // Drift sparks
    const showSparks = k.drifting && k.driftLevel > 0 && k.y < 0.4;
    k.visual.sparkL.visible = showSparks;
    k.visual.sparkR.visible = showSparks;
    if (showSparks) {
      const sparkColor = k.driftLevel === 2 ? 0xf97316 : 0x38bdf8;
      const sc = 0.7 + Math.random() * 0.7 + (k.driftLevel === 2 ? 0.35 : 0);
      k.visual.sparkL.scale.setScalar(sc);
      k.visual.sparkR.scale.setScalar(sc);
      k.visual.sparkL.rotation.y += dt * 12;
      k.visual.sparkR.rotation.y -= dt * 12;
      (k.visual.sparkL.material as THREE.MeshBasicMaterial).color.setHex(sparkColor);
      (k.visual.sparkR.material as THREE.MeshBasicMaterial).color.setHex(sparkColor);
    }

    // Keep contact shadow anchored on track below kart
    k.visual.shadow.position.y = Math.max(-k.y + 0.08, -12);
    k.visual.shadow.visible = k.y >= -0.2;
  }

  private updateCamera(dt: number) {
    if (this.phase === 'demo') {
      this.demoAngle += dt * 0.16;
      const r = 108;
      this.camera.position.set(Math.cos(this.demoAngle) * r, 58, Math.sin(this.demoAngle) * r);
      this.camera.lookAt(0, 0, 0);
      return;
    }

    const p = this.getPlayer() || this.karts[0];
    if (!p) return;

    const fx = -Math.sin(p.heading);
    const fz = -Math.cos(p.heading);
    const dist = p.boostTimer > 0 ? 15.2 : 16.5;
    const height = 8.4 + Math.max(0, p.y * 0.45);

    const targetPos = _pos.set(p.x - fx * dist, Math.max(3.5, p.y + height), p.z - fz * dist);
    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, targetPos.x, 7.2, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, targetPos.y, 6.2, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, targetPos.z, 7.2, dt);

    const shakeX = this.screenShake > 0 ? (Math.random() - 0.5) * this.screenShake * 2.2 : 0;
    const shakeY = this.screenShake > 0 ? (Math.random() - 0.5) * this.screenShake * 2.2 : 0;
    this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);

    this.camLook.x = THREE.MathUtils.damp(this.camLook.x, p.x + fx * 11, 10, dt);
    this.camLook.y = THREE.MathUtils.damp(this.camLook.y, p.y + 2.0, 9, dt);
    this.camLook.z = THREE.MathUtils.damp(this.camLook.z, p.z + fz * 11, 10, dt);
    this.camera.lookAt(this.camLook);

    // Dynamic FOV kick during boosts
    const targetFov = p.boostTimer > 0 || p.starTimer > 0 ? 74 : p.speed > 36 ? 66 : 62;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private finishRace() {
    if (this.phase === 'finished') return;
    this.phase = 'finished';
    soundEngine.stopStarMusic();
    const results = this.buildResults();
    const playerRes = results.find((r) => r.isPlayer);
    soundEngine.playFinish((playerRes?.rank ?? 8) <= 3);
    this.emitHud();
    if (this.onRaceFinish) {
      this.onRaceFinish(results);
    }
  }

  private buildResults(): KartResult[] {
    const sorted = [...this.karts].sort((a, b) => a.rank - b.rank);
    return sorted.map((k, idx) => {
      const rank = idx + 1;
      const pts = POINTS_TABLE[idx] ?? 0;
      const estTime = k.finished
        ? k.finishTime
        : this.raceTime + (rank - (this.getPlayer()?.rank ?? 1)) * 2.1 + Math.random() * 0.9;
      const total = (this.cumulativePoints[k.config.id] ?? 0) + pts;
      return {
        racerId: k.config.id,
        name: k.config.name,
        code: k.config.code,
        bodyColor: k.config.bodyColor,
        isPlayer: k.isPlayer,
        rank,
        finishTime: estTime,
        pointsEarned: pts,
        totalPoints: total,
        coins: k.coins,
        lapsDone: k.lap,
      };
    });
  }

  private emitHud() {
    const p = this.getPlayer() || this.karts[0];
    if (!p) return;
    const g = worldToGrid(p.x, p.z);
    const tile = getTile(this.track.tiles, g.gx, g.gz);

    const snapshot: HudSnapshot = {
      phase: this.phase,
      countdownValue: Math.max(0, Math.ceil(this.countdownTimer)),
      rank: p.rank,
      totalRacers: this.karts.length,
      lap: p.lap,
      maxLaps: this.track.laps,
      raceTime: this.raceTime,
      lapTime: Math.max(0, this.raceTime - p.lapStartTime),
      bestLap: p.bestLap,
      speedKmh: Math.round(Math.max(0, Math.abs(p.speed)) * 3.1),
      coins: p.coins,
      item: p.item,
      itemCharges: p.itemCharges,
      rouletteActive: p.rouletteTimer > 0,
      rouletteDisplay: p.rouletteDisplay,
      driftLevel: p.driftLevel,
      driftCharge: Math.min(1, p.driftCharge / 1.5),
      isBoosting: p.boostTimer > 0,
      isStar: p.starTimer > 0,
      isShrunk: p.shrinkTimer > 0,
      isWrongWay: p.wrongWay,
      isRescuing: p.rescuing,
      isAirborne: p.y > 0.35,
      statusBanner: this.statusBanner,
      playerSurface: p.surfaceLabel,
      minimapBlips: this.karts.map((k) => ({
        x: THREE.MathUtils.clamp((k.x + WORLD_SIZE / 2) / WORLD_SIZE, 0, 1),
        z: THREE.MathUtils.clamp((k.z + WORLD_SIZE / 2) / WORLD_SIZE, 0, 1),
        color: k.config.bodyColor,
        isPlayer: k.isPlayer,
        rank: k.rank,
      })),
      results: this.phase === 'finished' ? this.buildResults() : [],
      debugInfo: {
        fps: this.fpsDisplay,
        x: Number(p.x.toFixed(1)),
        y: Number(p.y.toFixed(2)),
        z: Number(p.z.toFixed(1)),
        gx: g.gx,
        gz: g.gz,
        headingDeg: Math.round((((p.heading * 180) / Math.PI) % 360 + 360) % 360),
        tileName: TILE_LABELS[tile]?.label ?? '不明',
        checkpoint: p.maxWaypointReached,
        totalCheckpoints: this.waypoints.length,
        hazardsCount: this.hazards.length,
        shellsCount: this.shells.length,
        progress: Number(p.progress.toFixed(2)),
      },
    };
    this.onHudUpdate(snapshot);
  }

  public getLightningFlash(): number {
    return this.lightningFlash;
  }

  public dispose() {
    this.disposed = true;
    this.stopLoop();
    soundEngine.stopStarMusic();
    soundEngine.updateEngine(0, false, false, false);

    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('resize', this.boundResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.boundContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.boundContextRestored);

    for (const k of this.karts) k.visual.dispose();
    this.clearGroup(this.trackGroup);
    this.clearGroup(this.entityGroup);
    this.clearGroup(this.debugGroup);
    this.themeTextures?.dispose();
    this.shadowTexture.dispose();
    this.itemBoxTexture.dispose();
    this.renderer.dispose();
  }
}
