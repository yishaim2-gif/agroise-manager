import type { GameState, WorldLandmark } from '../core/types';
import { LANDMARKS, ROAD_CENTERS, WORLD_HALF_SIZE } from '../data/worldData';
import { lt } from '../core/i18n';

export function drawCityMap(
  canvas: HTMLCanvasElement,
  state: GameState,
  interactiveLabels: boolean
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const toX = (wx: number) => ((wx + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * w;
  const toY = (wz: number) => ((wz + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * h;

  ctx.fillStyle = '#0d1a1f';
  ctx.fillRect(0, 0, w, h);

  // Subtle green city park base
  ctx.fillStyle = '#153129';
  ctx.fillRect(0, 0, w, h);

  // Roads
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = Math.max(4, w * 0.038);
  for (const rc of ROAD_CENTERS) {
    ctx.beginPath();
    ctx.moveTo(0, toY(rc));
    ctx.lineTo(w, toY(rc));
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(toX(rc), 0);
    ctx.lineTo(toX(rc), h);
    ctx.stroke();
  }

  // Waze-style active route line
  const wp = state.waypointLandmarkId
    ? LANDMARKS.find((l) => l.id === state.waypointLandmarkId)
    : null;
  if (wp && (!wp.secret || state.secretStadiumDiscovered)) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = Math.max(2, w * 0.012);
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(toX(state.player.x), toY(state.player.z));
    ctx.lineTo(toX(wp.x), toY(wp.z));
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Landmarks (secret stadium strictly hidden until discovered!)
  for (const lm of LANDMARKS) {
    if (lm.secret && !state.secretStadiumDiscovered) continue;
    const x = toX(lm.x);
    const y = toY(lm.z);
    const r = lm.category === 'bus' ? Math.max(3, w * 0.012) : Math.max(4.5, w * 0.019);

    ctx.fillStyle = lm.color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    if (wp && lm.id === wp.id) {
      ctx.strokeStyle = '#f2cc6c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, r + 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (interactiveLabels && lm.category !== 'bus') {
      ctx.font = `bold ${Math.max(10, Math.round(w * 0.021))}px Heebo, Outfit, Arial`;
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      const below = lm.id === 'museum' || lm.id === 'dealership' || lm.id === 'locker_room' || lm.id === 'starter_home';
      const labelY = below ? y + r + Math.max(11, w * 0.023) : y - r - 5;
      ctx.fillText(lt(lm.shortLabel, state.settings.language), x, labelY);
    }
  }

  // Player arrow
  const px = toX(state.player.x);
  const py = toY(state.player.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(state.player.rotationY);
  ctx.fillStyle = '#f2cc6c';
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5.5, 6);
  ctx.lineTo(-5.5, 6);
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
  let bestD = 18;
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
