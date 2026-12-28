import * as THREE from 'three';
import type { GameState, InteriorId, Language, VehicleItem, WorldLandmark } from '../core/types';
import { LANDMARKS, ROAD_CENTERS, ROAD_WIDTH, WORLD_HALF_SIZE } from '../data/worldData';
import { isWednesdaySecretWindow, lt } from '../core/i18n';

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

interface WalkerNPC {
  mesh: THREE.Group;
  originX: number;
  originZ: number;
  axis: 'x' | 'z';
  range: number;
  phase: number;
  speed: number;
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

  // Subtle horizontal banding
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let r = 0; r < rows; r++) {
    ctx.fillRect(0, (r * 256) / rows, 256, 3);
  }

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
  sprite.scale.set(11, 2.75, 1);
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
  const skinMat = new THREE.MeshStandardMaterial({ color: '#e6be9a', roughness: 0.7 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.85 });
  const torsoMat = new THREE.MeshStandardMaterial({ color: suitColor, roughness: 0.45, metalness: 0.1 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.65 });
  const tieMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.35 });

  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.82, 0.24), pantsMat);
  leftLeg.position.set(-0.15, 0.41, 0);
  leftLeg.castShadow = true;
  group.add(leftLeg);

  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.82, 0.24), pantsMat);
  rightLeg.position.set(0.15, 0.41, 0);
  rightLeg.castShadow = true;
  group.add(rightLeg);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.86, 0.34), torsoMat);
  torso.position.set(0, 1.24, 0);
  torso.castShadow = true;
  group.add(torso);

  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.04), tieMat);
  tie.position.set(0, 1.3, 0.18);
  group.add(tie);

  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.18), torsoMat);
  leftArm.position.set(-0.42, 1.24, 0);
  leftArm.castShadow = true;
  group.add(leftArm);

  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.18), torsoMat);
  rightArm.position.set(0.42, 1.24, 0);
  rightArm.castShadow = true;
  group.add(rightArm);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.42), skinMat);
  head.position.set(0, 1.92, 0);
  head.castShadow = true;
  group.add(head);

  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.45), hairMat);
  hair.position.set(0, 2.13, -0.02);
  group.add(hair);

  return { group, leftLeg, rightLeg, leftArm, rightArm, torsoMat };
}

