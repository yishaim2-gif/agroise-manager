import * as THREE from 'three';
import { BRIDGE_END_X, BRIDGE_START_X, RAANANA_CENTER_X } from '../data/worldData';

export interface DestructibleCone {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  vel: THREE.Vector3;
  rotVel: number;
  active: boolean;
}

export interface RaananaHandles {
  bridgeGroup: THREE.Group;
  raananaGroup: THREE.Group;
  lakeMesh: THREE.Mesh;
  runwayJet: THREE.Group;
  cones: DestructibleCone[];
  update: (dt: number, nowSec: number, isNight: boolean) => void;
}

function makeSignTexture(top: string, sub: string, bg: string, border: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = border;
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = border;
  ctx.font = 'bold 42px Heebo, Outfit, Arial';
  ctx.textAlign = 'center';
  ctx.fillText(top, 256, 72);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 28px Heebo, Outfit, Arial';
  ctx.fillText(sub, 256, 122);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makePitchTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#166534' : '#15803d';
    ctx.fillRect(i * 25.6, 0, 26, 256);
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 12, 232, 232);
  ctx.beginPath();
  ctx.moveTo(128, 12);
  ctx.lineTo(128, 244);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(128, 128, 28, 0, Math.PI * 2);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildRaananaAndBridge(
  scene: THREE.Scene,
  addCollider: (minX: number, maxX: number, minZ: number, maxZ: number) => void
): RaananaHandles {
  const bridgeGroup = new THREE.Group();
  const raananaGroup = new THREE.Group();

  // ===== 1. GIANT HIGHWAY SUSPENSION BRIDGE (Agroise City x=216 -> Ra'anana x=408) =====
  const bridgeLen = BRIDGE_END_X - BRIDGE_START_X;
  const bridgeMidX = (BRIDGE_START_X + BRIDGE_END_X) / 2;
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(bridgeLen, 1.4, 22),
    new THREE.MeshStandardMaterial({ color: '#222a35', roughness: 0.72, metalness: 0.14 })
  );
  deck.position.set(bridgeMidX, -0.5, 0);
  deck.receiveShadow = true;
  bridgeGroup.add(deck);

  // Dashed lane lines across bridge
  const dashMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
  for (let x = BRIDGE_START_X + 8; x < BRIDGE_END_X - 8; x += 14) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 0.35), dashMat);
    d.rotation.x = -Math.PI / 2;
    d.position.set(x, 0.24, 0);
    bridgeGroup.add(d);
  }

  // Solid Bridge Side Guardrails (prevents falling off bridge!)
  const railMat = new THREE.MeshStandardMaterial({ color: '#d8ad4c', metalness: 0.8, roughness: 0.22 });
  const ledMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#06b6d4', emissiveIntensity: 1.5 });
  for (const sz of [-10.5, 10.5]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(bridgeLen, 1.8, 0.9), railMat);
    rail.position.set(bridgeMidX, 0.9, sz);
    const led = new THREE.Mesh(new THREE.BoxGeometry(bridgeLen, 0.28, 0.35), ledMat);
    led.position.set(bridgeMidX, 1.9, sz);
    bridgeGroup.add(rail, led);
  }
  addCollider(BRIDGE_START_X, BRIDGE_END_X, -13, -10.2);
  addCollider(BRIDGE_START_X, BRIDGE_END_X, 10.2, 13);

  // Twin Giant Golden Suspension Pylons & Cables
  const pylonMat = new THREE.MeshStandardMaterial({ color: '#e5b954', metalness: 0.78, roughness: 0.22 });
  for (const px of [266, 358]) {
    const pN = new THREE.Mesh(new THREE.BoxGeometry(3.2, 46, 3.2), pylonMat);
    pN.position.set(px, 22, -10.5);
    const pS = pN.clone();
    pS.position.z = 10.5;
    const cross = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.8, 24), pylonMat);
    cross.position.set(px, 42, 0);
    bridgeGroup.add(pN, pS, cross);

    for (let k = -36; k <= 36; k += 12) {
      if (k === 0) continue;
      const cabN = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 38, 5), pylonMat);
      cabN.position.set(px + k * 0.55, 22, -10.5);
      cabN.rotation.z = -k * 0.024;
      const cabS = cabN.clone();
      cabS.position.z = 10.5;
      bridgeGroup.add(cabN, cabS);
    }
  }

  // Welcome Arch: "ברוכים הבאים לרעננה — RA'ANANA"
  const welcomeTex = makeSignTexture('ברוכים הבאים לרעננה', 'RA’ANANA CITY · ליגת העל', '#0b1622', '#10b981');
  const welcomeArch = new THREE.Mesh(new THREE.BoxGeometry(22, 6.2, 0.8), new THREE.MeshBasicMaterial({ map: welcomeTex }));
  welcomeArch.position.set(BRIDGE_END_X - 4, 10.5, 0);
  welcomeArch.rotation.y = -Math.PI / 2;
  const wP1 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 11, 1.1), pylonMat);
  wP1.position.set(BRIDGE_END_X - 4, 5.5, -10.5);
  const wP2 = wP1.clone();
  wP2.position.z = 10.5;
  bridgeGroup.add(welcomeArch, wP1, wP2);

  // Bridge water underneath
  const channelWater = new THREE.Mesh(
    new THREE.PlaneGeometry(BRIDGE_END_X - BRIDGE_START_X + 20, 420),
    new THREE.MeshStandardMaterial({ color: '#064066', roughness: 0.2, metalness: 0.5 })
  );
  channelWater.rotation.x = -Math.PI / 2;
  channelWater.position.set(bridgeMidX, -1.6, 0);
  bridgeGroup.add(channelWater);
  scene.add(bridgeGroup);

  // ===== 2. RA'ANANA CITY BASE & BOULEVARDS (x = 408..652, z = -124..124) =====
  const rGround = new THREE.Mesh(
    new THREE.BoxGeometry(250, 0.2, 260),
    new THREE.MeshStandardMaterial({ color: '#2b593c', roughness: 0.94 })
  );
  rGround.position.set(RAANANA_CENTER_X + 6, 0.02, 0);
  rGround.receiveShadow = true;
  raananaGroup.add(rGround);

  const rAsphalt = new THREE.MeshStandardMaterial({ color: '#242c36', roughness: 0.65, metalness: 0.14 });
  const rRoads: Array<[number, number, number, number]> = [
    [RAANANA_CENTER_X + 4, 0, 244, 14], // Ahuza Blvd (E-W main!)
    [RAANANA_CENTER_X + 4, -56, 224, 10],
    [RAANANA_CENTER_X + 4, 62, 224, 10],
    [454, 0, 12, 220],
    [524, 0, 12, 220],
    [590, 0, 12, 220],
  ];
  for (const [x, z, w, d] of rRoads) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, d), rAsphalt);
    r.position.set(x, 0.08, z);
    r.receiveShadow = true;
    raananaGroup.add(r);
  }

  // ===== 3. PARK RA'ANANA & SHIMMERING LAKE =====
  const lakeMesh = new THREE.Mesh(
    new THREE.CircleGeometry(17, 28),
    new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.12, metalness: 0.55 })
  );
  lakeMesh.rotation.x = -Math.PI / 2;
  lakeMesh.position.set(472, 0.22, -56);
  raananaGroup.add(lakeMesh);

  const parkDeck = new THREE.Mesh(
    new THREE.BoxGeometry(26, 0.45, 3.2),
    new THREE.MeshStandardMaterial({ color: '#855834', roughness: 0.85 })
  );
  parkDeck.position.set(472, 0.5, -56);
  raananaGroup.add(parkDeck);

  // ===== 4. LEVITA RA'ANANA STADIUM =====
  const rsPitch = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 16),
    new THREE.MeshStandardMaterial({ map: makePitchTex(), roughness: 0.9 })
  );
  rsPitch.rotation.x = -Math.PI / 2;
  rsPitch.position.set(590, 0.28, -52);
  raananaGroup.add(rsPitch);

  const rStandMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55 });
  const rSeatMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.65 });
  for (const s of [
    { w: 32, h: 8, d: 4.5, x: 590, z: -63 },
    { w: 32, h: 8, d: 4.5, x: 590, z: -41 },
    { w: 4.5, h: 8, d: 24, x: 574, z: -52 },
    { w: 4.5, h: 8, d: 24, x: 606, z: -52 },
  ]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, s.d), rStandMat);
    m.position.set(s.x, s.h / 2, s.z);
    m.castShadow = true;
    const t = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.95, 0.7, s.d * 0.9), rSeatMat);
    t.position.set(s.x, s.h + 0.35, s.z);
    raananaGroup.add(m, t);
  }
  addCollider(572, 608, -65, -39);

  // ===== 5. AHUZA BLVD SHOPS, HI-TECH TOWERS & LUXURY VILLAS =====
  const ahuzaTex = makeSignTexture('שדרת אחוזה — רעננה', 'AHUZA BLVD · SHOPPING & CAFÉS', '#111827', '#f59e0b');
  const ahuzaBldg = new THREE.Mesh(
    new THREE.BoxGeometry(30, 16, 16),
    new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4, metalness: 0.35 })
  );
  ahuzaBldg.position.set(524, 8, 24);
  ahuzaBldg.castShadow = true;
  const ahuzaSign = new THREE.Mesh(new THREE.BoxGeometry(16, 4.8, 0.4), new THREE.MeshBasicMaterial({ map: ahuzaTex }));
  ahuzaSign.position.set(524, 11.5, 15.8);
  raananaGroup.add(ahuzaBldg, ahuzaSign);
  addCollider(509, 539, 16, 32);

  // Hi-Tech Glass Towers
  const techMat = new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.18, metalness: 0.78 });
  for (const [tx, tz, th] of [[578, 44, 48], [608, 44, 36], [590, 82, 32]]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(20, th, 18), techMat);
    t.position.set(tx, th / 2, tz);
    t.castShadow = true;
    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(21, 0.9, 19),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 1.5 })
    );
    crown.position.set(tx, th + 0.45, tz);
    raananaGroup.add(t, crown);
    addCollider(tx - 10, tx + 10, tz - 9, tz + 9);
  }

  // Luxury White Villas with Turquoise Pools
  const villaMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
  const poolMat = new THREE.MeshStandardMaterial({ color: '#06b6d4', emissive: '#0891b2', emissiveIntensity: 0.45 });
  for (const [vx, vz] of [[458, 52], [486, 52], [458, 76]]) {
    const v = new THREE.Mesh(new THREE.BoxGeometry(12, 7.5, 10), villaMat);
    v.position.set(vx, 3.75, vz);
    v.castShadow = true;
    const p = new THREE.Mesh(new THREE.BoxGeometry(7, 0.3, 4.5), poolMat);
    p.position.set(vx, 0.25, vz + 8);
    raananaGroup.add(v, p);
    addCollider(vx - 6, vx + 6, vz - 5, vz + 5);
  }

  // Ra'anana Turbo Garage Canopy
  const rGarageCanopy = new THREE.Mesh(
    new THREE.BoxGeometry(18, 0.9, 12),
    new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#f97316', emissiveIntensity: 1.3 })
  );
  rGarageCanopy.position.set(454, 6.2, -10);
  raananaGroup.add(rGarageCanopy);

  // Palm / Cypress trees across Ra'anana
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4028' });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.9 });
  for (const [tx, tz] of [
    [442, -48], [442, -68], [496, -44], [496, -70], [508, 12], [542, 12], [556, -24], [556, 36],
  ]) {
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 3, 6), trunkMat);
    tr.position.set(tx, 1.5, tz);
    const cr = new THREE.Mesh(new THREE.DodecahedronGeometry(2.4), leafMat);
    cr.position.set(tx, 4.2, tz);
    cr.castShadow = true;
    raananaGroup.add(tr, cr);
  }
  scene.add(raananaGroup);

  // ===== 6. DRIVABLE AIRPORT PRIVATE JET (Agroise Air) =====
  const runwayJet = new THREE.Group();
  const jetBody = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 1.4, 13, 12),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.65, roughness: 0.18 })
  );
  jetBody.rotation.x = Math.PI / 2;
  jetBody.position.y = 2.0;
  const jetNose = new THREE.Mesh(
    new THREE.ConeGeometry(1.4, 3.8, 12),
    new THREE.MeshStandardMaterial({ color: '#d8ad4c', metalness: 0.8, roughness: 0.18 })
  );
  jetNose.rotation.x = Math.PI / 2;
  jetNose.position.set(0, 2.0, 8.3);
  const jetWing = new THREE.Mesh(
    new THREE.BoxGeometry(15, 0.3, 3.4),
    new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.75, roughness: 0.25 })
  );
  jetWing.position.set(0, 1.9, 0.5);
  const jetTail = new THREE.Mesh(
    new THREE.BoxGeometry(0.35, 3.8, 2.6),
    new THREE.MeshStandardMaterial({ color: '#10b981', metalness: 0.6 })
  );
  jetTail.position.set(0, 3.8, -5.6);
  runwayJet.add(jetBody, jetNose, jetWing, jetTail);
  runwayJet.position.set(116, 0.14, -56);
  scene.add(runwayJet);

  // ===== 7. DESTRUCTIBLE PHYSICS TRAFFIC CONES =====
  const cones: DestructibleCone[] = [];
  const coneGeo = new THREE.ConeGeometry(0.42, 1.05, 8);
  const coneMat = new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#9a3412', emissiveIntensity: 0.35 });
  const coneSpots: Array<[number, number]> = [
    [-12, -16], [-14, -16], [-16, -16], [8, 22], [10, 22], [220, 7], [220, -7],
    [406, 7], [406, -7], [516, 12], [532, 12], [-22, 76], [28, 76],
  ];
  for (const [cx, cz] of coneSpots) {
    const m = new THREE.Mesh(coneGeo, coneMat);
    m.position.set(cx, 0.52, cz);
    m.castShadow = true;
    scene.add(m);
    cones.push({ mesh: m, x: cx, z: cz, vel: new THREE.Vector3(), rotVel: 0, active: true });
  }

  return {
    bridgeGroup,
    raananaGroup,
    lakeMesh,
    runwayJet,
    cones,
    update: (dt, nowSec, isNight) => {
      ledMat.emissiveIntensity = isNight ? 2.4 : 0.85;
      lakeMesh.position.y = 0.22 + Math.sin(nowSec * 1.4) * 0.04;
      for (const c of cones) {
        if (c.vel.lengthSq() > 0.01) {
          c.mesh.position.addScaledVector(c.vel, dt);
          c.vel.y -= 18 * dt;
          c.mesh.rotation.x += c.rotVel * dt;
          if (c.mesh.position.y < 0.52) {
            c.mesh.position.y = 0.52;
            c.vel.y = Math.abs(c.vel.y) * 0.4;
            c.vel.x *= 0.84;
            c.vel.z *= 0.84;
            c.rotVel *= 0.82;
          }
          c.x = c.mesh.position.x;
          c.z = c.mesh.position.z;
        }
      }
    },
  };
}
