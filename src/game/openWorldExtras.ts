import * as THREE from 'three';
import { COAST_Z, SPEED_CAMERAS, STUNT_RAMPS } from '../data/worldData';

export interface ExtraWorldHandles {
  waterMesh: THREE.Mesh;
  waterGeo: THREE.PlaneGeometry;
  waterBaseY: Float32Array;
  blimp: THREE.Group;
  fountainDrops: THREE.Points;
  blinkBeacons: THREE.Mesh[];
  billboardMats: THREE.MeshBasicMaterial[];
  speedCamFlashes: THREE.MeshBasicMaterial[];
  heliRig: {
    group: THREE.Group;
    mainRotor: THREE.Object3D;
    tailRotor: THREE.Object3D;
  };
  boatRig: THREE.Group;
  collectibles: Array<{
    id: number;
    x: number;
    z: number;
    kind: 'cash' | 'ball';
    valueEur: number;
    mesh: THREE.Group;
    active: boolean;
  }>;
  raceRing: THREE.Group;
  vipBeacon: THREE.Group;
  streetBall: THREE.Mesh;
  streetGoalPos: { x: number; z: number };
  nightNeonMats: THREE.MeshStandardMaterial[];
  particlePool: ParticlePool;
}

export class ParticlePool {
  public points: THREE.Points;
  private max = 260;
  private positions: Float32Array;
  private colors: Float32Array;
  private velocities: Float32Array;
  private life: Float32Array;
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    this.positions = new Float32Array(this.max * 3);
    this.colors = new Float32Array(this.max * 3);
    this.velocities = new Float32Array(this.max * 3);
    this.life = new Float32Array(this.max);
    for (let i = 0; i < this.max; i++) this.positions[i * 3 + 1] = -999;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.9,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  public spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    ttl = 0.65
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.positions[i * 3] = x;
    this.positions[i * 3 + 1] = y;
    this.positions[i * 3 + 2] = z;
    this.velocities[i * 3] = vx;
    this.velocities[i * 3 + 1] = vy;
    this.velocities[i * 3 + 2] = vz;
    this.colors[i * 3] = r;
    this.colors[i * 3 + 1] = g;
    this.colors[i * 3 + 2] = b;
    this.life[i] = ttl;
  }

  public burst(x: number, y: number, z: number, r: number, g: number, b: number, count = 16): void {
    for (let k = 0; k < count; k++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 7;
      this.spawn(
        x,
        y,
        z,
        Math.cos(ang) * spd,
        2 + Math.random() * 6,
        Math.sin(ang) * spd,
        r,
        g,
        b,
        0.55 + Math.random() * 0.45
      );
    }
  }

  public update(dt: number): void {
    let dirty = false;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] > 0) {
        this.life[i] -= dt;
        this.positions[i * 3] += this.velocities[i * 3] * dt;
        this.positions[i * 3 + 1] += this.velocities[i * 3 + 1] * dt;
        this.positions[i * 3 + 2] += this.velocities[i * 3 + 2] * dt;
        if (this.life[i] <= 0) {
          this.positions[i * 3 + 1] = -999;
        }
        dirty = true;
      }
    }
    if (dirty) {
      (this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.points.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    }
  }
}

function makeBillboardTexture(title: string, subtitle: string, bg: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 176);
  ctx.fillStyle = accent;
  ctx.font = 'bold 48px Heebo, Outfit, Arial';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 86);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 28px Heebo, Outfit, Arial';
  ctx.fillText(subtitle, 256, 138);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTowerFacade(base: string, win: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 256);
  for (let r = 0; r < 14; r++) {
    for (let c = 0; c < 4; c++) {
      ctx.fillStyle = Math.random() > 0.32 ? win : 'rgba(9,16,24,0.7)';
      ctx.fillRect(c * 32 + 5, r * 18 + 4, 22, 11);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildPalmTree(x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.42, 8.2, 6),
    new THREE.MeshStandardMaterial({ color: '#7c5c3e', roughness: 0.95 })
  );
  trunk.position.y = 4.1;
  trunk.rotation.z = (Math.random() - 0.5) * 0.14;
  trunk.castShadow = true;
  g.add(trunk);

  const leafMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.8 });
  for (let i = 0; i < 6; i++) {
    const frond = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 4.4), leafMat);
    const ang = (i / 6) * Math.PI * 2;
    frond.position.set(Math.sin(ang) * 1.9, 8.2, Math.cos(ang) * 1.9);
    frond.rotation.y = ang;
    frond.rotation.x = 0.42;
    g.add(frond);
  }
  return g;
}