function buildCarMesh(spec: { color: string; style: 'compact' | 'sedan' | 'sports' | 'suv' }): {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  headlights: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  const bodyColor = spec.color;
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.25, metalness: 0.65 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.1, metalness: 0.9 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.9 });
  const headlights = new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: '#fef08a', emissiveIntensity: 0.2 });
  const taillights = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 0.7 });

  const len = spec.style === 'sports' ? 4.4 : spec.style === 'suv' ? 4.5 : spec.style === 'sedan' ? 4.3 : 3.5;
  const width = spec.style === 'suv' ? 2.15 : spec.style === 'sports' ? 2.05 : 1.88;
  const baseH = spec.style === 'suv' ? 0.92 : spec.style === 'sports' ? 0.56 : 0.72;
  const cabinH = spec.style === 'sports' ? 0.46 : spec.style === 'suv' ? 0.76 : 0.58;

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(width, baseH, len), bodyMat);
  chassis.position.set(0, 0.36 + baseH / 2, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  group.add(chassis);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, cabinH, len * (spec.style === 'suv' ? 0.66 : 0.48)), glassMat);
  cabin.position.set(0, 0.36 + baseH + cabinH / 2 - 0.04, spec.style === 'sports' ? -0.25 : -0.1);
  cabin.castShadow = true;
  group.add(cabin);

  // Lights
  const hlGeo = new THREE.BoxGeometry(0.42, 0.18, 0.08);
  const hlL = new THREE.Mesh(hlGeo, headlights);
  hlL.position.set(-width * 0.32, 0.62, len / 2 + 0.01);
  const hlR = new THREE.Mesh(hlGeo, headlights);
  hlR.position.set(width * 0.32, 0.62, len / 2 + 0.01);
  group.add(hlL, hlR);

  const tlL = new THREE.Mesh(hlGeo, taillights);
  tlL.position.set(-width * 0.32, 0.62, -len / 2 - 0.01);
  const tlR = new THREE.Mesh(hlGeo, taillights);
  tlR.position.set(width * 0.32, 0.62, -len / 2 - 0.01);
  group.add(tlL, tlR);

  const wheels: THREE.Mesh[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const wPositions = [
    [-width / 2, 0.36, len * 0.31],
    [width / 2, 0.36, len * 0.31],
    [-width / 2, 0.36, -len * 0.31],
    [width / 2, 0.36, -len * 0.31],
  ];
  for (const [wx, wy, wz] of wPositions) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, wy, wz);
    group.add(w);
    wheels.push(w);
  }
  return { group, wheels, headlights };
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
  private walkers: WalkerNPC[] = [];
  private playerRig!: ReturnType<typeof buildHumanMesh>;
  private playerCarRig!: ReturnType<typeof buildCarMesh>;
  private carWorldX = 5;
  private carWorldZ = 18;
  private carRotY = 0;
  private carSpeed = 0;
  private activeCarStyleId = '';
  private interiorGroup = new THREE.Group();
  private interiorRoomMeshes: Map<InteriorId, THREE.Group> = new Map();
  private interiorExitPos = new THREE.Vector3(500, 0, 6);
  private interiorActionPos = new THREE.Vector3(500, 0, -2);
  private interiorPlayerX = 500;
  private interiorPlayerZ = 4;

  // Input state
  private keys: Record<string, boolean> = {};
  private moveVec = { x: 0, y: 0 };
  private sprinting = false;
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
  private nearbyLandmark: WorldLandmark | null = null;
  private nearCar = false;
  private nearInteriorExit = false;
  private nearInteriorAction = false;

  constructor(container: HTMLElement, state: GameState, callbacks: WorldCallbacks) {
    this.container = container;
    this.state = state;
    this.callbacks = callbacks;
    this.currentLang = state.settings.language;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#7ec0ee');
    this.scene.fog = new THREE.FogExp2('#8cc8f0', 0.0042);

    this.camera = new THREE.PerspectiveCamera(
      58,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.5,
      500
    );

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    // Lighting
    this.hemiLight = new THREE.HemisphereLight('#c4e1ff', '#2d4a3a', 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff5db', 2.0);
    this.sunLight.position.set(70, 110, 50);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 300;
    const d = 115;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0012;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);

    this.buildCityGroundAndRoads();
    this.buildLandmarks();
    this.buildTreesAndLamps();
    this.buildTraffic();
    this.buildWalkersAndNPCs();
    this.buildRainParticles();
    this.buildWaypointAndGPS();
    this.buildInteriors();
    this.buildPlayerAndCar();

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
    if (this.activeCarStyleId !== state.player.activeVehicleId) {
      this.swapPlayerCar(state.vehicles.find((v) => v.id === state.player.activeVehicleId) ?? state.vehicles[0]);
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

  public triggerJump(): void {
    if (this.state.player.inVehicle) return;
    if (this.grounded) {
      this.velocityY = 8.4;
      this.grounded = false;
      this.callbacks.onJump();
    }
  }

  public triggerInteract(): void {
    if (this.orbitTitleMode) return;

    if (this.state.player.interior !== 'none') {
      if (this.nearInteriorExit) {
        this.exitInterior();
      } else if (this.nearInteriorAction) {
        this.callbacks.onInteriorAction(this.state.player.interior);
      } else {
        this.callbacks.onInteriorAction(this.state.player.interior);
      }
      return;
    }

    if (this.state.player.inVehicle) {
      if (this.nearbyLandmark) {
        this.callbacks.onEnterLandmark(this.nearbyLandmark);
      } else {
        this.callbacks.onToggleVehicle();
      }
      return;
    }

    if (this.nearCar) {
      this.callbacks.onToggleVehicle();
      return;
    }

    if (this.nearbyLandmark) {
      this.callbacks.onEnterLandmark(this.nearbyLandmark);
    }
  }

  public toggleVehicleMount(): boolean {
    if (this.state.player.interior !== 'none') return false;
    if (!this.state.player.inVehicle) {
      // Snap player into car even from nearby or summon car slightly ahead if far
      const dist = Math.hypot(this.state.player.x - this.carWorldX, this.state.player.z - this.carWorldZ);
      if (dist > 14) {
        this.carWorldX = this.state.player.x;
        this.carWorldZ = this.state.player.z;
      }
      this.state.player.inVehicle = true;
      this.carSpeed = 0;
      return true;
    } else {
      this.state.player.inVehicle = false;
      this.state.player.x = this.carWorldX + Math.cos(this.carRotY) * 2.3;
      this.state.player.z = this.carWorldZ - Math.sin(this.carRotY) * 2.3;
      this.carSpeed = 0;
      return false;
    }
  }

  public enterInterior(interior: InteriorId): void {
    if (interior === 'none') return;
    this.state.player.exteriorReturnX = this.state.player.x;
    this.state.player.exteriorReturnZ = this.state.player.z;
    this.state.player.inVehicle = false;
    this.state.player.interior = interior;
    this.interiorPlayerX = 500;
    this.interiorPlayerZ = 4.5;
    for (const [id, grp] of this.interiorRoomMeshes.entries()) {
      grp.visible = id === interior;
    }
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
    this.state.player.inVehicle = false;
    const tx = lm.x + (lm.x > 0 ? -lm.width / 2 - 4 : lm.width / 2 + 4);
    const tz = lm.z + lm.depth / 2 + 4;
    this.state.player.x = THREE.MathUtils.clamp(tx, -WORLD_HALF_SIZE + 8, WORLD_HALF_SIZE - 8);
    this.state.player.z = THREE.MathUtils.clamp(tz, -WORLD_HALF_SIZE + 8, WORLD_HALF_SIZE - 8);
    this.carWorldX = this.state.player.x + 3.5;
    this.carWorldZ = this.state.player.z;
  }

  private buildCityGroundAndRoads(): void {
    // Ground grass base
    const groundMat = new THREE.MeshStandardMaterial({ color: '#2b5839', roughness: 0.96 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(340, 340), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Sidewalk concrete city core
    const plazaMat = new THREE.MeshStandardMaterial({ color: '#6b7785', roughness: 0.9 });
    const citySlab = new THREE.Mesh(new THREE.BoxGeometry(248, 0.14, 152), plazaMat);
    citySlab.position.set(0, 0.04, 0);
    citySlab.receiveShadow = true;
    this.scene.add(citySlab);

    // Roads (asphalt + dashed lane lines)
    const asphaltMat = new THREE.MeshStandardMaterial({ color: '#252c35', roughness: 0.85, metalness: 0.08 });
    const lineMat = new THREE.MeshBasicMaterial({ color: '#e5e7eb' });

    for (const rc of ROAD_CENTERS) {
      const roadH = new THREE.Mesh(new THREE.BoxGeometry(265, 0.18, ROAD_WIDTH), asphaltMat);
      roadH.position.set(0, 0.07, rc);
      roadH.receiveShadow = true;
      this.scene.add(roadH);

      const roadV = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH, 0.18, 225), asphaltMat);
      roadV.position.set(rc, 0.07, -10);
      roadV.receiveShadow = true;
      this.scene.add(roadV);

      for (let p = -120; p <= 120; p += 10) {
        if (Math.abs(p) % 60 < 8) continue;
        const dashH = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.25), lineMat);
        dashH.rotation.x = -Math.PI / 2;
        dashH.position.set(p, 0.18, rc);
        this.scene.add(dashH);

        const dashV = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 4.2), lineMat);
        dashV.rotation.x = -Math.PI / 2;
        dashV.position.set(rc, 0.18, p);
        this.scene.add(dashV);
      }
    }

    // Airport runway strip
    const runway = new THREE.Mesh(new THREE.BoxGeometry(20, 0.16, 70), asphaltMat);
    runway.position.set(116, 0.09, -45);
    runway.receiveShadow = true;
    this.scene.add(runway);
  }

  private buildLandmarks(): void {
    const pitchTex = makePitchTexture();
    const goldGlass = makeFacadeTexture('#1a2b3c', '#f6d47d', 10, 5);
    const blueGlass = makeFacadeTexture('#1c334a', '#9ad9ff', 9, 4);
    const warmBrick = makeFacadeTexture('#3d2f28', '#ffdfa0', 5, 4);

    // Stadium placeholder group
    this.stadiumGroup.position.set(-30, 0, -32);
    this.scene.add(this.stadiumGroup);
    this.rebuildStadium(1);

    for (const lm of LANDMARKS) {
      // Skip unmarked secret stadium floating label until discovered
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
        const roof = new THREE.Mesh(
          new THREE.BoxGeometry(3.4, 0.2, 2.2),
          new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.6 })
        );
        roof.position.y = 2.6;
        const back = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, 2.2, 0.14),
          new THREE.MeshStandardMaterial({ color: '#22d3ee', transparent: true, opacity: 0.35 })
        );
        back.position.set(0, 1.3, -0.9);
        const sign = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 2.8, 0.18),
          new THREE.MeshStandardMaterial({ color: '#22d3ee', emissive: '#06b6d4', emissiveIntensity: 0.7 })
        );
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
        const field = new THREE.Mesh(
          new THREE.PlaneGeometry(lm.width - 4, lm.depth - 4),
          new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.9 })
        );
        field.rotation.x = -Math.PI / 2;
        field.position.set(lm.x, 0.18, lm.z);
        this.scene.add(field);
        const pav = new THREE.Mesh(
          new THREE.BoxGeometry(8, 4.8, 5),
          new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5 })
        );
        pav.position.set(lm.x - 10, 2.4, lm.z + 10);
        pav.castShadow = true;
        this.scene.add(pav);
      } else if (lm.id === 'fan_district') {
        // Open lively plaza with scarf stalls & flags
        const stallColors = ['#0284c7', '#10b981', '#d8ad4c', '#ef4444'];
        for (let i = 0; i < 4; i++) {
          const sx = lm.x - 7.5 + i * 5;
          const base = new THREE.Mesh(
            new THREE.BoxGeometry(3.2, 1.8, 2.6),
            new THREE.MeshStandardMaterial({ color: '#1f2937' })
          );
          base.position.set(sx, 0.9, lm.z - 2);
          base.castShadow = true;
          const canopy = new THREE.Mesh(
            new THREE.ConeGeometry(2.5, 1.4, 4),
            new THREE.MeshStandardMaterial({ color: stallColors[i], roughness: 0.7 })
          );
          canopy.position.set(sx, 2.8, lm.z - 2);
          canopy.rotation.y = Math.PI / 4;
          this.scene.add(base, canopy);
        }
      } else {
        const mat =
          lm.id === 'club_hq' || lm.id === 'penthouse'
            ? new THREE.MeshStandardMaterial({ map: goldGlass, roughness: 0.28, metalness: 0.45 })
            : lm.id === 'vip_cafe' || lm.id === 'starter_home'
              ? new THREE.MeshStandardMaterial({ map: warmBrick, roughness: 0.65 })
              : lm.id === 'dealership'
                ? new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.25, metalness: 0.6 })
                : new THREE.MeshStandardMaterial({ map: blueGlass, roughness: 0.35, metalness: 0.35 });

        const building = new THREE.Mesh(new THREE.BoxGeometry(lm.width, lm.height, lm.depth), mat);
        building.position.set(lm.x, lm.height / 2, lm.z);
        building.castShadow = true;
        building.receiveShadow = true;
        this.scene.add(building);

        // Accent roof crown
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(lm.width + 0.8, 0.7, lm.depth + 0.8),
          new THREE.MeshStandardMaterial({ color: lm.color, emissive: lm.color, emissiveIntensity: 0.18 })
        );
        cap.position.set(lm.x, lm.height + 0.35, lm.z);
        this.scene.add(cap);

        // Special animated rooftop landmarks
        if (lm.id === 'club_hq') {
          this.hqCube = new THREE.Mesh(
            new THREE.OctahedronGeometry(2.2),
            new THREE.MeshStandardMaterial({ color: '#d8ad4c', metalness: 0.85, roughness: 0.15 })
          );
          this.hqCube.position.set(lm.x, lm.height + 4.2, lm.z);
          this.scene.add(this.hqCube);
        }
        if (lm.id === 'airport') {
          const tower = new THREE.Mesh(
            new THREE.CylinderGeometry(1.4, 2, 18, 8),
            new THREE.MeshStandardMaterial({ color: '#e2e8f0' })
          );
          tower.position.set(lm.x + 12, 9, lm.z - 10);
          this.scene.add(tower);
          this.radarDish = new THREE.Mesh(
            new THREE.BoxGeometry(6, 0.8, 0.8),
            new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.5 })
          );
          this.radarDish.position.set(lm.x + 12, 19, lm.z - 10);
          this.scene.add(this.radarDish);

          // Tiny parked jet
          const jet = new THREE.Mesh(
            new THREE.CylinderGeometry(0.9, 0.9, 10, 10),
            new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.5 })
          );
          jet.rotation.x = Math.PI / 2;
          jet.position.set(lm.x + 20, 2.2, lm.z - 22);
          const wing = new THREE.Mesh(new THREE.BoxGeometry(11, 0.25, 2.4), new THREE.MeshStandardMaterial({ color: '#d8ad4c' }));
          wing.position.set(lm.x + 20, 2.1, lm.z - 22);
          this.scene.add(jet, wing);
        }

        // Collider box (slightly inset so doors stay walkable)
        if (lm.id !== 'locker_room') {
          this.colliders.push({
            minX: lm.x - lm.width / 2,
            maxX: lm.x + lm.width / 2,
            minZ: lm.z - lm.depth / 2,
            maxZ: lm.z + lm.depth / 2,
          });
        }
      }

      // Label sprite floating above building
      const label = makeLabelSprite(lt(lm.shortLabel, this.currentLang), lm.color);
      label.position.set(lm.x, lm.height + 4.8, lm.z);
      this.scene.add(label);
      this.labelSprites.set(lm.id, label);
    }
  }

  private rebuildStadium(level: number): void {
    while (this.stadiumGroup.children.length > 0) {
      this.stadiumGroup.remove(this.stadiumGroup.children[0]);
    }
    const pitchTex = makePitchTexture();
    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 16),
      new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.92 })
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.y = 0.2;
    pitch.receiveShadow = true;
    this.stadiumGroup.add(pitch);

    const standH = 4 + level * 2.1;
    const concreteMat = new THREE.MeshStandardMaterial({ color: level >= 4 ? '#1e293b' : '#475569', roughness: 0.65 });
    const seatColor = level >= 3 ? '#10b981' : '#0284c7';
    const seatMat = new THREE.MeshStandardMaterial({ color: seatColor, roughness: 0.7 });

    // 4 tiered stands around pitch
    const stands = [
      { w: 32, h: standH, d: 4.5, x: 0, z: -11 },
      { w: 32, h: standH, d: 4.5, x: 0, z: 11 },
      { w: 4.5, h: standH, d: 24, x: -16, z: 0 },
      { w: 4.5, h: standH, d: 24, x: 16, z: 0 },
    ];
    for (const s of stands) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, s.d), concreteMat);
      m.position.set(s.x, s.h / 2, s.z);
      m.castShadow = true;
      m.receiveShadow = true;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.96, 0.7, s.d * 0.92), seatMat);
      trim.position.set(s.x, s.h + 0.35, s.z);
      this.stadiumGroup.add(m, trim);
    }

    // Floodlight towers (Lv 2+)
    if (level >= 2) {
      const mastMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.7 });
      const glowMat = new THREE.MeshBasicMaterial({ color: '#fffbeb' });
      const corners = [
        [-17, -12],
        [17, -12],
        [-17, 12],
        [17, 12],
      ];
      for (const [cx, cz] of corners) {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.65, standH + 9, 6), mastMat);
        mast.position.set(cx, (standH + 9) / 2, cz);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.4, 0.9), glowMat);
        lamp.position.set(cx, standH + 9.2, cz);
        lamp.lookAt(0, 0, 0);
        this.stadiumGroup.add(mast, lamp);
      }
    }

    // Sweeping canopy roof ring (Lv 3+)
    if (level >= 3) {
      const roofMat = new THREE.MeshStandardMaterial({
        color: level === 5 ? '#d8ad4c' : '#e2e8f0',
        metalness: 0.5,
        roughness: 0.3,
      });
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

    // Glowing VIP Glass Halo (Lv 4–5)
    if (level >= 4) {
      const haloMat = new THREE.MeshBasicMaterial({ color: level === 5 ? '#fbbf24' : '#34d399' });
      const halo = new THREE.Mesh(new THREE.TorusGeometry(19.5, 0.35, 8, 48), haloMat);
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
      new THREE.MeshStandardMaterial({
        color: '#34d399',
        emissive: '#10b981',
        emissiveIntensity: 0.1,
        transparent: true,
        opacity: 0.25,
      })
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
      [-70, 8, false], [-70, -10, false], [72, 14, false], [72, -12, false],
      [-18, -50, false], [12, -50, false], [48, -50, false], [-48, 52, false],
      [14, 52, false], [50, 50, false],
      // Dense cypress grove hiding the secret abandoned stadium
      [-80, -82, true], [-88, -76, true], [-98, -74, true], [-110, -78, true],
      [-118, -90, true], [-82, -102, true], [-95, -112, true], [-114, -108, true],
    ];
    for (const [tx, tz, tall] of treeSpots) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, tall ? 3.5 : 2.2, 6), trunkMat);
      trunk.position.set(tx, tall ? 1.75 : 1.1, tz);
      const crown = new THREE.Mesh(
        tall ? new THREE.ConeGeometry(2.2, 9, 7) : new THREE.DodecahedronGeometry(2.3),
        tall ? darkLeafMat : leafMat
      );
      crown.position.set(tx, tall ? 6.8 : 3.7, tz);
      crown.castShadow = true;
      this.scene.add(trunk, crown);
    }

    // Streetlamps along main boulevard
    const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7 });
    const bulbMat = new THREE.MeshStandardMaterial({ color: '#fde68a', emissive: '#f59e0b', emissiveIntensity: 0.1 });
    this.streetLampMats.push(bulbMat);
    const lampCoords = [
      [-8, -28], [8, -28], [-8, 28], [8, 28], [-32, 8], [32, 8],
    ];
    for (const [lx, lz] of lampCoords) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 6.2, 6), poleMat);
      pole.position.set(lx, 3.1, lz);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 8), bulbMat);
      bulb.position.set(lx, 6.3, lz);
      this.scene.add(pole, bulb);
      const pl = new THREE.PointLight('#ffd27d', 0, 22);
      pl.position.set(lx, 6.0, lz);
      this.scene.add(pl);
      this.lampLights.push(pl);
    }
  }

  private buildTraffic(): void {
    const colors = ['#cbd5e1', '#1e40af', '#b91c1c', '#0f766e', '#ca8a04', '#475569'];
    const configs: Array<{ axis: 'x' | 'z'; road: number; dir: 1 | -1; speed: number }> = [
      { axis: 'x', road: 0, dir: 1, speed: 12 },
      { axis: 'x', road: 0, dir: -1, speed: 10 },
      { axis: 'x', road: -60, dir: 1, speed: 13 },
      { axis: 'x', road: 60, dir: -1, speed: 11 },
      { axis: 'z', road: 0, dir: 1, speed: 11 },
      { axis: 'z', road: 0, dir: -1, speed: 13 },
      { axis: 'z', road: -60, dir: 1, speed: 10 },
      { axis: 'z', road: 60, dir: -1, speed: 12 },
    ];
    configs.forEach((cfg, idx) => {
      const rig = buildCarMesh({ color: colors[idx % colors.length], style: idx % 3 === 0 ? 'suv' : 'sedan' });
      const offset = cfg.dir === 1 ? 2.8 : -2.8;
      if (cfg.axis === 'x') {
        rig.group.position.set(-90 + idx * 24, 0.14, cfg.road + offset);
        rig.group.rotation.y = cfg.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        rig.group.position.set(cfg.road + offset, 0.14, -70 + idx * 20);
        rig.group.rotation.y = cfg.dir === 1 ? 0 : Math.PI;
      }
      this.scene.add(rig.group);
      this.traffic.push({ mesh: rig.group, axis: cfg.axis, lanePos: cfg.road + offset, dir: cfg.dir, speed: cfg.speed });
    });
  }

  private buildWalkersAndNPCs(): void {
    const suitPalette = ['#0284c7', '#10b981', '#dc2626', '#d97706', '#64748b'];
    const spots: Array<[number, number, 'x' | 'z', number]> = [
      [-26, 15, 'x', 10], [-34, 17, 'x', 8], [-22, 22, 'z', 5],
      [14, 14, 'z', 9], [16, -16, 'x', 8], [-16, -12, 'x', 10],
      [8, 32, 'z', 10], [-8, 34, 'z', 9], [-52, 26, 'z', 8],
    ];
    spots.forEach(([ox, oz, axis, range], i) => {
      const rig = buildHumanMesh(suitPalette[i % suitPalette.length], '#f8fafc');
      rig.group.position.set(ox, 0, oz);
      this.scene.add(rig.group);
      this.walkers.push({ mesh: rig.group, originX: ox, originZ: oz, axis, range, phase: i * 1.1, speed: 0.7 + (i % 3) * 0.25 });
    });

    // Key named NPC Contacts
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
      positions[i * 3] = (Math.random() - 0.5) * 140;
      positions[i * 3 + 1] = Math.random() * 45;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color: '#bae6fd', size: 0.28, transparent: true, opacity: 0.65 });
    this.rainPoints = new THREE.Points(geo, mat);
    this.rainPoints.visible = false;
    this.scene.add(this.rainPoints);
  }

  private buildWaypointAndGPS(): void {
    this.waypointBeacon = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.2, 24),
      new THREE.MeshBasicMaterial({ color: '#d8ad4c', side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    ring.rotation.x = -Math.PI / 2;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 1.6, 34, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: '#10b981', transparent: true, opacity: 0.22, side: THREE.DoubleSide })
    );
    beam.position.y = 17;
    this.waypointBeacon.add(ring, beam);
    this.scene.add(this.waypointBeacon);

    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const lineMat = new THREE.LineBasicMaterial({ color: '#38bdf8', linewidth: 2 });
    this.gpsLine = new THREE.Line(lineGeo, lineMat);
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
      grp.position.set(500, 0, 0);
      grp.visible = false;

      const floor = new THREE.Mesh(
        new THREE.BoxGeometry(16, 0.2, 16),
        new THREE.MeshStandardMaterial({ color: c.floorColor, roughness: 0.7 })
      );
      floor.receiveShadow = true;
      grp.add(floor);

      const wallMat = new THREE.MeshStandardMaterial({ color: c.wallColor, roughness: 0.8 });
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(16, 6, 0.4), wallMat);
      backWall.position.set(0, 3, -8);
      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6, 16), wallMat);
      leftWall.position.set(-8, 3, 0);
      const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6, 16), wallMat);
      rightWall.position.set(8, 3, 0);
      const ceilingLight = new THREE.PointLight('#fff4d6', 2.4, 24);
      ceilingLight.position.set(0, 5, 0);
      grp.add(backWall, leftWall, rightWall, ceilingLight);

      // Centerpiece interactive desk / table / trophy plinth
      const desk = new THREE.Mesh(
        new THREE.BoxGeometry(4.8, 1.1, 1.9),
        new THREE.MeshStandardMaterial({ color: c.deskColor, roughness: 0.4, metalness: 0.2 })
      );
      desk.position.set(0, 0.65, -2.5);
      desk.castShadow = true;
      grp.add(desk);

      const glowPad = new THREE.Mesh(
        new THREE.RingGeometry(1.1, 1.4, 24),
        new THREE.MeshBasicMaterial({ color: c.accent, side: THREE.DoubleSide })
      );
      glowPad.rotation.x = -Math.PI / 2;
      glowPad.position.set(0, 0.14, -1.2);
      grp.add(glowPad);

      // Exit mat
      const exitMat = new THREE.Mesh(
        new THREE.PlaneGeometry(3.2, 1.4),
        new THREE.MeshBasicMaterial({ color: '#10b981', transparent: true, opacity: 0.65 })
      );
      exitMat.rotation.x = -Math.PI / 2;
      exitMat.position.set(0, 0.15, 6.4);
      grp.add(exitMat);

      this.interiorGroup.add(grp);
      this.interiorRoomMeshes.set(c.id, grp);
    }
  }

  private buildPlayerAndCar(): void {
    this.playerRig = buildHumanMesh(this.state.settings.suitColor || '#1e3a5f');
    this.playerRig.group.position.set(this.state.player.x, 0, this.state.player.z);
    this.scene.add(this.playerRig.group);

    const spec =
      this.state.vehicles.find((v) => v.id === this.state.player.activeVehicleId) ?? this.state.vehicles[0];
    this.swapPlayerCar(spec);
  }

  private swapPlayerCar(spec: VehicleItem): void {
    if (this.playerCarRig) {
      this.scene.remove(this.playerCarRig.group);
    }
    this.activeCarStyleId = spec.id;
    this.playerCarRig = buildCarMesh({ color: spec.color, style: spec.style });
    this.playerCarRig.group.position.set(this.carWorldX, 0.12, this.carWorldZ);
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

  private resolveCollisions(nx: number, nz: number, radius: number): { x: number; z: number } {
    let rx = THREE.MathUtils.clamp(nx, -WORLD_HALF_SIZE + 4, WORLD_HALF_SIZE - 4);
    let rz = THREE.MathUtils.clamp(nz, -WORLD_HALF_SIZE + 4, WORLD_HALF_SIZE - 4);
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

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    this.keys[e.code] = true;
    if (e.code === 'Space') {
      e.preventDefault();
      this.triggerJump();
    } else if (e.code === 'KeyE') {
      this.triggerInteract();
    } else if (e.code === 'KeyF') {
      if (!this.orbitTitleMode && this.state.player.interior === 'none') {
        this.callbacks.onToggleVehicle();
      }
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
    this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + dy * 0.0045, 0.14, 0.85);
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
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private animate = (now: number): void => {
    this.frameId = requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.updateAtmosphere(dt);
    this.updateWorldProps(dt, now);

    if (this.orbitTitleMode) {
      this.titleOrbitAngle += dt * 0.14;
      this.camera.position.set(
        Math.cos(this.titleOrbitAngle) * 86,
        36 + Math.sin(this.titleOrbitAngle * 0.5) * 6,
        Math.sin(this.titleOrbitAngle) * 86 - 10
      );
      this.camera.lookAt(-6, 4, -14);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.state.player.interior !== 'none') {
      this.updateInterior(dt);
    } else {
      this.updateExteriorPlayer(dt);
    }

    this.renderer.render(this.scene, this.camera);
  };

  private updateAtmosphere(dt: number): void {
    const timeFloat = this.state.clock.hour + this.state.clock.minute / 60;
    // Day sun curve (6..19 daylight)
    const daylight = Math.max(0, Math.sin(((timeFloat - 6) / 14) * Math.PI));
    const isGolden = timeFloat >= 16.5 && timeFloat <= 19.2;
    const isNight = daylight < 0.18;

    const skyColor = isNight
      ? new THREE.Color('#091322')
      : isGolden
        ? new THREE.Color('#e08d58')
        : this.state.clock.weather === 'rain' || this.state.clock.weather === 'cloudy'
          ? new THREE.Color('#5a6c7d')
          : new THREE.Color('#6db8e8');

    (this.scene.background as THREE.Color).lerp(skyColor, 0.04);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(this.scene.background as THREE.Color);
    const targetDensity =
      this.state.clock.weather === 'fog'
        ? 0.014
        : this.state.clock.weather === 'rain'
          ? 0.008
          : isNight
            ? 0.0062
            : 0.0038;
    fog.density = THREE.MathUtils.lerp(fog.density, targetDensity, 0.05);

    this.sunLight.intensity = isNight ? 0.32 : isGolden ? 1.65 : 2.1;
    this.hemiLight.intensity = isNight ? 0.38 : 0.92;
    const angle = ((timeFloat - 6) / 12) * Math.PI;
    this.sunLight.position.set(Math.cos(angle) * 90, Math.max(25, Math.sin(angle) * 110), 45);

    // Streetlamps & car headlights toggle at night
    const lampTarget = isNight ? 1.8 : 0.05;
    for (const m of this.streetLampMats) m.emissiveIntensity = lampTarget;
    for (const pl of this.lampLights) pl.intensity = isNight ? 1.8 : 0;
    this.playerCarRig.headlights.emissiveIntensity = isNight ? 2.2 : 0.15;

    // Secret Abandoned Stadium window glow (Wednesday 04:00 - 05:00)
    const secretOpen = isWednesdaySecretWindow(this.state.clock.day, this.state.clock.hour);
    const pMat = this.secretPortalMesh.material as THREE.MeshStandardMaterial;
    pMat.emissiveIntensity = secretOpen ? 2.6 : 0.08;
    pMat.opacity = secretOpen ? 0.9 : 0.18;
    this.secretLight.intensity = secretOpen ? 3.5 : 0;
    if (secretOpen) {
      this.secretPortalMesh.rotation.z += dt * 1.6;
    }

    // Rain particle update
    if (this.rainPoints) {
      this.rainPoints.visible = this.state.clock.weather === 'rain' && this.state.player.interior === 'none';
      if (this.rainPoints.visible) {
        const pos = this.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          let y = pos.getY(i) - dt * 36;
          if (y < 0) y = 42;
          pos.setY(i, y);
        }
        pos.needsUpdate = true;
        this.rainPoints.position.set(this.state.player.x, 0, this.state.player.z);
      }
    }
  }

  private updateWorldProps(dt: number, now: number): void {
    if (this.radarDish) this.radarDish.rotation.y += dt * 1.4;
    if (this.hqCube) {
      this.hqCube.rotation.y += dt * 0.9;
      this.hqCube.position.y = 32.2 + Math.sin(now * 0.002) * 0.6;
    }

    // Animate AI traffic cars
    for (const tc of this.traffic) {
      if (tc.axis === 'x') {
        tc.mesh.position.x += tc.dir * tc.speed * dt;
        if (tc.mesh.position.x > 118) tc.mesh.position.x = -118;
        if (tc.mesh.position.x < -118) tc.mesh.position.x = 118;
      } else {
        tc.mesh.position.z += tc.dir * tc.speed * dt;
        if (tc.mesh.position.z > 88) tc.mesh.position.z = -108;
        if (tc.mesh.position.z < -108) tc.mesh.position.z = 88;
      }
    }

    // Animate pedestrians
    for (const w of this.walkers) {
      w.phase += dt * w.speed;
      const offset = Math.sin(w.phase) * w.range;
      if (w.axis === 'x') w.mesh.position.x = w.originX + offset;
      else w.mesh.position.z = w.originZ + offset;
    }

    // Waypoint beacon + Waze-style 3D GPS line
    const wpId = this.state.waypointLandmarkId;
    const lm = wpId ? LANDMARKS.find((l) => l.id === wpId) : null;
    if (lm && !lm.secret && this.state.player.interior === 'none') {
      this.waypointBeacon.visible = true;
      this.waypointBeacon.position.set(lm.x, 0.25, lm.z);
      this.waypointBeacon.rotation.y += dt * 1.2;

      this.gpsLine.visible = true;
      const px = this.state.player.inVehicle ? this.carWorldX : this.state.player.x;
      const pz = this.state.player.inVehicle ? this.carWorldZ : this.state.player.z;
      const posAttr = this.gpsLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      posAttr.setXYZ(0, px, 0.45, pz);
      posAttr.setXYZ(1, lm.x, 0.45, lm.z);
      posAttr.needsUpdate = true;
    } else {
      this.waypointBeacon.visible = false;
      this.gpsLine.visible = false;
    }
  }

  private updateInterior(dt: number): void {
    this.playerRig.group.visible = true;
    this.playerCarRig.group.visible = false;

    const fwdInput = (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) - (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) - this.moveVec.y;
    const rightInput = (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) - (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) + this.moveVec.x;

    const speed = 7.2;
    this.interiorPlayerX = THREE.MathUtils.clamp(this.interiorPlayerX + rightInput * speed * dt, 493, 507);
    this.interiorPlayerZ = THREE.MathUtils.clamp(this.interiorPlayerZ - fwdInput * speed * dt, -6.5, 6.8);

    const moving = Math.hypot(fwdInput, rightInput) > 0.12;
    if (moving) {
      this.playerRig.group.rotation.y = Math.atan2(rightInput, -fwdInput);
      this.walkPhase += dt * 10;
      this.callbacks.onFootstep(false);
    } else {
      this.walkPhase = 0;
    }
    this.animateLimbs(moving ? 0.55 : 0);
    this.playerRig.group.position.set(this.interiorPlayerX, 0.1, this.interiorPlayerZ);

    this.camera.position.lerp(new THREE.Vector3(this.interiorPlayerX, 4.4, this.interiorPlayerZ + 7.2), 0.14);
    this.camera.lookAt(this.interiorPlayerX, 1.5, this.interiorPlayerZ - 2.5);

    this.nearInteriorExit = Math.hypot(this.interiorPlayerX - this.interiorExitPos.x, this.interiorPlayerZ - this.interiorExitPos.z) < 2.6;
    this.nearInteriorAction = Math.hypot(this.interiorPlayerX - this.interiorActionPos.x, this.interiorPlayerZ - this.interiorActionPos.z) < 3.4;

    if (this.nearInteriorExit) {
      this.callbacks.onInteractPrompt(
        this.currentLang === 'he' ? '[E] יציאה לרחוב' : '[E] Exit to Street'
      );
    } else if (this.nearInteriorAction) {
      this.callbacks.onInteractPrompt(
        this.currentLang === 'he' ? '[E] פתיחת עמדת הניהול' : '[E] Open Station'
      );
    } else {
      this.callbacks.onInteractPrompt(null);
    }
    this.callbacks.onEngineUpdate(false, 0);
  }

  private updateExteriorPlayer(dt: number): void {
    const vehicleSpec =
      this.state.vehicles.find((v) => v.id === this.state.player.activeVehicleId) ?? this.state.vehicles[0];

    const fwdKey = (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) - (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) - this.moveVec.y;
    const rightKey = (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) - (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) + this.moveVec.x;
    const isSprinting = this.sprinting || this.keys['ShiftLeft'] || this.keys['ShiftRight'];

    this.playerCarRig.group.visible = true;

    if (this.state.player.inVehicle) {
      this.playerRig.group.visible = false;
      const accel = fwdKey * vehicleSpec.acceleration;
      if (Math.abs(fwdKey) > 0.08) {
        this.carSpeed += accel * dt;
      } else {
        this.carSpeed *= Math.pow(0.08, dt);
      }
      this.carSpeed = THREE.MathUtils.clamp(this.carSpeed, -11, vehicleSpec.maxSpeed);

      if (Math.abs(this.carSpeed) > 0.4) {
        const turnSign = this.carSpeed >= 0 ? 1 : -1;
        this.carRotY -= rightKey * turnSign * 2.25 * dt;
      }

      const nx = this.carWorldX + Math.sin(this.carRotY) * this.carSpeed * dt;
      const nz = this.carWorldZ + Math.cos(this.carRotY) * this.carSpeed * dt;
      const resolved = this.resolveCollisions(nx, nz, 2.2);
      if (Math.hypot(resolved.x - nx, resolved.z - nz) > 0.05) {
        this.carSpeed *= 0.25;
      }
      this.carWorldX = resolved.x;
      this.carWorldZ = resolved.z;

      this.state.player.x = this.carWorldX;
      this.state.player.z = this.carWorldZ;
      this.state.player.rotationY = this.carRotY;

      this.playerCarRig.group.position.set(this.carWorldX, 0.14, this.carWorldZ);
      this.playerCarRig.group.rotation.y = this.carRotY;
      for (const w of this.playerCarRig.wheels) {
        w.rotation.x += this.carSpeed * dt * 1.8;
      }

      const camDist = 14.5 + Math.abs(this.carSpeed) * 0.16;
      const backX = this.carWorldX - Math.sin(this.carRotY + (this.draggingCamera ? this.cameraYaw : 0)) * camDist;
      const backZ = this.carWorldZ - Math.cos(this.carRotY + (this.draggingCamera ? this.cameraYaw : 0)) * camDist;
      this.camera.position.lerp(new THREE.Vector3(backX, 7.6, backZ), 0.11);
      this.camera.lookAt(this.carWorldX, 1.5, this.carWorldZ);
      this.callbacks.onEngineUpdate(true, Math.abs(this.carSpeed) / vehicleSpec.maxSpeed);
    } else {
      this.playerRig.group.visible = true;
      this.callbacks.onEngineUpdate(false, 0);

      // Camera-relative movement direction
      const forwardX = -Math.sin(this.cameraYaw);
      const forwardZ = -Math.cos(this.cameraYaw);
      const rightX = Math.cos(this.cameraYaw);
      const rightZ = -Math.sin(this.cameraYaw);

      let mx = forwardX * fwdKey + rightX * rightKey;
      let mz = forwardZ * fwdKey + rightZ * rightKey;
      const mag = Math.hypot(mx, mz);
      if (mag > 1) {
        mx /= mag;
        mz /= mag;
      }

      const moveSpeed = isSprinting ? 14.2 : 8.8;
      const nx = this.state.player.x + mx * moveSpeed * dt;
      const nz = this.state.player.z + mz * moveSpeed * dt;
      const resolved = this.resolveCollisions(nx, nz, 0.75);
      this.state.player.x = resolved.x;
      this.state.player.z = resolved.z;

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
        const targetYaw = Math.atan2(mx, mz);
        this.state.player.rotationY = targetYaw;
        this.walkPhase += dt * (isSprinting ? 15 : 10);
        if (this.grounded) this.callbacks.onFootstep(isSprinting);
      } else {
        this.walkPhase = 0;
      }
      this.animateLimbs(mag > 0.12 ? (isSprinting ? 0.85 : 0.55) : 0);

      this.playerRig.group.position.set(this.state.player.x, this.state.player.y, this.state.player.z);
      this.playerRig.group.rotation.y = this.state.player.rotationY;

      // Orbit third-person camera
      const dist = 10.5;
      const camX = this.state.player.x + Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch) * dist;
      const camY = this.state.player.y + 3.2 + Math.sin(this.cameraPitch) * dist;
      const camZ = this.state.player.z + Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch) * dist;
      this.camera.position.lerp(new THREE.Vector3(camX, camY, camZ), 0.16);
      this.camera.lookAt(this.state.player.x, this.state.player.y + 1.8, this.state.player.z);
    }

    // Proximity check for landmarks & car
    const px = this.state.player.x;
    const pz = this.state.player.z;
    this.nearCar = !this.state.player.inVehicle && Math.hypot(px - this.carWorldX, pz - this.carWorldZ) < 4.4;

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

    if (this.nearCar && (!closest || bestDist > 6)) {
      this.callbacks.onInteractPrompt(
        this.currentLang === 'he' ? `[E] כניסה ל${vehicleSpec.name.he}` : `[E] Drive ${vehicleSpec.name.en}`
      );
    } else if (closest) {
      if (closest.secret) {
        const open = isWednesdaySecretWindow(this.state.clock.day, this.state.clock.hour);
        this.callbacks.onInteractPrompt(
          open
            ? this.currentLang === 'he'
              ? '[E] היכנס לאצטדיון הנטוש הסודי!'
              : '[E] Enter Secret Abandoned Arena!'
            : this.currentLang === 'he'
              ? 'שער נעול — נפתח רק ביום ד׳ 04:00–05:00'
              : 'Locked Gate — Opens Wed 04:00–05:00'
        );
      } else {
        this.callbacks.onInteractPrompt(
          `[E] ${lt(closest.name, this.currentLang)}`,
          this.state.player.inVehicle
            ? this.currentLang === 'he'
              ? 'F — יציאה מהרכב'
              : 'F — Exit Car'
            : undefined
        );
      }
    } else if (this.state.player.inVehicle) {
      this.callbacks.onInteractPrompt(
        this.currentLang === 'he' ? '[F] יציאה מהרכב' : '[F] Exit Vehicle'
      );
    } else {
      this.callbacks.onInteractPrompt(null);
    }
  }

  private animateLimbs(amp: number): void {
    const s = Math.sin(this.walkPhase) * amp;
    this.playerRig.leftLeg.rotation.x = s;
    this.playerRig.rightLeg.rotation.x = -s;
    this.playerRig.leftArm.rotation.x = -s * 0.8;
    this.playerRig.rightArm.rotation.x = s * 0.8;
  }
}
