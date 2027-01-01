import * as THREE from 'three';
import type { Club, Fixture, FormationId, GameState } from '../core/types';
import { getClubCrestSvg, getClubKitColors } from '../data/clubCrests';
import { commitFixtureResult } from './simulation';

interface PitchPlayer {
  mesh: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  team: 'home' | 'away';
  role: 'gk' | 'def' | 'mid' | 'fwd';
  name: string;
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  rotY: number;
  phase: number;
}

export interface FifaMatchHooks {
  onGoal: () => void;
  onWhistle: () => void;
  onKick: () => void;
  onClose: (homeScore: number, awayScore: number, userWon: boolean, userGoals: number) => void;
}

const PITCH_HALF_X = 50; // Goal lines at x = -50 (home left), x = +50 (away right)
const PITCH_HALF_Z = 32;
const GOAL_HALF_Z = 5.4;
const GOAL_HEIGHT = 3.2;

function getFormationCoords(formation: FormationId, isHome: boolean): Array<{ role: PitchPlayer['role']; x: number; z: number }> {
  const s = isHome ? 1 : -1;
  const gk = [{ role: 'gk' as const, x: -46 * s, z: 0 }];
  if (formation === '4-4-2') {
    return [
      ...gk,
      { role: 'def', x: -34 * s, z: -18 }, { role: 'def', x: -36 * s, z: -6 }, { role: 'def', x: -36 * s, z: 6 }, { role: 'def', x: -34 * s, z: 18 },
      { role: 'mid', x: -16 * s, z: -18 }, { role: 'mid', x: -18 * s, z: -6 }, { role: 'mid', x: -18 * s, z: 6 }, { role: 'mid', x: -16 * s, z: 18 },
      { role: 'fwd', x: -5 * s, z: -7 }, { role: 'fwd', x: -5 * s, z: 7 },
    ];
  }
  if (formation === '4-2-3-1') {
    return [
      ...gk,
      { role: 'def', x: -34 * s, z: -19 }, { role: 'def', x: -36 * s, z: -6 }, { role: 'def', x: -36 * s, z: 6 }, { role: 'def', x: -34 * s, z: 19 },
      { role: 'mid', x: -24 * s, z: -8 }, { role: 'mid', x: -24 * s, z: 8 },
      { role: 'mid', x: -12 * s, z: -17 }, { role: 'mid', x: -13 * s, z: 0 }, { role: 'mid', x: -12 * s, z: 17 },
      { role: 'fwd', x: -4 * s, z: 0 },
    ];
  }
  if (formation === '3-5-2') {
    return [
      ...gk,
      { role: 'def', x: -35 * s, z: -14 }, { role: 'def', x: -37 * s, z: 0 }, { role: 'def', x: -35 * s, z: 14 },
      { role: 'mid', x: -19 * s, z: -22 }, { role: 'mid', x: -22 * s, z: -8 }, { role: 'mid', x: -16 * s, z: 0 }, { role: 'mid', x: -22 * s, z: 8 }, { role: 'mid', x: -19 * s, z: 22 },
      { role: 'fwd', x: -5 * s, z: -7 }, { role: 'fwd', x: -5 * s, z: 7 },
    ];
  }
  // Default 4-3-3
  return [
    ...gk,
    { role: 'def', x: -34 * s, z: -18 }, { role: 'def', x: -36 * s, z: -6 }, { role: 'def', x: -36 * s, z: 6 }, { role: 'def', x: -34 * s, z: 18 },
    { role: 'mid', x: -20 * s, z: -12 }, { role: 'mid', x: -22 * s, z: 0 }, { role: 'mid', x: -20 * s, z: 12 },
    { role: 'fwd', x: -7 * s, z: -17 }, { role: 'fwd', x: -5 * s, z: 0 }, { role: 'fwd', x: -7 * s, z: 17 },
  ];
}