function buildHeliMesh(): ExtraWorldHandles['heliRig'] {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.72, roughness: 0.25 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#d8ad4c', metalness: 0.85, roughness: 0.2 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', metalness: 0.85, roughness: 0.1, transparent: true, opacity: 0.72 });

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.9, 4.8), bodyMat);
  cabin.position.y = 1.65;
  cabin.castShadow = true;
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.15, 1.9), glassMat);
  canopy.position.set(0, 1.85, 2.0);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, 5.2), goldMat);
  tail.position.set(0, 1.9, -4.4);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.8, 1.1), goldMat);
  fin.position.set(0, 2.5, -6.7);

  // Skids
  const skidMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.6 });
  const skidL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 5.4), skidMat);
  skidL.position.set(-1.35, 0.18, 0);
  const skidR = skidL.clone();
  skidR.position.x = 1.35;
  group.add(cabin, canopy, tail, fin, skidL, skidR);

  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 2.95, 0);
  const bladeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.5 });
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.08, 0.42), bladeMat);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 11.4), bladeMat);
  mainRotor.add(b1, b2);
  group.add(mainRotor);

  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.38, 2.5, -6.8);
  const tb = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.0, 0.24), bladeMat);
  tailRotor.add(tb);
  group.add(tailRotor);

  return { group, mainRotor, tailRotor };
}

function buildSpeedboatMesh(): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.35, roughness: 0.25 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: '#06b6d4', metalness: 0.5, roughness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.9, roughness: 0.1 });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 7.2), hullMat);
  hull.position.y = 0.45;
  const bow = new THREE.Mesh(new THREE.ConeGeometry(2.26, 3.2, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(1, 1, 0.36);
  bow.position.set(0, 0.45, 4.9);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.32, 0.35, 7.0), stripeMat);
  stripe.position.y = 0.65;
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.75, 1.4), glassMat);
  windshield.position.set(0, 1.25, 0.9);
  g.add(hull, bow, stripe, windshield);
  return g;
}

export function buildPoliceCruiser(): {
  group: THREE.Group;
  redMat: THREE.MeshBasicMaterial;
  blueMat: THREE.MeshBasicMaterial;
} {
  const group = new THREE.Group();
  const blackMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.25, metalness: 0.6 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.3, metalness: 0.3 });
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.72, 4.4), blackMat);
  chassis.position.y = 0.72;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.58, 2.2), whiteMat);
  cabin.position.set(0, 1.32, -0.1);
  const redMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
  const blueMat = new THREE.MeshBasicMaterial({ color: '#3b82f6' });
  const barR = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.2, 0.38), redMat);
  barR.position.set(-0.4, 1.72, 0);
  const barB = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.2, 0.38), blueMat);
  barB.position.set(0.4, 1.72, 0);
  group.add(chassis, cabin, barR, barB);
  return { group, redMat, blueMat };
}

