import * as THREE from 'three';
import type { GameState, InteriorId, Language, LocalizedText, VehicleItem, VehicleMode, WorldLandmark } from '../core/types';
import {
  BRIDGE_END_X,
  BRIDGE_START_X,
  COAST_Z,
  COLLECTIBLE_SPOTS,
  LANDMARKS,
  RAANANA_CENTER_X,
  ROAD_CENTERS,
  ROAD_WIDTH,
  SPEED_CAMERAS,
  STREET_RACE_TRACKS,
  STUNT_RAMPS,
  VIP_DROPOFF_SPOTS,
  WORLD_EAST_LIMIT,
  WORLD_HALF_SIZE,
} from '../data/worldData';
import { isWednesdaySecretWindow, lt } from '../core/i18n';
import {
  buildOpenWorldExtras,
  buildPoliceCruiser,
  type ExtraWorldHandles,
} from './openWorldExtras';
import {
  createGLSLOcean,
  createViceSkyDome,
  makePBRAsphaltTexture,
  setupGTA6PostProcessing,
  setupPBRReflections,
  type OceanShaderHandle,
  type PostFXBundle,
  type SkyDomeHandle,
} from './gta6Graphics';
import { buildGTA6WorldPack, type GTA6PackHandles } from './gta6WorldPack';
import { buildRaananaAndBridge, type RaananaHandles } from './raananaWorld';

interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface TrafficCar {
  mesh: THREE.Group;
  axis: 'x' | 'z';
  lanePos: number;
  dir: 1 | -1;
  speed: number;
}

interface PoliceUnit {
  mesh: THREE.Group;
  redMat: THREE.MeshBasicMaterial;
  blueMat: THREE.MeshBasicMaterial;
  x: number;
  z: number;
  rotY: number;
  speed: number;
}

interface WalkerNPC {
  mesh: THREE.Group;
  originX: number;
  originZ: number;
  axis: 'x' | 'z';
  range: number;
  phase: number;
  speed: number;
}

export interface WorldTelemetry {
  mode: VehicleMode;
  speedKmh: number;
  nitroPct: number;
  altitudeM: number;
  wantedStars: number;
  evadeTimerSec: number;
  raceActive: boolean;
  raceCheckpoint: number;
  raceTotal: number;
  raceTimerSec: number;
  vipActive: boolean;
  vipTargetName: LocalizedText | null;
  vipTimerSec: number;
  activeCollectibles: number;
  policePositions: Array<{ x: number; z: number }>;
  activeTargetPos: { x: number; z: number; color: string } | null;
}

export interface WorldCallbacks {
  onInteractPrompt: (label: string | null, sublabel?: string) => void;
  onEnterLandmark: (landmark: WorldLandmark) => void;
  onExitInterior: () => void;
  onInteriorAction: (interior: InteriorId) => void;
  onToggleVehicle: () => void;
  onFootstep: (sprinting: boolean) => void;
  onJump: () => void;
  onEngineUpdate: (active: boolean, speedRatio: number) => void;
  onHeliUpdate: (active: boolean, thrustRatio: number) => void;
  onDriftUpdate: (active: boolean) => void;
  onNitroUpdate: (active: boolean) => void;
  onSirenUpdate: (active: boolean) => void;
  onHorn: () => void;
  onCycleRadio: () => void;
  onRewardEvent: (
    cashEur: number,
    repDelta: number,
    banner: LocalizedText,
    kind: 'collect' | 'stunt' | 'flash' | 'checkpoint' | 'goal' | 'busted' | 'wanted' | 'evade'
  ) => void;
  onOpenGarage: () => void;
  onThunder: () => void;
  onFirework: () => void;
  onCannon: () => void;
  onTelemetry: (t: WorldTelemetry) => void;
}

function makePitchTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1b7a3d' : '#1f8a45';
    ctx.fillRect((i * 512) / 12, 0, 512 / 12 + 1, 512);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, 464, 464);
  ctx.beginPath();
  ctx.moveTo(256, 24);
  ctx.lineTo(256, 488);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(256, 256, 54, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeRect(24, 150, 74, 212);
  ctx.strokeRect(414, 150, 74, 212);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFacadeTexture(baseHex: string, windowHex: string, rows = 8, cols = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let r = 0; r < rows; r++) ctx.fillRect(0, (r * 256) / rows, 256, 3);
  const padX = 10;
  const padY = 8;
  const cellW = 256 / cols;
  const cellH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lit = Math.random() > 0.35;
      ctx.fillStyle = lit ? windowHex : 'rgba(10,18,28,0.62)';
      ctx.fillRect(c * cellW + padX, r * cellH + padY, cellW - padX * 2, cellH - padY * 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLabelSprite(text: string, colorHex: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 80;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(10, 16, 22, 0.84)';
  ctx.beginPath();
  ctx.roundRect(14, 14, 292, 52, 26);
  ctx.fill();
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 26px Heebo, Outfit, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 160, 41);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(12, 3, 1);
  return sprite;
}

function buildHumanMesh(suitColor: string, accentColor = '#d8ad4c'): {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  torsoMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: '#e2b591', roughness: 0.58, metalness: 0.04 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#1b1d24', roughness: 0.78 });
  const torsoMat = new THREE.MeshStandardMaterial({ color: suitColor, roughness: 0.42, metalness: 0.12 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#141923', roughness: 0.62 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#0b0e14', roughness: 0.35, metalness: 0.2 });
  const tieMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.3, metalness: 0.25 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#0f172a' });

  // Tapered legs with shoes attached so stride animates realistically
  const leftLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.09, 0.82, 10), pantsMat);
  leftLeg.position.set(-0.13, 0.46, 0);
  leftLeg.castShadow = true;
  const lShoe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.11, 0.31), shoeMat);
  lShoe.position.set(0, -0.41, 0.06);
  leftLeg.add(lShoe);

  const rightLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.09, 0.82, 10), pantsMat);
  rightLeg.position.set(0.13, 0.46, 0);
  rightLeg.castShadow = true;
  const rShoe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.11, 0.31), shoeMat);
  rShoe.position.set(0, -0.41, 0.06);
  rightLeg.add(rShoe);

  // Pelvis / belt with gold buckle
  const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.23, 0.16, 12), pantsMat);
  hips.position.set(0, 0.9, 0);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.248, 0.248, 0.06, 12), shoeMat);
  belt.position.set(0, 0.97, 0);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.065, 0.04), tieMat);
  buckle.position.set(0, 0.97, 0.24);

  // Athletic tapered jacket torso + shirt V + lapels + tie
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.295, 0.235, 0.72, 12), torsoMat);
  torso.scale.set(1.06, 1, 0.66);
  torso.position.set(0, 1.33, 0);
  torso.castShadow = true;

  const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.44, 6, 10), torsoMat);
  shoulders.rotation.z = Math.PI / 2;
  shoulders.position.set(0, 1.62, 0);
  shoulders.castShadow = true;

  const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.46, 0.06), shirtMat);
  shirtFront.position.set(0, 1.44, 0.165);
  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.42, 0.03), tieMat);
  tie.position.set(0, 1.38, 0.2);

  // Tapered arms with rounded hands
  const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.068, 0.64, 9), torsoMat);
  leftArm.position.set(-0.37, 1.3, 0);
  leftArm.castShadow = true;
  const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.072, 8, 8), skinMat);
  lHand.position.set(0, -0.35, 0);
  leftArm.add(lHand);

  const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.068, 0.64, 9), torsoMat);
  rightArm.position.set(0.37, 1.3, 0);
  rightArm.castShadow = true;
  const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.072, 8, 8), skinMat);
  rHand.position.set(0, -0.35, 0);
  rightArm.add(rHand);

  // Neck + rounded head + facial features + sculpted hair
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.095, 0.16, 10), skinMat);
  neck.position.set(0, 1.74, 0);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.205, 16, 14), skinMat);
  head.scale.set(0.92, 1.08, 0.96);
  head.position.set(0, 1.98, 0);
  head.castShadow = true;

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.075, 6), skinMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.97, 0.195);

  const lEye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), eyeMat);
  lEye.position.set(-0.07, 2.01, 0.175);
  const rEye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), eyeMat);
  rEye.position.set(0.07, 2.01, 0.175);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.212, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
  hair.scale.set(0.95, 1.02, 1.0);
  hair.position.set(0, 2.02, -0.015);

  const backHair = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.14), hairMat);
  backHair.position.set(0, 1.97, -0.14);

  group.add(
    leftLeg,
    rightLeg,
    hips,
    belt,
    buckle,
    torso,
    shoulders,
    shirtFront,
    tie,
    leftArm,
    rightArm,
    neck,
    head,
    nose,
    lEye,
    rEye,
    hair,
    backHair
  );
  return { group, leftLeg, rightLeg, leftArm, rightArm, torsoMat };
}

function buildCarMesh(spec: { color: string; style: 'compact' | 'sedan' | 'sports' | 'suv' }): {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  headlights: THREE.MeshStandardMaterial;
  bodyMat: THREE.MeshStandardMaterial;
  underglow: THREE.MeshBasicMaterial | null;
} {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.22, metalness: 0.72 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.1, metalness: 0.9 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.9 });
  const headlights = new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: '#fef08a', emissiveIntensity: 0.25 });
  const taillights = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 0.8 });

  const len = spec.style === 'sports' ? 4.5 : spec.style === 'suv' ? 4.6 : spec.style === 'sedan' ? 4.35 : 3.55;
  const width = spec.style === 'suv' ? 2.18 : spec.style === 'sports' ? 2.1 : 1.9;
  const baseH = spec.style === 'suv' ? 0.94 : spec.style === 'sports' ? 0.56 : 0.72;
  const cabinH = spec.style === 'sports' ? 0.45 : spec.style === 'suv' ? 0.76 : 0.58;

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(width, baseH, len), bodyMat);
  chassis.position.set(0, 0.36 + baseH / 2, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  group.add(chassis);

  if (spec.style === 'sports') {
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(width * 0.92, 0.12, 0.5), bodyMat);
    spoiler.position.set(0, 0.36 + baseH + 0.32, -len / 2 + 0.25);
    group.add(spoiler);
  }

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.86, cabinH, len * (spec.style === 'suv' ? 0.66 : 0.48)),
    glassMat
  );
  cabin.position.set(0, 0.36 + baseH + cabinH / 2 - 0.04, spec.style === 'sports' ? -0.25 : -0.1);
  cabin.castShadow = true;
  group.add(cabin);

  const hlGeo = new THREE.BoxGeometry(0.42, 0.18, 0.08);
  const hlL = new THREE.Mesh(hlGeo, headlights);
  hlL.position.set(-width * 0.32, 0.62, len / 2 + 0.01);
  const hlR = new THREE.Mesh(hlGeo, headlights);
  hlR.position.set(width * 0.32, 0.62, len / 2 + 0.01);
  const tlL = new THREE.Mesh(hlGeo, taillights);
  tlL.position.set(-width * 0.32, 0.62, -len / 2 - 0.01);
  const tlR = new THREE.Mesh(hlGeo, taillights);
  tlR.position.set(width * 0.32, 0.62, -len / 2 - 0.01);
  group.add(hlL, hlR, tlL, tlR);

  let underglow: THREE.MeshBasicMaterial | null = null;
  if (spec.style === 'sports' || spec.style === 'suv') {
    underglow = new THREE.MeshBasicMaterial({
      color: spec.style === 'sports' ? '#38bdf8' : '#d8ad4c',
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });
    const ug = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.6, len + 0.6), underglow);
    ug.rotation.x = -Math.PI / 2;
    ug.position.y = 0.08;
    group.add(ug);
  }

  const wheels: THREE.Mesh[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wy, wz] of [
    [-width / 2, 0.36, len * 0.31],
    [width / 2, 0.36, len * 0.31],
    [-width / 2, 0.36, -len * 0.31],
    [width / 2, 0.36, -len * 0.31],
  ]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, wy, wz);
    group.add(w);
    wheels.push(w);
  }
  return { group, wheels, headlights, bodyMat, underglow };
}

export class AgroiseWorld3D {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private streetLampMats: THREE.MeshStandardMaterial[] = [];
  private lampLights: THREE.PointLight[] = [];
  private rainPoints: THREE.Points | null = null;
  private stadiumGroup = new THREE.Group();
  private secretPortalMesh!: THREE.Mesh;
  private secretLight!: THREE.PointLight;
  private radarDish!: THREE.Object3D;
  private hqCube!: THREE.Object3D;
  private waypointBeacon!: THREE.Group;
  private gpsLine!: THREE.Line;
  private labelSprites: Map<string, THREE.Sprite> = new Map();
  private colliders: ColliderBox[] = [];
  private traffic: TrafficCar[] = [];
  private policeUnits: PoliceUnit[] = [];
  private walkers: WalkerNPC[] = [];
  private extras!: ExtraWorldHandles;
  private postFx!: PostFXBundle;
  private skyDome!: SkyDomeHandle;
  private ocean!: OceanShaderHandle;
  private gta6Pack!: GTA6PackHandles;
  private raanana!: RaananaHandles;
  private inJetMode = false;
  private cameraShake = 0;
  private stormLightningCooldown = 3.5;

  private playerRig!: ReturnType<typeof buildHumanMesh>;
  private playerCarRig!: ReturnType<typeof buildCarMesh>;
  private carWorldX = 6;
  private carWorldZ = 18;
  private carWorldY = 0;
  private carVelY = 0;
  private carAirborne = false;
  private carAirTimer = 0;
  private carRotY = 0;
  private carSpeed = 0;
  private carSlipAngle = 0;
  private nitroPct = 100;
  private activeCarStyleId = '';
  private activePaintHex: string | null = null;

  // Helicopter & Boat state
  private vehicleMode: VehicleMode = 'foot';
  private heliX = 24;
  private heliY = 0.4;
  private heliZ = -88;
  private heliRotY = 0;
  private heliSpeed = 0;
  private boatX = -10;
  private boatZ = COAST_Z + 42;
  private boatRotY = 0;
  private boatSpeed = 0;

  // Police / Wanted state
  private evadeTimerSec = 0;
  private bustedCooldown = 0;
  private speedCamCooldown = 0;

  // Street Race state
  private raceActive = false;
  private raceTrackIdx = 0;
  private raceCheckpoint = 0;
  private raceTimerSec = 0;
  private raceWinStreak = 0;

  // VIP Chauffeur state
  private vipActive = false;
  private vipTargetIdx = 0;
  private vipTimerSec = 0;

  // Street Football shootout state
  private ballVel = new THREE.Vector3();
  private ballCombo = 0;

  // Interiors
  private interiorGroup = new THREE.Group();
  private interiorRoomMeshes: Map<InteriorId, THREE.Group> = new Map();
  private interiorExitPos = new THREE.Vector3(1800, 0, 6);
  private interiorActionPos = new THREE.Vector3(1800, 0, -2);
  private interiorPlayerX = 1800;
  private interiorPlayerZ = 4;

  // Input state
  private keys: Record<string, boolean> = {};
  private moveVec = { x: 0, y: 0 };
  private sprinting = false;
  private touchDrift = false;
  private touchAscend = false;
  private velocityY = 0;
  private grounded = true;
  private cameraYaw = 0.35;
  private cameraPitch = 0.34;
  private draggingCamera = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private walkPhase = 0;
  private orbitTitleMode = true;
  private titleOrbitAngle = 0.6;
  private currentStadiumLevel = 1;
  private currentLang: Language = 'he';
  private callbacks: WorldCallbacks;
  private state: GameState;
  private frameId = 0;
  private lastTime = 0;
  private telemetryAcc = 0;
  private sirenFlashTimer = 0;
  private nearbyLandmark: WorldLandmark | null = null;
  private nearCar = false;
  private nearHeli = false;
  private nearJet = false;
  private nearBoat = false;
  private nearInteriorExit = false;
  private nearInteriorAction = false;

