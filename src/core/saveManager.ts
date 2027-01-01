import type { GameState, SaveSlotMeta } from './types';

const STORAGE_PREFIX = 'agroise_manager_save_v1_';
const PROFILE_PREFIX = 'agroise_profile_v2_';
const ACTIVE_USER_KEY = 'agroise_active_username_v2';
const PROFILES_INDEX_KEY = 'agroise_profiles_index_v2';
const BACKUP_KEY = 'agroise_manager_backup_v1';
const IDB_NAME = 'agroise_external_vault';
const IDB_STORE = 'profiles';

export const CURRENT_SAVE_VERSION = 2;

export const SAVE_SLOTS = ['auto', 'slot1', 'slot2', 'slot3'] as const;
export type SaveSlotId = (typeof SAVE_SLOTS)[number];

export interface UsernameProfileMeta {
  username: string;
  updatedAt: number;
  day: number;
  season: number;
  clubName: string;
  clubId: string | null;
  personalCashEur: number;
  actionCount: number;
}

function normalizeUser(username: string): string {
  return username.trim().toLowerCase().replace(/[^\w\u0590-\u05ff-]/g, '_') || 'guest';
}

function slotKey(slot: SaveSlotId): string {
  return `${STORAGE_PREFIX}${slot}`;
}

function idbWrite(key: string, value: string): void {
  try {
    if (typeof indexedDB === 'undefined') return;
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      try {
        const tx = req.result.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(value, key);
      } catch {
        // Ignore IDB quota/privacy errors
      }
    };
  } catch {
    // Fallback to localStorage only
  }
}

export function idbRead(key: string): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        try {
          const tx = req.result.transaction(IDB_STORE, 'readonly');
          const getReq = tx.objectStore(IDB_STORE).get(key);
          getReq.onsuccess = () => resolve(typeof getReq.result === 'string' ? getReq.result : null);
          getReq.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      };
    } catch {
      resolve(null);
    }
  });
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
    username: data.username ?? getActiveUsername() ?? 'guest',
    formation: data.formation ?? '4-3-3',
    actionLog: Array.isArray(data.actionLog) ? data.actionLog : [],
    countryInfluence: data.countryInfluence ?? { Israel: 40, Spain: 10, England: 10, Italy: 8 },
    agencyClients: data.agencyClients ?? [],
    scoutingReports: data.scoutingReports ?? [],
    hallOfFame: data.hallOfFame ?? [],
    incomingOffers: data.incomingOffers ?? [],
    ledger: data.ledger ?? [],
    calendar: data.calendar ?? [],
    openWorld: {
      nitroLevel: data.openWorld?.nitroLevel ?? 1,
      carPaintColor: data.openWorld?.carPaintColor ?? null,
      wantedStars: data.openWorld?.wantedStars ?? 0,
      stuntsLanded: data.openWorld?.stuntsLanded ?? 0,
      maxAirtimeSec: data.openWorld?.maxAirtimeSec ?? 0,
      topSpeedKmh: data.openWorld?.topSpeedKmh ?? 0,
      racesWon: data.openWorld?.racesWon ?? 0,
      collectiblesFound: data.openWorld?.collectiblesFound ?? 0,
      vipRidesCompleted: data.openWorld?.vipRidesCompleted ?? 0,
      streetGoalsScored: data.openWorld?.streetGoalsScored ?? 0,
      speedTrapsTriggered: data.openWorld?.speedTrapsTriggered ?? 0,
      radioStation: data.openWorld?.radioStation ?? 'off',
      visitedRaanana: data.openWorld?.visitedRaanana ?? false,
      fifaWins: data.openWorld?.fifaWins ?? 0,
      fifaGoals: data.openWorld?.fifaGoals ?? 0,
    },
  };
  return migrated;
}

export function getActiveUsername(): string {
  try {
    return localStorage.getItem(ACTIVE_USER_KEY) || '';
  } catch {
    return '';
  }
}