export function buildOpenWorldExtras(
  scene: THREE.Scene,
  collectibleSpots: Array<[number, number]>,
  addCollider: (minX: number, maxX: number, minZ: number, maxZ: number) => void
): ExtraWorldHandles {
  const particlePool = new ParticlePool(scene);
  const blinkBeacons: THREE.Mesh[] = [];
  const billboardMats: THREE.MeshBasicMaterial[] = [];
  const speedCamFlashes: THREE.MeshBasicMaterial[] = [];
  const nightNeonMats: THREE.MeshStandardMaterial[] = [];

  // 1. Coastal Golden Beach & Animated Mediterranean Sea
  const sand = new THREE.Mesh(
    new THREE.PlaneGeometry(520, 34),
    new THREE.MeshStandardMaterial({ color: '#e2c286', roughness: 0.96 })
  );
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(0, 0.08, COAST_Z + 12);
  sand.receiveShadow = true;
  scene.add(sand);

  const waterGeo = new THREE.PlaneGeometry(560, 180, 36, 16);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#0369a1',
    roughness: 0.18,
    metalness: 0.45,
    transparent: true,
    opacity: 0.92,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(0, -0.35, COAST_Z + 114);
  waterMesh.visible = false;
  scene.add(waterMesh);

  const posAttr = waterGeo.getAttribute('position') as THREE.BufferAttribute;
  const waterBaseY = new Float32Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i++) waterBaseY[i] = posAttr.getY(i);

  // Wooden Marina Pier extending into the sea
  const pierWood = new THREE.Mesh(
    new THREE.BoxGeometry(11, 0.8, 52),
    new THREE.MeshStandardMaterial({ color: '#78502e', roughness: 0.9 })
  );
  pierWood.position.set(0, 0.55, COAST_Z + 28);
  pierWood.receiveShadow = true;
  scene.add(pierWood);

  // Moored Luxury Superyacht beside the pier
  const yacht = new THREE.Group();
  yacht.position.set(22, 0.2, COAST_Z + 46);
  const yHull = new THREE.Mesh(
    new THREE.BoxGeometry(8, 2.8, 26),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.35, roughness: 0.2 })
  );
  const yDeck = new THREE.Mesh(
    new THREE.BoxGeometry(6.2, 2.6, 15),
    new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.7, roughness: 0.15 })
  );
  yDeck.position.set(0, 2.6, -1.5);
  const yTop = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 1.4, 9),
    new THREE.MeshStandardMaterial({ color: '#d8ad4c', metalness: 0.8, roughness: 0.2 })
  );
  yTop.position.set(0, 4.4, -2);
  yacht.add(yHull, yDeck, yTop);
  scene.add(yacht);

  // Palm trees along the beach boardwalk
  for (let px = -180; px <= 180; px += 22) {
    if (Math.abs(px) < 16) continue;
    scene.add(buildPalmTree(px, COAST_Z + 3 + (px % 5)));
  }

  // 2. Procedural Skyline Skyscrapers (fills the massive 5x5 city blocks!)
  const facades = [
    makeTowerFacade('#162433', '#93c5fd'),
    makeTowerFacade('#1d2733', '#fde68a'),
    makeTowerFacade('#172c2a', '#6ee7b7'),
    makeTowerFacade('#232030', '#f9a8d4'),
  ];
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
  const towerSpots: Array<[number, number, number, number, number]> = [
    // East Financial Skyline
    [156, -24, 22, 20, 62], [186, -26, 20, 20, 48], [186, 30, 22, 22, 72],
    [156, 86, 20, 20, 52], [188, 86, 22, 20, 42], [188, -88, 22, 22, 38],
    // North Towers
    [-30, -90, 20, 18, 36], [90, -90, 22, 18, 44], [-156, -28, 22, 22, 40],
    [-156, 30, 24, 20, 48], [-156, 88, 20, 20, 34], [-186, 28, 22, 24, 32],
    // South / Beachfront hotels
    [-152, 118, 22, 14, 28], [156, 118, 22, 14, 34], [-56, 92, 16, 16, 26],
    [56, 90, 16, 16, 32],
    // Outer rings to eliminate empty horizon
    [-188, -92, 24, 24, 30], [92, -152, 24, 22, 50], [28, -152, 22, 22, 42],
    [-32, -152, 24, 22, 38], [156, -152, 26, 24, 56], [-156, -152, 22, 22, 34],
  ];
  towerSpots.forEach(([tx, tz, w, d, h], idx) => {
    const mat = new THREE.MeshStandardMaterial({
      map: facades[idx % facades.length],
      roughness: 0.3,
      metalness: 0.45,
    });
    const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    bldg.position.set(tx, h / 2, tz);
    bldg.castShadow = true;
    bldg.receiveShadow = true;
    scene.add(bldg);
    addCollider(tx - w / 2, tx + w / 2, tz - d / 2, tz + d / 2);

    const ant = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.25, 10, 5),
      new THREE.MeshStandardMaterial({ color: '#94a3b8' })
    );
    ant.position.set(tx, h + 5, tz);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), beaconMat);
    beacon.position.set(tx, h + 10.2, tz);
    scene.add(ant, beacon);
    blinkBeacons.push(beacon);
  });

  // 3. Helipad & Flyable Private Helicopter
  const heliPad = new THREE.Mesh(
    new THREE.CylinderGeometry(8.5, 9.2, 0.3, 24),
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.7 })
  );
  heliPad.position.set(24, 0.22, -88);
  const hRing = new THREE.Mesh(
    new THREE.RingGeometry(6.8, 7.6, 28),
    new THREE.MeshBasicMaterial({ color: '#d8ad4c', side: THREE.DoubleSide })
  );
  hRing.rotation.x = -Math.PI / 2;
  hRing.position.set(24, 0.39, -88);
  scene.add(heliPad, hRing);

  const heliRig = buildHeliMesh();
  heliRig.group.position.set(24, 0.4, -88);
  scene.add(heliRig.group);

  // 4. Drivable Speedboat at Marina Pier
  const boatRig = buildSpeedboatMesh();
  boatRig.position.set(-10, -0.05, COAST_Z + 42);
  scene.add(boatRig);

  // 5. Giant Agroise Manager Blimp circling overhead
  const blimp = new THREE.Group();
  const balloon = new THREE.Mesh(
    new THREE.SphereGeometry(8, 20, 14),
    new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.4, roughness: 0.4 })
  );
  balloon.scale.set(1, 0.65, 2.35);
  const goldBand = new THREE.Mesh(
    new THREE.TorusGeometry(7.2, 0.55, 8, 28),
    new THREE.MeshBasicMaterial({ color: '#d8ad4c' })
  );
  goldBand.rotation.x = Math.PI / 2;
  const gondola = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 1.8, 5.2),
    new THREE.MeshStandardMaterial({ color: '#10b981', emissive: '#059669', emissiveIntensity: 0.45 })
  );
  gondola.position.y = -6.2;
  blimp.add(balloon, goldBand, gondola);
  blimp.position.set(0, 72, 0);
  scene.add(blimp);

  // 6. Neon Digital Billboards
  const bbDefs = [
    { x: -16, z: 62, rotY: 0, t: 'AGROISE FC', s: 'LIVE OPEN WORLD', bg: '#0b1622', ac: '#10b981' },
    { x: 64, z: -48, rotY: -Math.PI / 2, t: 'TURBO GARAGE', s: 'NITRO & PAY SPRAY', bg: '#1e1008', ac: '#f97316' },
    { x: 132, z: 32, rotY: -Math.PI / 2, t: 'SKYLINE VIP', s: 'OWN THE EMPIRE', bg: '#161105', ac: '#d8ad4c' },
    { x: -64, z: 76, rotY: Math.PI / 2, t: 'ECLIPSE LOUNGE', s: 'NIGHTLIFE & DEALS', bg: '#1f0b18', ac: '#ec4899' },
  ];
  for (const bb of bbDefs) {
    const tex = makeBillboardTexture(bb.t, bb.s, bb.bg, bb.ac);
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    billboardMats.push(mat);
    const board = new THREE.Mesh(new THREE.BoxGeometry(16, 6.2, 0.5), mat);
    board.position.set(bb.x, 12.5, bb.z);
    board.rotation.y = bb.rotY;
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.65, 11, 6),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7 })
    );
    pole.position.set(bb.x, 5.5, bb.z);
    scene.add(board, pole);
  }

  // 7. Nightclub Neon Arch & Turbo Garage Canopy Accent
  const clubNeon = new THREE.MeshStandardMaterial({
    color: '#ec4899',
    emissive: '#ec4899',
    emissiveIntensity: 1.6,
  });
  const turboNeon = new THREE.MeshStandardMaterial({
    color: '#f97316',
    emissive: '#f97316',
    emissiveIntensity: 1.4,
  });
  nightNeonMats.push(clubNeon, turboNeon);
  const clubArch = new THREE.Mesh(new THREE.TorusGeometry(6, 0.4, 8, 20, Math.PI), clubNeon);
  clubArch.position.set(-90, 0.4, 79);
  const raceArch = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.45, 8, 24, Math.PI), new THREE.MeshStandardMaterial({ color: '#eab308', emissive: '#eab308', emissiveIntensity: 1.4 }));
  raceArch.position.set(30, 0.2, 90);
  const gasCanopy = new THREE.Mesh(new THREE.BoxGeometry(24, 0.9, 14), turboNeon);
  gasCanopy.position.set(-24, 6.6, 90);
  scene.add(clubArch, raceArch, gasCanopy);

  // 8. 6 Giant 3D Stunt Ramps
  const rampMat = new THREE.MeshStandardMaterial({
    color: '#d8ad4c',
    roughness: 0.35,
    metalness: 0.4,
    emissive: '#92400e',
    emissiveIntensity: 0.25,
  });
  for (const r of STUNT_RAMPS) {
    const wedge = new THREE.Group();
    wedge.position.set(r.x, 0, r.z);
    wedge.rotation.y = r.rotY;
    const slopeLen = Math.hypot(r.length, r.height);
    const angle = Math.atan2(r.height, r.length);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(r.width, 0.45, slopeLen), rampMat);
    deck.position.set(0, r.height / 2, 0);
    deck.rotation.x = -angle;
    deck.castShadow = true;
    deck.receiveShadow = true;
    const lip = new THREE.Mesh(
      new THREE.BoxGeometry(r.width + 0.4, 0.35, 0.6),
      new THREE.MeshBasicMaterial({ color: '#38bdf8' })
    );
    lip.position.set(0, r.height, r.length / 2);
    wedge.add(deck, lip);
    scene.add(wedge);
  }

  // 9. 4 Speed Camera Radar Arches
  for (const cam of SPEED_CAMERAS) {
    const arch = new THREE.Group();
    arch.position.set(cam.x, 0, cam.z);
    arch.rotation.y = cam.rotY;
    const pMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.8 });
    const pL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8, 0.6), pMat);
    pL.position.set(-7.5, 4, 0);
    const pR = pL.clone();
    pR.position.x = 7.5;
    const top = new THREE.Mesh(new THREE.BoxGeometry(16, 0.7, 0.8), pMat);
    top.position.set(0, 8, 0);
    const flashMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    speedCamFlashes.push(flashMat);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 8), flashMat);
    bulb.position.set(0, 7.6, 0.5);
    arch.add(pL, pR, top, bulb);
    scene.add(arch);
  }

  // 10. Central Park Fountain & Street Football Shootout Goal + 3D Ball
  const fountainBase = new THREE.Mesh(
    new THREE.CylinderGeometry(5.5, 6.2, 1.1, 20),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.5 })
  );
  fountainBase.position.set(90, 0.55, 76);
  const fountainPool = new THREE.Mesh(
    new THREE.CylinderGeometry(4.8, 4.8, 0.3, 20),
    new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.1, metalness: 0.5 })
  );
  fountainPool.position.set(90, 1.05, 76);
  scene.add(fountainBase, fountainPool);

  const dropCount = 90;
  const dPos = new Float32Array(dropCount * 3);
  for (let i = 0; i < dropCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 2.8;
    dPos[i * 3] = 90 + Math.cos(a) * r;
    dPos[i * 3 + 1] = 1.2 + Math.random() * 4.5;
    dPos[i * 3 + 2] = 76 + Math.sin(a) * r;
  }
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  const fountainDrops = new THREE.Points(
    dGeo,
    new THREE.PointsMaterial({ color: '#bae6fd', size: 0.38, transparent: true, opacity: 0.8 })
  );
  scene.add(fountainDrops);

  // Street Football Goal & Ball
  const streetGoalPos = { x: 90, z: 106 };
  const goalMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.3 });
  const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 3.2, 6), goalMat);
  postL.position.set(streetGoalPos.x - 4, 1.6, streetGoalPos.z);
  const postR = postL.clone();
  postR.position.x = streetGoalPos.x + 4;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 8.2, 6), goalMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(streetGoalPos.x, 3.2, streetGoalPos.z);
  const net = new THREE.Mesh(
    new THREE.BoxGeometry(8, 3.1, 1.8),
    new THREE.MeshBasicMaterial({ color: '#10b981', transparent: true, opacity: 0.22, wireframe: true })
  );
  net.position.set(streetGoalPos.x, 1.55, streetGoalPos.z + 0.9);
  scene.add(postL, postR, bar, net);

  const streetBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 12, 12),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 })
  );
  streetBall.position.set(90, 0.45, 96);
  streetBall.castShadow = true;
  scene.add(streetBall);

  // 11. Spinning Collectibles (Cash Briefcases & Golden Footballs)
  const collectibles: ExtraWorldHandles['collectibles'] = [];
  collectibleSpots.forEach(([cx, cz], idx) => {
    const kind: 'cash' | 'ball' = idx % 3 === 0 ? 'ball' : 'cash';
    const g = new THREE.Group();
    g.position.set(cx, 1.35, cz);
    if (kind === 'ball') {
      const m = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.75, 1),
        new THREE.MeshStandardMaterial({ color: '#f2cc6c', metalness: 0.85, roughness: 0.15, emissive: '#a16207', emissiveIntensity: 0.5 })
      );
      g.add(m);
    } else {
      const caseM = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 0.9, 0.45),
        new THREE.MeshStandardMaterial({ color: '#10b981', emissive: '#059669', emissiveIntensity: 0.55, metalness: 0.4 })
      );
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.25, 0.15),
        new THREE.MeshStandardMaterial({ color: '#d8ad4c' })
      );
      handle.position.y = 0.55;
      g.add(caseM, handle);
    }
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.25, 16),
      new THREE.MeshBasicMaterial({ color: kind === 'ball' ? '#f2cc6c' : '#34d399', side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = -1.1;
    g.add(halo);
    scene.add(g);
    collectibles.push({
      id: idx,
      x: cx,
      z: cz,
      kind,
      valueEur: kind === 'ball' ? 15_000 : 7_500,
      mesh: g,
      active: true,
    });
  });

  // 12. Street Race Checkpoint Ring & VIP Passenger Beacon
  const raceRing = new THREE.Group();
  const rTorus = new THREE.Mesh(
    new THREE.TorusGeometry(6.2, 0.55, 10, 28),
    new THREE.MeshBasicMaterial({ color: '#eab308' })
  );
  rTorus.position.y = 6.2;
  const rBase = new THREE.Mesh(
    new THREE.RingGeometry(5.2, 6.4, 24),
    new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide })
  );
  rBase.rotation.x = -Math.PI / 2;
  rBase.position.y = 0.35;
  raceRing.add(rTorus, rBase);
  raceRing.visible = false;
  scene.add(raceRing);

  const vipBeacon = new THREE.Group();
  const vBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.6, 26, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: '#ec4899', transparent: true, opacity: 0.35, side: THREE.DoubleSide })
  );
  vBeam.position.y = 13;
  const vRing = new THREE.Mesh(
    new THREE.RingGeometry(2.5, 3.6, 24),
    new THREE.MeshBasicMaterial({ color: '#ec4899', side: THREE.DoubleSide })
  );
  vRing.rotation.x = -Math.PI / 2;
  vRing.position.y = 0.35;
  vipBeacon.add(vBeam, vRing);
  vipBeacon.visible = false;
  scene.add(vipBeacon);

  return {
    waterMesh,
    waterGeo,
    waterBaseY,
    blimp,
    fountainDrops,
    blinkBeacons,
    billboardMats,
    speedCamFlashes,
    heliRig,
    boatRig,
    collectibles,
    raceRing,
    vipBeacon,
    streetBall,
    streetGoalPos,
    nightNeonMats,
    particlePool,
  };
}
