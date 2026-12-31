import type { GameState, SaveSlotMeta } from './types';

const STORAGE_PREFIX = 'agroise_manager_save_v1_';
const BACKUP_KEY = 'agroise_manager_backup_v1';
export const CURRENT_SAVE_VERSION = 1;

export const SAVE_SLOTS = ['auto', 'slot1', 'slot2', 'slot3'] as const;
export type SaveSlotId = (typeof SAVE_SLOTS)[number];

function slotKey(slot: SaveSlotId): string {
  return `${STORAGE_PREFIX}${slot}`;
}

export function migrateSave(raw: unknown): GameState | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Partial<GameState>;
  if (!data.clock || !data.player || !Array.isArray(data.clubs) || !Array.isArray(data.players)) {
    return null;
  }
  const migrated: GameState = {
    ...(data as GameState),
    version: CURRENT_SAVE_VERSION,
    updatedAt: Date.now(),
    countryInfluence: data.countryInfluence ?? { Israel: 40, Spain: 10, England: 10, Italy: 8 },
    agencyClients: data.agencyClients ?? [],
    scoutingReports: data.scoutingReports ?? [],
    hallOfFame: data.hallOfFame ?? [],
    incomingOffers: data.incomingOffers ?? [],
    ledger: data.ledger ?? [],
    calendar: data.calendar ?? [],
    openWorld: data.openWorld ?? {
      nitroLevel: 1,
      carPaintColor: null,
      wantedStars: 0,
      stuntsLanded: 0,
      maxAirtimeSec: 0,
      topSpeedKmh: 0,
      racesWon: 0,
      collectiblesFound: 0,
      vipRidesCompleted: 0,
      streetGoalsScored: 0,
      speedTrapsTriggered: 0,
      radioStation: 'off',
    },
  };
  return migrated;
}

export function saveToSlot(state: GameState, slot: SaveSlotId): boolean {
  try {
    const payload: GameState = {
      ...state,
      version: CURRENT_SAVE_VERSION,
      updatedAt: Date.now(),
    };
    const serialized = JSON.stringify(payload);
    localStorage.setItem(slotKey(slot), serialized);
    if (slot !== 'auto') {
      localStorage.setItem(BACKUP_KEY, serialized);
    }
    return true;
  } catch (err) {
    console.warn('Save failed:', err);
    return false;
  }
}

export function loadFromSlot(slot: SaveSlotId): GameState | null {
  try {
    const raw = localStorage.getItem(slotKey(slot));
    if (!raw) return null;
    return migrateSave(JSON.parse(raw));
  } catch (err) {
    console.warn('Load failed:', err);
    return null;
  }
}

export function loadBackup(): GameState | null {
  try {
    const raw = localStorage.getItem(BACKUP_KEY);
    if (!raw) return null;
    return migrateSave(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function hasAnySave(): boolean {
  return SAVE_SLOTS.some((s) => Boolean(localStorage.getItem(slotKey(s))));
}

export function loadLatestSave(): GameState | null {
  let latest: GameState | null = null;
  for (const slot of SAVE_SLOTS) {
    const loaded = loadFromSlot(slot);
    if (loaded && loaded.started && (!latest || loaded.updatedAt > latest.updatedAt)) {
      latest = loaded;
    }
  }
  return latest;
}

export function listSaveSlots(): SaveSlotMeta[] {
  const result: SaveSlotMeta[] = [];
  for (const slot of SAVE_SLOTS) {
    const loaded = loadFromSlot(slot);
    if (!loaded) continue;
    const club = loaded.ownedClubId
      ? loaded.clubs.find((c) => c.id === loaded.ownedClubId) ?? null
      : null;
    result.push({
      slot,
      label:
        slot === 'auto'
          ? 'Autosave'
          : slot === 'slot1'
            ? 'Slot 1'
            : slot === 'slot2'
              ? 'Slot 2'
              : 'Slot 3',
      updatedAt: loaded.updatedAt,
      playerName: loaded.player.name,
      day: loaded.clock.day,
      season: loaded.clock.season,
      clubName: club ? club.name : null,
      personalCashEur: loaded.personalCashEur,
    });
  }
  return result;
}

export function deleteSlot(slot: SaveSlotId): void {
  localStorage.removeItem(slotKey(slot));
}

export function exportSaveJson(state: GameState): void {
  const payload = {
    ...state,
    version: CURRENT_SAVE_VERSION,
    updatedAt: Date.now(),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `agroise-manager-s${state.clock.season}-d${state.clock.day}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importSaveJson(file: File): Promise<GameState | null> {
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    return migrateSave(parsed);
  } catch {
    return null;
  }
}