function buildFootballerMesh(jerseyHex: string, shortsHex: string, skinHex: string, isGk: boolean): {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
} {
  const group = new THREE.Group();
  const shirtMat = new THREE.MeshStandardMaterial({ color: isGk ? '#22d3ee' : jerseyHex, roughness: 0.55 });
  const shortMat = new THREE.MeshStandardMaterial({ color: isGk ? '#0f172a' : shortsHex, roughness: 0.65 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.65 });
  const bootMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.5 });

  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.85, 0.22), skinMat);
  leftLeg.position.set(-0.16, 0.42, 0);
  const sockL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.24), shirtMat);
  sockL.position.y = -0.15;
  const bootL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.36), bootMat);
  bootL.position.set(0, -0.35, 0.08);
  leftLeg.add(sockL, bootL);

  const rightLeg = leftLeg.clone();
  rightLeg.position.x = 0.16;

  const shorts = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.34, 0.34), shortMat);
  shorts.position.y = 0.94;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.72, 0.36), shirtMat);
  torso.position.y = 1.44;
  torso.castShadow = true;

  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, 0.18), skinMat);
  leftArm.position.set(-0.43, 1.42, 0);
  const rightArm = leftArm.clone();
  rightArm.position.x = 0.43;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 10), skinMat);
  head.position.set(0, 2.08, 0);
  head.castShadow = true;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), bootMat);
  hair.position.set(0, 2.12, -0.02);

  group.add(leftLeg, rightLeg, shorts, torso, leftArm, rightArm, head, hair);
  return { group, leftLeg, rightLeg, leftArm, rightArm };
}

function makeStadiumPitchTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 640;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#166f37' : '#1b8241';
    ctx.fillRect((i * 1024) / 16, 0, 1024 / 16 + 1, 640);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 6;
  ctx.strokeRect(20, 20, 984, 600);
  // Halfway & center circle
  ctx.beginPath();
  ctx.moveTo(512, 20);
  ctx.lineTo(512, 620);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(512, 320, 82, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(512, 320, 6, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes
  ctx.strokeRect(20, 145, 162, 350);
  ctx.strokeRect(842, 145, 162, 350);
  ctx.strokeRect(20, 225, 58, 190);
  ctx.strokeRect(946, 225, 58, 190);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class FifaMatch3D {
  private overlay: HTMLElement | null = null;
  private raf = 0;
  private renderer: THREE.WebGLRenderer | null = null;
  private keys: Record<string, boolean> = {};
  private touchMove = { x: 0, y: 0 };
  private touchSprint = false;
  private onKeyDownRef: ((e: KeyboardEvent) => void) | null = null;
  private onKeyUpRef: ((e: KeyboardEvent) => void) | null = null;
  private onResizeRef: (() => void) | null = null;

  public open(state: GameState, fixture: Fixture, hooks: FifaMatchHooks): void {
    this.close();
    const lang = state.settings.language;
    const home = state.clubs.find((c) => c.id === fixture.homeClubId)!;
    const away = state.clubs.find((c) => c.id === fixture.awayClubId)!;
    const userIsHome = state.ownedClubId === away.id ? false : true;
    const userTeam: 'home' | 'away' = userIsHome ? 'home' : 'away';
    const homeKit = getClubKitColors(home.id);
    const awayKit = getClubKitColors(away.id);
    const formation: FormationId = state.formation ?? '4-3-3';

    const backdrop = document.createElement('div');
    backdrop.style.cssText = 'position:fixed;inset:0;z-index:80;background:#060c12;overflow:hidden;';
    backdrop.innerHTML = `
      <div id="fifa-canvas-wrap" style="position:absolute;inset:0;"></div>
      <div style="position:absolute;top:14px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:14px;background:rgba(8,14,22,0.88);border:1px solid var(--gold);border-radius:16px;padding:8px 18px;box-shadow:0 12px 35px rgba(0,0,0,0.55);pointer-events:none;white-space:nowrap;">
        ${getClubCrestSvg(home.id, 30)}
        <strong style="font-size:15px;">${home.shortCode}</strong>
        <span id="fifa-score" style="font-size:22px;font-weight:900;color:#f2cc6c;">0 – 0</span>
        <span id="fifa-clock" style="background:#10b981;color:#03150e;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:900;">0'</span>
        <strong style="font-size:15px;">${away.shortCode}</strong>
        ${getClubCrestSvg(away.id, 30)}
      </div>
      <button class="btn" id="fifa-exit" style="position:absolute;top:14px;inset-inline-end:14px;z-index:82;">${lang === 'he' ? 'סיום וחזרה' : 'End Match'} ✕</button>
      <div id="fifa-banner" style="display:none;position:absolute;top:36%;left:50%;transform:translate(-50%,-50%);font-size:clamp(32px,6vw,58px);font-weight:900;color:#fde047;text-shadow:0 6px 32px rgba(0,0,0,0.85);pointer-events:none;text-align:center;"></div>
      <div style="position:absolute;bottom:14px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none;">
        <div style="background:rgba(8,14,22,0.86);border:1px solid rgba(255,255,255,0.16);border-radius:14px;padding:6px 14px;display:flex;align-items:center;gap:14px;font-size:12px;">
          <strong id="fifa-active-name" style="color:#6ee7b7;">—</strong>
          <div style="width:84px;height:6px;background:rgba(255,255,255,0.15);border-radius:999px;overflow:hidden;"><div id="fifa-stamina" style="width:100%;height:100%;background:#10b981;"></div></div>
          <div style="width:68px;height:6px;background:rgba(255,255,255,0.15);border-radius:999px;overflow:hidden;"><div id="fifa-power" style="width:0%;height:100%;background:#f59e0b;"></div></div>
        </div>
        <canvas id="fifa-radar" width="160" height="96" style="border-radius:10px;border:1px solid rgba(216,173,76,0.5);background:rgba(10,32,20,0.86);"></canvas>
        <div style="font-size:11px;color:#cbd5e1;background:rgba(0,0,0,0.55);padding:3px 10px;border-radius:999px;">
          ${lang === 'he' ? 'WASD תנועה · Shift ספרינט · Space בעיטה · E מסירה · Q החלפת שחקן · C תיקול' : 'WASD Move · Shift Sprint · Space Shoot · E Pass · Q Switch · C Tackle'}
        </div>
      </div>
      <div style="position:absolute;bottom:22px;inset-inline-start:16px;display:none;" class="touch-fifa" id="fifa-touch-left">
        <div class="joystick-base" id="fifa-joy"><div class="joystick-knob" id="fifa-knob"></div></div>
      </div>
      <div style="position:absolute;bottom:22px;inset-inline-end:16px;display:flex;gap:8px;">
        <button class="btn btn-gold" id="fifa-btn-shoot">${lang === 'he' ? 'בעיטה' : 'SHOOT'}</button>
        <button class="btn btn-primary" id="fifa-btn-pass">${lang === 'he' ? 'מסירה' : 'PASS'}</button>
        <button class="btn" id="fifa-btn-switch">${lang === 'he' ? 'שחקן' : 'SW'}</button>
      </div>
    `;
    document.body.appendChild(backdrop);
    this.overlay = backdrop;

    const wrap = backdrop.querySelector('#fifa-canvas-wrap') as HTMLElement;
    const scoreEl = backdrop.querySelector('#fifa-score') as HTMLElement;
    const clockEl = backdrop.querySelector('#fifa-clock') as HTMLElement;
    const bannerEl = backdrop.querySelector('#fifa-banner') as HTMLElement;
    const activeNameEl = backdrop.querySelector('#fifa-active-name') as HTMLElement;
    const staminaEl = backdrop.querySelector('#fifa-stamina') as HTMLElement;
    const powerEl = backdrop.querySelector('#fifa-power') as HTMLElement;
    const radar = backdrop.querySelector('#fifa-radar') as HTMLCanvasElement;
    const rctx = radar.getContext('2d')!;

    // Show touch joystick on coarse pointer devices
    if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) {
      (backdrop.querySelector('#fifa-touch-left') as HTMLElement).style.display = 'block';
    }

    // Build Three.js 3D Stadium Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c1e3a');
    scene.fog = new THREE.FogExp2('#0c1e3a', 0.0045);

    const camera = new THREE.PerspectiveCamera(52, Math.max(1, wrap.clientWidth) / Math.max(1, wrap.clientHeight), 0.5, 400);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(wrap.clientWidth, wrap.clientHeight);
    renderer.shadowMap.enabled = true;
    wrap.appendChild(renderer.domElement);
    this.renderer = renderer;

    // Lighting
    scene.add(new THREE.HemisphereLight('#d6ebff', '#16522e', 1.1));
    const flood = new THREE.DirectionalLight('#fff6de', 2.0);
    flood.position.set(20, 62, 48);
    flood.castShadow = true;
    flood.shadow.mapSize.set(1024, 1024);
    flood.shadow.camera.left = -65;
    flood.shadow.camera.right = 65;
    flood.shadow.camera.top = 48;
    flood.shadow.camera.bottom = -48;
    scene.add(flood);

    // Pitch + Stadium Bowl
    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(106, 70),
      new THREE.MeshStandardMaterial({ map: makeStadiumPitchTexture(), roughness: 0.9 })
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.receiveShadow = true;
    scene.add(pitch);

    const surround = new THREE.Mesh(
      new THREE.PlaneGeometry(165, 120),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.9 })
    );
    surround.rotation.x = -Math.PI / 2;
    surround.position.y = -0.1;
    scene.add(surround);

    // Stands + Animated Crowd Blocks
    const standMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.7 });
    const standConfigs = [
      [118, 12, 10, 0, 6, -42], [118, 12, 10, 0, 6, 42],
      [10, 12, 82, -62, 6, 0], [10, 12, 82, 62, 6, 0],
    ];
    for (const [w, h, d, x, y, z] of standConfigs) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), standMat);
      m.position.set(x, y, z);
      scene.add(m);
    }
    const crowdGeo = new THREE.BoxGeometry(1.1, 1.3, 1.1);
    const crowdCount = 260;
    const crowdMesh = new THREE.InstancedMesh(
      crowdGeo,
      new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      crowdCount
    );
    const dummy = new THREE.Object3D();
    const palette = [new THREE.Color(homeKit.primary), new THREE.Color(awayKit.primary), new THREE.Color('#f8fafc'), new THREE.Color('#d8ad4c')];
    for (let i = 0; i < crowdCount; i++) {
      const side = i % 4;
      const cx = side < 2 ? (Math.random() - 0.5) * 108 : side === 2 ? -59 : 59;
      const cz = side < 2 ? (side === 0 ? -39 - Math.random() * 5 : 39 + Math.random() * 5) : (Math.random() - 0.5) * 68;
      dummy.position.set(cx, 12.6 + Math.random() * 0.4, cz);
      dummy.updateMatrix();
      crowdMesh.setMatrixAt(i, dummy.matrix);
      crowdMesh.setColorAt(i, palette[i % palette.length]);
    }
    scene.add(crowdMesh);

    // 3D Goals with Nets
    const postMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.3 });
    const netMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0', wireframe: true, transparent: true, opacity: 0.45 });
    for (const gx of [-PITCH_HALF_X, PITCH_HALF_X]) {
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, GOAL_HEIGHT, 6), postMat);
      p1.position.set(gx, GOAL_HEIGHT / 2, -GOAL_HALF_Z);
      const p2 = p1.clone();
      p2.position.z = GOAL_HALF_Z;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, GOAL_HALF_Z * 2, 6), postMat);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(gx, GOAL_HEIGHT, 0);
      const net = new THREE.Mesh(new THREE.BoxGeometry(2.4, GOAL_HEIGHT, GOAL_HALF_Z * 2), netMat);
      net.position.set(gx + (gx < 0 ? -1.2 : 1.2), GOAL_HEIGHT / 2, 0);
      scene.add(p1, p2, bar, net);
    }

    // Active Player Ring Indicator
    const selRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.32, 24),
      new THREE.MeshBasicMaterial({ color: '#34d399', side: THREE.DoubleSide })
    );
    selRing.rotation.x = -Math.PI / 2;
    selRing.position.y = 0.08;
    scene.add(selRing);

    // 3D Football
    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 16, 16),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.25, emissive: '#e2e8f0', emissiveIntensity: 0.15 })
    );
    ballMesh.castShadow = true;
    ballMesh.position.set(0, 0.42, 0);
    scene.add(ballMesh);

    const ballPos = new THREE.Vector3(0, 0.42, 0);
    const ballVel = new THREE.Vector3(0, 0, 0);

    // Build 11v11 Footballers using real formation & club kits
    const skins = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524'];
    const rosterOf = (club: Club) => state.players.filter((p) => p.clubId === club.id).slice(0, 11);
    const hRoster = rosterOf(home);
    const aRoster = rosterOf(away);
    const players: PitchPlayer[] = [];

    const spawnTeam = (team: 'home' | 'away', club: Club, kit: { primary: string; secondary: string }, roster: typeof hRoster) => {
      const coords = getFormationCoords(team === userTeam ? formation : '4-3-3', team === 'home');
      coords.forEach((c, i) => {
        const rig = buildFootballerMesh(kit.primary, kit.secondary, skins[i % skins.length], c.role === 'gk');
        rig.group.position.set(c.x, 0, c.z);
        scene.add(rig.group);
        players.push({
          ...rig,
          mesh: rig.group,
          team,
          role: c.role,
          name: roster[i]?.name ?? `${club.shortCode} #${i + 1}`,
          homeX: c.x,
          homeZ: c.z,
          x: c.x,
          z: c.z,
          vx: 0,
          vz: 0,
          rotY: team === 'home' ? Math.PI / 2 : -Math.PI / 2,
          phase: i * 0.7,
        });
      });
    };
    spawnTeam('home', home, homeKit, hRoster);
    spawnTeam('away', away, awayKit, aRoster);

    let activeIdx = players.findIndex((p) => p.team === userTeam && p.role === 'fwd');
    if (activeIdx < 0) activeIdx = 0;

    let homeScore = 0;
    let awayScore = 0;
    let matchSec = 0;
    const matchTotalSec = 78; // crisp action-packed 90' match
    let stamina = 100;
    let shotCharge = 0;
    let chargingShot = false;
    let owner: PitchPlayer | null = null;
    let goalFreeze = 0;
    let finished = false;
    let lastTime = performance.now();

    const resetKickoff = () => {
      ballPos.set(0, 0.42, 0);
      ballVel.set(0, 0, 0);
      owner = null;
      for (const p of players) {
        p.x = p.homeX;
        p.z = p.homeZ;
        p.vx = 0;
        p.vz = 0;
      }
    };

    const showBanner = (text: string, ms = 1800) => {
      bannerEl.textContent = text;
      bannerEl.style.display = 'block';
      setTimeout(() => { if (this.overlay) bannerEl.style.display = 'none'; }, ms);
    };

    const switchNearest = () => {
      let best = activeIdx;
      let bestD = Infinity;
      players.forEach((p, idx) => {
        if (p.team !== userTeam || p.role === 'gk') return;
        const d = Math.hypot(p.x - ballPos.x, p.z - ballPos.z);
        if (d < bestD) { bestD = d; best = idx; }
      });
      activeIdx = best;
    };

    const doPass = () => {
      const me = players[activeIdx];
      if (!me) return;
      if (Math.hypot(me.x - ballPos.x, me.z - ballPos.z) > 4.2 && owner !== me) {
        switchNearest();
        return;
      }
      // Find best teammate in attack direction
      const attackDir = userTeam === 'home' ? 1 : -1;
      let bestMate: PitchPlayer | null = null;
      let bestIdx = activeIdx;
      let bestScore = -Infinity;
      players.forEach((p, idx) => {
        if (p.team !== userTeam || idx === activeIdx || p.role === 'gk') return;
        const dx = (p.x - me.x) * attackDir;
        const dist = Math.hypot(p.x - me.x, p.z - me.z);
        if (dist < 4 || dist > 48) return;
        const sc = dx * 0.8 - dist * 0.25;
        if (sc > bestScore) { bestScore = sc; bestMate = p; bestIdx = idx; }
      });
      if (bestMate) {
        const bm = bestMate as PitchPlayer;
        const dx = bm.x - ballPos.x;
        const dz = bm.z - ballPos.z;
        const d = Math.max(0.1, Math.hypot(dx, dz));
        ballVel.set((dx / d) * 28, 2.2, (dz / d) * 28);
        owner = null;
        activeIdx = bestIdx;
        hooks.onKick();
      }
    };

    const doShoot = (power = 0.8) => {
      const me = players[activeIdx];
      if (!me || (Math.hypot(me.x - ballPos.x, me.z - ballPos.z) > 4.5 && owner !== me)) return;
      const goalX = userTeam === 'home' ? PITCH_HALF_X : -PITCH_HALF_X;
      const targetZ = (Math.random() - 0.5) * 7.4;
      const dx = goalX - ballPos.x;
      const dz = targetZ - ballPos.z;
      const d = Math.max(0.1, Math.hypot(dx, dz));
      const spd = 29 + power * 18;
      ballVel.set((dx / d) * spd, 4.5 + power * 6.5, (dz / d) * spd);
      owner = null;
      hooks.onKick();
    };

    const doTackle = () => {
      const me = players[activeIdx];
      if (!me) return;
      me.x += Math.sin(me.rotY) * 2.8;
      me.z += Math.cos(me.rotY) * 2.8;
      if (Math.hypot(me.x - ballPos.x, me.z - ballPos.z) < 3.8) {
        owner = me;
        hooks.onKick();
      }
    };

    const finishMatch = () => {
      if (finished) return;
      finished = true;
      fixture.homeScore = homeScore;
      fixture.awayScore = awayScore;
      fixture.events = [
        { minute: 90, type: 'fulltime', teamId: home.id, text: { he: `שריקת סיום 3D: ${home.name.he} ${homeScore}–${awayScore} ${away.name.he}`, en: `FT 3D: ${home.name.en} ${homeScore}–${awayScore} ${away.name.en}` } },
      ];
      commitFixtureResult(state, fixture, true);
      const userGoals = userTeam === 'home' ? homeScore : awayScore;
      const oppGoals = userTeam === 'home' ? awayScore : homeScore;
      const userWon = userGoals > oppGoals;
      state.openWorld.fifaGoals = (state.openWorld.fifaGoals ?? 0) + userGoals;
      if (userWon) state.openWorld.fifaWins = (state.openWorld.fifaWins ?? 0) + 1;
      hooks.onWhistle();
      this.close();
      hooks.onClose(homeScore, awayScore, userWon, userGoals);
    };

    backdrop.querySelector('#fifa-exit')?.addEventListener('click', finishMatch);
    backdrop.querySelector('#fifa-btn-shoot')?.addEventListener('click', () => doShoot(0.85));
    backdrop.querySelector('#fifa-btn-pass')?.addEventListener('click', doPass);
    backdrop.querySelector('#fifa-btn-switch')?.addEventListener('click', switchNearest);

    // Touch Joystick
    const joy = backdrop.querySelector('#fifa-joy') as HTMLElement;
    const knob = backdrop.querySelector('#fifa-knob') as HTMLElement;
    if (joy && knob) {
      let tid: number | null = null;
      const upd = (cx: number, cy: number) => {
        const r = joy.getBoundingClientRect();
        const mx = cx - (r.left + r.width / 2);
        const my = cy - (r.top + r.height / 2);
        const d = Math.hypot(mx, my);
        const nx = d > 34 ? (mx / d) * 34 : mx;
        const ny = d > 34 ? (my / d) * 34 : my;
        knob.style.transform = `translate(${nx}px, ${ny}px)`;
        this.touchMove.x = nx / 34;
        this.touchMove.y = ny / 34;
      };
      joy.addEventListener('pointerdown', (e) => { tid = e.pointerId; joy.setPointerCapture(e.pointerId); upd(e.clientX, e.clientY); });
      joy.addEventListener('pointermove', (e) => { if (tid === e.pointerId) upd(e.clientX, e.clientY); });
      const end = () => { tid = null; knob.style.transform = 'translate(0,0)'; this.touchMove.x = 0; this.touchMove.y = 0; };
      joy.addEventListener('pointerup', end);
      joy.addEventListener('pointercancel', end);
    }

    this.onKeyDownRef = (e: KeyboardEvent) => {
      this.keys[e.code] = true;
      if (e.code === 'Space') { e.preventDefault(); chargingShot = true; }
      else if (e.code === 'KeyE' || e.code === 'KeyX') doPass();
      else if (e.code === 'KeyQ') switchNearest();
      else if (e.code === 'KeyC' || e.code === 'KeyF') doTackle();
    };
    this.onKeyUpRef = (e: KeyboardEvent) => {
      this.keys[e.code] = false;
      if (e.code === 'Space' && chargingShot) {
        chargingShot = false;
        doShoot(Math.max(0.45, shotCharge));
        shotCharge = 0;
      }
    };
    this.onResizeRef = () => {
      if (!this.renderer || !wrap) return;
      camera.aspect = Math.max(1, wrap.clientWidth) / Math.max(1, wrap.clientHeight);
      camera.updateProjectionMatrix();
      this.renderer.setSize(wrap.clientWidth, wrap.clientHeight);
    };
    window.addEventListener('keydown', this.onKeyDownRef);
    window.addEventListener('keyup', this.onKeyUpRef);
    window.addEventListener('resize', this.onResizeRef);

    hooks.onWhistle();
    showBanner(lang === 'he' ? 'שריקת פתיחה!' : 'KICKOFF!', 1500);

    const tick = (now: number) => {
      if (!this.overlay || finished) return;
      this.raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (goalFreeze > 0) {
        goalFreeze -= dt;
        if (goalFreeze <= 0) resetKickoff();
      } else {
        matchSec += dt;
        const minute = Math.min(90, Math.floor((matchSec / matchTotalSec) * 90));
        clockEl.textContent = `${minute}'`;
        if (matchSec >= matchTotalSec) { finishMatch(); return; }

        if (chargingShot) shotCharge = Math.min(1, shotCharge + dt * 1.9);
        powerEl.style.width = `${Math.round(shotCharge * 100)}%`;

        // Move Active Player
        const me = players[activeIdx];
        activeNameEl.textContent = me.name;
        const mx = (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) - (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) + this.touchMove.x;
        const mz = (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) - (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) + this.touchMove.y;
        const sprint = (this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.touchSprint) && stamina > 5;
        if (sprint && Math.hypot(mx, mz) > 0.1) stamina = Math.max(0, stamina - dt * 26);
        else stamina = Math.min(100, stamina + dt * 14);
        staminaEl.style.width = `${Math.round(stamina)}%`;

        const spd = sprint ? 16.5 : 11.8;
        const mag = Math.hypot(mx, mz);
        if (mag > 0.1) {
          me.vx = (mx / Math.max(1, mag)) * spd;
          me.vz = (mz / Math.max(1, mag)) * spd;
          me.rotY = Math.atan2(me.vx, me.vz);
        } else {
          me.vx *= 0.8;
          me.vz *= 0.8;
        }
        me.x = THREE.MathUtils.clamp(me.x + me.vx * dt, -PITCH_HALF_X + 1, PITCH_HALF_X - 1);
        me.z = THREE.MathUtils.clamp(me.z + me.vz * dt, -PITCH_HALF_Z + 1, PITCH_HALF_Z - 1);

        // AI for all other players
        for (let i = 0; i < players.length; i++) {
          const p = players[i];
          if (i === activeIdx) continue;
          let tx = p.homeX + (ballPos.x * 0.35);
          let tz = p.homeZ + (ballPos.z * 0.3);
          let aiSpd = 8.4;

          if (p.role === 'gk') {
            tx = p.team === 'home' ? -47 : 47;
            tz = THREE.MathUtils.clamp(ballPos.z, -GOAL_HALF_Z + 0.6, GOAL_HALF_Z - 0.6);
            aiSpd = 10.5;
          } else {
            const distBall = Math.hypot(p.x - ballPos.x, p.z - ballPos.z);
            const isChaser = (p.team !== userTeam && distBall < 18) || (p.team === userTeam && distBall < 11 && owner !== me);
            if (isChaser) {
              tx = ballPos.x;
              tz = ballPos.z;
              aiSpd = p.team === userTeam ? 9.5 : 9.2;
            }
          }

          const dx = tx - p.x;
          const dz = tz - p.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.6) {
            p.vx = (dx / d) * Math.min(aiSpd, d * 3);
            p.vz = (dz / d) * Math.min(aiSpd, d * 3);
            p.rotY = Math.atan2(p.vx, p.vz);
          } else {
            p.vx *= 0.8;
            p.vz *= 0.8;
          }
          p.x = THREE.MathUtils.clamp(p.x + p.vx * dt, -PITCH_HALF_X + 1, PITCH_HALF_X - 1);
          p.z = THREE.MathUtils.clamp(p.z + p.vz * dt, -PITCH_HALF_Z + 1, PITCH_HALF_Z - 1);

          // Opponent AI decision: shoot or pass!
          if (owner === p && p.team !== userTeam) {
            const oppGoalX = p.team === 'home' ? PITCH_HALF_X : -PITCH_HALF_X;
            if (Math.abs(oppGoalX - p.x) < 28) {
              ballVel.set((oppGoalX - p.x) * 1.15, 5.2, ((Math.random() - 0.5) * 6 - p.z) * 0.9);
              owner = null;
              hooks.onKick();
            } else {
              p.vx = (p.team === 'home' ? 1 : -1) * 9.5;
            }
          }
        }

        // Ball control / collision / goalkeeper saves
        for (const p of players) {
          const dist = Math.hypot(p.x - ballPos.x, p.z - ballPos.z);
          if (dist < (p.role === 'gk' ? 2.2 : 1.55) && ballPos.y < (p.role === 'gk' ? 2.8 : 1.9)) {
            if (p.role === 'gk' && ballVel.length() > 14 && Math.random() < 0.72) {
              // Diving goalkeeper save!
              ballVel.x = -ballVel.x * 0.65;
              ballVel.y = 4.2;
              owner = null;
              hooks.onKick();
            } else if (!owner || (owner !== p && Math.random() < 0.08)) {
              owner = p;
              if (p.team === userTeam && p.role !== 'gk') activeIdx = players.indexOf(p);
            }
          }
        }

        if (owner) {
          ballPos.x = owner.x + Math.sin(owner.rotY) * 1.2;
          ballPos.z = owner.z + Math.cos(owner.rotY) * 1.2;
          ballPos.y = 0.42;
          ballVel.set(owner.vx, 0, owner.vz);
        } else {
          ballPos.addScaledVector(ballVel, dt);
          ballVel.y -= 18 * dt;
          ballVel.x *= Math.pow(0.42, dt);
          ballVel.z *= Math.pow(0.42, dt);
          if (ballPos.y < 0.42) {
            ballPos.y = 0.42;
            ballVel.y = Math.abs(ballVel.y) * 0.56;
          }
        }

        // GOAL DETECTION & BOUNDARY BOUNCE (ZERO BALL-ESCAPE BUGS!)
        if (Math.abs(ballPos.z) < GOAL_HALF_Z && ballPos.y < GOAL_HEIGHT) {
          if (ballPos.x > PITCH_HALF_X + 0.3) {
            homeScore++;
            scoreEl.textContent = `${homeScore} – ${awayScore}`;
            hooks.onGoal();
            showBanner(lang === 'he' ? `⚽ גווווול!! ${home.name.he}!` : `⚽ GOAL! ${home.name.en}!`, 2100);
            goalFreeze = 2.0;
          } else if (ballPos.x < -PITCH_HALF_X - 0.3) {
            awayScore++;
            scoreEl.textContent = `${homeScore} – ${awayScore}`;
            hooks.onGoal();
            showBanner(lang === 'he' ? `⚽ גווווול!! ${away.name.he}!` : `⚽ GOAL! ${away.name.en}!`, 2100);
            goalFreeze = 2.0;
          }
        } else {
          if (ballPos.x > PITCH_HALF_X) { ballPos.x = PITCH_HALF_X - 0.5; ballVel.x *= -0.6; }
          if (ballPos.x < -PITCH_HALF_X) { ballPos.x = -PITCH_HALF_X + 0.5; ballVel.x *= -0.6; }
        }
        if (ballPos.z > PITCH_HALF_Z) { ballPos.z = PITCH_HALF_Z - 0.5; ballVel.z *= -0.6; }
        if (ballPos.z < -PITCH_HALF_Z) { ballPos.z = -PITCH_HALF_Z + 0.5; ballVel.z *= -0.6; }
      }

      // Sync 3D player rigs & selection ring
      for (const p of players) {
        p.mesh.position.set(p.x, 0, p.z);
        p.mesh.rotation.y = p.rotY;
        const speed = Math.hypot(p.vx, p.vz);
        if (speed > 0.6) {
          p.phase += dt * speed * 1.1;
          const s = Math.sin(p.phase) * 0.65;
          p.leftLeg.rotation.x = s;
          p.rightLeg.rotation.x = -s;
          p.leftArm.rotation.x = -s * 0.7;
          p.rightArm.rotation.x = s * 0.7;
        } else {
          p.leftLeg.rotation.x = 0;
          p.rightLeg.rotation.x = 0;
        }
      }
      const me = players[activeIdx];
      selRing.position.set(me.x, 0.08, me.z);
      ballMesh.position.copy(ballPos);
      ballMesh.rotation.x += ballVel.z * dt * 0.6;
      ballMesh.rotation.z -= ballVel.x * dt * 0.6;

      // Broadcast dynamic FIFA camera tracking ball + active player
      const focusX = ballPos.x * 0.65 + me.x * 0.35;
      const focusZ = ballPos.z * 0.6 + me.z * 0.4;
      camera.position.lerp(new THREE.Vector3(focusX, 22, focusZ + 32), 0.09);
      camera.lookAt(focusX, 0.8, focusZ);

      // Update tactical 2D Radar Minimap
      rctx.fillStyle = '#0c3b20';
      rctx.fillRect(0, 0, 160, 96);
      rctx.strokeStyle = 'rgba(255,255,255,0.45)';
      rctx.strokeRect(4, 4, 152, 88);
      rctx.beginPath();
      rctx.moveTo(80, 4);
      rctx.lineTo(80, 92);
      rctx.stroke();
      for (const p of players) {
        rctx.fillStyle = p === me ? '#34d399' : p.team === 'home' ? homeKit.primary : awayKit.primary;
        rctx.beginPath();
        rctx.arc(((p.x + PITCH_HALF_X) / (PITCH_HALF_X * 2)) * 152 + 4, ((p.z + PITCH_HALF_Z) / (PITCH_HALF_Z * 2)) * 88 + 4, p === me ? 4 : 2.8, 0, Math.PI * 2);
        rctx.fill();
      }
      rctx.fillStyle = '#ffffff';
      rctx.beginPath();
      rctx.arc(((ballPos.x + PITCH_HALF_X) / (PITCH_HALF_X * 2)) * 152 + 4, ((ballPos.z + PITCH_HALF_Z) / (PITCH_HALF_Z * 2)) * 88 + 4, 2.5, 0, Math.PI * 2);
      rctx.fill();

      renderer.render(scene, camera);
    };
    this.raf = requestAnimationFrame(tick);
  }

  public close(): void {
    cancelAnimationFrame(this.raf);
    if (this.onKeyDownRef) window.removeEventListener('keydown', this.onKeyDownRef);
    if (this.onKeyUpRef) window.removeEventListener('keyup', this.onKeyUpRef);
    if (this.onResizeRef) window.removeEventListener('resize', this.onResizeRef);
    this.renderer?.dispose();
    this.renderer = null;
    this.overlay?.remove();
    this.overlay = null;
  }
}