  constructor(container: HTMLElement, state: GameState, callbacks: WorldCallbacks) {
    this.container = container;
    this.state = state;
    this.callbacks = callbacks;
    this.currentLang = state.settings.language;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#6db8e8');
    this.scene.fog = new THREE.FogExp2('#8cc8f0', 0.0014);

    this.camera = new THREE.PerspectiveCamera(
      58,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.5,
      1650
    );

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.hemiLight = new THREE.HemisphereLight('#c4e1ff', '#2d4a3a', 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff5db', 2.0);
    this.sunLight.position.set(110, 145, 70);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 420;
    const d = 175;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0012;
    this.sunLight.shadow.normalBias = 0.05;
    this.scene.add(this.sunLight);

    this.skyDome = createViceSkyDome();
    this.scene.add(this.skyDome.mesh);
    this.ocean = createGLSLOcean(COAST_Z);
    this.scene.add(this.ocean.mesh);
    setupPBRReflections(this.renderer, this.scene);

    this.buildCityGroundAndRoads();
    this.buildLandmarks();
    this.extras = buildOpenWorldExtras(this.scene, COLLECTIBLE_SPOTS, (minX, maxX, minZ, maxZ) => {
      this.colliders.push({ minX, maxX, minZ, maxZ });
    });
    this.gta6Pack = buildGTA6WorldPack(this.scene, (minX, maxX, minZ, maxZ) => {
      this.colliders.push({ minX, maxX, minZ, maxZ });
    });
    this.raanana = buildRaananaAndBridge(this.scene, (minX, maxX, minZ, maxZ) => {
      this.colliders.push({ minX, maxX, minZ, maxZ });
    });
    this.buildTreesAndLamps();
    this.buildTraffic();
    this.buildPoliceUnits();
    this.buildWalkersAndNPCs();
    this.buildRainParticles();
    this.buildWaypointAndGPS();
    this.buildInteriors();
    this.buildPlayerAndCar();
    this.postFx = setupGTA6PostProcessing(this.renderer, this.scene, this.camera);

    this.bindEvents();
    this.lastTime = performance.now();
    this.animate(this.lastTime);
  }

  public syncState(state: GameState): void {
    this.state = state;
    if (this.currentLang !== state.settings.language) {
      this.currentLang = state.settings.language;
      this.refreshLabels();
    }
    this.playerRig.torsoMat.color.set(state.settings.suitColor || '#1e3a5f');
    const club = state.ownedClubId ? state.clubs.find((c) => c.id === state.ownedClubId) : null;
    const stadLv = club?.stadiumLevel ?? 1;
    if (stadLv !== this.currentStadiumLevel) {
      this.currentStadiumLevel = stadLv;
      this.rebuildStadium(stadLv);
    }
    const spec = state.vehicles.find((v) => v.id === state.player.activeVehicleId) ?? state.vehicles[0];
    if (this.activeCarStyleId !== spec.id) {
      this.swapPlayerCar(spec);
    } else if (state.openWorld.carPaintColor && state.openWorld.carPaintColor !== this.activePaintHex) {
      this.activePaintHex = state.openWorld.carPaintColor;
      this.playerCarRig.bodyMat.color.set(this.activePaintHex);
    }
    this.renderer.setPixelRatio(
      state.settings.graphics === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1
    );
  }

  public setTitleMode(enabled: boolean): void {
    this.orbitTitleMode = enabled;
  }

  public setTouchMove(x: number, y: number): void {
    this.moveVec.x = x;
    this.moveVec.y = y;
  }

  public setSprint(active: boolean): void {
    this.sprinting = active;
  }

  public setTouchDrift(active: boolean): void {
    this.touchDrift = active;
  }

  public setTouchAscend(active: boolean): void {
    this.touchAscend = active;
  }

  public summonCar(): void {
    if (this.state.player.interior !== 'none' || this.vehicleMode === 'boat') return;
    if (this.vehicleMode === 'heli') return;
    this.carWorldX = this.state.player.x + 3.2;
    this.carWorldZ = Math.min(COAST_Z + 18, this.state.player.z);
    this.carWorldY = 0;
    this.carVelY = 0;
    this.carSpeed = 0;
    this.carAirborne = false;
    this.carRotY = this.state.player.rotationY;
    this.playerCarRig.group.position.set(this.carWorldX, 0.14, this.carWorldZ);
    this.extras.particlePool.burst(this.carWorldX, 1, this.carWorldZ, 0.22, 0.74, 0.97, 14);
  }

  public clearWanted(): void {
    this.state.openWorld.wantedStars = 0;
    this.evadeTimerSec = 0;
    this.callbacks.onSirenUpdate(false);
    for (const p of this.policeUnits) {
      p.x = (Math.random() > 0.5 ? 1 : -1) * 165;
      p.z = -110 + Math.random() * 200;
      p.mesh.position.set(p.x, 0.14, p.z);
    }
  }

  public startStreetRace(): void {
    if (this.raceActive) {
      this.raceActive = false;
      this.extras.raceRing.visible = false;
      return;
    }
    this.raceActive = true;
    this.raceTrackIdx = (this.state.openWorld.racesWon) % STREET_RACE_TRACKS.length;
    this.raceCheckpoint = 0;
    this.raceTimerSec = 58;
    const pt = STREET_RACE_TRACKS[this.raceTrackIdx][0];
    this.extras.raceRing.position.set(pt[0], 0, pt[1]);
    this.extras.raceRing.visible = true;
    this.callbacks.onRewardEvent(
      0,
      0,
      { he: '🏁 מרוץ רחוב הוזנק! טוס אל הטבעת הצהובה!', en: '🏁 STREET RACE STARTED! Hit the gold ring!' },
      'checkpoint'
    );
  }

  public startVipRide(): void {
    if (this.vipActive) {
      this.vipActive = false;
      this.extras.vipBeacon.visible = false;
      return;
    }
    this.vipActive = true;
    this.vipTargetIdx = Math.floor(Math.random() * VIP_DROPOFF_SPOTS.length);
    this.vipTimerSec = 48;
    const spot = VIP_DROPOFF_SPOTS[this.vipTargetIdx];
    this.extras.vipBeacon.position.set(spot.x, 0, spot.z);
    this.extras.vipBeacon.visible = true;
    this.callbacks.onRewardEvent(
      0,
      0,
      {
        he: `🚕 נסיעת VIP: הסע את המשקיע אל ${spot.name.he}!`,
        en: `🚕 VIP RIDE: Drive the investor to ${spot.name.en}!`,
      },
      'checkpoint'
    );
  }

  public kickStreetBall(): void {
    const px = this.state.player.x;
    const pz = this.state.player.z;
    const d = Math.hypot(px - this.extras.streetBall.position.x, pz - this.extras.streetBall.position.z);
    if (d > 6.5) return;
    const toGoalX = this.extras.streetGoalPos.x - this.extras.streetBall.position.x;
    const toGoalZ = this.extras.streetGoalPos.z - this.extras.streetBall.position.z;
    const len = Math.max(0.1, Math.hypot(toGoalX, toGoalZ));
    this.ballVel.set((toGoalX / len) * 19 + (Math.random() - 0.5) * 3, 7.5 + Math.random() * 2.5, (toGoalZ / len) * 19);
    this.callbacks.onJump();
  }

  public triggerJump(): void {
    if (this.vehicleMode !== 'foot') return;
    if (this.grounded) {
      this.velocityY = 8.6;
      this.grounded = false;
      this.callbacks.onJump();
    }
  }

  public triggerInteract(): void {
    if (this.orbitTitleMode) return;

    if (this.state.player.interior !== 'none') {
      if (this.nearInteriorExit) this.exitInterior();
      else this.callbacks.onInteriorAction(this.state.player.interior);
      return;
    }

    if (this.vehicleMode === 'heli' || this.vehicleMode === 'boat') {
      this.exitSpecialVehicle();
      return;
    }

    if (this.vehicleMode === 'car') {
      if (this.nearbyLandmark?.id === 'gas_station' || this.nearbyLandmark?.id === 'raanana_garage') {
        this.callbacks.onOpenGarage();
      } else if (this.nearbyLandmark?.id === 'race_hub') {
        this.startStreetRace();
      } else if (this.nearbyLandmark?.id === 'bridge_gate') {
        this.teleportNear(this.state.player.x < BRIDGE_START_X ? 'raanana_ahuza' : 'gas_station');
      } else if (this.nearbyLandmark) {
        this.callbacks.onEnterLandmark(this.nearbyLandmark);
      } else {
        this.callbacks.onToggleVehicle();
      }
      return;
    }

    if (this.nearJet) {
      this.inJetMode = true;
      this.heliX = this.raanana.runwayJet.position.x;
      this.heliY = Math.max(0.8, this.raanana.runwayJet.position.y);
      this.heliZ = this.raanana.runwayJet.position.z;
      this.heliRotY = this.raanana.runwayJet.rotation.y;
      this.heliSpeed = 12;
      this.vehicleMode = 'heli';
      this.state.player.inVehicle = true;
      this.callbacks.onRewardEvent(
        0,
        0,
        { he: '✈️ המראה במטוס הסילון הפרטי! טוס לרעננה תוך שניות!', en: '✈️ Private Jet Airborne! Fly to Ra’anana in seconds!' },
        'checkpoint'
      );
      return;
    }

    if (this.nearHeli) {
      this.inJetMode = false;
      this.vehicleMode = 'heli';
      this.state.player.inVehicle = true;
      this.callbacks.onRewardEvent(
        0,
        0,
        { he: '🚁 Space המראה · C/Shift נחיתה · WASD טיסה לרעננה!', en: '🚁 Space Ascend · C/Shift Descend · WASD Fly to Ra’anana!' },
        'checkpoint'
      );
      return;
    }

    if (this.nearBoat) {
      this.vehicleMode = 'boat';
      this.state.player.inVehicle = true;
      this.callbacks.onRewardEvent(
        0,
        0,
        { he: '🚤 סירת המירוץ מוכנה — WASD שיט, Shift טורבו!', en: '🚤 Speedboat ready — WASD sail, Shift turbo!' },
        'checkpoint'
      );
      return;
    }

    if (this.nearCar) {
      this.callbacks.onToggleVehicle();
      return;
    }

    if (this.nearbyLandmark) {
      if (this.nearbyLandmark.id === 'gas_station' || this.nearbyLandmark.id === 'raanana_garage') {
        this.callbacks.onOpenGarage();
      } else if (this.nearbyLandmark.id === 'race_hub') {
        this.startStreetRace();
      } else if (this.nearbyLandmark.id === 'bridge_gate') {
        this.teleportNear(this.state.player.x < BRIDGE_START_X ? 'raanana_ahuza' : 'gas_station');
      } else if (this.nearbyLandmark.id === 'helipad') {
        this.inJetMode = false;
        this.vehicleMode = 'heli';
        this.state.player.inVehicle = true;
      } else if (this.nearbyLandmark.id === 'marina_pier') {
        this.vehicleMode = 'boat';
        this.state.player.inVehicle = true;
      } else if (this.nearbyLandmark.id === 'central_park') {
        this.kickStreetBall();
      } else {
        this.callbacks.onEnterLandmark(this.nearbyLandmark);
      }
    }
  }

  public toggleVehicleMount(): boolean {
    if (this.state.player.interior !== 'none') return false;
    if (this.vehicleMode === 'heli' || this.vehicleMode === 'boat') {
      this.exitSpecialVehicle();
      return false;
    }
    if (this.vehicleMode === 'foot') {
      const dist = Math.hypot(this.state.player.x - this.carWorldX, this.state.player.z - this.carWorldZ);
      if (dist > 18) this.summonCar();
      this.vehicleMode = 'car';
      this.state.player.inVehicle = true;
      this.carSpeed = 0;
      return true;
    }
    this.vehicleMode = 'foot';
    this.state.player.inVehicle = false;
    this.state.player.x = this.carWorldX + Math.cos(this.carRotY) * 2.5;
    this.state.player.z = this.carWorldZ - Math.sin(this.carRotY) * 2.5;
    this.carSpeed = 0;
    this.callbacks.onDriftUpdate(false);
    this.callbacks.onNitroUpdate(false);
    return false;
  }

  private exitSpecialVehicle(): void {
    if (this.vehicleMode === 'heli') {
      this.heliY = 0.4;
      this.heliSpeed = 0;
      if (this.inJetMode) {
        this.raanana.runwayJet.position.set(this.heliX, 0.14, this.heliZ);
        this.raanana.runwayJet.rotation.set(0, this.heliRotY, 0);
        this.state.player.x = this.heliX + 5.5;
        this.state.player.z = Math.min(COAST_Z + 12, this.heliZ);
        this.inJetMode = false;
      } else {
        this.extras.heliRig.group.position.y = 0.4;
        this.extras.heliRig.group.rotation.set(0, this.heliRotY, 0);
        this.state.player.x = this.heliX + 3.2;
        this.state.player.z = Math.min(COAST_Z + 12, this.heliZ);
      }
      this.callbacks.onHeliUpdate(false, 0);
    } else if (this.vehicleMode === 'boat') {
      this.boatSpeed = 0;
      this.state.player.x = 0;
      this.state.player.z = COAST_Z + 22;
    }
    this.vehicleMode = 'foot';
    this.state.player.inVehicle = false;
  }

  public enterInterior(interior: InteriorId): void {
    if (interior === 'none') return;
    this.state.player.exteriorReturnX = this.state.player.x;
    this.state.player.exteriorReturnZ = this.state.player.z;
    this.vehicleMode = 'foot';
    this.inJetMode = false;
    this.state.player.inVehicle = false;
    this.state.player.interior = interior;
    this.interiorPlayerX = 1800;
    this.interiorPlayerZ = 4.5;
    for (const [id, grp] of this.interiorRoomMeshes.entries()) {
      grp.visible = id === interior;
    }
    this.callbacks.onEngineUpdate(false, 0);
    this.callbacks.onHeliUpdate(false, 0);
    this.callbacks.onDriftUpdate(false);
    this.callbacks.onNitroUpdate(false);
  }

  public exitInterior(): void {
    this.state.player.interior = 'none';
    this.state.player.x = this.state.player.exteriorReturnX;
    this.state.player.z = this.state.player.exteriorReturnZ;
    this.callbacks.onExitInterior();
  }

  public teleportNear(landmarkId: string): void {
    const lm = LANDMARKS.find((l) => l.id === landmarkId);
    if (!lm) return;
    this.state.player.interior = 'none';
    this.vehicleMode = 'foot';
    this.inJetMode = false;
    this.state.player.inVehicle = false;
    if (lm.id === 'helipad') {
      this.state.player.x = this.heliX;
      this.state.player.z = this.heliZ + 4.2;
      return;
    }
    if (lm.id === 'marina_pier') {
      this.state.player.x = 0;
      this.state.player.z = COAST_Z + 42;
      return;
    }
    if (lm.id === 'bridge_gate') {
      this.state.player.x = BRIDGE_START_X - 8;
      this.state.player.z = 0;
      this.carWorldX = BRIDGE_START_X - 13;
      this.carWorldZ = 0;
      this.carRotY = Math.PI / 2;
      this.carWorldY = 0;
      return;
    }
    const tx = lm.x > BRIDGE_END_X ? lm.x - lm.width / 2 - 4 : lm.x + (lm.x > 0 ? -lm.width / 2 - 4 : lm.width / 2 + 4);
    const maxTz = lm.x > BRIDGE_END_X ? 114 : COAST_Z + 22;
    const tz = Math.min(maxTz, lm.z + lm.depth / 2 + 4);
    this.state.player.x = THREE.MathUtils.clamp(tx, -WORLD_HALF_SIZE + 12, WORLD_EAST_LIMIT - 14);
    this.state.player.z = THREE.MathUtils.clamp(tz, lm.x > BRIDGE_END_X ? -114 : -WORLD_HALF_SIZE + 12, maxTz);
    this.carWorldX = THREE.MathUtils.clamp(this.state.player.x + 3.5, -WORLD_HALF_SIZE + 12, WORLD_EAST_LIMIT - 14);
    this.carWorldZ = Math.min(maxTz - 2, this.state.player.z);
    this.carWorldY = 0;
  }

  private buildCityGroundAndRoads(): void {
    const groundMat = new THREE.MeshStandardMaterial({ color: '#275135', roughness: 0.96 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(540, 420), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -68);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Concrete city slab extending cleanly to coastal boardwalk
    const plazaMat = new THREE.MeshStandardMaterial({ color: '#5f6c7b', roughness: 0.9 });
    const citySlab = new THREE.Mesh(new THREE.BoxGeometry(420, 0.14, 308), plazaMat);
    citySlab.position.set(0, 0.04, -18);
    citySlab.receiveShadow = true;
    this.scene.add(citySlab);

    const asphaltPbr = makePBRAsphaltTexture();
    const asphaltMat = new THREE.MeshStandardMaterial({
      map: asphaltPbr.map,
      roughnessMap: asphaltPbr.roughnessMap,
      roughness: 0.58,
      metalness: 0.16,
    });
    const lineMat = new THREE.MeshBasicMaterial({ color: '#e5e7eb' });

    for (const rc of ROAD_CENTERS) {
      const roadH = new THREE.Mesh(new THREE.BoxGeometry(430, 0.18, ROAD_WIDTH), asphaltMat);
      roadH.position.set(0, 0.07, rc);
      roadH.receiveShadow = true;
      this.scene.add(roadH);

      const roadV = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH, 0.18, 315), asphaltMat);
      roadV.position.set(rc, 0.07, -20);
      roadV.receiveShadow = true;
      this.scene.add(roadV);

      for (let p = -195; p <= 195; p += 12) {
        if (Math.abs(p) % 60 < 9) continue;
        const dashH = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.28), lineMat);
        dashH.rotation.x = -Math.PI / 2;
        dashH.position.set(p, 0.18, rc);
        this.scene.add(dashH);

        if (p <= 125 && p >= -168) {
          const dashV = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 4.6), lineMat);
          dashV.rotation.x = -Math.PI / 2;
          dashV.position.set(rc, 0.18, p);
          this.scene.add(dashV);
        }
      }
    }

    // Airport runway strip
    const runway = new THREE.Mesh(new THREE.BoxGeometry(22, 0.16, 86), asphaltMat);
    runway.position.set(116, 0.09, -45);
    runway.receiveShadow = true;
    this.scene.add(runway);
  }

  private buildLandmarks(): void {
    const pitchTex = makePitchTexture();
    const goldGlass = makeFacadeTexture('#1a2b3c', '#f6d47d', 10, 5);
    const blueGlass = makeFacadeTexture('#1c334a', '#9ad9ff', 9, 4);
    const warmBrick = makeFacadeTexture('#3d2f28', '#ffdfa0', 5, 4);

    this.stadiumGroup.position.set(-30, 0, -32);
    this.scene.add(this.stadiumGroup);
    this.rebuildStadium(1);

    const skipSolidBuild = new Set([
      'stadium', 'secret_stadium', 'helipad', 'marina_pier', 'beach_west',
      'central_park', 'race_hub', 'gas_station', 'sky_plaza', 'highway_overlook',
    ]);

    for (const lm of LANDMARKS) {
      if (lm.id === 'stadium') {
        this.colliders.push({ minX: lm.x - 19, maxX: lm.x + 19, minZ: lm.z - 14, maxZ: lm.z + 14 });
        const sprite = makeLabelSprite(lt(lm.shortLabel, this.currentLang), lm.color);
        sprite.position.set(lm.x, 22, lm.z);
        this.scene.add(sprite);
        this.labelSprites.set(lm.id, sprite);
        continue;
      }

      if (lm.id === 'secret_stadium') {
        this.buildSecretStadium(lm);
        continue;
      }

      if (lm.category === 'bus') {
        const g = new THREE.Group();
        g.position.set(lm.x, 0, lm.z);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.2, 2.2), new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.6 }));
        roof.position.y = 2.6;
        const back = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 0.14), new THREE.MeshStandardMaterial({ color: '#22d3ee', transparent: true, opacity: 0.35 }));
        back.position.set(0, 1.3, -0.9);
        const sign = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.8, 0.18), new THREE.MeshStandardMaterial({ color: '#22d3ee', emissive: '#06b6d4', emissiveIntensity: 0.7 }));
        sign.position.set(1.6, 1.4, 0.8);
        g.add(roof, back, sign);
        this.scene.add(g);
        const spr = makeLabelSprite(lt(lm.shortLabel, this.currentLang), lm.color);
        spr.position.set(lm.x, 4.6, lm.z);
        spr.scale.set(6.5, 1.65, 1);
        this.scene.add(spr);
        this.labelSprites.set(lm.id, spr);
        continue;
      }

      if (lm.id === 'training') {
        const field = new THREE.Mesh(new THREE.PlaneGeometry(lm.width - 4, lm.depth - 4), new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.9 }));
        field.rotation.x = -Math.PI / 2;
        field.position.set(lm.x, 0.18, lm.z);
        this.scene.add(field);
        const pav = new THREE.Mesh(new THREE.BoxGeometry(8, 4.8, 5), new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5 }));
        pav.position.set(lm.x - 10, 2.4, lm.z + 10);
        pav.castShadow = true;
        this.scene.add(pav);
      } else if (lm.id === 'fan_district') {
        const stallColors = ['#0284c7', '#10b981', '#d8ad4c', '#ef4444'];
        for (let i = 0; i < 4; i++) {
          const sx = lm.x - 7.5 + i * 5;
          const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.8, 2.6), new THREE.MeshStandardMaterial({ color: '#1f2937' }));
          base.position.set(sx, 0.9, lm.z - 2);
          base.castShadow = true;
          const canopy = new THREE.Mesh(new THREE.ConeGeometry(2.5, 1.4, 4), new THREE.MeshStandardMaterial({ color: stallColors[i], roughness: 0.7 }));
          canopy.position.set(sx, 2.8, lm.z - 2);
          canopy.rotation.y = Math.PI / 4;
          this.scene.add(base, canopy);
        }
      } else if (!skipSolidBuild.has(lm.id)) {
        const mat =
          lm.id === 'club_hq' || lm.id === 'penthouse'
            ? new THREE.MeshStandardMaterial({ map: goldGlass, roughness: 0.28, metalness: 0.45 })
            : lm.id === 'vip_cafe' || lm.id === 'starter_home'
              ? new THREE.MeshStandardMaterial({ map: warmBrick, roughness: 0.65 })
              : lm.id === 'dealership'
                ? new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.25, metalness: 0.6 })
                : lm.id === 'nightclub'
                  ? new THREE.MeshStandardMaterial({ color: '#1a0c1d', roughness: 0.35, metalness: 0.55 })
                  : new THREE.MeshStandardMaterial({ map: blueGlass, roughness: 0.35, metalness: 0.35 });

        const building = new THREE.Mesh(new THREE.BoxGeometry(lm.width, lm.height, lm.depth), mat);
        building.position.set(lm.x, lm.height / 2, lm.z);
        building.castShadow = true;
        building.receiveShadow = true;
        this.scene.add(building);

        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(lm.width + 0.8, 0.7, lm.depth + 0.8),
          new THREE.MeshStandardMaterial({ color: lm.color, emissive: lm.color, emissiveIntensity: 0.22 })
        );
        cap.position.set(lm.x, lm.height + 0.35, lm.z);
        this.scene.add(cap);

        if (lm.id === 'club_hq') {
          this.hqCube = new THREE.Mesh(new THREE.OctahedronGeometry(2.2), new THREE.MeshStandardMaterial({ color: '#d8ad4c', metalness: 0.85, roughness: 0.15 }));
          this.hqCube.position.set(lm.x, lm.height + 4.2, lm.z);
          this.scene.add(this.hqCube);
        }
        if (lm.id === 'airport') {
          const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2, 18, 8), new THREE.MeshStandardMaterial({ color: '#e2e8f0' }));
          tower.position.set(lm.x + 12, 9, lm.z - 10);
          this.scene.add(tower);
          this.radarDish = new THREE.Mesh(new THREE.BoxGeometry(6, 0.8, 0.8), new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.5 }));
          this.radarDish.position.set(lm.x + 12, 19, lm.z - 10);
          this.scene.add(this.radarDish);
        }

        if (lm.id !== 'locker_room') {
          this.colliders.push({
            minX: lm.x - lm.width / 2,
            maxX: lm.x + lm.width / 2,
            minZ: lm.z - lm.depth / 2,
            maxZ: lm.z + lm.depth / 2,
          });
        }
      } else if (lm.id === 'sky_plaza') {
        // Giant landmark tower for Financial Plaza
        const plazaTower = new THREE.Mesh(
          new THREE.BoxGeometry(lm.width, lm.height, lm.depth),
          new THREE.MeshStandardMaterial({ map: goldGlass, metalness: 0.6, roughness: 0.2 })
        );
        plazaTower.position.set(lm.x, lm.height / 2, lm.z);
        plazaTower.castShadow = true;
        this.scene.add(plazaTower);
        this.colliders.push({ minX: lm.x - lm.width / 2, maxX: lm.x + lm.width / 2, minZ: lm.z - lm.depth / 2, maxZ: lm.z + lm.depth / 2 });
      } else if (lm.id === 'gas_station') {
        const office = new THREE.Mesh(new THREE.BoxGeometry(8, 4.5, 6), new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 }));
        office.position.set(lm.x - 6, 2.25, lm.z + 3);
        this.scene.add(office);
        // Leave central bay open so player can drive right through!
      }

      const label = makeLabelSprite(lt(lm.shortLabel, this.currentLang), lm.color);
      label.position.set(lm.x, Math.max(7, lm.height + 5), lm.z);
      this.scene.add(label);
      this.labelSprites.set(lm.id, label);
    }
  }

  private rebuildStadium(level: number): void {
    while (this.stadiumGroup.children.length > 0) this.stadiumGroup.remove(this.stadiumGroup.children[0]);
    const pitchTex = makePitchTexture();
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(24, 16), new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.92 }));
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.y = 0.2;
    pitch.receiveShadow = true;
    this.stadiumGroup.add(pitch);

    const standH = 4 + level * 2.1;
    const concreteMat = new THREE.MeshStandardMaterial({ color: level >= 4 ? '#1e293b' : '#475569', roughness: 0.65 });
    const seatMat = new THREE.MeshStandardMaterial({ color: level >= 3 ? '#10b981' : '#0284c7', roughness: 0.7 });

    for (const s of [
      { w: 32, h: standH, d: 4.5, x: 0, z: -11 },
      { w: 32, h: standH, d: 4.5, x: 0, z: 11 },
      { w: 4.5, h: standH, d: 24, x: -16, z: 0 },
      { w: 4.5, h: standH, d: 24, x: 16, z: 0 },
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, s.d), concreteMat);
      m.position.set(s.x, s.h / 2, s.z);
      m.castShadow = true;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.96, 0.7, s.d * 0.92), seatMat);
      trim.position.set(s.x, s.h + 0.35, s.z);
      this.stadiumGroup.add(m, trim);
    }

    if (level >= 2) {
      const mastMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.7 });
      const glowMat = new THREE.MeshBasicMaterial({ color: '#fffbeb' });
      for (const [cx, cz] of [[-17, -12], [17, -12], [-17, 12], [17, 12]]) {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.65, standH + 9, 6), mastMat);
        mast.position.set(cx, (standH + 9) / 2, cz);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.4, 0.9), glowMat);
        lamp.position.set(cx, standH + 9.2, cz);
        lamp.lookAt(0, 0, 0);
        this.stadiumGroup.add(mast, lamp);
      }
    }
    if (level >= 3) {
      const roofMat = new THREE.MeshStandardMaterial({ color: level === 5 ? '#d8ad4c' : '#e2e8f0', metalness: 0.5, roughness: 0.3 });
      const rN = new THREE.Mesh(new THREE.BoxGeometry(35, 0.9, 6.2), roofMat);
      rN.position.set(0, standH + 2.2, -11.5);
      const rS = rN.clone();
      rS.position.z = 11.5;
      const rW = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.9, 26), roofMat);
      rW.position.set(-16.5, standH + 2.2, 0);
      const rE = rW.clone();
      rE.position.x = 16.5;
      this.stadiumGroup.add(rN, rS, rW, rE);
    }
    if (level >= 4) {
      const halo = new THREE.Mesh(new THREE.TorusGeometry(19.5, 0.35, 8, 48), new THREE.MeshBasicMaterial({ color: level === 5 ? '#fbbf24' : '#34d399' }));
      halo.rotation.x = Math.PI / 2;
      halo.position.y = standH + 3.1;
      this.stadiumGroup.add(halo);
    }
  }

  private buildSecretStadium(lm: WorldLandmark): void {
    const g = new THREE.Group();
    g.position.set(lm.x, 0, lm.z);
    const ruinMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 1 });
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(9, 4 + (i % 2) * 2.5, 2.2), ruinMat);
      wall.position.set(Math.cos(ang) * 12, 2.2, Math.sin(ang) * 10);
      wall.rotation.y = -ang + Math.PI / 2;
      g.add(wall);
    }
    this.secretPortalMesh = new THREE.Mesh(
      new THREE.TorusGeometry(3.5, 0.35, 10, 28),
      new THREE.MeshStandardMaterial({ color: '#34d399', emissive: '#10b981', emissiveIntensity: 0.1, transparent: true, opacity: 0.25 })
    );
    this.secretPortalMesh.position.set(0, 3.6, 0);
    g.add(this.secretPortalMesh);
    this.secretLight = new THREE.PointLight('#10b981', 0, 28);
    this.secretLight.position.set(0, 4, 0);
    g.add(this.secretLight);
    this.scene.add(g);
  }

  private buildTreesAndLamps(): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3525' });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#1f6f43', roughness: 0.9 });
    const darkLeafMat = new THREE.MeshStandardMaterial({ color: '#174d31', roughness: 0.95 });
    const treeSpots: Array<[number, number, boolean]> = [
      [-12, 16, false], [14, -14, false], [-50, -10, false], [52, 8, false],
      [-70, 8, false], [72, 14, false], [-18, -50, false], [12, -50, false],
      [48, -50, false], [76, 82, false], [104, 82, false], [76, 102, false],
      [104, 102, false], [-70, 74, false], [-110, 74, false],
      // Dense cypress grove hiding secret stadium
      [-80, -82, true], [-88, -76, true], [-98, -74, true], [-110, -78, true],
      [-118, -90, true], [-82, -102, true], [-95, -112, true], [-114, -108, true],
    ];
    for (const [tx, tz, tall] of treeSpots) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, tall ? 3.5 : 2.2, 6), trunkMat);
      trunk.position.set(tx, tall ? 1.75 : 1.1, tz);
      const crown = new THREE.Mesh(tall ? new THREE.ConeGeometry(2.2, 9, 7) : new THREE.DodecahedronGeometry(2.3), tall ? darkLeafMat : leafMat);
      crown.position.set(tx, tall ? 6.8 : 3.7, tz);
      crown.castShadow = true;
      this.scene.add(trunk, crown);
    }

    const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7 });
    const bulbMat = new THREE.MeshStandardMaterial({ color: '#fde68a', emissive: '#f59e0b', emissiveIntensity: 0.1 });
    this.streetLampMats.push(bulbMat);
    const lampCoords = [
      [-8, -28], [8, -28], [-8, 28], [8, 28], [-32, 8], [32, 8],
      [-8, 92], [8, 92], [-68, 8], [68, 8], [52, -88], [-68, 128], [68, 128],
    ];
    for (const [lx, lz] of lampCoords) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 6.4, 6), poleMat);
      pole.position.set(lx, 3.2, lz);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 8), bulbMat);
      bulb.position.set(lx, 6.5, lz);
      this.scene.add(pole, bulb);
      if (this.lampLights.length < 6) {
        const pl = new THREE.PointLight('#ffd27d', 0, 26);
        pl.position.set(lx, 6.2, lz);
        this.scene.add(pl);
        this.lampLights.push(pl);
      }
    }
  }

  private buildTraffic(): void {
    const colors = ['#cbd5e1', '#1e40af', '#b91c1c', '#0f766e', '#eab308', '#475569', '#f97316', '#f8fafc'];
    const configs: Array<{ axis: 'x' | 'z'; road: number; dir: 1 | -1; speed: number; style: 'compact' | 'sedan' | 'sports' | 'suv' }> = [
      { axis: 'x', road: 0, dir: 1, speed: 14, style: 'sedan' },
      { axis: 'x', road: 0, dir: -1, speed: 11, style: 'suv' },
      { axis: 'x', road: -60, dir: 1, speed: 15, style: 'sports' },
      { axis: 'x', road: -60, dir: -1, speed: 12, style: 'sedan' },
      { axis: 'x', road: 60, dir: -1, speed: 13, style: 'compact' },
      { axis: 'x', road: 60, dir: 1, speed: 14, style: 'sedan' },
      { axis: 'x', road: 120, dir: 1, speed: 17, style: 'sports' },
      { axis: 'x', road: 120, dir: -1, speed: 13, style: 'suv' },
      { axis: 'x', road: -120, dir: 1, speed: 16, style: 'sedan' },
      { axis: 'z', road: 0, dir: 1, speed: 12, style: 'sedan' },
      { axis: 'z', road: 0, dir: -1, speed: 15, style: 'sports' },
      { axis: 'z', road: -60, dir: 1, speed: 11, style: 'suv' },
      { axis: 'z', road: -60, dir: -1, speed: 14, style: 'compact' },
      { axis: 'z', road: 60, dir: 1, speed: 13, style: 'sedan' },
      { axis: 'z', road: 60, dir: -1, speed: 16, style: 'sports' },
      { axis: 'z', road: 120, dir: 1, speed: 14, style: 'suv' },
      { axis: 'z', road: 120, dir: -1, speed: 15, style: 'sedan' },
      { axis: 'z', road: -120, dir: 1, speed: 12, style: 'compact' },
    ];
    configs.forEach((cfg, idx) => {
      const rig = buildCarMesh({ color: colors[idx % colors.length], style: cfg.style });
      const offset = cfg.dir === 1 ? 2.8 : -2.8;
      if (cfg.axis === 'x') {
        rig.group.position.set(-160 + (idx * 37) % 300, 0.14, cfg.road + offset);
        rig.group.rotation.y = cfg.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        rig.group.position.set(cfg.road + offset, 0.14, -120 + (idx * 31) % 230);
        rig.group.rotation.y = cfg.dir === 1 ? 0 : Math.PI;
      }
      this.scene.add(rig.group);
      this.traffic.push({ mesh: rig.group, axis: cfg.axis, lanePos: cfg.road + offset, dir: cfg.dir, speed: cfg.speed });
    });
  }

  private buildPoliceUnits(): void {
    const spawns: Array<[number, number, boolean]> = [
      [165, -40, false],
      [-165, 40, false],
      [120, -140, false],
      [-90, -120, false],
      [RAANANA_CENTER_X - 40, 14, true],
      [RAANANA_CENTER_X + 45, -62, true],
      [BRIDGE_END_X + 18, 6, true],
      [0, 62, true],
    ];
    for (const [x, z, isSwat] of spawns) {
      const cruiser = buildPoliceCruiser();
      if (isSwat) {
        cruiser.group.scale.set(1.18, 1.24, 1.18);
      }
      cruiser.group.position.set(x, 0.14, z);
      this.scene.add(cruiser.group);
      this.policeUnits.push({ mesh: cruiser.group, redMat: cruiser.redMat, blueMat: cruiser.blueMat, x, z, rotY: 0, speed: 0 });
    }
  }

  private buildWalkersAndNPCs(): void {
    const suitPalette = ['#0284c7', '#10b981', '#dc2626', '#d97706', '#64748b', '#ec4899'];
    const spots: Array<[number, number, 'x' | 'z', number]> = [
      [-26, 15, 'x', 10], [-34, 17, 'x', 8], [-22, 22, 'z', 5], [14, 14, 'z', 9],
      [16, -16, 'x', 8], [-16, -12, 'x', 10], [8, 32, 'z', 10], [-8, 34, 'z', 9],
      [-52, 26, 'z', 8], [-72, 146, 'x', 18], [46, 146, 'x', 16], [84, 72, 'x', 10],
      [-88, 72, 'x', 8], [136, 20, 'z', 14], [136, -24, 'z', 14], [24, 72, 'x', 12],
    ];
    spots.forEach(([ox, oz, axis, range], i) => {
      const rig = buildHumanMesh(suitPalette[i % suitPalette.length], '#f8fafc');
      rig.group.position.set(ox, 0, oz);
      this.scene.add(rig.group);
      this.walkers.push({ mesh: rig.group, originX: ox, originZ: oz, axis, range, phase: i * 1.1, speed: 0.7 + (i % 3) * 0.25 });
    });

    for (const npc of this.state.contacts) {
      const rig = buildHumanMesh(npc.color, '#ffffff');
      rig.group.position.set(npc.x, 0, npc.z);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.75, 1.05, 20),
        new THREE.MeshBasicMaterial({ color: npc.color, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.2;
      rig.group.add(ring);
      this.scene.add(rig.group);
    }
  }

  private buildRainParticles(): void {
    const count = 900;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 160;
      positions[i * 3 + 1] = Math.random() * 50;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 160;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.rainPoints = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#bae6fd', size: 0.28, transparent: true, opacity: 0.65 }));
    this.rainPoints.visible = false;
    this.scene.add(this.rainPoints);
  }

  private buildWaypointAndGPS(): void {
    this.waypointBeacon = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.2, 24), new THREE.MeshBasicMaterial({ color: '#d8ad4c', side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
    ring.rotation.x = -Math.PI / 2;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.6, 38, 12, 1, true), new THREE.MeshBasicMaterial({ color: '#10b981', transparent: true, opacity: 0.22, side: THREE.DoubleSide }));
    beam.position.y = 19;
    this.waypointBeacon.add(ring, beam);
    this.scene.add(this.waypointBeacon);
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.gpsLine = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#38bdf8' }));
    this.scene.add(this.gpsLine);
  }

  private buildInteriors(): void {
    this.scene.add(this.interiorGroup);
    const configs: Array<{ id: InteriorId; wallColor: string; floorColor: string; deskColor: string; accent: string }> = [
      { id: 'chairman_office', wallColor: '#1e293b', floorColor: '#3f2e21', deskColor: '#5c3d2e', accent: '#d8ad4c' },
      { id: 'locker_room', wallColor: '#14532d', floorColor: '#1e293b', deskColor: '#0f172a', accent: '#10b981' },
      { id: 'residence', wallColor: '#27303d', floorColor: '#6b4f3a', deskColor: '#334155', accent: '#38bdf8' },
      { id: 'vip_cafe', wallColor: '#3b261b', floorColor: '#45352b', deskColor: '#6d4c41', accent: '#f59e0b' },
      { id: 'museum', wallColor: '#111827', floorColor: '#1f2937', deskColor: '#d8ad4c', accent: '#eab308' },
      { id: 'agency_hq', wallColor: '#134e4a', floorColor: '#1f2937', deskColor: '#0f172a', accent: '#14b8a6' },
    ];
    for (const c of configs) {
      const grp = new THREE.Group();
      grp.position.set(1800, 0, 0);
      grp.visible = false;
      const floor = new THREE.Mesh(new THREE.BoxGeometry(16, 0.2, 16), new THREE.MeshStandardMaterial({ color: c.floorColor, roughness: 0.7 }));
      const wallMat = new THREE.MeshStandardMaterial({ color: c.wallColor, roughness: 0.8 });
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(16, 6, 0.4), wallMat);
      backWall.position.set(0, 3, -8);
      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6, 16), wallMat);
      leftWall.position.set(-8, 3, 0);
      const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6, 16), wallMat);
      rightWall.position.set(8, 3, 0);
      const ceilingLight = new THREE.PointLight('#fff4d6', 2.4, 24);
      ceilingLight.position.set(0, 5, 0);
      const desk = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.1, 1.9), new THREE.MeshStandardMaterial({ color: c.deskColor, roughness: 0.4 }));
      desk.position.set(0, 0.65, -2.5);
      const glowPad = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.4, 24), new THREE.MeshBasicMaterial({ color: c.accent, side: THREE.DoubleSide }));
      glowPad.rotation.x = -Math.PI / 2;
      glowPad.position.set(0, 0.14, -1.2);
      const exitMat = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.4), new THREE.MeshBasicMaterial({ color: '#10b981', transparent: true, opacity: 0.65 }));
      exitMat.rotation.x = -Math.PI / 2;
      exitMat.position.set(0, 0.15, 6.4);
      grp.add(floor, backWall, leftWall, rightWall, ceilingLight, desk, glowPad, exitMat);
      this.interiorGroup.add(grp);
      this.interiorRoomMeshes.set(c.id, grp);
    }
  }

  private buildPlayerAndCar(): void {
    this.playerRig = buildHumanMesh(this.state.settings.suitColor || '#1e3a5f');
    this.playerRig.group.position.set(this.state.player.x, 0, this.state.player.z);
    this.scene.add(this.playerRig.group);
    const spec = this.state.vehicles.find((v) => v.id === this.state.player.activeVehicleId) ?? this.state.vehicles[0];
    this.swapPlayerCar(spec);
  }

  private swapPlayerCar(spec: VehicleItem): void {
    if (this.playerCarRig) this.scene.remove(this.playerCarRig.group);
    this.activeCarStyleId = spec.id;
    const paint = this.state.openWorld.carPaintColor || spec.color;
    this.activePaintHex = paint;
    this.playerCarRig = buildCarMesh({ color: paint, style: spec.style });
    this.playerCarRig.group.position.set(this.carWorldX, 0.12 + this.carWorldY, this.carWorldZ);
    this.playerCarRig.group.rotation.y = this.carRotY;
    this.scene.add(this.playerCarRig.group);
  }

  private refreshLabels(): void {
    for (const lm of LANDMARKS) {
      const old = this.labelSprites.get(lm.id);
      if (!old) continue;
      this.scene.remove(old);
      const next = makeLabelSprite(lt(lm.shortLabel, this.currentLang), lm.color);
      next.position.copy(old.position);
      next.scale.copy(old.scale);
      this.scene.add(next);
      this.labelSprites.set(lm.id, next);
    }
  }

  private resolveCollisions(nx: number, nz: number, radius: number, allowSea = false): { x: number; z: number } {
    const maxZ = allowSea ? COAST_Z + 120 : COAST_Z + 24;
    let rx = THREE.MathUtils.clamp(nx, -WORLD_HALF_SIZE + 6, WORLD_EAST_LIMIT - 8);
    let rz = nz;

    if (!allowSea) {
      if (rx > BRIDGE_START_X + 2 && rx < BRIDGE_END_X - 2) {
        // Giant Suspension Bridge deck corridor
        rz = THREE.MathUtils.clamp(rz, -8.8, 8.8);
      } else if (rx >= BRIDGE_END_X - 2) {
        // Ra'anana city landmass
        rz = THREE.MathUtils.clamp(rz, -120, 120);
      } else {
        // Agroise City landmass
        rz = THREE.MathUtils.clamp(rz, -WORLD_HALF_SIZE + 6, maxZ);
        if (rz > COAST_Z + 18 && Math.abs(rx) > 7) rz = COAST_Z + 18;
      }
      // Prevent driving into channel water north/south of bridge opening from Agroise edge
      if (rx > WORLD_HALF_SIZE - 8 && rx <= BRIDGE_START_X + 2 && Math.abs(rz) > 9.4) {
        rx = WORLD_HALF_SIZE - 8;
      }
      // Prevent walking off Ra'anana western shore outside bridge opening
      if (rx >= BRIDGE_END_X - 2 && rx < BRIDGE_END_X + 4 && Math.abs(rz) > 9.4) {
        rx = BRIDGE_END_X + 4;
      }
    } else {
      rz = THREE.MathUtils.clamp(rz, -WORLD_HALF_SIZE + 6, maxZ);
    }

    for (const box of this.colliders) {
      const cx = THREE.MathUtils.clamp(rx, box.minX, box.maxX);
      const cz = THREE.MathUtils.clamp(rz, box.minZ, box.maxZ);
      const dx = rx - cx;
      const dz = rz - cz;
      const dist = Math.hypot(dx, dz);
      if (dist < radius) {
        if (dist > 0.001) {
          rx = cx + (dx / dist) * radius;
          rz = cz + (dz / dist) * radius;
        } else {
          rz = box.maxZ + radius;
        }
      }
    }
    return { x: rx, z: rz };
  }

  /**
   * Solid stunt ramp collision: prevents cars/players from passing through ramp sides or tall back faces,
   * while allowing smooth climbing up the front sloped entrance.
   */
  private resolveRampCollision(
    x: number,
    z: number,
    y: number,
    radius: number
  ): { x: number; z: number; blocked: boolean; deckHeight: number } {
    let rx = x;
    let rz = z;
    let blocked = false;
    let deckHeight = 0;

    for (const r of STUNT_RAMPS) {
      const dx = rx - r.x;
      const dz = rz - r.z;
      const cos = Math.cos(-r.rotY);
      const sin = Math.sin(-r.rotY);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const hw = r.width / 2;
      const hl = r.length / 2;

      if (Math.abs(lx) < hw + radius && Math.abs(lz) < hl + radius) {
        const clampedProgress = THREE.MathUtils.clamp((lz + hl) / r.length, 0, 1);
        const hAtPoint = clampedProgress * r.height;

        // If approaching the tall back wall while too low -> push out back
        if (lz > hl - 0.6 && y < r.height - 0.7) {
          const outLz = hl + radius;
          const wCos = Math.cos(r.rotY);
          const wSin = Math.sin(r.rotY);
          rx = r.x + lx * wCos - outLz * wSin;
          rz = r.z + lx * wSin + outLz * wCos;
          blocked = true;
          continue;
        }

        // If pressing against the solid side walls while below ramp surface -> push outward laterally
        if (Math.abs(lx) > hw - 0.35 && hAtPoint > y + 0.65 && lz > -hl + 1.4) {
          const signX = lx >= 0 ? 1 : -1;
          const outLx = signX * (hw + radius);
          const wCos = Math.cos(r.rotY);
          const wSin = Math.sin(r.rotY);
          rx = r.x + outLx * wCos - lz * wSin;
          rz = r.z + outLx * wSin + lz * wCos;
          blocked = true;
          continue;
        }

        // On top of the ramp slope — smooth ride up
        if (Math.abs(lx) <= hw + 0.2 && Math.abs(lz) <= hl + 0.2) {
          deckHeight = Math.max(deckHeight, hAtPoint);
        }
      }
    }

    return { x: rx, z: rz, blocked, deckHeight };
  }

  /**
   * Solid bounding-circle pushback against traffic cars, police cruisers, parked player car, heli, and jet.
   */
  private resolveDynamicVehicles(
    x: number,
    z: number,
    radius: number,
    ignoreCar: boolean
  ): { x: number; z: number; hitTraffic: boolean; hitPolice: boolean; impactX: number; impactZ: number } {
    let rx = x;
    let rz = z;
    let hitTraffic = false;
    let hitPolice = false;
    let impactX = rx;
    let impactZ = rz;

    const pushCircle = (cx: number, cz: number, minDist: number): boolean => {
      const dx = rx - cx;
      const dz = rz - cz;
      const d = Math.hypot(dx, dz);
      if (d < minDist) {
        if (d > 0.001) {
          rx = cx + (dx / d) * minDist;
          rz = cz + (dz / d) * minDist;
        } else {
          rx = cx + minDist;
        }
        impactX = cx;
        impactZ = cz;
        return true;
      }
      return false;
    };

    for (const tc of this.traffic) {
      if (pushCircle(tc.mesh.position.x, tc.mesh.position.z, radius + 2.15)) hitTraffic = true;
    }
    for (const cop of this.policeUnits) {
      if (!cop.mesh.visible) continue;
      if (pushCircle(cop.x, cop.z, radius + 2.35)) hitPolice = true;
    }
    if (!ignoreCar) {
      pushCircle(this.carWorldX, this.carWorldZ, radius + 1.9);
    }
    if (this.vehicleMode !== 'heli') {
      pushCircle(this.heliX, this.heliZ, radius + 3.2);
      pushCircle(this.raanana.runwayJet.position.x, this.raanana.runwayJet.position.z, radius + 3.8);
    }

    return { x: rx, z: rz, hitTraffic, hitPolice, impactX, impactZ };
  }

  public launchFireworksShow(): void {
    this.gta6Pack.launchFireworks(-30, -32, 4);
    this.gta6Pack.launchFireworks(0, COAST_Z + 18, 4);
    this.cameraShake = 0.5;
    this.callbacks.onFirework();
    this.callbacks.onRewardEvent(
      0,
      1,
      { he: '🎆 מופע זיקוקים מעל האצטדיון והחוף!', en: '🎆 FIREWORKS OVER STADIUM & BEACH!' },
      'checkpoint'
    );
  }

  public fireGoldenCannon(): void {
    if (this.orbitTitleMode || this.state.player.interior !== 'none') return;
    const yaw = this.vehicleMode === 'car' ? this.carRotY : this.vehicleMode === 'heli' ? this.heliRotY : this.vehicleMode === 'boat' ? this.boatRotY : this.state.player.rotationY;
    const origin = new THREE.Vector3(this.state.player.x, Math.max(1.5, this.state.player.y + 1.8), this.state.player.z);
    const dir = new THREE.Vector3(Math.sin(yaw), 0.14, Math.cos(yaw));
    this.gta6Pack.fireCannonBall(origin.addScaledVector(dir, 2.2), dir);
    this.cameraShake = 0.35;
    this.callbacks.onCannon();
  }

  public setAtmospherePreset(preset: 'sunset' | 'noon' | 'night' | 'storm'): void {
    if (preset === 'sunset') {
      this.state.clock.hour = 18;
      this.state.clock.minute = 10;
      this.state.clock.weather = 'sunny';
    } else if (preset === 'noon') {
      this.state.clock.hour = 12;
      this.state.clock.minute = 30;
      this.state.clock.weather = 'sunny';
    } else if (preset === 'night') {
      this.state.clock.hour = 22;
      this.state.clock.minute = 15;
      this.state.clock.weather = 'sunny';
    } else {
      this.state.clock.hour = 20;
      this.state.clock.minute = 30;
      this.state.clock.weather = 'rain';
      this.gta6Pack.triggerLightning();
      this.callbacks.onThunder();
      this.cameraShake = 0.65;
    }
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    this.keys[e.code] = true;
    if (e.code === 'Space') {
      e.preventDefault();
      if (this.vehicleMode === 'foot') this.triggerJump();
    } else if (e.code === 'KeyE') {
      this.triggerInteract();
    } else if (e.code === 'KeyF') {
      if (!this.orbitTitleMode && this.state.player.interior === 'none') this.callbacks.onToggleVehicle();
    } else if (e.code === 'KeyV') {
      if (!this.orbitTitleMode) this.summonCar();
    } else if (e.code === 'KeyH') {
      if (this.vehicleMode === 'car' || this.vehicleMode === 'boat') this.callbacks.onHorn();
    } else if (e.code === 'KeyR') {
      if (!this.orbitTitleMode) this.callbacks.onCycleRadio();
    } else if (e.code === 'KeyT') {
      if (!this.orbitTitleMode && this.state.player.interior === 'none') this.startStreetRace();
    } else if (e.code === 'KeyJ') {
      if (!this.orbitTitleMode && this.state.player.interior === 'none') this.startVipRide();
    } else if (e.code === 'KeyB') {
      if (!this.orbitTitleMode) this.kickStreetBall();
    } else if (e.code === 'KeyG') {
      if (!this.orbitTitleMode) this.launchFireworksShow();
    } else if (e.code === 'KeyL') {
      this.fireGoldenCannon();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (e.target !== this.renderer.domElement) return;
    this.draggingCamera = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.draggingCamera) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.cameraYaw -= dx * 0.0065;
    this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + dy * 0.0045, 0.14, 0.9);
  };

  private onPointerUp = (): void => {
    this.draggingCamera = false;
  };

  private onResize = (): void => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.postFx.resize(w, h);
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  public dispose(): void {
    cancelAnimationFrame(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) this.container.removeChild(this.renderer.domElement);
  }

  private addWantedStar(): void {
    if (this.state.openWorld.wantedStars < 5) {
      this.state.openWorld.wantedStars++;
      this.callbacks.onRewardEvent(
        0,
        0,
        {
          he: `★ רמת חיפוש עלתה ל-${this.state.openWorld.wantedStars}! ברח מהמשטרה או סע למוסך טורבו!`,
          en: `★ WANTED LEVEL ${this.state.openWorld.wantedStars}! Evade cops or hit Turbo Garage!`,
        },
        'wanted'
      );
    }
    this.evadeTimerSec = 14;
  }

  private renderScene(): void {
    if (this.cameraShake > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake;
      this.cameraShake *= 0.88;
    }
    if (this.state.settings.graphics === 'high') {
      this.postFx.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private animate = (now: number): void => {
    this.frameId = requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const nowSec = now * 0.001;

    const timeFloat = this.state.clock.hour + this.state.clock.minute / 60;
    const daylight = Math.max(0, Math.sin(((timeFloat - 6) / 14) * Math.PI));
    const isNight = daylight < 0.22;

    this.updateAtmosphere(dt);
    this.updateWorldProps(dt, now);
    this.extras.particlePool.update(dt);

    const pVec = new THREE.Vector3(this.state.player.x, this.state.player.y, this.state.player.z);
    const packState = this.gta6Pack.update(
      dt,
      nowSec,
      isNight,
      this.state.openWorld.wantedStars,
      pVec,
      (x, y, z, r, g, b, c) => this.extras.particlePool.burst(x, y, z, r, g, b, c)
    );
    if (packState.fireworkExploded) {
      this.callbacks.onFirework();
      this.cameraShake = Math.max(this.cameraShake, 0.25);
    }
    this.skyDome.uniforms.uFlash.value = packState.lightningFlash;
    this.skyDome.uniforms.uTime.value = nowSec;
    this.ocean.uniforms.uTime.value = nowSec;

    if (this.orbitTitleMode) {
      this.titleOrbitAngle += dt * 0.11;
      this.camera.position.set(
        Math.cos(this.titleOrbitAngle) * 148,
        48 + Math.sin(this.titleOrbitAngle * 0.5) * 9,
        Math.sin(this.titleOrbitAngle) * 148 + 46
      );
      this.camera.lookAt(0, 12, 65);
      this.renderScene();
      return;
    }

    if (this.state.player.interior !== 'none') {
      this.updateInterior(dt);
    } else if (this.vehicleMode === 'heli') {
      this.updateHelicopter(dt);
    } else if (this.vehicleMode === 'boat') {
      this.updateBoat(dt);
    } else {
      this.updateExteriorPlayer(dt);
    }

    this.updatePolice(dt);
    this.updateActivities(dt, now);
    this.emitTelemetry(dt);

    this.renderScene();
  };

  private updateAtmosphere(dt: number): void {
    const timeFloat = this.state.clock.hour + this.state.clock.minute / 60;
    const daylight = Math.max(0, Math.sin(((timeFloat - 6) / 14) * Math.PI));
    const isGolden = timeFloat >= 16.0 && timeFloat <= 19.6;
    const isNight = daylight < 0.22;
    const isStorm = this.state.clock.weather === 'rain';

    // GTA 6 Vice City Gradient Sky Dome colors
    const zenithTarget = isNight
      ? new THREE.Color('#040a18')
      : isStorm
        ? new THREE.Color('#1c2738')
        : isGolden
          ? new THREE.Color('#1e3a78')
          : new THREE.Color('#1c64b5');
    const midTarget = isNight
      ? new THREE.Color('#0c1e3a')
      : isStorm
        ? new THREE.Color('#334155')
        : isGolden
          ? new THREE.Color('#d95f86')
          : new THREE.Color('#4aa3e8');
    const horizonTarget = isNight
      ? new THREE.Color('#182a45')
      : isStorm
        ? new THREE.Color('#475569')
        : isGolden
          ? new THREE.Color('#ffaa60')
          : new THREE.Color('#9ad9fa');

    this.skyDome.uniforms.uZenith.value.lerp(zenithTarget, 0.05);
    this.skyDome.uniforms.uMid.value.lerp(midTarget, 0.05);
    this.skyDome.uniforms.uHorizon.value.lerp(horizonTarget, 0.05);
    this.skyDome.uniforms.uNightFactor.value = THREE.MathUtils.lerp(
      this.skyDome.uniforms.uNightFactor.value,
      isNight ? 1.0 : 0.0,
      0.05
    );

    const sunAngle = ((timeFloat - 6) / 12) * Math.PI;
    const sunDir = new THREE.Vector3(Math.cos(sunAngle) * 0.9, Math.max(0.08, Math.sin(sunAngle)), 0.45).normalize();
    this.skyDome.uniforms.uSunDir.value.copy(sunDir);
    this.ocean.uniforms.uSunDir.value.copy(sunDir);
    this.ocean.uniforms.uSkyColor.value.copy(this.skyDome.uniforms.uHorizon.value);
    this.ocean.uniforms.uShallow.value.set(isNight ? '#0a3a52' : '#14b8a6');
    this.ocean.uniforms.uDeep.value.set(isNight ? '#031226' : '#07356e');

    (this.scene.background as THREE.Color).copy(this.skyDome.uniforms.uHorizon.value);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(this.skyDome.uniforms.uHorizon.value);
    const targetDensity =
      this.state.clock.weather === 'fog' ? 0.0072 : isStorm ? 0.0044 : isNight ? 0.0028 : 0.0016;
    fog.density = THREE.MathUtils.lerp(fog.density, targetDensity, 0.05);

    this.sunLight.intensity = isNight ? 0.36 : isGolden ? 1.9 : isStorm ? 0.75 : 2.25;
    this.sunLight.color.set(isGolden ? '#ffb978' : isNight ? '#7aa2f7' : '#fff7e0');
    this.hemiLight.intensity = isNight ? 0.46 : isGolden ? 0.95 : 1.0;
    this.sunLight.position.set(sunDir.x * 160, Math.max(35, sunDir.y * 165), sunDir.z * 160);
    this.postFx.bloomPass.strength = isNight ? 0.56 : isGolden ? 0.42 : 0.24;

    // Storm lightning flashes & rolling thunder!
    if (isStorm && !this.orbitTitleMode && this.state.player.interior === 'none') {
      this.stormLightningCooldown -= dt;
      if (this.stormLightningCooldown <= 0) {
        this.stormLightningCooldown = 6 + Math.random() * 8;
        this.gta6Pack.triggerLightning();
        this.callbacks.onThunder();
        this.cameraShake = 0.45;
      }
    }

    const lampTarget = isNight ? 2.2 : 0.05;
    for (const m of this.streetLampMats) m.emissiveIntensity = lampTarget;
    for (const pl of this.lampLights) pl.intensity = isNight ? 2.2 : 0;
    this.playerCarRig.headlights.emissiveIntensity = isNight ? 2.8 : 0.2;
    if (this.playerCarRig.underglow) {
      this.playerCarRig.underglow.opacity = isNight ? 0.85 : 0.3;
    }

    const secretOpen = isWednesdaySecretWindow(this.state.clock.day, this.state.clock.hour);
    const pMat = this.secretPortalMesh.material as THREE.MeshStandardMaterial;
    pMat.emissiveIntensity = secretOpen ? 2.8 : 0.08;
    pMat.opacity = secretOpen ? 0.92 : 0.18;
    this.secretLight.intensity = secretOpen ? 3.5 : 0;
    if (secretOpen) this.secretPortalMesh.rotation.z += dt * 1.6;

    if (this.rainPoints) {
      this.rainPoints.visible = isStorm && this.state.player.interior === 'none';
      if (this.rainPoints.visible) {
        const pos = this.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          let y = pos.getY(i) - dt * 36;
          if (y < 0) y = 46;
          pos.setY(i, y);
        }
        pos.needsUpdate = true;
        this.rainPoints.position.set(this.state.player.x, 0, this.state.player.z);
      }
    }
  }

  private updateWorldProps(dt: number, now: number): void {
    const t = now * 0.001;
    if (this.radarDish) this.radarDish.rotation.y += dt * 1.4;
    if (this.hqCube) {
      this.hqCube.rotation.y += dt * 0.9;
      this.hqCube.position.y = 32.2 + Math.sin(now * 0.002) * 0.6;
    }

    // Animated blimp circling overhead
    this.extras.blimp.position.x = Math.cos(t * 0.08) * 110;
    this.extras.blimp.position.z = Math.sin(t * 0.08) * 90 - 10;
    this.extras.blimp.position.y = 70 + Math.sin(t * 0.4) * 2.5;
    this.extras.blimp.rotation.y = -t * 0.08;

    // Keep sky dome centered around camera so horizon encloses both cities cleanly
    this.skyDome.mesh.position.x = this.camera.position.x;
    this.skyDome.mesh.position.z = this.camera.position.z;

    const timeFloat = this.state.clock.hour + this.state.clock.minute / 60;
    const isNightNow = Math.max(0, Math.sin(((timeFloat - 6) / 14) * Math.PI)) < 0.22;
    this.raanana.update(dt, t, isNightNow);

    // Legacy water ripple mesh is replaced by GLSL ocean; skip CPU update if hidden
    if (this.extras.waterMesh.visible) {
      const wPos = this.extras.waterGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < wPos.count; i++) {
        const wx = wPos.getX(i);
        const wz = wPos.getZ(i);
        wPos.setY(i, this.extras.waterBaseY[i] + Math.sin(wx * 0.06 + t * 1.9) * 0.42 + Math.cos(wz * 0.08 + t * 1.4) * 0.35);
      }
      wPos.needsUpdate = true;
    }

    // Park fountain droplets
    const fPos = this.extras.fountainDrops.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < fPos.count; i++) {
      let y = fPos.getY(i) + dt * (2.6 + (i % 3));
      if (y > 6.2) y = 1.2;
      fPos.setY(i, y);
    }
    fPos.needsUpdate = true;

    // Blinking rooftop aviation beacons
    const beaconVis = Math.sin(t * 3.5) > 0;
    for (const b of this.extras.blinkBeacons) b.visible = beaconVis;

    // Traffic
    for (const tc of this.traffic) {
      if (tc.axis === 'x') {
        tc.mesh.position.x += tc.dir * tc.speed * dt;
        if (tc.mesh.position.x > 195) tc.mesh.position.x = -195;
        if (tc.mesh.position.x < -195) tc.mesh.position.x = 195;
      } else {
        tc.mesh.position.z += tc.dir * tc.speed * dt;
        if (tc.mesh.position.z > 130) tc.mesh.position.z = -170;
        if (tc.mesh.position.z < -170) tc.mesh.position.z = 130;
      }
    }

    // Pedestrians
    for (const w of this.walkers) {
      w.phase += dt * w.speed;
      const offset = Math.sin(w.phase) * w.range;
      if (w.axis === 'x') w.mesh.position.x = w.originX + offset;
      else w.mesh.position.z = w.originZ + offset;
    }

    // Spin idle heli rotors gently
    if (this.vehicleMode !== 'heli') {
      this.extras.heliRig.mainRotor.rotation.y += dt * 1.4;
    }

    // Waypoint beacon & GPS ribbon
    const wpId = this.state.waypointLandmarkId;
    const lm = wpId ? LANDMARKS.find((l) => l.id === wpId) : null;
    if (this.raceActive) {
      const pt = STREET_RACE_TRACKS[this.raceTrackIdx][this.raceCheckpoint];
      this.drawGPSLine(pt[0], pt[1], '#eab308');
      this.waypointBeacon.visible = false;
    } else if (this.vipActive) {
      const spot = VIP_DROPOFF_SPOTS[this.vipTargetIdx];
      this.drawGPSLine(spot.x, spot.z, '#ec4899');
      this.waypointBeacon.visible = false;
    } else if (lm && !lm.secret && this.state.player.interior === 'none') {
      this.waypointBeacon.visible = true;
      this.waypointBeacon.position.set(lm.x, 0.25, lm.z);
      this.waypointBeacon.rotation.y += dt * 1.2;
      this.drawGPSLine(lm.x, lm.z, '#38bdf8');
    } else {
      this.waypointBeacon.visible = false;
      this.gpsLine.visible = false;
    }
  }

  private drawGPSLine(tx: number, tz: number, colorHex: string): void {
    this.gpsLine.visible = true;
    (this.gpsLine.material as THREE.LineBasicMaterial).color.set(colorHex);
    const attr = this.gpsLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.setXYZ(0, this.state.player.x, Math.max(0.6, this.state.player.y + 0.6), this.state.player.z);
    attr.setXYZ(1, tx, 0.8, tz);
    attr.needsUpdate = true;
  }

  private updateInterior(dt: number): void {
    this.playerRig.group.visible = true;
    this.playerCarRig.group.visible = false;
    const fwdInput = (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) - (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) - this.moveVec.y;
    const rightInput = (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) - (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) + this.moveVec.x;
    const speed = 7.4;
    this.interiorPlayerX = THREE.MathUtils.clamp(this.interiorPlayerX + rightInput * speed * dt, 1793, 1807);
    this.interiorPlayerZ = THREE.MathUtils.clamp(this.interiorPlayerZ - fwdInput * speed * dt, -6.5, 6.8);
    const moving = Math.hypot(fwdInput, rightInput) > 0.12;
    if (moving) {
      this.playerRig.group.rotation.y = Math.atan2(rightInput, -fwdInput);
      this.walkPhase += dt * 10;
      this.callbacks.onFootstep(false);
    }
    this.animateLimbs(moving ? 0.55 : 0);
    this.playerRig.group.position.set(this.interiorPlayerX, 0.1, this.interiorPlayerZ);
    this.camera.position.lerp(new THREE.Vector3(this.interiorPlayerX, 4.4, this.interiorPlayerZ + 7.2), 0.14);
    this.camera.lookAt(this.interiorPlayerX, 1.5, this.interiorPlayerZ - 2.5);
    this.nearInteriorExit = Math.hypot(this.interiorPlayerX - this.interiorExitPos.x, this.interiorPlayerZ - this.interiorExitPos.z) < 2.6;
    this.nearInteriorAction = Math.hypot(this.interiorPlayerX - this.interiorActionPos.x, this.interiorPlayerZ - this.interiorActionPos.z) < 3.4;
    this.callbacks.onInteractPrompt(
      this.nearInteriorExit
        ? this.currentLang === 'he' ? '[E] יציאה לרחוב' : '[E] Exit to Street'
        : this.nearInteriorAction
          ? this.currentLang === 'he' ? '[E] פתיחת עמדת הניהול' : '[E] Open Station'
          : null
    );
    this.callbacks.onEngineUpdate(false, 0);
    this.callbacks.onHeliUpdate(false, 0);
    this.callbacks.onDriftUpdate(false);
    this.callbacks.onNitroUpdate(false);
  }

  private updateHelicopter(dt: number): void {
    this.playerRig.group.visible = false;
    this.playerCarRig.group.visible = true;
    this.callbacks.onEngineUpdate(false, 0);
    this.callbacks.onDriftUpdate(false);
    this.callbacks.onNitroUpdate(false);

    const fwd = (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) - (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) - this.moveVec.y;
    const turn = (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) - (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) + this.moveVec.x;
    const ascend = this.keys['Space'] || this.touchAscend ? 1 : 0;
    const descend = this.keys['ShiftLeft'] || this.keys['KeyC'] || this.touchDrift ? 1 : 0;

    const topSpd = this.inJetMode ? 96 : 46;
    this.heliRotY -= turn * (this.inJetMode ? 1.55 : 1.9) * dt;
    this.heliSpeed = THREE.MathUtils.lerp(this.heliSpeed, fwd * topSpd, dt * (this.inJetMode ? 1.8 : 2.4));
    this.heliY = THREE.MathUtils.clamp(this.heliY + (ascend - descend) * (this.inJetMode ? 24 : 18) * dt, 0.4, this.inJetMode ? 130 : 96);

    this.heliX = THREE.MathUtils.clamp(this.heliX + Math.sin(this.heliRotY) * this.heliSpeed * dt, -WORLD_HALF_SIZE + 10, WORLD_EAST_LIMIT - 12);
    this.heliZ = THREE.MathUtils.clamp(this.heliZ + Math.cos(this.heliRotY) * this.heliSpeed * dt, -WORLD_HALF_SIZE + 10, COAST_Z + 115);

    if (this.inJetMode) {
      this.raanana.runwayJet.position.set(this.heliX, this.heliY, this.heliZ);
      this.raanana.runwayJet.rotation.set(
        THREE.MathUtils.clamp(-this.heliSpeed / 260, -0.18, 0.18),
        this.heliRotY,
        THREE.MathUtils.clamp(-turn * 0.42, -0.45, 0.45)
      );
      this.extras.particlePool.spawn(
        this.heliX - Math.sin(this.heliRotY) * 7,
        this.heliY + 0.6,
        this.heliZ - Math.cos(this.heliRotY) * 7,
        0,
        0,
        0,
        0.95,
        0.6,
        0.2,
        0.4
      );
    } else {
      this.extras.heliRig.group.position.set(this.heliX, this.heliY, this.heliZ);
      this.extras.heliRig.group.rotation.y = this.heliRotY;
      this.extras.heliRig.group.rotation.x = THREE.MathUtils.clamp(this.heliSpeed / 120, -0.22, 0.22);
      this.extras.heliRig.group.rotation.z = THREE.MathUtils.clamp(-turn * 0.22, -0.24, 0.24);
      this.extras.heliRig.mainRotor.rotation.y += dt * (20 + Math.abs(this.heliSpeed) * 0.2);
      this.extras.heliRig.tailRotor.rotation.x += dt * 32;
    }

    this.state.player.x = this.heliX;
    this.state.player.y = this.heliY;
    this.state.player.z = this.heliZ;
    this.state.player.rotationY = this.heliRotY;

    const kmh = Math.round(Math.abs(this.heliSpeed) * (this.inJetMode ? 7.8 : 5.2));
    if (kmh > this.state.openWorld.topSpeedKmh) this.state.openWorld.topSpeedKmh = kmh;
    this.callbacks.onHeliUpdate(!this.inJetMode, Math.min(1, (this.heliY / 80) * 0.5 + Math.abs(this.heliSpeed) / topSpd * 0.5));

    const camBack = this.inJetMode ? 28 : 20;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.inJetMode ? 72 : 64, 0.08);
    this.camera.updateProjectionMatrix();
    this.camera.position.lerp(
      new THREE.Vector3(this.heliX - Math.sin(this.heliRotY) * camBack, this.heliY + (this.inJetMode ? 10 : 8.5), this.heliZ - Math.cos(this.heliRotY) * camBack),
      0.1
    );
    this.camera.lookAt(this.heliX, this.heliY + 1.5, this.heliZ);
    this.callbacks.onInteractPrompt(
      this.inJetMode
        ? (this.currentLang === 'he' ? '[F] נחיתה ויציאה מהמטוס' : '[F] Land & Exit Jet')
        : (this.currentLang === 'he' ? '[F] נחיתה ויציאה מהמסוק' : '[F] Land & Exit Helicopter'),
      this.currentLang === 'he' ? 'Space המראה · C/Shift ירידה · מזרחה = רעננה!' : 'Space Rise · C/Shift Descend · East = Ra’anana!'
    );
  }

  private updateBoat(dt: number): void {
    this.playerRig.group.visible = false;
    this.callbacks.onHeliUpdate(false, 0);
    this.callbacks.onDriftUpdate(false);

    const fwd = (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) - (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) - this.moveVec.y;
    const turn = (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) - (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) + this.moveVec.x;
    const turbo = (this.keys['ShiftLeft'] || this.sprinting) && this.nitroPct > 4;

    if (turbo && fwd > 0) this.nitroPct = Math.max(0, this.nitroPct - dt * 24);
    else this.nitroPct = Math.min(100, this.nitroPct + dt * 10);

    const maxSpd = turbo ? 48 : 30;
    this.boatSpeed = THREE.MathUtils.lerp(this.boatSpeed, fwd * maxSpd, dt * 1.8);
    this.boatRotY -= turn * (Math.abs(this.boatSpeed) > 1 ? 1.85 : 0.8) * dt;
    this.boatX = THREE.MathUtils.clamp(this.boatX + Math.sin(this.boatRotY) * this.boatSpeed * dt, -220, 220);
    this.boatZ = THREE.MathUtils.clamp(this.boatZ + Math.cos(this.boatRotY) * this.boatSpeed * dt, COAST_Z + 28, COAST_Z + 185);

    this.extras.boatRig.position.set(this.boatX, -0.05 + Math.sin(performance.now() * 0.004) * 0.2, this.boatZ);
    this.extras.boatRig.rotation.y = this.boatRotY;
    this.extras.boatRig.rotation.x = -Math.min(0.14, Math.abs(this.boatSpeed) * 0.003);

    if (Math.abs(this.boatSpeed) > 6) {
      this.extras.particlePool.spawn(
        this.boatX - Math.sin(this.boatRotY) * 3.8 + (Math.random() - 0.5) * 1.6,
        0.2,
        this.boatZ - Math.cos(this.boatRotY) * 3.8 + (Math.random() - 0.5) * 1.6,
        (Math.random() - 0.5) * 2,
        1.5,
        (Math.random() - 0.5) * 2,
        0.82,
        0.95,
        1,
        0.5
      );
    }

    this.state.player.x = this.boatX;
    this.state.player.y = 0;
    this.state.player.z = this.boatZ;
    this.state.player.rotationY = this.boatRotY;
    this.callbacks.onEngineUpdate(true, Math.min(1, Math.abs(this.boatSpeed) / 48));
    this.callbacks.onNitroUpdate(turbo && fwd > 0);

    const kmh = Math.round(Math.abs(this.boatSpeed) * 4.5);
    if (kmh > this.state.openWorld.topSpeedKmh) this.state.openWorld.topSpeedKmh = kmh;

    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, turbo ? 68 : 60, 0.1);
    this.camera.updateProjectionMatrix();
    this.camera.position.lerp(
      new THREE.Vector3(this.boatX - Math.sin(this.boatRotY) * 17, 7.2, this.boatZ - Math.cos(this.boatRotY) * 17),
      0.1
    );
    this.camera.lookAt(this.boatX, 1.2, this.boatZ);
    this.callbacks.onInteractPrompt(this.currentLang === 'he' ? '[F] חזרה למזח ויציאה מהסירה' : '[F] Return to Pier & Exit Boat');
  }

  private updateExteriorPlayer(dt: number): void {
    const vehicleSpec = this.state.vehicles.find((v) => v.id === this.state.player.activeVehicleId) ?? this.state.vehicles[0];
    const fwdKey = (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) - (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) - this.moveVec.y;
    const rightKey = (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) - (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) + this.moveVec.x;
    const isShift = this.sprinting || this.keys['ShiftLeft'] || this.keys['ShiftRight'];
    const isHandbrake = this.touchDrift || this.keys['KeyC'] || this.keys['Space'];

    this.playerCarRig.group.visible = true;
    this.callbacks.onHeliUpdate(false, 0);

    if (this.vehicleMode === 'car') {
      this.playerRig.group.visible = false;
      const nitroMult = 1 + (this.state.openWorld.nitroLevel - 1) * 0.2;
      const usingNitro = isShift && fwdKey > 0.05 && this.nitroPct > 3;
      if (usingNitro) this.nitroPct = Math.max(0, this.nitroPct - dt * (28 / nitroMult));
      else this.nitroPct = Math.min(100, this.nitroPct + dt * (9 * nitroMult));

      const maxSpd = vehicleSpec.maxSpeed * (usingNitro ? 1.55 * nitroMult : 1.0);
      const accel = fwdKey * vehicleSpec.acceleration * (usingNitro ? 1.75 : 1.0);
      if (Math.abs(fwdKey) > 0.08 && !isHandbrake) this.carSpeed += accel * dt;
      else this.carSpeed *= Math.pow(isHandbrake ? 0.22 : 0.16, dt);
      this.carSpeed = THREE.MathUtils.clamp(this.carSpeed, -14, maxSpd);

      const drifting = isHandbrake && Math.abs(this.carSpeed) > 8 && Math.abs(rightKey) > 0.1;
      if (Math.abs(this.carSpeed) > 0.4) {
        const turnSign = this.carSpeed >= 0 ? 1 : -1;
        this.carRotY -= rightKey * turnSign * (drifting ? 3.2 : 2.35) * dt;
      }
      this.carSlipAngle = THREE.MathUtils.lerp(this.carSlipAngle, drifting ? rightKey * 0.34 : 0, dt * 8);

      const moveHeading = this.carRotY + this.carSlipAngle * 0.5;
      const nx = this.carWorldX + Math.sin(moveHeading) * this.carSpeed * dt;
      const nz = this.carWorldZ + Math.cos(moveHeading) * this.carSpeed * dt;
      const resolvedWall = this.resolveCollisions(nx, nz, 2.2);
      const resolvedRamp = this.resolveRampCollision(resolvedWall.x, resolvedWall.z, this.carWorldY, 1.9);
      const resolvedVeh = this.resolveDynamicVehicles(resolvedRamp.x, resolvedRamp.z, 2.15, true);

      if (Math.hypot(resolvedWall.x - nx, resolvedWall.z - nz) > 0.06 || resolvedRamp.blocked) {
        this.carSpeed *= -0.25;
        this.cameraShake = Math.max(this.cameraShake, 0.25);
      }
      if (resolvedVeh.hitTraffic || resolvedVeh.hitPolice) {
        if (Math.abs(this.carSpeed) > 10) {
          this.extras.particlePool.burst(resolvedVeh.impactX, 1.0, resolvedVeh.impactZ, 1.0, 0.72, 0.2, 12);
          this.cameraShake = Math.max(this.cameraShake, 0.35);
          this.callbacks.onHorn();
          if (resolvedVeh.hitPolice) this.addWantedStar();
        }
        this.carSpeed *= -0.35;
      }

      this.carWorldX = resolvedVeh.x;
      this.carWorldZ = resolvedVeh.z;

      // Knock destructible cones flying on impact!
      for (const cone of this.raanana.cones) {
        if (!cone.active) continue;
        if (Math.hypot(this.carWorldX - cone.x, this.carWorldZ - cone.z) < 2.8) {
          cone.active = false;
          const ang = Math.atan2(cone.x - this.carWorldX, cone.z - this.carWorldZ);
          const power = Math.max(10, Math.abs(this.carSpeed) * 0.85);
          cone.vel.set(Math.sin(ang) * power, 6.5 + Math.random() * 4, Math.cos(ang) * power);
          cone.rotVel = (Math.random() > 0.5 ? 1 : -1) * (8 + Math.random() * 6);
          this.extras.particlePool.burst(cone.x, 0.5, cone.z, 1.0, 0.45, 0.1, 6);
        }
      }

      // First visit to Ra'anana reward!
      if (this.carWorldX > BRIDGE_END_X + 4 && !this.state.openWorld.visitedRaanana) {
        this.state.openWorld.visitedRaanana = true;
        this.callbacks.onRewardEvent(
          15_000,
          4,
          { he: '🏙️ ברוכים הבאים לרעננה! (+€15,000 גילוי עיר חדשה)', en: '🏙️ Welcome to Ra’anana! (+€15,000 Discovery Bonus)' },
          'collect'
        );
      }

      // Solid ramp launch check (climbing slope smoothly from front entrance only)
      const onRampHeight = resolvedRamp.deckHeight;
      for (const r of STUNT_RAMPS) {
        const dx = this.carWorldX - r.x;
        const dz = this.carWorldZ - r.z;
        const cos = Math.cos(-r.rotY);
        const sin = Math.sin(-r.rotY);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) < r.width * 0.5 && Math.abs(lz) < r.length * 0.5) {
          const progress = (lz + r.length / 2) / r.length;
          if (progress > 0.78 && Math.abs(this.carSpeed) > 15 && !this.carAirborne && !resolvedRamp.blocked) {
            this.carAirborne = true;
            this.carVelY = Math.min(18, 9.5 + Math.abs(this.carSpeed) * 0.24);
            this.carAirTimer = 0;
            this.extras.particlePool.burst(this.carWorldX, this.carWorldY + 0.5, this.carWorldZ, 0.95, 0.8, 0.25, 10);
          }
        }
      }

      if (this.carAirborne) {
        this.carAirTimer += dt;
        this.carVelY -= 21 * dt;
        this.carWorldY += this.carVelY * dt;
        if (this.carWorldY <= 0) {
          this.carWorldY = 0;
          this.carVelY = 0;
          this.carAirborne = false;
          if (this.carAirTimer >= 0.65) {
            const bonus = Math.round(5000 + this.carAirTimer * 6000);
            this.state.openWorld.stuntsLanded++;
            this.state.openWorld.maxAirtimeSec = Math.max(this.state.openWorld.maxAirtimeSec, Number(this.carAirTimer.toFixed(1)));
            this.extras.particlePool.burst(this.carWorldX, 1, this.carWorldZ, 0.95, 0.82, 0.3, 18);
            this.callbacks.onRewardEvent(
              bonus,
              2,
              { he: `🚀 פעלול מטורף! ${this.carAirTimer.toFixed(1)}s באוויר (+€${bonus.toLocaleString()})`, en: `🚀 STUNT JUMP! ${this.carAirTimer.toFixed(1)}s AIRTIME (+€${bonus.toLocaleString()})` },
              'stunt'
            );
          }
        }
      } else {
        this.carWorldY = THREE.MathUtils.lerp(this.carWorldY, onRampHeight, dt * 14);
      }

      // Drift smoke & Nitro flames!
      if (drifting) {
        this.extras.particlePool.spawn(
          this.carWorldX + (Math.random() - 0.5) * 1.6,
          0.3,
          this.carWorldZ + (Math.random() - 0.5) * 1.6,
          (Math.random() - 0.5) * 1.5,
          1.2,
          (Math.random() - 0.5) * 1.5,
          0.85,
          0.85,
          0.88,
          0.55
        );
      }
      if (usingNitro) {
        this.extras.particlePool.spawn(
          this.carWorldX - Math.sin(this.carRotY) * 2.5,
          0.55 + this.carWorldY,
          this.carWorldZ - Math.cos(this.carRotY) * 2.5,
          -Math.sin(this.carRotY) * 6,
          0.6,
          -Math.cos(this.carRotY) * 6,
          0.22,
          0.74,
          1.0,
          0.25
        );
      }

      this.state.player.x = this.carWorldX;
      this.state.player.y = this.carWorldY;
      this.state.player.z = this.carWorldZ;
      this.state.player.rotationY = this.carRotY;

      this.playerCarRig.group.position.set(this.carWorldX, 0.14 + this.carWorldY, this.carWorldZ);
      this.playerCarRig.group.rotation.y = this.carRotY + this.carSlipAngle * 0.4;
      this.playerCarRig.group.rotation.x = this.carAirborne ? THREE.MathUtils.clamp(-this.carVelY * 0.028, -0.35, 0.3) : 0;
      for (const w of this.playerCarRig.wheels) w.rotation.x += this.carSpeed * dt * 1.8;

      const kmh = Math.round(Math.abs(this.carSpeed) * 5.6);
      if (kmh > this.state.openWorld.topSpeedKmh) this.state.openWorld.topSpeedKmh = kmh;

      // Speed Camera Trap check!
      this.speedCamCooldown = Math.max(0, this.speedCamCooldown - dt);
      if (this.speedCamCooldown <= 0 && kmh >= 115) {
        for (let i = 0; i < SPEED_CAMERAS.length; i++) {
          const cam = SPEED_CAMERAS[i];
          if (Math.hypot(this.carWorldX - cam.x, this.carWorldZ - cam.z) < 9.5) {
            this.speedCamCooldown = 6;
            this.state.openWorld.speedTrapsTriggered++;
            this.extras.speedCamFlashes[i].color.set('#ffffff');
            setTimeout(() => this.extras.speedCamFlashes[i].color.set('#38bdf8'), 240);
            const bonus = kmh * 60;
            this.callbacks.onRewardEvent(
              bonus,
              1,
              { he: `📸 מצלמת מהירות: ${kmh} km/h! (+€${bonus.toLocaleString()})`, en: `📸 SPEED TRAP: ${kmh} km/h! (+€${bonus.toLocaleString()})` },
              'flash'
            );
            if (kmh >= 130) this.addWantedStar();
            break;
          }
        }
      }

      const targetFov = usingNitro ? 73 : 58 + Math.min(8, kmh / 26);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 0.09);
      this.camera.updateProjectionMatrix();

      const camDist = 14 + Math.abs(this.carSpeed) * 0.14;
      const yaw = this.draggingCamera ? this.cameraYaw : 0;
      const backX = this.carWorldX - Math.sin(this.carRotY + yaw) * camDist;
      const backZ = this.carWorldZ - Math.cos(this.carRotY + yaw) * camDist;
      this.camera.position.lerp(new THREE.Vector3(backX, 7.2 + this.carWorldY * 0.6, backZ), 0.13);
      this.camera.lookAt(this.carWorldX, 1.5 + this.carWorldY * 0.4, this.carWorldZ);

      this.callbacks.onEngineUpdate(true, Math.min(1, Math.abs(this.carSpeed) / Math.max(1, maxSpd)));
      this.callbacks.onDriftUpdate(drifting);
      this.callbacks.onNitroUpdate(usingNitro);
    } else {
      this.playerRig.group.visible = true;
      this.callbacks.onEngineUpdate(false, 0);
      this.callbacks.onDriftUpdate(false);
      this.callbacks.onNitroUpdate(false);
      this.nitroPct = Math.min(100, this.nitroPct + dt * 10);

      const forwardX = -Math.sin(this.cameraYaw);
      const forwardZ = -Math.cos(this.cameraYaw);
      const rightX = Math.cos(this.cameraYaw);
      const rightZ = -Math.sin(this.cameraYaw);

      let mx = forwardX * fwdKey + rightX * rightKey;
      let mz = forwardZ * fwdKey + rightZ * rightKey;
      const mag = Math.hypot(mx, mz);
      if (mag > 1) { mx /= mag; mz /= mag; }

      const moveSpeed = isShift ? 15.2 : 9.2;
      const nx = this.state.player.x + mx * moveSpeed * dt;
      const nz = this.state.player.z + mz * moveSpeed * dt;
      const rWall = this.resolveCollisions(nx, nz, 0.75);
      const rRamp = this.resolveRampCollision(rWall.x, rWall.z, this.state.player.y, 0.68);
      const rVeh = this.resolveDynamicVehicles(rRamp.x, rRamp.z, 0.75, false);
      this.state.player.x = rVeh.x;
      this.state.player.z = rVeh.z;

      if (this.grounded && rRamp.deckHeight > 0.02) {
        this.state.player.y = THREE.MathUtils.lerp(this.state.player.y, rRamp.deckHeight, dt * 16);
      } else if (this.grounded) {
        this.state.player.y = THREE.MathUtils.lerp(this.state.player.y, 0, dt * 14);
      }

      if (this.state.player.x > BRIDGE_END_X + 4 && !this.state.openWorld.visitedRaanana) {
        this.state.openWorld.visitedRaanana = true;
        this.callbacks.onRewardEvent(
          15_000,
          4,
          { he: '🏙️ ברוכים הבאים לרעננה! (+€15,000 גילוי עיר חדשה)', en: '🏙️ Welcome to Ra’anana! (+€15,000 Discovery Bonus)' },
          'collect'
        );
      }

      if (!this.grounded) {
        this.velocityY -= 22 * dt;
        this.state.player.y += this.velocityY * dt;
        if (this.state.player.y <= 0) {
          this.state.player.y = 0;
          this.velocityY = 0;
          this.grounded = true;
        }
      }

      if (mag > 0.12) {
        this.state.player.rotationY = Math.atan2(mx, mz);
        this.walkPhase += dt * (isShift ? 15 : 10);
        if (this.grounded) this.callbacks.onFootstep(isShift);
      } else {
        this.walkPhase = 0;
      }
      this.animateLimbs(mag > 0.12 ? (isShift ? 0.85 : 0.55) : 0);

      this.playerRig.group.position.set(this.state.player.x, this.state.player.y, this.state.player.z);
      this.playerRig.group.rotation.y = this.state.player.rotationY;

      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 58, 0.1);
      this.camera.updateProjectionMatrix();
      const dist = 10.5;
      const camX = this.state.player.x + Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch) * dist;
      const camY = this.state.player.y + 3.2 + Math.sin(this.cameraPitch) * dist;
      const camZ = this.state.player.z + Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch) * dist;
      this.camera.position.lerp(new THREE.Vector3(camX, camY, camZ), 0.16);
      this.camera.lookAt(this.state.player.x, this.state.player.y + 1.8, this.state.player.z);
    }

    // Proximity checks
    const px = this.state.player.x;
    const pz = this.state.player.z;
    this.nearCar = this.vehicleMode === 'foot' && Math.hypot(px - this.carWorldX, pz - this.carWorldZ) < 4.5;
    this.nearHeli = this.vehicleMode === 'foot' && Math.hypot(px - this.heliX, pz - this.heliZ) < 6.8;
    this.nearJet =
      this.vehicleMode === 'foot' &&
      Math.hypot(px - this.raanana.runwayJet.position.x, pz - this.raanana.runwayJet.position.z) < 8.8;
    this.nearBoat = this.vehicleMode === 'foot' && Math.hypot(px - 0, pz - (COAST_Z + 44)) < 12;

    let closest: WorldLandmark | null = null;
    let bestDist = Infinity;
    for (const lm of LANDMARKS) {
      const dist = Math.hypot(px - lm.x, pz - lm.z);
      if (dist <= lm.interactRadius && dist < bestDist) {
        bestDist = dist;
        closest = lm;
      }
    }
    this.nearbyLandmark = closest;

    if (this.nearJet) {
      this.callbacks.onInteractPrompt(this.currentLang === 'he' ? '[E] המראה במטוס הסילון הפרטי (טיסה לרעננה!)' : '[E] Fly Private Jet (Fast Flight to Ra’anana!)');
    } else if (this.nearHeli) {
      this.callbacks.onInteractPrompt(this.currentLang === 'he' ? '[E] טיסה במסוק הפרטי (Agroise Heli)' : '[E] Fly Private Helicopter');
    } else if (this.nearBoat) {
      this.callbacks.onInteractPrompt(this.currentLang === 'he' ? '[E] שיט בסירת המירוץ במרינה' : '[E] Drive Marina Speedboat');
    } else if (this.nearCar && (!closest || bestDist > 6)) {
      this.callbacks.onInteractPrompt(this.currentLang === 'he' ? `[E] נהיגה ב${vehicleSpec.name.he}` : `[E] Drive ${vehicleSpec.name.en}`);
    } else if (closest) {
      if (closest.secret) {
        const open = isWednesdaySecretWindow(this.state.clock.day, this.state.clock.hour);
        this.callbacks.onInteractPrompt(
          open
            ? this.currentLang === 'he' ? '[E] היכנס לאצטדיון הנטוש הסודי!' : '[E] Enter Secret Abandoned Arena!'
            : this.currentLang === 'he' ? 'שער נעול — נפתח רק ביום ד׳ 04:00–05:00' : 'Locked Gate — Opens Wed 04:00–05:00'
        );
      } else if (closest.id === 'gas_station' || closest.id === 'raanana_garage') {
        this.callbacks.onInteractPrompt(this.currentLang === 'he' ? '[E] מוסך טורבו, ניטרו ומחיקת משטרה' : '[E] Turbo Garage & Pay & Spray');
      } else if (closest.id === 'bridge_gate') {
        this.callbacks.onInteractPrompt(this.currentLang === 'he' ? '[E] מעבר מהיר בגשר הענק לרעננה / סע ישר מזרחה' : '[E] Quick Cross Giant Bridge to Ra’anana');
      } else if (closest.id === 'raanana_stadium') {
        this.callbacks.onInteractPrompt(this.currentLang === 'he' ? '[E] אצטדיון לויטה רעננה — שחק 3D FIFA!' : '[E] Levita Ra’anana Stadium — Play 3D FIFA!');
      } else if (closest.id === 'race_hub') {
        this.callbacks.onInteractPrompt(this.currentLang === 'he' ? '[E] הזנק מרוץ רחוב נגד השעון!' : '[E] Start Street Race!');
      } else if (closest.id === 'central_park') {
        this.callbacks.onInteractPrompt(this.currentLang === 'he' ? '[E / B] בעט כדור לשער!' : '[E / B] Shoot Football at Goal!');
      } else {
        this.callbacks.onInteractPrompt(
          `[E] ${lt(closest.name, this.currentLang)}`,
          this.vehicleMode === 'car' ? (this.currentLang === 'he' ? 'F יציאה · Shift ניטרו · C דריפט' : 'F Exit · Shift Nitro · C Drift') : undefined
        );
      }
    } else if (this.vehicleMode === 'car') {
      this.callbacks.onInteractPrompt(
        this.currentLang === 'he' ? 'Shift ניטרו · C דריפט · H צופר · R רדיו · F יציאה' : 'Shift Nitro · C Drift · H Horn · R Radio · F Exit'
      );
    } else {
      this.callbacks.onInteractPrompt(null);
    }
  }

  private updatePolice(dt: number): void {
    const stars = this.state.openWorld.wantedStars;
    this.bustedCooldown = Math.max(0, this.bustedCooldown - dt);
    this.sirenFlashTimer += dt * 10;
    const redOn = Math.sin(this.sirenFlashTimer) > 0;
    this.callbacks.onSirenUpdate(stars > 0 && this.state.player.interior === 'none');

    // Keep 4 cruisers patrolling visibly even at 0 stars; scale up to all 8 cruisers/SWAT vans during chases!
    const activeCount = stars === 0 ? Math.min(4, this.policeUnits.length) : Math.min(this.policeUnits.length, Math.max(3, stars + 3));
    let closestCop = Infinity;

    this.policeUnits.forEach((p, idx) => {
      p.redMat.color.set(stars > 0 && redOn ? '#ff2a2a' : idx < 4 && Math.sin(this.sirenFlashTimer * 0.4 + idx) > 0.7 ? '#b91c1c' : '#450a0a');
      p.blueMat.color.set(stars > 0 && !redOn ? '#38bdf8' : idx < 4 && Math.sin(this.sirenFlashTimer * 0.4 + idx) < -0.7 ? '#0284c7' : '#172554');
      if (idx >= activeCount || this.state.player.interior !== 'none' || (stars > 0 && (this.vehicleMode === 'boat' || this.vehicleMode === 'heli'))) {
        p.mesh.visible = idx < activeCount;
        return;
      }
      p.mesh.visible = true;
      if (stars === 0) {
        // Gentle city patrol loop along roads
        const patrolSpeed = 10.5;
        p.x += Math.sin(p.rotY) * patrolSpeed * dt;
        p.z += Math.cos(p.rotY) * patrolSpeed * dt;
        if (idx % 2 === 0 && (p.x > 180 || p.x < -180)) { p.rotY += Math.PI; p.x = THREE.MathUtils.clamp(p.x, -178, 178); }
        if (idx % 2 === 1 && (p.z > 120 || p.z < -120)) { p.rotY += Math.PI; p.z = THREE.MathUtils.clamp(p.z, -118, 118); }
        if (Math.random() < dt * 0.25) p.rotY += Math.PI / 2;
        p.mesh.position.set(p.x, 0.14, p.z);
        p.mesh.rotation.y = p.rotY;
        return;
      }
      const dx = this.state.player.x - p.x;
      const dz = this.state.player.z - p.z;
      const dist = Math.hypot(dx, dz);
      closestCop = Math.min(closestCop, dist);
      // Patrol gently or converge cleanly toward player (through bridge corridor if crossing cities)
      let targetX = this.state.player.x;
      let targetZ = this.state.player.z;
      if ((p.x < BRIDGE_START_X && targetX > BRIDGE_END_X) || (p.x > BRIDGE_END_X && targetX < BRIDGE_START_X)) {
        targetX = p.x < BRIDGE_START_X ? BRIDGE_START_X + 10 : BRIDGE_END_X - 10;
        targetZ = 0;
      }
      const adx = targetX - p.x;
      const adz = targetZ - p.z;
      p.rotY = Math.atan2(adx, adz);
      const chaseSpeed = 14 + stars * 3.2;
      if (dist > 4.6) {
        p.x = THREE.MathUtils.clamp(p.x + Math.sin(p.rotY) * chaseSpeed * dt, -WORLD_HALF_SIZE + 8, WORLD_EAST_LIMIT - 10);
        const maxCopZ = p.x > BRIDGE_END_X ? 116 : p.x > BRIDGE_START_X ? 8.2 : COAST_Z + 12;
        const minCopZ = p.x > BRIDGE_END_X ? -116 : p.x > BRIDGE_START_X ? -8.2 : -WORLD_HALF_SIZE + 8;
        p.z = THREE.MathUtils.clamp(p.z + Math.cos(p.rotY) * chaseSpeed * dt, minCopZ, maxCopZ);
      }
      p.mesh.position.set(p.x, 0.14, p.z);
      p.mesh.rotation.y = p.rotY;
    });

    if (stars > 0 && this.state.player.interior === 'none') {
      if (closestCop < 6 && Math.abs(this.carSpeed) < 6 && this.vehicleMode !== 'heli' && this.bustedCooldown <= 0) {
        this.bustedCooldown = 4;
        this.clearWanted();
        this.callbacks.onRewardEvent(
          -5000,
          0,
          { he: '🚨 נתפסת על ידי המשטרה! קנס מהירות: -€5,000', en: '🚨 BUSTED! Speeding fine: -€5,000' },
          'busted'
        );
      } else if (closestCop > 52 || this.vehicleMode === 'heli' || this.vehicleMode === 'boat') {
        this.evadeTimerSec -= dt;
        if (this.evadeTimerSec <= 0) {
          this.clearWanted();
          this.callbacks.onRewardEvent(
            3500,
            2,
            { he: '😎 התחמקת מהמשטרה! (+€3,500 בונוס)', en: '😎 EVADED POLICE! (+€3,500 Bonus)' },
            'evade'
          );
        }
      } else {
        this.evadeTimerSec = 14;
      }
    }
  }

  private updateActivities(dt: number, now: number): void {
    const px = this.state.player.x;
    const pz = this.state.player.z;

    // Spinning Collectibles (auto-respawn endlessly once all collected!)
    let activeCount = 0;
    for (const c of this.extras.collectibles) {
      if (!c.active) continue;
      activeCount++;
      c.mesh.rotation.y += dt * 2.1;
      c.mesh.position.y = 1.35 + Math.sin(now * 0.004 + c.id) * 0.28;
      if (Math.hypot(px - c.x, pz - c.z) < 4.5 && this.state.player.y < 6) {
        c.active = false;
        c.mesh.visible = false;
        this.state.openWorld.collectiblesFound++;
        this.extras.particlePool.burst(c.x, 1.5, c.z, 0.95, 0.85, 0.25, 16);
        this.callbacks.onRewardEvent(
          c.valueEur,
          1,
          {
            he: `${c.kind === 'ball' ? '⚽ כדור זהב!' : '💼 מזוודת כסף!'} (+€${c.valueEur.toLocaleString()})`,
            en: `${c.kind === 'ball' ? '⚽ GOLDEN BALL!' : '💼 CASH BRIEFCASE!'} (+€${c.valueEur.toLocaleString()})`,
          },
          'collect'
        );
      }
    }
    if (activeCount === 0) {
      for (const c of this.extras.collectibles) {
        c.active = true;
        c.mesh.visible = true;
      }
    }

    // Street Race Timer & Checkpoints
    if (this.raceActive) {
      this.raceTimerSec -= dt;
      this.extras.raceRing.rotation.y += dt * 2.4;
      const track = STREET_RACE_TRACKS[this.raceTrackIdx];
      const pt = track[this.raceCheckpoint];
      if (Math.hypot(px - pt[0], pz - pt[1]) < 9.5) {
        this.raceCheckpoint++;
        this.extras.particlePool.burst(pt[0], 3, pt[1], 0.98, 0.8, 0.08, 16);
        if (this.raceCheckpoint >= track.length) {
          this.raceActive = false;
          this.extras.raceRing.visible = false;
          this.raceWinStreak++;
          this.state.openWorld.racesWon++;
          const prize = 25_000 + this.raceWinStreak * 8_000;
          this.callbacks.onRewardEvent(
            prize,
            4,
            { he: `🏆 ניצחת במרוץ רחוב! (+€${prize.toLocaleString()})`, en: `🏆 STREET RACE WON! (+€${prize.toLocaleString()})` },
            'stunt'
          );
        } else {
          this.raceTimerSec += 14;
          const nextPt = track[this.raceCheckpoint];
          this.extras.raceRing.position.set(nextPt[0], 0, nextPt[1]);
          this.callbacks.onRewardEvent(
            2500,
            0,
            { he: `✓ צ׳קפוינט ${this.raceCheckpoint}/${track.length}!`, en: `✓ Checkpoint ${this.raceCheckpoint}/${track.length}!` },
            'checkpoint'
          );
        }
      } else if (this.raceTimerSec <= 0) {
        this.raceActive = false;
        this.extras.raceRing.visible = false;
        this.callbacks.onRewardEvent(0, 0, { he: '⏱️ נגמר הזמן במרוץ — נסה שוב!', en: '⏱️ Race Time Up — Try Again!' }, 'busted');
      }
    }

    // VIP Chauffeur Ride
    if (this.vipActive) {
      this.vipTimerSec -= dt;
      this.extras.vipBeacon.rotation.y += dt * 2;
      const spot = VIP_DROPOFF_SPOTS[this.vipTargetIdx];
      if (Math.hypot(px - spot.x, pz - spot.z) < 11) {
        this.vipActive = false;
        this.extras.vipBeacon.visible = false;
        this.state.openWorld.vipRidesCompleted++;
        const payout = 18_000 + Math.round(this.vipTimerSec * 280);
        this.callbacks.onRewardEvent(
          payout,
          3,
          { he: `🚕 VIP הורד בהצלחה ב${spot.name.he}! (+€${payout.toLocaleString()})`, en: `🚕 VIP DROPPED OFF! (+€${payout.toLocaleString()})` },
          'collect'
        );
      } else if (this.vipTimerSec <= 0) {
        this.vipActive = false;
        this.extras.vipBeacon.visible = false;
        this.callbacks.onRewardEvent(0, 0, { he: '⏱️ המשקיע איחר לפגישה — הזמן נגמר.', en: '⏱️ VIP ride expired.' }, 'busted');
      }
    }

    // Street Football Shootout Physics
    const b = this.extras.streetBall;
    if (this.ballVel.lengthSq() > 0.05) {
      b.position.addScaledVector(this.ballVel, dt);
      this.ballVel.y -= 18 * dt;
      b.rotation.x += this.ballVel.z * dt * 0.4;
      if (b.position.y <= 0.45) {
        b.position.y = 0.45;
        this.ballVel.y = -this.ballVel.y * 0.55;
        this.ballVel.x *= 0.85;
        this.ballVel.z *= 0.85;
      }
      // Check Goal!
      if (
        Math.abs(b.position.x - this.extras.streetGoalPos.x) < 3.9 &&
        b.position.z >= this.extras.streetGoalPos.z - 0.6 &&
        b.position.z <= this.extras.streetGoalPos.z + 2.5 &&
        b.position.y < 3.2
      ) {
        this.ballCombo++;
        this.state.openWorld.streetGoalsScored++;
        const reward = 4_000 + this.ballCombo * 1_500;
        this.extras.particlePool.burst(b.position.x, 1.8, b.position.z, 0.06, 0.72, 0.5, 22);
        this.callbacks.onRewardEvent(
          reward,
          1,
          { he: `⚽ גווווול רחוב! קומבו x${this.ballCombo} (+€${reward.toLocaleString()})`, en: `⚽ STREET GOAL! x${this.ballCombo} COMBO (+€${reward.toLocaleString()})` },
          'goal'
        );
        b.position.set(90 + (Math.random() - 0.5) * 6, 0.45, 95);
        this.ballVel.set(0, 0, 0);
      } else if (Math.hypot(b.position.x - 90, b.position.z - 96) > 28) {
        b.position.set(90, 0.45, 96);
        this.ballVel.set(0, 0, 0);
      }
    }
  }

  private emitTelemetry(dt: number): void {
    this.telemetryAcc += dt;
    if (this.telemetryAcc < 0.08) return;
    this.telemetryAcc = 0;

    const rawSpeed =
      this.vehicleMode === 'car'
        ? Math.abs(this.carSpeed) * 5.6
        : this.vehicleMode === 'heli'
          ? Math.abs(this.heliSpeed) * 5.2
          : this.vehicleMode === 'boat'
            ? Math.abs(this.boatSpeed) * 4.5
            : 0;

    let activeTargetPos: WorldTelemetry['activeTargetPos'] = null;
    if (this.raceActive) {
      const pt = STREET_RACE_TRACKS[this.raceTrackIdx][this.raceCheckpoint];
      activeTargetPos = { x: pt[0], z: pt[1], color: '#eab308' };
    } else if (this.vipActive) {
      const spot = VIP_DROPOFF_SPOTS[this.vipTargetIdx];
      activeTargetPos = { x: spot.x, z: spot.z, color: '#ec4899' };
    }

    this.callbacks.onTelemetry({
      mode: this.vehicleMode,
      speedKmh: Math.round(rawSpeed),
      nitroPct: Math.round(this.nitroPct),
      altitudeM: Math.round(this.heliY),
      wantedStars: this.state.openWorld.wantedStars,
      evadeTimerSec: Math.ceil(this.evadeTimerSec),
      raceActive: this.raceActive,
      raceCheckpoint: this.raceCheckpoint + 1,
      raceTotal: STREET_RACE_TRACKS[this.raceTrackIdx].length,
      raceTimerSec: Math.max(0, Math.ceil(this.raceTimerSec)),
      vipActive: this.vipActive,
      vipTargetName: this.vipActive ? VIP_DROPOFF_SPOTS[this.vipTargetIdx].name : null,
      vipTimerSec: Math.max(0, Math.ceil(this.vipTimerSec)),
      activeCollectibles: this.extras.collectibles.filter((c) => c.active).length,
      policePositions: this.policeUnits.filter((p) => p.mesh.visible).map((p) => ({ x: p.x, z: p.z })),
      activeTargetPos,
    });
  }

  private animateLimbs(amp: number): void {
    const s = Math.sin(this.walkPhase) * amp;
    this.playerRig.leftLeg.rotation.x = s;
    this.playerRig.rightLeg.rotation.x = -s;
    this.playerRig.leftArm.rotation.x = -s * 0.8;
    this.playerRig.rightArm.rotation.x = s * 0.8;
  }
}
