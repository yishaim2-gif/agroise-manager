import type { GameState, WorldLandmark } from '../core/types';
import {
  BRIDGE_END_X,
  BRIDGE_START_X,
  COAST_Z,
  LANDMARKS,
  RAANANA_CENTER_X,
  ROAD_CENTERS,
  STUNT_RAMPS,
  WORLD_EAST_LIMIT,
  WORLD_HALF_SIZE,
} from '../data/worldData';
import { lt } from '../core/i18n';

export interface MapRadarOverlay {
  policePositions?: Array<{ x: number; z: number }>;
  activeTargetPos?: { x: number; z: number; color: string } | null;
}

const MIN_X = -WORLD_HALF_SIZE;
const MAX_X = WORLD_EAST_LIMIT;
const MIN_Z = -WORLD_HALF_SIZE;
const MAX_Z = WORLD_HALF_SIZE;

export function drawCityMap(
  canvas: HTMLCanvasElement,
  state: GameState,
  interactiveLabels: boolean,
  overlay?: MapRadarOverlay
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const toX = (wx: number) => ((wx - MIN_X) / (MAX_X - MIN_X)) * w;
  const toY = (wz: number) => ((wz - MIN_Z) / (MAX_Z - MIN_Z)) * h;

  // Water channel / sea backdrop across entire world
  ctx.fillStyle = '#074066';
  ctx.fillRect(0, 0, w, h);

  // Agroise City land base (west of bridge)
  const agroiseRight = toX(BRIDGE_START_X);
  const beachY = toY(COAST_Z);
  ctx.fillStyle = '#122b24';
  ctx.fillRect(0, 0, agroiseRight, beachY);
  // Golden beach along Agroise south coast
  ctx.fillStyle = '#9c834f';
  ctx.fillRect(0, beachY, agroiseRight, toY(COAST_Z + 18) - beachY);

  // Ra'anana land mass (east of bridge)
  const raananaLeft = toX(BRIDGE_END_X);
  const raananaTop = toY(-136);
  const raananaBottom = toY(134);
  ctx.fillStyle = '#163829';
  ctx.fillRect(raananaLeft, raananaTop, w - raananaLeft, raananaBottom - raananaTop);
  // Ra'anana Park green patch & shimmering lake
  ctx.fillStyle = '#1f6f46';
  ctx.fillRect(toX(442), toY(-92), toX(512) - toX(442), toY(-14) - toY(-92));
  ctx.fillStyle = '#0ea5e9';
  ctx.beginPath();
  ctx.ellipse(toX(476), toY(-52), Math.max(4, (toX(504) - toX(448)) * 0.45), Math.max(3, (toY(-34) - toY(-70)) * 0.42), 0, 0, Math.PI * 2);
  ctx.fill();

  // Giant Suspension Bridge connecting Agroise City <-> Ra'anana
  ctx.fillStyle = '#475569';
  const brTop = toY(-9);
  const brH = Math.max(5, toY(9) - brTop);
  ctx.fillRect(agroiseRight - 2, brTop, raananaLeft - agroiseRight + 4, brH);
  ctx.strokeStyle = '#f2cc6c';
  ctx.lineWidth = Math.max(1.5, w * 0.004);
  ctx.strokeRect(agroiseRight, brTop, raananaLeft - agroiseRight, brH);
  // Bridge twin pylons
  ctx.fillStyle = '#d8ad4c';
  for (const px of [274, 350]) {
    ctx.fillRect(toX(px) - 2, brTop - 4, 4, brH + 8);
  }

  // Marina pier in Agroise City
  ctx.fillStyle = '#78502e';
  ctx.fillRect(toX(-6), beachY, Math.max(3, toX(6) - toX(-6)), toY(COAST_Z + 48) - beachY);

  // Agroise 5x5 Roads
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = Math.max(2, w * 0.015);
  for (const rc of ROAD_CENTERS) {
    ctx.beginPath();
    ctx.moveTo(0, toY(rc));
    ctx.lineTo(agroiseRight, toY(rc));
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(toX(rc), 0);
    ctx.lineTo(toX(rc), beachY);
    ctx.stroke();
  }

  // Ra'anana main roads (Ahuza Blvd + cross avenues)
  ctx.strokeStyle = '#3f4f63';
  ctx.lineWidth = Math.max(2.5, w * 0.016);
  ctx.beginPath();
  ctx.moveTo(raananaLeft, toY(0));
  ctx.lineTo(toX(638), toY(0));
  ctx.stroke();
  for (const rx of [444, RAANANA_CENTER_X, 600]) {
    ctx.beginPath();
    ctx.moveTo(toX(rx), raananaTop + 6);
    ctx.lineTo(toX(rx), raananaBottom - 6);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(raananaLeft + 8, toY(-78));
  ctx.lineTo(toX(628), toY(-78));
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(raananaLeft + 8, toY(72));
  ctx.lineTo(toX(628), toY(72));
  ctx.stroke();

  // City watermarks on full map
  if (interactiveLabels) {
    ctx.font = `800 ${Math.max(10, Math.round(w * 0.02))}px Heebo, Outfit, Arial`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(242, 204, 108, 0.35)';
    ctx.fillText(state.settings.language === 'he' ? 'א גרויסע סיטי' : 'AGROISE CITY', toX(0), toY(-192));
    ctx.fillText(state.settings.language === 'he' ? 'רעננה' : 'RA’ANANA', toX(RAANANA_CENTER_X), toY(-150));
    ctx.font = `700 ${Math.max(8, Math.round(w * 0.013))}px Heebo, Outfit, Arial`;
    ctx.fillStyle = 'rgba(242, 204, 108, 0.85)';
    ctx.fillText(state.settings.language === 'he' ? 'גשר הענק ↔' : 'GIANT BRIDGE ↔', toX((BRIDGE_START_X + BRIDGE_END_X) / 2), brTop - 8);
  }

  // Subtle stunt ramp triangles
  ctx.fillStyle = 'rgba(242, 204, 108, 0.72)';
  for (const r of STUNT_RAMPS) {
    ctx.beginPath();
    ctx.arc(toX(r.x), toY(r.z), Math.max(1.8, w * 0.006), 0, Math.PI * 2);
    ctx.fill();
  }

  // Active Street Race / VIP beacon route
  if (overlay?.activeTargetPos) {
    const tx = toX(overlay.activeTargetPos.x);
    const ty = toY(overlay.activeTargetPos.z);
    ctx.strokeStyle = overlay.activeTargetPos.color;
    ctx.lineWidth = Math.max(2, w * 0.01);
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(toX(state.player.x), toY(state.player.z));
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = overlay.activeTargetPos.color;
    ctx.beginPath();
    ctx.arc(tx, ty, Math.max(3.5, w * 0.014), 0, Math.PI * 2);
    ctx.fill();
  } else {
    const wp = state.waypointLandmarkId
      ? LANDMARKS.find((l) => l.id === state.waypointLandmarkId)
      : null;
    if (wp && (!wp.secret || state.secretStadiumDiscovered)) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = Math.max(1.8, w * 0.008);
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(toX(state.player.x), toY(state.player.z));
      ctx.lineTo(toX(wp.x), toY(wp.z));
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Landmarks (secret stadium strictly hidden until discovered!)
  const wp = state.waypointLandmarkId
    ? LANDMARKS.find((l) => l.id === state.waypointLandmarkId)
    : null;
  for (const lm of LANDMARKS) {
    if (lm.secret && !state.secretStadiumDiscovered) continue;
    const x = toX(lm.x);
    const y = toY(lm.z);
    const r = lm.category === 'bus' ? Math.max(2, w * 0.0055) : Math.max(3.2, w * 0.01);

    ctx.fillStyle = lm.color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    if (wp && lm.id === wp.id) {
      ctx.strokeStyle = '#f2cc6c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r + 3.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (interactiveLabels && lm.category !== 'bus') {
      ctx.font = `bold ${Math.max(8, Math.round(w * 0.0145))}px Heebo, Outfit, Arial`;
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      const below =
        lm.id === 'museum' ||
        lm.id === 'dealership' ||
        lm.id === 'agency_hq' ||
        lm.id === 'starter_home' ||
        lm.id === 'raanana_villas' ||
        lm.id === 'raanana_garage';
      const rawY = below ? y + r + Math.max(10, w * 0.018) : y - r - 5;
      const labelY = Math.max(14, Math.min(h - 10, rawY));
      ctx.fillText(lt(lm.shortLabel, state.settings.language), x, labelY);
    }
  }

  // Flashing police cruiser dots on radar
  if (overlay?.policePositions && overlay.policePositions.length > 0) {
    const red = Math.floor(Date.now() / 180) % 2 === 0;
    for (const cop of overlay.policePositions) {
      ctx.fillStyle = red ? '#ef4444' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(toX(cop.x), toY(cop.z), Math.max(2.6, w * 0.011), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Player arrow
  const px = toX(state.player.x);
  const py = toY(state.player.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-state.player.rotationY + Math.PI);
  ctx.fillStyle = '#f2cc6c';
  ctx.beginPath();
  ctx.moveTo(0, -6.5);
  ctx.lineTo(4.5, 5);
  ctx.lineTo(-4.5, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function hitTestMapLandmark(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  state: GameState
): WorldLandmark | null {
  const rect = canvas.getBoundingClientRect();
  const nx = (clientX - rect.left) / rect.width;
  const ny = (clientY - rect.top) / rect.height;
  const wx = nx * (MAX_X - MIN_X) + MIN_X;
  const wz = ny * (MAX_Z - MIN_Z) + MIN_Z;

  let best: WorldLandmark | null = null;
  let bestD = 32;
  for (const lm of LANDMARKS) {
    if (lm.secret && !state.secretStadiumDiscovered) continue;
    const d = Math.hypot(wx - lm.x, wz - lm.z);
    if (d < bestD) {
      bestD = d;
      best = lm;
    }
  }
  return best;
}
