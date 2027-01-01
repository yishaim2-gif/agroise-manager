import * as THREE from 'three';
import { COAST_Z } from '../data/worldData';

export interface TrafficLightCluster {
  redMat: THREE.MeshBasicMaterial;
  yellowMat: THREE.MeshBasicMaterial;
  greenMat: THREE.MeshBasicMaterial;
}

export interface CannonBall {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

export interface FireworksShell {
  mesh: THREE.Mesh;
  velY: number;
  targetY: number;
  color: THREE.Color;
}

export interface GTA6PackHandles {
  ferrisWheel: THREE.Group;
  gondolas: THREE.Object3D[];
  airliner: THREE.Group;
  airlinerStrobe: THREE.MeshBasicMaterial;
  policeChopper: {
    group: THREE.Group;
    mainRotor: THREE.Object3D;
    spotlight: THREE.Mesh;
    targetPos: THREE.Vector3;
    redMat: THREE.MeshBasicMaterial;
    blueMat: THREE.MeshBasicMaterial;
  };
  seagulls: Array<{ group: THREE.Group; leftW: THREE.Mesh; rightW: THREE.Mesh; phase: number; radius: number; height: number }>;
  trafficLights: TrafficLightCluster[];
  stadiumBeams: THREE.Mesh[];
  lightningBolt: THREE.Line;
  hotelNeons: THREE.MeshStandardMaterial[];
  jetSki: THREE.Group;
  cannonBalls: CannonBall[];
  fireworks: FireworksShell[];
  launchFireworks: (x: number, z: number, count?: number) => void;
  fireCannonBall: (origin: THREE.Vector3, dir: THREE.Vector3) => void;
  triggerLightning: () => void;
  update: (
    dt: number,
    nowSec: number,
    isNight: boolean,
    wantedStars: number,
    playerPos: THREE.Vector3,
    burstFn: (x: number, y: number, z: number, r: number, g: number, b: number, count?: number) => void
  ) => { lightningFlash: number; fireworkExploded: boolean };
}

function makeNeonSignTex(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 246, 86);
  ctx.fillStyle = fg;
  ctx.font = 'bold 34px Outfit, Heebo, Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 48);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildGTA6WorldPack(
  scene: THREE.Scene,
  addCollider: (minX: number, maxX: number, minZ: number, maxZ: number) => void
): GTA6PackHandles {
  const hotelNeons: THREE.MeshStandardMaterial[] = [];

  // 1. GIANT COASTAL FERRIS WHEEL ("AGROISE EYE")
  const ferrisGroup = new THREE.Group();
  ferrisGroup.position.set(-46, 0, COAST_Z + 12);

  const legMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.7, roughness: 0.25 });
  const legPositions = [-3.2, 3.2];
  for (const lx of legPositions) {
    const legF = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.75, 24, 6), legMat);
    legF.position.set(lx, 11, 5);
    legF.rotation.x = -0.35;
    const legB = legF.clone();
    legB.position.z = -5;
    legB.rotation.x = 0.35;
    ferrisGroup.add(legF, legB);
  }

  const ferrisWheel = new THREE.Group();
  ferrisWheel.position.set(0, 22, 0);
  const rimNeon = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#06b6d4',
    emissiveIntensity: 1.9,
  });
  const innerNeon = new THREE.MeshStandardMaterial({
    color: '#ec4899',
    emissive: '#ec4899',
    emissiveIntensity: 1.8,
  });
  hotelNeons.push(rimNeon, innerNeon);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(14.5, 0.52, 10, 40), rimNeon);
  const rim2 = new THREE.Mesh(new THREE.TorusGeometry(10.5, 0.35, 8, 32), innerNeon);
  ferrisWheel.add(rim, rim2);

  const gondolas: THREE.Object3D[] = [];
  const gColors = ['#f43f5e', '#f59e0b', '#10b981', '#38bdf8', '#eab308', '#a855f7'];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 29, 5), legMat);
    spoke.rotation.z = a;
    ferrisWheel.add(spoke);

    const pod = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 2.0, 2.0),
      new THREE.MeshStandardMaterial({
        color: gColors[i % gColors.length],
        emissive: gColors[i % gColors.length],
        emissiveIntensity: 0.75,
        metalness: 0.3,
      })
    );
    pod.position.set(Math.cos(a) * 14.5, Math.sin(a) * 14.5, 0);
    ferrisWheel.add(pod);
    gondolas.push(pod);
  }
  ferrisGroup.add(ferrisWheel);
  scene.add(ferrisGroup);

  // 2. OCEAN DRIVE ART DECO NEON HOTEL ROW
  const hotels = [
    { x: -136, h: 24, w: 18, base: '#fce7f3', accent: '#ec4899', sign: 'VICE PALM' },
    { x: -108, h: 30, w: 18, base: '#ccfbf1', accent: '#14b8a6', sign: 'OCEAN CLUB' },
    { x: -64, h: 20, w: 14, base: '#fef3c7', accent: '#f59e0b', sign: 'SUNSET BAY' },
    { x: 44, h: 26, w: 18, base: '#e0f2fe', accent: '#38bdf8', sign: 'NEON ARENA' },
    { x: 74, h: 34, w: 20, base: '#fae8ff', accent: '#d946ef', sign: 'MIAMI GOLD' },
    { x: 108, h: 28, w: 18, base: '#ffedd5', accent: '#f97316', sign: 'SOLAR VIP' },
  ];
  for (const h of hotels) {
    const z = COAST_Z - 14;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(h.w, h.h, 14),
      new THREE.MeshStandardMaterial({ color: h.base, roughness: 0.35, metalness: 0.15 })
    );
    body.position.set(h.x, h.h / 2, z);
    body.castShadow = true;
    body.receiveShadow = true;
    scene.add(body);
    addCollider(h.x - h.w / 2, h.x + h.w / 2, z - 7, z + 7);

    // Art Deco neon roofline trim & curved canopy
    const neonMat = new THREE.MeshStandardMaterial({
      color: h.accent,
      emissive: h.accent,
      emissiveIntensity: 1.85,
    });
    hotelNeons.push(neonMat);
    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(h.w + 0.8, 0.9, 14.8), neonMat);
    roofTrim.position.set(h.x, h.h + 0.45, z);
    const stripeL = new THREE.Mesh(new THREE.BoxGeometry(0.45, h.h, 0.45), neonMat);
    stripeL.position.set(h.x - h.w / 2, h.h / 2, z + 7.1);
    const stripeR = stripeL.clone();
    stripeR.position.x = h.x + h.w / 2;
    const pool = new THREE.Mesh(
      new THREE.BoxGeometry(h.w * 0.65, 0.3, 6.5),
      new THREE.MeshStandardMaterial({ color: '#06b6d4', emissive: '#0891b2', emissiveIntensity: 0.7 })
    );
    pool.position.set(h.x, h.h + 0.95, z);

    const signTex = makeNeonSignTex(h.sign, '#0b1018', h.accent);
    const signMesh = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 3.6, 0.4),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    signMesh.position.set(h.x, 7.2, z + 7.4);
    scene.add(roofTrim, stripeL, stripeR, pool, signMesh);
  }

  // 3. GOLDEN SUSPENSION BRIDGE OVER MARINA BAY
  const bridge = new THREE.Group();
  const cableMat = new THREE.MeshStandardMaterial({ color: '#d8ad4c', metalness: 0.85, roughness: 0.2 });
  const deckMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5 });
  const bDeck = new THREE.Mesh(new THREE.BoxGeometry(128, 1.4, 14), deckMat);
  bDeck.position.set(148, 12, COAST_Z + 38);
  bridge.add(bDeck);
  const railMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 1.5 });
  hotelNeons.push(railMat);
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(128, 0.45, 0.45), railMat);
  r1.position.set(148, 13.1, COAST_Z + 31.2);
  const r2 = r1.clone();
  r2.position.z = COAST_Z + 44.8;
  bridge.add(r1, r2);
  for (const px of [118, 178]) {
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 34, 2.4), cableMat);
    p1.position.set(px, 16, COAST_Z + 31.5);
    const p2 = p1.clone();
    p2.position.z = COAST_Z + 44.5;
    const cross = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.0, 15), cableMat);
    cross.position.set(px, 31, COAST_Z + 38);
    bridge.add(p1, p2, cross);
    for (let k = -24; k <= 24; k += 12) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 21, 5), cableMat);
      c.position.set(px + k * 0.5, 21, COAST_Z + 31.5);
      c.rotation.z = k * 0.032;
      const c2 = c.clone();
      c2.position.z = COAST_Z + 44.5;
      bridge.add(c, c2);
    }
  }
  scene.add(bridge);

  // 4. COMMERCIAL AIRLINER OVERHEAD
  const airliner = new THREE.Group();
  const planeWhite = new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.4, roughness: 0.25 });
  const planeTail = new THREE.MeshStandardMaterial({ color: '#d8ad4c', metalness: 0.7, roughness: 0.25 });
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 22, 12), planeWhite);
  fuselage.rotation.x = Math.PI / 2;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.8, 5, 12), planeWhite);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 13.5;
  const wing = new THREE.Mesh(new THREE.BoxGeometry(28, 0.4, 5.2), planeWhite);
  wing.position.set(0, -0.3, 1);
  const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.2, 4.2), planeTail);
  vFin.position.set(0, 3.0, -9.5);
  const airlinerStrobe = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const stL = new THREE.Mesh(new THREE.SphereGeometry(0.65, 6, 6), new THREE.MeshBasicMaterial({ color: '#ef4444' }));
  stL.position.set(-14, -0.2, 1);
  const stR = new THREE.Mesh(new THREE.SphereGeometry(0.65, 6, 6), new THREE.MeshBasicMaterial({ color: '#10b981' }));
  stR.position.set(14, -0.2, 1);
  const stB = new THREE.Mesh(new THREE.SphereGeometry(0.7, 6, 6), airlinerStrobe);
  stB.position.set(0, 5.6, -10.2);
  airliner.add(fuselage, nose, wing, vFin, stL, stR, stB);
  airliner.position.set(90, 92, -40);
  scene.add(airliner);

  // 5. POLICE PATROL CHOPPER WITH VOLUMETRIC SEARCHLIGHT
  const chopperGrp = new THREE.Group();
  const cBody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.7, 4.8), new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.7 }));
  const cTail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 5), new THREE.MeshStandardMaterial({ color: '#f8fafc' }));
  cTail.position.set(0, 0.3, -4.5);
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 1.35, 0);
  mainRotor.add(new THREE.Mesh(new THREE.BoxGeometry(10, 0.08, 0.35), new THREE.MeshBasicMaterial({ color: '#e2e8f0' })));
  mainRotor.add(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, 10), new THREE.MeshBasicMaterial({ color: '#e2e8f0' })));
  const cRed = new THREE.MeshBasicMaterial({ color: '#ef4444' });
  const cBlue = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
  const bR = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 6), cRed);
  bR.position.set(-1.3, 0.9, 1.5);
  const bB = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 6), cBlue);
  bB.position.set(1.3, 0.9, 1.5);

  const beamGeo = new THREE.ConeGeometry(8.5, 42, 16, 1, true);
  beamGeo.translate(0, -21, 0);
  const spotlight = new THREE.Mesh(
    beamGeo,
    new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.17, side: THREE.DoubleSide, depthWrite: false })
  );
  spotlight.position.set(0, -0.5, 1.5);
  chopperGrp.add(cBody, cTail, mainRotor, bR, bB, spotlight);
  chopperGrp.visible = false;
  scene.add(chopperGrp);

  // 6. COASTAL SEAGULLS FLOCK
  const seagulls: GTA6PackHandles['seagulls'] = [];
  const birdMat = new THREE.MeshBasicMaterial({ color: '#f8fafc', side: THREE.DoubleSide });
  for (let i = 0; i < 12; i++) {
    const g = new THREE.Group();
    const lW = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.45), birdMat);
    lW.position.x = -0.8;
    const rW = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.45), birdMat);
    rW.position.x = 0.8;
    g.add(lW, rW);
    scene.add(g);
    seagulls.push({ group: g, leftW: lW, rightW: rW, phase: i * 0.8, radius: 34 + (i % 5) * 18, height: 18 + (i % 4) * 5 });
  }

  // 7. WORKING TRAFFIC LIGHTS AT CENTRAL INTERSECTIONS
  const trafficLights: TrafficLightCluster[] = [];
  for (const [ix, iz] of [[8, 8], [-52, 8], [68, 8], [8, 68], [8, -52]]) {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 6.2, 6),
      new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.7 })
    );
    pole.position.set(ix, 3.1, iz);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2.1, 0.7), new THREE.MeshStandardMaterial({ color: '#0f172a' }));
    housing.position.set(ix, 6.2, iz);
    const redMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
    const yellowMat = new THREE.MeshBasicMaterial({ color: '#451a03' });
    const greenMat = new THREE.MeshBasicMaterial({ color: '#052e16' });
    const lR = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 6), redMat);
    lR.position.set(ix, 6.85, iz + 0.36);
    const lY = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 6), yellowMat);
    lY.position.set(ix, 6.2, iz + 0.36);
    const lG = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 6), greenMat);
    lG.position.set(ix, 5.55, iz + 0.36);
    scene.add(pole, housing, lR, lY, lG);
    trafficLights.push({ redMat, yellowMat, greenMat });
  }

  // 8. STADIUM VOLUMETRIC SKY SEARCHLIGHTS
  const stadiumBeams: THREE.Mesh[] = [];
  const beamBaseGeo = new THREE.ConeGeometry(7.5, 66, 12, 1, true);
  beamBaseGeo.translate(0, 33, 0);
  const beamColors = ['#10b981', '#d8ad4c', '#38bdf8', '#10b981'];
  [[-46, -42], [-14, -42], [-46, -22], [-14, -22]].forEach(([bx, bz], i) => {
    const bm = new THREE.Mesh(
      beamBaseGeo,
      new THREE.MeshBasicMaterial({ color: beamColors[i], transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })
    );
    bm.position.set(bx, 10, bz);
    bm.visible = false;
    scene.add(bm);
    stadiumBeams.push(bm);
  });

  // 9. ELECTRIC STORM LIGHTNING BOLT
  const boltPts: THREE.Vector3[] = [];
  for (let i = 0; i < 8; i++) boltPts.push(new THREE.Vector3(0, i * 16, 0));
  const lightningBolt = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(boltPts),
    new THREE.LineBasicMaterial({ color: '#e0f2fe', linewidth: 3 })
  );
  lightningBolt.visible = false;
  scene.add(lightningBolt);

  // 10. EXTRA JET SKI AT THE BEACH
  const jetSki = new THREE.Group();
  jetSki.position.set(-22, 0.05, COAST_Z + 28);
  jetSki.add(new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.65, 3.3), new THREE.MeshStandardMaterial({ color: '#f97316', metalness: 0.5, roughness: 0.2 })));
  const jsSeat = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 1.8), new THREE.MeshStandardMaterial({ color: '#0f172a' }));
  jsSeat.position.set(0, 0.55, -0.2);
  jetSki.add(jsSeat);
  scene.add(jetSki);

  const cannonBalls: CannonBall[] = [];
  const fireworks: FireworksShell[] = [];
  let lightningTimer = 0;
  let lightningFlash = 0;

  const launchFireworks = (x: number, z: number, count = 4) => {
    const palette = ['#f2cc6c', '#ec4899', '#38bdf8', '#10b981', '#fb7185', '#a855f7'];
    for (let i = 0; i < count; i++) {
      const col = new THREE.Color(palette[Math.floor(Math.random() * palette.length)]);
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.75, 8, 8), new THREE.MeshBasicMaterial({ color: col }));
      m.position.set(x + (Math.random() - 0.5) * 28, 6, z + (Math.random() - 0.5) * 22);
      scene.add(m);
      fireworks.push({ mesh: m, velY: 34 + Math.random() * 14, targetY: 42 + Math.random() * 26, color: col });
    }
  };

  const fireCannonBall = (origin: THREE.Vector3, dir: THREE.Vector3) => {
    const m = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.65, 1),
      new THREE.MeshStandardMaterial({ color: '#f2cc6c', emissive: '#f59e0b', emissiveIntensity: 2.0, metalness: 0.9 })
    );
    m.position.copy(origin);
    scene.add(m);
    cannonBalls.push({ mesh: m, vel: dir.clone().normalize().multiplyScalar(44).add(new THREE.Vector3(0, 9, 0)), life: 4.5 });
  };

  const triggerLightning = () => {
    const bx = (Math.random() - 0.5) * 260;
    const bz = (Math.random() - 0.5) * 220;
    const attr = lightningBolt.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < 8; i++) {
      attr.setXYZ(i, bx + (Math.random() - 0.5) * 14, i * 18, bz + (Math.random() - 0.5) * 14);
    }
    attr.needsUpdate = true;
    lightningBolt.visible = true;
    lightningTimer = 0.24;
    lightningFlash = 0.95;
  };

  return {
    ferrisWheel,
    gondolas,
    airliner,
    airlinerStrobe,
    policeChopper: { group: chopperGrp, mainRotor, spotlight, targetPos: new THREE.Vector3(), redMat: cRed, blueMat: cBlue },
    seagulls,
    trafficLights,
    stadiumBeams,
    lightningBolt,
    hotelNeons,
    jetSki,
    cannonBalls,
    fireworks,
    launchFireworks,
    fireCannonBall,
    triggerLightning,
    update: (dt, nowSec, isNight, wantedStars, playerPos, burstFn) => {
      // Ferris wheel rotation (gondolas stay upright!)
      ferrisWheel.rotation.z += dt * 0.28;
      for (const pod of gondolas) pod.rotation.z = -ferrisWheel.rotation.z;

      // Art Deco neon intensity surges at sunset/night
      const neonGain = isNight ? 2.4 : 1.05;
      for (const m of hotelNeons) m.emissiveIntensity = neonGain;

      // Commercial Airliner sweeping figure-8 flight path
      const ax = Math.cos(nowSec * 0.14) * 190;
      const az = Math.sin(nowSec * 0.28) * 120 - 30;
      airliner.position.set(ax, 88 + Math.sin(nowSec * 0.4) * 8, az);
      airliner.lookAt(
        Math.cos((nowSec + 0.08) * 0.14) * 190,
        88 + Math.sin((nowSec + 0.08) * 0.4) * 8,
        Math.sin((nowSec + 0.08) * 0.28) * 120 - 30
      );
      airlinerStrobe.color.set(Math.sin(nowSec * 9) > 0 ? '#ffffff' : '#1e293b');

      // Seagulls circling beach
      for (const s of seagulls) {
        s.phase += dt * 0.65;
        s.group.position.set(
          Math.cos(s.phase) * s.radius,
          s.height + Math.sin(s.phase * 2) * 1.4,
          COAST_Z + 22 + Math.sin(s.phase) * 18
        );
        s.group.rotation.y = -s.phase;
        const flap = Math.sin(nowSec * 9 + s.phase) * 0.55;
        s.leftW.rotation.z = flap;
        s.rightW.rotation.z = -flap;
      }

      // Synchronized traffic lights cycle
      const cycle = Math.floor(nowSec) % 9;
      trafficLights.forEach((tl, idx) => {
        const c = (cycle + idx * 2) % 9;
        tl.redMat.color.set(c < 4 ? '#ef4444' : '#450a0a');
        tl.yellowMat.color.set(c === 4 ? '#f59e0b' : '#451a03');
        tl.greenMat.color.set(c > 4 ? '#10b981' : '#052e16');
      });

      // Stadium volumetric beams sway at night
      stadiumBeams.forEach((bm, i) => {
        bm.visible = isNight;
        if (isNight) {
          bm.rotation.z = Math.sin(nowSec * 0.8 + i * 1.4) * 0.42;
          bm.rotation.x = Math.cos(nowSec * 0.6 + i) * 0.3;
        }
      });

      // Police Chopper searchlight swoops in at 2+ Wanted Stars!
      const showChopper = wantedStars >= 2;
      chopperGrp.visible = showChopper;
      if (showChopper) {
        const orbitX = playerPos.x + Math.cos(nowSec * 0.7) * 24;
        const orbitZ = playerPos.z + Math.sin(nowSec * 0.7) * 24;
        chopperGrp.position.lerp(new THREE.Vector3(orbitX, 34, orbitZ), 0.08);
        chopperGrp.lookAt(playerPos.x, 34, playerPos.z);
        mainRotor.rotation.y += dt * 28;
        cRed.color.set(Math.sin(nowSec * 14) > 0 ? '#ff2a2a' : '#450a0a');
        cBlue.color.set(Math.sin(nowSec * 14) <= 0 ? '#38bdf8' : '#172554');
        spotlight.lookAt(playerPos.x, playerPos.y, playerPos.z);
        spotlight.rotateX(-Math.PI / 2);
      }

      // Jet Ski gentle wave bob
      jetSki.position.y = 0.08 + Math.sin(nowSec * 3.1) * 0.16;

      // Golden Ball Cannon bouncing projectiles
      for (let i = cannonBalls.length - 1; i >= 0; i--) {
        const cb = cannonBalls[i];
        cb.life -= dt;
        cb.vel.y -= 24 * dt;
        cb.mesh.position.addScaledVector(cb.vel, dt);
        cb.mesh.rotation.x += dt * 9;
        if (cb.mesh.position.y < 0.65) {
          cb.mesh.position.y = 0.65;
          cb.vel.y = -cb.vel.y * 0.62;
          cb.vel.x *= 0.88;
          cb.vel.z *= 0.88;
          burstFn(cb.mesh.position.x, 0.9, cb.mesh.position.z, 0.98, 0.82, 0.25, 8);
        }
        if (cb.life <= 0) {
          burstFn(cb.mesh.position.x, cb.mesh.position.y, cb.mesh.position.z, 0.98, 0.8, 0.2, 16);
          scene.remove(cb.mesh);
          cannonBalls.splice(i, 1);
        }
      }

      // Fireworks shells exploding into shimmering color spheres
      let fireworkExploded = false;
      for (let i = fireworks.length - 1; i >= 0; i--) {
        const fw = fireworks[i];
        fw.mesh.position.y += fw.velY * dt;
        if (fw.mesh.position.y >= fw.targetY) {
          burstFn(fw.mesh.position.x, fw.mesh.position.y, fw.mesh.position.z, fw.color.r, fw.color.g, fw.color.b, 30);
          scene.remove(fw.mesh);
          fireworks.splice(i, 1);
          fireworkExploded = true;
        }
      }

      // Lightning bolt flash decay
      if (lightningTimer > 0) {
        lightningTimer -= dt;
        if (lightningTimer <= 0) lightningBolt.visible = false;
      }
      lightningFlash = Math.max(0, lightningFlash - dt * 2.8);

      return { lightningFlash, fireworkExploded };
    },
  };
}
