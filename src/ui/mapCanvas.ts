import type { GameState, WorldLandmark } from '../core/types';
import { COAST_Z, LANDMARKS, ROAD_CENTERS, STUNT_RAMPS, WORLD_HALF_SIZE } from '../data/worldData';
import { lt } from '../core/i18n';

export interface MapRadarOverlay {
  policePositions?: Array<{ x: number; z: number }>;
  activeTargetPos?: { x: number; z: number; color: string } | null;
}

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
  const toX = (wx: number) => ((wx + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * w;
  const toY = (wz: number) => ((wz + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * h;

  // Land base
  ctx.fillStyle = '#122b24';
  ctx.fillRect(0, 0, w, h);

  // Mediterranean coast & golden beach
  const beachY = toY(COAST_Z);
  ctx.fillStyle = '#9c834f';
  ctx.fillRect(0, beachY, w, toY(COAST_Z + 18) - beachY);
  ctx.fillStyle = '#074066';
  ctx.fillRect(0, toY(COAST_Z + 18), w, h - toY(COAST_Z + 18));

  // Marina pier
  ctx.fillStyle = '#78502e';
  ctx.fillRect(toX(-6), beachY, Math.max(4, toX(6) - toX(-6)), toY(COAST_Z + 48) - beachY);

  // 5x5 Roads
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = Math.max(3, w * 0.025);
  for (const rc of ROAD_CENTERS) {
    ctx.beginPath();
    ctx.moveTo(0, toY(rc));
    ctx.lineTo(w, toY(rc));
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(toX(rc), 0);
    ctx.lineTo(toX(rc), toY(COAST_Z));
    ctx.stroke();
  }

  // Subtle stunt ramp triangles
  ctx.fillStyle = 'rgba(242, 204, 108, 0.72)';
  for (const r of STUNT_RAMPS) {
    const rx = toX(r.x);
    const ry = toY(r.z);
    ctx.beginPath();
    ctx.arc(rx, ry, Math.max(2, w * 0.008), 0, Math.PI * 2);
    ctx.fill();
  }

  // Active Street Race / VIP beacon route
  if (overlay?.activeTargetPos) {
    const tx = toX(overlay.activeTargetPos.x);
    const ty = toY(overlay.activeTargetPos.z);
    ctx.strokeStyle = overlay.activeTargetPos.color;
    ctx.lineWidth = Math.max(2, w * 0.014);
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(toX(state.player.x), toY(state.player.z));
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = overlay.activeTargetPos.color;
    ctx.beginPath();
    ctx.arc(tx, ty, Math.max(4, w * 0.02), 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Waze-style active landmark route line
    const wp = state.waypointLandmarkId
      ? LANDMARKS.find((l) => l.id === state.waypointLandmarkId)
      : null;
    if (wp && (!wp.secret || state.secretStadiumDiscovered)) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = Math.max(2, w * 0.011);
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
    const r = lm.category === 'bus' ? Math.max(2.2, w * 0.008) : Math.max(3.6, w * 0.014);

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
      ctx.font = `bold ${Math.max(9, Math.round(w * 0.0185))}px Heebo, Outfit, Arial`;
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      const below = lm.id === 'museum' || lm.id === 'dealership' || lm.id === 'agency_hq' || lm.id === 'starter_home';
      const rawY = below ? y + r + Math.max(11, w * 0.022) : y - r - 6;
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
      ctx.arc(toX(cop.x), toY(cop.z), Math.max(3.2, w * 0.016), 0, Math.PI * 2);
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
  ctx.moveTo(0, -7);
  ctx.lineTo(5, 5.5);
  ctx.lineTo(-5, 5.5);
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
  const wx = nx * WORLD_HALF_SIZE * 2 - WORLD_HALF_SIZE;
  const wz = ny * WORLD_HALF_SIZE * 2 - WORLD_HALF_SIZE;

  let best: WorldLandmark | null = null;
  let bestD = 22;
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