export function setActiveUsername(username: string): void {
  try {
    localStorage.setItem(ACTIVE_USER_KEY, username.trim());
  } catch {
    // ignore
  }
}

export function listUsernameProfiles(): UsernameProfileMeta[] {
  try {
    const raw = localStorage.getItem(PROFILES_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveForUsername(state: GameState, usernameOverride?: string): boolean {
  const user = (usernameOverride ?? state.username ?? getActiveUsername() ?? 'guest').trim() || 'guest';
  const norm = normalizeUser(user);
  state.username = user;
  setActiveUsername(user);
  try {
    const payload: GameState = {
      ...state,
      username: user,
      version: CURRENT_SAVE_VERSION,
      updatedAt: Date.now(),
    };
    const serialized = JSON.stringify(payload);
    localStorage.setItem(`${PROFILE_PREFIX}${norm}`, serialized);
    idbWrite(`${PROFILE_PREFIX}${norm}`, serialized);

    // Update profile directory index
    const index = listUsernameProfiles().filter((p) => normalizeUser(p.username) !== norm);
    const club = state.ownedClubId ? state.clubs.find((c) => c.id === state.ownedClubId) : null;
    index.unshift({
      username: user,
      updatedAt: payload.updatedAt,
      day: state.clock.day,
      season: state.clock.season,
      clubName: club ? club.name.he : 'ללא מועדון',
      clubId: club?.id ?? null,
      personalCashEur: state.personalCashEur,
      actionCount: state.actionLog?.length ?? 0,
    });
    localStorage.setItem(PROFILES_INDEX_KEY, JSON.stringify(index.slice(0, 24)));
    return true;
  } catch (err) {
    console.warn('Profile save failed:', err);
    return false;
  }
}

export function loadForUsername(username: string): GameState | null {
  const norm = normalizeUser(username);
  try {
    const raw = localStorage.getItem(`${PROFILE_PREFIX}${norm}`);
    if (!raw) return null;
    const loaded = migrateSave(JSON.parse(raw));
    if (loaded) setActiveUsername(loaded.username ?? username);
    return loaded;
  } catch {
    return null;
  }
}

export async function loadForUsernameAsync(username: string): Promise<GameState | null> {
  const sync = loadForUsername(username);
  if (sync) return sync;
  const norm = normalizeUser(username);
  const raw = await idbRead(`${PROFILE_PREFIX}${norm}`);
  if (!raw) return null;
  try {
    const loaded = migrateSave(JSON.parse(raw));
    if (loaded) {
      localStorage.setItem(`${PROFILE_PREFIX}${norm}`, raw);
      setActiveUsername(loaded.username ?? username);
    }
    return loaded;
  } catch {
    return null;
  }
}

export function deleteUsernameProfile(username: string): void {
  const norm = normalizeUser(username);
  localStorage.removeItem(`${PROFILE_PREFIX}${norm}`);
  const next = listUsernameProfiles().filter((p) => normalizeUser(p.username) !== norm);
  localStorage.setItem(PROFILES_INDEX_KEY, JSON.stringify(next));
}

export function recordUserAction(state: GameState, text: string): void {
  if (!state.actionLog) state.actionLog = [];
  state.actionLog.unshift({
    ts: Date.now(),
    day: state.clock.day,
    text,
  });
  if (state.actionLog.length > 80) state.actionLog.pop();
  saveForUsername(state);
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
    if (state.username) {
      saveForUsername(state, state.username);
    }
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
  if (listUsernameProfiles().length > 0) return true;
  return SAVE_SLOTS.some((s) => Boolean(localStorage.getItem(slotKey(s))));
}

export function loadLatestSave(): GameState | null {
  const activeUser = getActiveUsername();
  if (activeUser) {
    const p = loadForUsername(activeUser);
    if (p && p.started) return p;
  }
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
  a.download = `agroise-${normalizeUser(state.username || 'player')}-s${state.clock.season}-d${state.clock.day}.json`;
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
