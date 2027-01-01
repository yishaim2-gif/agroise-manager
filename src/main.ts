import './styles/main.css';
import type { Currency, GameState, Language, LocalizedText, PhoneAppId, RadioStation, StartPath, WorldLandmark } from './core/types';
import {
  UI,
  formatClock,
  formatWeekday,
  getWeatherLabel,
  isWednesdaySecretWindow,
  lt,
} from './core/i18n';
import { formatMoney } from './core/currency';
import { SoundEngine } from './core/audio';
import {
  getActiveUsername,
  hasAnySave,
  listUsernameProfiles,
  loadForUsername,
  loadLatestSave,
  recordUserAction,
  saveForUsername,
  saveToSlot,
  setActiveUsername,
} from './core/saveManager';
import { GARAGE_PAINT_SWATCHES, LANDMARKS, STARTER_CLUB_OPTIONS, createNewGameState } from './data/worldData';
import { getClubCrestSvg } from './data/clubCrests';
import {
  advanceGameTime,
  getNextPlayerFixture,
  getOwnedClub,
  markLandmarkVisited,
  resolveCrisis,
  type SimToast,
} from './game/simulation';
import { AgroiseWorld3D, type WorldTelemetry } from './game/world3d';
import { FifaMatch3D } from './game/fifaMatch3d';
import { drawCityMap } from './ui/mapCanvas';
import { PhoneOverlay } from './ui/phoneUI';
import { MatchdayViewer } from './ui/matchdayUI';

const SUIT_COLORS = ['#1e3a5f', '#0f172a', '#065f46', '#7c2d12', '#78350f'];
const RADIO_ORDER: RadioStation[] = ['off', 'stadium', 'chill', 'synth'];
const RADIO_LABELS: Record<RadioStation, string> = {
  off: 'OFF',
  stadium: '🏟️ Stadium',
  chill: '🌴 Chill',
  synth: '⚡ Synth',
};

class AgroiseApp {
  private root: HTMLElement;
  private worldWrap!: HTMLElement;
  private hudLayer!: HTMLElement;
  private toastStack!: HTMLElement;
  private world!: AgroiseWorld3D;
  private phone!: PhoneOverlay;
  private matchViewer = new MatchdayViewer();
  private fifaMatch = new FifaMatch3D();
  private audio = new SoundEngine();
  private state: GameState;
  private titleEl: HTMLElement | null = null;
  private busEl: HTMLElement | null = null;
  private garageEl: HTMLElement | null = null;
  private crisisEl: HTMLElement | null = null;
  private controlsEl: HTMLElement | null = null;
  private promptEl: HTMLButtonElement | null = null;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private lastInteractLabel: string | null = null;
  private lastInteractSub: string | undefined;
  private lastTelemetry: WorldTelemetry | null = null;
  private clockTimer: number | null = null;
  private autosaveTimer: number | null = null;

  constructor() {
    this.root = document.getElementById('app')!;
    this.state = createNewGameState({
      playerName: 'בעלים',
      startPath: 'club-owner',
      chosenClubId: 'ironi_tiberias',
      language: 'he',
      currency: 'EUR',
      suitColor: SUIT_COLORS[0],
    });
    this.state.started = false;
    this.applyDirection();

    this.root.innerHTML = `
      <div id="world-canvas-wrap"></div>
      <div id="hud-layer" class="hud-layer" style="display:none;"></div>
      <div id="toast-stack" class="toast-stack"></div>
    `;
    this.worldWrap = document.getElementById('world-canvas-wrap')!;
    this.hudLayer = document.getElementById('hud-layer')!;
    this.toastStack = document.getElementById('toast-stack')!;

    this.world = new AgroiseWorld3D(this.worldWrap, this.state, {
      onInteractPrompt: (label, sub) => this.updateInteractPrompt(label, sub),
      onEnterLandmark: (lm) => this.handleLandmarkInteract(lm),
      onExitInterior: () => this.showToast({ kind: 'info', text: { he: 'יצאת לרחוב', en: 'Returned to street' } }),
      onInteriorAction: (interior) => {
        const map: Record<string, PhoneAppId> = {
          chairman_office: 'club',
          locker_room: 'club',
          residence: 'residences',
          vip_cafe: 'contacts',
          museum: 'hall',
          agency_hq: 'agency',
        };
        this.openPhone(map[interior] ?? 'club');
      },
      onToggleVehicle: () => {
        const entered = this.world.toggleVehicleMount();
        this.audio.unlock();
        this.audio.playTone(entered ? 240 : 180, 0.14, 'triangle', 0.06);
        this.refreshHUD();
      },
      onFootstep: (sprinting) => this.audio.playFootstep(sprinting),
      onJump: () => this.audio.playJump(),
      onEngineUpdate: (active, ratio) => this.audio.updateEngine(active, ratio),
      onHeliUpdate: (active, ratio) => this.audio.updateHeli(active, ratio),
      onDriftUpdate: (active) => this.audio.updateDrift(active),
      onNitroUpdate: (active) => this.audio.updateNitro(active),
      onSirenUpdate: (active) => this.audio.updateSiren(active),
      onHorn: () => {
        this.audio.unlock();
        this.audio.playHorn();
      },
      onCycleRadio: () => this.cycleRadio(),
      onRewardEvent: (cashEur, repDelta, banner, kind) => this.handleRewardEvent(cashEur, repDelta, banner, kind),
      onOpenGarage: () => this.showTurboGarage(),
      onThunder: () => this.audio.playThunder(),
      onFirework: () => this.audio.playFirework(),
      onCannon: () => this.audio.playCannon(),
      onTelemetry: (t) => this.updateTelemetryHUD(t),
    });

    this.phone = new PhoneOverlay(this.state, {
      onClose: () => this.refreshHUD(),
      onToast: (t) => this.showToast(t),
      onStateChanged: () => this.onStateUpdated(),
      onStartMatch: () => this.startMatchday(),
      onStartFifaMatch: () => this.startFifaMatch(),
      onTeleport: (lmId) => {
        this.world.teleportNear(lmId);
        this.audio.playTone(360, 0.18, 'sine', 0.05);
        this.refreshHUD();
      },
      onLoadState: (newState) => this.loadGameState(newState),
      onSoundChange: () => {
        this.audio.setMuted(this.state.settings.muted);
        this.audio.setVolume(this.state.settings.volume);
      },
    });

    this.bindGlobalKeys();
    this.showTitleScreen();
  }

  private applyDirection(): void {
    document.documentElement.lang = this.state.settings.language;
    document.documentElement.dir = this.state.settings.language === 'he' ? 'rtl' : 'ltr';
  }

  private bindGlobalKeys(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.state.started) return;
      if (e.code === 'Tab' || e.code === 'KeyP' || e.code === 'KeyI') {
        e.preventDefault();
        if (this.phone.isOpen()) this.phone.close();
        else this.openPhone(e.code === 'KeyI' ? 'inventory' : 'messages');
      } else if (e.code === 'KeyM') {
        this.openPhone('map');
      } else if (e.code === 'Escape') {
        if (this.phone.isOpen()) this.phone.close();
        if (this.garageEl) { this.garageEl.remove(); this.garageEl = null; }
        if (this.busEl) { this.busEl.remove(); this.busEl = null; }
        if (this.controlsEl) { this.controlsEl.remove(); this.controlsEl = null; }
      } else if (e.code === 'Digit1') this.openPhone('messages');
      else if (e.code === 'Digit2') this.openPhone('map');
      else if (e.code === 'Digit3') this.openPhone('missions');
      else if (e.code === 'Digit4') this.openPhone('club');
      else if (e.code === 'Digit5') this.openPhone('inventory');
      else if (e.code === 'Digit6') this.openPhone('goals');
    });
  }

  private cycleRadio(): void {
    this.audio.unlock();
    const cur = this.state.openWorld.radioStation;
    const next = RADIO_ORDER[(RADIO_ORDER.indexOf(cur) + 1) % RADIO_ORDER.length];
    this.state.openWorld.radioStation = next;
    this.audio.setRadioStation(next);
    const chip = this.hudLayer.querySelector('#hud-radio-btn');
    if (chip) chip.textContent = `📻 ${RADIO_LABELS[next]}`;
    this.showEventPopup(
      { he: `📻 רדיו: ${RADIO_LABELS[next]}`, en: `📻 Radio: ${RADIO_LABELS[next]}` },
      'checkpoint'
    );
  }

  private handleRewardEvent(
    cashEur: number,
    repDelta: number,
    banner: LocalizedText,
    kind: 'collect' | 'stunt' | 'flash' | 'checkpoint' | 'goal' | 'busted' | 'wanted' | 'evade'
  ): void {
    if (cashEur !== 0) {
      this.state.personalCashEur += cashEur;
      this.state.ledger.unshift({
        id: `ow_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        account: 'personal',
        amountEur: cashEur,
        label: banner,
        day: this.state.clock.day,
      });
      if (this.state.ledger.length > 60) this.state.ledger.pop();
    }
    if (repDelta !== 0) {
      this.state.reputation = Math.max(0, Math.min(100, this.state.reputation + repDelta));
    }

    if (kind === 'collect') this.audio.playCollect();
    else if (kind === 'stunt') this.audio.playStunt();
    else if (kind === 'flash') this.audio.playFlash();
    else if (kind === 'checkpoint') this.audio.playCheckpoint();
    else if (kind === 'goal') this.audio.playGoalRoar();
    else if (kind === 'busted') this.audio.playBusted();
    else if (kind === 'evade') this.audio.playMissionComplete();
    else if (kind === 'wanted') this.audio.playCrisisRing();

    this.showEventPopup(banner, kind);
    recordUserAction(this.state, lt(banner, this.state.settings.language));
    this.refreshHUD();
  }

  private showEventPopup(text: LocalizedText, kind: string): void {
    const existing = document.querySelectorAll('.event-popup');
    if (existing.length > 2) existing[0].remove();
    const div = document.createElement('div');
    div.className = `event-popup ${kind}`;
    div.textContent = lt(text, this.state.settings.language);
    document.body.appendChild(div);
    setTimeout(() => div.remove(), 2600);
  }

  private showTitleScreen(): void {
    let startPath: StartPath = 'club-owner';
    let chosenClubId = 'maccabi_ta';
    let lang: Language = this.state.settings.language;
    let cur: Currency = this.state.settings.currency;
    let suit = SUIT_COLORS[0];
    let nameVal = lang === 'he' ? 'יו״ר צעיר' : 'Young Chairman';
    let usernameVal = getActiveUsername() || '';
    const hasSave = hasAnySave();
    const savedProfiles = listUsernameProfiles();

    const el = document.createElement('div');
    el.className = 'title-overlay';
    const drawTitle = () => {
      document.documentElement.lang = lang;
      document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
      el.innerHTML = `
        <div class="title-card">
          <div class="row-between">
            <div class="brand-eyebrow">${lt(UI.titleSub, lang)}</div>
            <div style="display:flex;gap:6px;">
              <button class="btn ${lang === 'he' ? 'btn-primary' : ''}" id="t-he">עברית</button>
              <button class="btn ${lang === 'en' ? 'btn-primary' : ''}" id="t-en">EN</button>
              <button class="btn ${cur === 'EUR' ? 'btn-gold' : ''}" id="t-eur">€</button>
              <button class="btn ${cur === 'ILS' ? 'btn-gold' : ''}" id="t-ils">₪</button>
            </div>
          </div>
          <h1>${lt(UI.titleMain, lang)}</h1>
          <p class="title-tagline">${lang === 'he' ? '2 ערים (א גרויסע סיטי + רעננה בגשר הענק), מטוס סילון, מסוק, 8 ניידות משטרה, 14 קבוצות ליגת העל עם סמלים, כדורגל 3D FIFA מלא ושמירה לפי שם משתמש ללא הרשמה!' : '2 Cities (Agroise + Ra’anana via Giant Bridge), private jet, helicopter, 8 police cruisers, all 14 Israeli Premier League clubs + crests, full 3D FIFA match & username vault!'}</p>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;">
            <div>
              <label class="field-label">${lang === 'he' ? 'שם משתמש (שמירה ללא הרשמה)' : 'Username (No Signup Save)'}</label>
              <input class="text-input" id="t-username" value="${usernameVal}" placeholder="${lang === 'he' ? 'לדוגמה: yishai' : 'e.g. player1'}" maxlength="24" />
            </div>
            <div>
              <label class="field-label">${lang === 'he' ? 'שם הדמות שלך' : 'Your Character Name'}</label>
              <input class="text-input" id="t-name" value="${nameVal}" maxlength="28" />
            </div>
          </div>

          ${
            savedProfiles.length > 0
              ? `<div style="margin-bottom:12px;">
                  <label class="field-label">${lang === 'he' ? 'טען משתמש שמור בלחיצה אחת:' : 'Quick-load saved username:'}</label>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    ${savedProfiles
                      .slice(0, 6)
                      .map((p) => `<button class="btn btn-gold" data-quick-user="${p.username}">👤 ${p.username} (D${p.day})</button>`)
                      .join('')}
                  </div>
                </div>`
              : ''
          }

          <label class="field-label">${lang === 'he' ? 'בחר מסלול התחלה' : 'Choose Starting Path'}</label>
          <div class="path-grid">
            <button class="path-btn ${startPath === 'self-made' ? 'active' : ''}" id="t-self">
              <strong>🚀 ${lang === 'he' ? 'דרך עצמאית (בלי מועדון)' : 'Self-Made (No Club)'}</strong>
              <span>${lang === 'he' ? 'תתחיל ברחוב, בנה עסקים והון ורכוש מועדון בכוחות עצמך.' : 'Start independent, grow businesses, and buy a struggling club.'}</span>
            </button>
            <button class="path-btn ${startPath === 'club-owner' ? 'active' : ''}" id="t-owner">
              <strong>👑 ${lang === 'he' ? 'התחל כבעל מועדון' : 'Start as Club Owner'}</strong>
              <span>${lang === 'he' ? 'קבל שליטה מיידית על כל אחת מ־14 קבוצות ליגת העל!' : 'Immediate command of any of the 14 Israeli Premier League clubs!'}</span>
            </button>
          </div>

          ${
            startPath === 'club-owner'
              ? `<div style="margin-bottom:14px;">
                   <label class="field-label">${lang === 'he' ? 'בחר מועדון פתיחה (כל 14 קבוצות ליגת העל)' : 'Starter Club (All 14 Israeli Premier League Clubs)'}</label>
                   <div style="display:flex;align-items:center;gap:12px;">
                     <div id="t-club-crest" style="display:flex;align-items:center;justify-content:center;width:54px;height:58px;border-radius:10px;background:rgba(15,23,42,0.75);border:1px solid rgba(255,255,255,0.14);flex-shrink:0;">
                       ${getClubCrestSvg(chosenClubId, 42)}
                     </div>
                     <select class="select-input" id="t-club" style="flex:1;">
                       ${STARTER_CLUB_OPTIONS.map((o) => `<option value="${o.id}" ${o.id === chosenClubId ? 'selected' : ''}>${lt(o.label, lang)}</option>`).join('')}
                     </select>
                   </div>
                 </div>`
              : ''
          }

          <div style="margin-bottom:18px;">
            <label class="field-label">${lang === 'he' ? 'צבע חליפת הבעלים' : 'Chairman Suit Color'}</label>
            <div class="suit-swatches">
              ${SUIT_COLORS.map((c) => `<button class="swatch ${c === suit ? 'active' : ''}" data-suit="${c}" style="background:${c};" aria-label="suit color"></button>`).join('')}
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:8px;">
            <button class="btn btn-primary btn-lg" id="t-start">▶ ${lang === 'he' ? 'התחל לשחק בעולם הפתוח' : 'Enter the Open World'}</button>
            ${hasSave ? `<button class="btn btn-gold btn-lg" id="t-continue">↺ ${lang === 'he' ? 'המשך מהשמירה האחרונה' : 'Continue Saved Game'}</button>` : ''}
          </div>
          <p style="margin-top:12px;font-size:11px;color:var(--text-muted);text-align:center;">
            ${lang === 'he' ? 'WASD תנועה · E כניסה/טיסה/מטוס · F רכב · Shift ניטרו · C דריפט · V זימון · T מרוץ · G זיקוקים · L תותח · מזרחה = גשר הענק לרעננה!' : 'WASD Move · E Enter/Jet/Heli · F Vehicle · Shift Nitro · C Drift · V Summon · T Race · G Fireworks · L Cannon · East = Giant Bridge to Ra’anana!'}
          </p>
        </div>
      `;

      el.querySelector('#t-username')?.addEventListener('input', (ev) => { usernameVal = (ev.target as HTMLInputElement).value; });
      el.querySelector('#t-name')?.addEventListener('input', (ev) => { nameVal = (ev.target as HTMLInputElement).value; });
      el.querySelector('#t-he')?.addEventListener('click', () => { lang = 'he'; drawTitle(); });
      el.querySelector('#t-en')?.addEventListener('click', () => { lang = 'en'; drawTitle(); });
      el.querySelector('#t-eur')?.addEventListener('click', () => { cur = 'EUR'; drawTitle(); });
      el.querySelector('#t-ils')?.addEventListener('click', () => { cur = 'ILS'; drawTitle(); });
      el.querySelector('#t-self')?.addEventListener('click', () => { startPath = 'self-made'; drawTitle(); });
      el.querySelector('#t-owner')?.addEventListener('click', () => { startPath = 'club-owner'; drawTitle(); });
      el.querySelector('#t-club')?.addEventListener('change', (ev) => {
        chosenClubId = (ev.target as HTMLSelectElement).value;
        const crestWrap = el.querySelector('#t-club-crest');
        if (crestWrap) crestWrap.innerHTML = getClubCrestSvg(chosenClubId, 42);
      });
      el.querySelectorAll<HTMLButtonElement>('[data-quick-user]').forEach((b) =>
        b.addEventListener('click', () => {
          const u = b.dataset.quickUser!;
          const loaded = loadForUsername(u);
          if (loaded) {
            setActiveUsername(u);
            this.beginGame(loaded);
          }
        })
      );
      el.querySelectorAll<HTMLButtonElement>('[data-suit]').forEach((b) =>
        b.addEventListener('click', () => { suit = b.dataset.suit!; drawTitle(); })
      );
      el.querySelector('#t-start')?.addEventListener('click', () => {
        const finalUser = usernameVal.trim() || nameVal.trim() || 'guest';
        setActiveUsername(finalUser);
        const existing = loadForUsername(finalUser);
        const ns = createNewGameState({
          playerName: nameVal,
          username: finalUser,
          startPath,
          chosenClubId,
          language: lang,
          currency: cur,
          suitColor: suit,
        });
        saveForUsername(ns, finalUser);
        if (existing && usernameVal.trim()) {
          // Keep user-requested fresh start while saving under chosen username
          recordUserAction(ns, `התחלת שמירה חדשה עבור ${finalUser}`);
        }
        this.beginGame(ns);
      });
      el.querySelector('#t-continue')?.addEventListener('click', () => {
        const loaded = loadLatestSave();
        if (loaded) this.beginGame(loaded);
      });
    };

    drawTitle();
    document.body.appendChild(el);
    this.titleEl = el;
  }

  private beginGame(newState: GameState): void {
    this.audio.unlock();
    this.titleEl?.remove();
    this.titleEl = null;
    this.state = newState;
    if (this.state.username) setActiveUsername(this.state.username);
    this.applyDirection();
    this.audio.setRadioStation(this.state.openWorld.radioStation);
    this.world.syncState(this.state);
    this.phone.updateState(this.state);
    this.world.setTitleMode(false);
    this.hudLayer.style.display = 'block';
    this.renderHUD();
    this.startLoops();
    this.showToast({
      kind: 'success',
      text: {
        he: `ברוך הבא ${this.state.player.name} (${this.state.username || 'guest'})! גשר הענק לרעננה פתוח במזרח.`,
        en: `Welcome ${this.state.player.name} (${this.state.username || 'guest'})! Giant Bridge to Ra’anana is open east.`,
      },
    });
  }

  private loadGameState(newState: GameState): void {
    this.state = newState;
    if (this.state.username) setActiveUsername(this.state.username);
    this.applyDirection();
    this.audio.setRadioStation(this.state.openWorld.radioStation);
    this.world.syncState(this.state);
    this.phone.updateState(this.state);
    this.phone.close();
    this.renderHUD();
    this.showToast({ kind: 'success', text: { he: 'השמירה נטענה בהצלחה!', en: 'Save loaded!' } });
  }

  private startLoops(): void {
    if (this.clockTimer) clearInterval(this.clockTimer);
    if (this.autosaveTimer) clearInterval(this.autosaveTimer);
    this.clockTimer = window.setInterval(() => {
      if (!this.state.started || this.phone.isOpen()) return;
      advanceGameTime(this.state, 2).forEach((t) => this.showToast(t));
      if (this.state.pendingCrisis && !this.crisisEl) this.showCrisisModal();
      this.refreshHUD();
      this.updateAmbience();
    }, 1000);
    this.autosaveTimer = window.setInterval(() => {
      if (this.state.started) {
        saveToSlot(this.state, 'auto');
        saveForUsername(this.state, this.state.username || this.state.player.name || 'guest');
      }
    }, 25_000);
  }

  private updateAmbience(): void {
    if (this.state.player.interior !== 'none') this.audio.updateAmbience('interior');
    else if (this.state.clock.weather === 'rain') this.audio.updateAmbience('rain');
    else if (this.state.player.z > 130) this.audio.updateAmbience('beach');
    else if (Math.hypot(this.state.player.x + 30, this.state.player.z + 32) < 38) this.audio.updateAmbience('stadium');
    else if (Math.hypot(this.state.player.x + 100, this.state.player.z + 94) < 32) this.audio.updateAmbience('secret');
    else this.audio.updateAmbience('city');
  }

  private renderHUD(): void {
    const s = this.state;
    const lang = s.settings.language;
    const cur = s.settings.currency;
    const club = getOwnedClub(s);
    const unread = s.messages.filter((m) => !m.read).length;
    const mission = s.missions.find((m) => m.id === s.trackedMissionId && m.status === 'active');

    const touchCls =
      s.settings.touchControls === 'on'
        ? 'touch-controls active'
        : s.settings.touchControls === 'auto'
          ? 'touch-controls auto-enabled'
          : 'touch-controls';

    this.hudLayer.innerHTML = `
      <div class="hud-top">
        <div class="hud-cluster">
          <div class="hud-pill" id="hud-clock">
            ${formatWeekday(s.clock.day, lang)} · ${formatClock(s.clock.hour, s.clock.minute)}
            <small>${getWeatherLabel(s.clock.weather, lang)}</small>
          </div>
          <div class="hud-pill gold">
            <small>${lt(UI.personalCash, lang)}</small>
            <span id="hud-p-cash">${formatMoney(s.personalCashEur, cur, true, lang)}</span>
          </div>
          <div class="hud-pill emerald">
            <small>${club ? club.shortCode : lt(UI.clubCash, lang)}</small>
            <span id="hud-c-cash">${club ? formatMoney(club.budgetEur, cur, true, lang) : lt(UI.noClub, lang)}</span>
          </div>
          <button class="hud-pill" id="hud-user-btn" style="cursor:pointer;" title="${lang === 'he' ? 'החלף שם משתמש / יומן פעולות' : 'Username Vault & Log'}">👤 ${s.username || s.player.name}</button>
          <button class="hud-pill" id="hud-radio-btn" style="cursor:pointer;">📻 ${RADIO_LABELS[s.openWorld.radioStation]}</button>
          <button class="hud-pill" id="hud-mute" style="cursor:pointer;">${s.settings.muted ? '🔇' : '🔊'}</button>
          <button class="hud-pill" id="hud-help" style="cursor:pointer;">?</button>
          <button class="hud-pill" id="hud-lang" style="cursor:pointer;">${lang === 'he' ? 'EN' : 'עב'}</button>
        </div>

        <div class="minimap-wrap">
          <div class="wanted-bar" id="hud-wanted" style="display:none;"></div>
          <div class="minimap-box" id="hud-minimap-btn" title="${lang === 'he' ? 'פתח מפת Waze (שתי הערים)' : 'Open Dual-City Waze Map'}" style="width:196px;height:106px;">
            <canvas id="hud-minimap" width="196" height="106"></canvas>
          </div>
          <div class="gta-quick-bar">
            <button class="quick-chip" id="qc-raanana">🌉 ${lang === 'he' ? 'רעננה' : 'Ra’anana'}</button>
            <button class="quick-chip" id="qc-fifa">🎮 FIFA 3D</button>
            <button class="quick-chip" id="qc-car">🚗 ${lang === 'he' ? 'רכב' : 'Car'} (V)</button>
            <button class="quick-chip" id="qc-race">🏁 ${lang === 'he' ? 'מרוץ' : 'Race'} (T)</button>
            <button class="quick-chip" id="qc-vip">🚕 VIP</button>
            <button class="quick-chip" id="qc-heli">🚁 ${lang === 'he' ? 'מסוק' : 'Heli'}</button>
            <button class="quick-chip" id="qc-fw">🎆 (G)</button>
            <button class="quick-chip" id="qc-cannon">💥 (L)</button>
            <button class="quick-chip" id="qc-sunset" title="Vice Sunset">🌅</button>
            <button class="quick-chip" id="qc-noon" title="Noon">☀️</button>
            <button class="quick-chip" id="qc-night" title="Neon Night">🌃</button>
            <button class="quick-chip" id="qc-storm" title="Storm & Lightning">⛈️</button>
          </div>
        </div>
      </div>

      <div class="activity-banner" id="hud-activity" style="display:none;"></div>

      ${
        mission
          ? `<div class="mission-chip" id="hud-mission-chip">
               <strong>🎯 ${lt(mission.title, lang)}</strong>
               <span>${lt(mission.actionHint, lang)}</span>
             </div>`
          : ''
      }

      <div class="speedo-panel" id="hud-speedo" style="display:none;">
        <div class="row-between">
          <span class="tag gold" id="spd-mode">CAR</span>
          <span style="font-size:11px;color:#7dd3fc;" id="spd-alt"></span>
        </div>
        <div class="speedo-value"><span id="spd-val">0</span><small>km/h</small></div>
        <div class="nitro-bar"><div class="nitro-fill" id="spd-nitro" style="width:100%;"></div></div>
      </div>

      <button class="interact-prompt" id="hud-interact" style="display:none;"></button>

      <div class="${touchCls}" id="hud-touch">
        <div class="joystick-base" id="joy-base">
          <div class="joystick-knob" id="joy-knob"></div>
        </div>
        <div class="touch-actions">
          <button class="touch-btn" id="t-btn-e">E</button>
          <button class="touch-btn" id="t-btn-jump">⬆</button>
          <button class="touch-btn" id="t-btn-car">🚗</button>
          <button class="touch-btn" id="t-btn-run">NITRO</button>
          <button class="touch-btn" id="t-btn-drift">DRIFT</button>
          <button class="touch-btn" id="t-btn-horn">📣</button>
        </div>
      </div>

      <nav class="hotbar" aria-label="Quick Hotbar">
        <button class="hotbar-slot" data-hb="messages"><span class="keycap">1</span>💬<span>${lang === 'he' ? 'טלפון' : 'Phone'}</span>${unread > 0 ? `<span class="badge">${unread}</span>` : ''}</button>
        <button class="hotbar-slot" data-hb="map"><span class="keycap">2</span>🗺️<span>${lang === 'he' ? 'מפה' : 'Map'}</span></button>
        <button class="hotbar-slot" data-hb="missions"><span class="keycap">3</span>🎯<span>${lang === 'he' ? 'משימות' : 'Quests'}</span></button>
        <button class="hotbar-slot" data-hb="club"><span class="keycap">4</span>⚽<span>${lang === 'he' ? 'מועדון' : 'Club'}</span></button>
        <button class="hotbar-slot" data-hb="inventory"><span class="keycap">5</span>🎒<span>${lang === 'he' ? 'מלאי' : 'Items'}</span></button>
        <button class="hotbar-slot" data-hb="goals"><span class="keycap">6</span>🏆<span>GOALS</span></button>
      </nav>
    `;

    this.promptEl = this.hudLayer.querySelector('#hud-interact');
    this.minimapCanvas = this.hudLayer.querySelector('#hud-minimap');
    if (this.minimapCanvas) drawCityMap(this.minimapCanvas, s, false);

    this.hudLayer.querySelector('#hud-minimap-btn')?.addEventListener('click', () => this.openPhone('map'));
    this.hudLayer.querySelector('#hud-user-btn')?.addEventListener('click', () => this.openPhone('saves'));
    this.hudLayer.querySelector('#hud-mission-chip')?.addEventListener('click', () => this.openPhone('missions'));
    this.hudLayer.querySelector('#hud-radio-btn')?.addEventListener('click', () => this.cycleRadio());
    this.hudLayer.querySelector('#hud-help')?.addEventListener('click', () => this.toggleControlsDrawer());
    this.hudLayer.querySelector('#qc-raanana')?.addEventListener('click', () => {
      this.world.teleportNear('raanana_ahuza');
      recordUserAction(this.state, 'מעבר מהיר לרעננה דרך הגשר הענק');
      this.showToast({ kind: 'success', text: { he: '🌉 הגעת לרעננה! פארק רעננה, שדרות אחוזה ואצטדיון לויטה סביבך.', en: '🌉 Welcome to Ra’anana! Park, Ahuza Blvd & Levita Stadium await.' } });
      this.refreshHUD();
    });
    this.hudLayer.querySelector('#qc-fifa')?.addEventListener('click', () => this.startFifaMatch());
    this.hudLayer.querySelector('#qc-car')?.addEventListener('click', () => this.world.summonCar());
    this.hudLayer.querySelector('#qc-race')?.addEventListener('click', () => this.world.startStreetRace());
    this.hudLayer.querySelector('#qc-vip')?.addEventListener('click', () => this.world.startVipRide());
    this.hudLayer.querySelector('#qc-heli')?.addEventListener('click', () => {
      this.world.teleportNear('helipad');
      this.showToast({ kind: 'info', text: { he: 'הגעת למנחת! לחץ E כדי להמריא.', en: 'Arrived at Helipad! Press E to fly.' } });
    });
    this.hudLayer.querySelector('#qc-fw')?.addEventListener('click', () => this.world.launchFireworksShow());
    this.hudLayer.querySelector('#qc-cannon')?.addEventListener('click', () => this.world.fireGoldenCannon());
    this.hudLayer.querySelector('#qc-sunset')?.addEventListener('click', () => { this.world.setAtmospherePreset('sunset'); this.refreshHUD(); });
    this.hudLayer.querySelector('#qc-noon')?.addEventListener('click', () => { this.world.setAtmospherePreset('noon'); this.refreshHUD(); });
    this.hudLayer.querySelector('#qc-night')?.addEventListener('click', () => { this.world.setAtmospherePreset('night'); this.refreshHUD(); });
    this.hudLayer.querySelector('#qc-storm')?.addEventListener('click', () => { this.world.setAtmospherePreset('storm'); this.refreshHUD(); });
    this.hudLayer.querySelector('#hud-mute')?.addEventListener('click', () => {
      this.state.settings.muted = !this.state.settings.muted;
      this.audio.setMuted(this.state.settings.muted);
      this.renderHUD();
    });
    this.hudLayer.querySelector('#hud-lang')?.addEventListener('click', () => {
      this.state.settings.language = this.state.settings.language === 'he' ? 'en' : 'he';
      this.applyDirection();
      this.world.syncState(this.state);
      this.renderHUD();
    });
    this.promptEl?.addEventListener('click', () => this.world.triggerInteract());
    this.hudLayer.querySelectorAll<HTMLButtonElement>('[data-hb]').forEach((b) =>
      b.addEventListener('click', () => this.openPhone(b.dataset.hb as PhoneAppId))
    );

    this.bindTouchControls();
    this.updateInteractPrompt(this.lastInteractLabel, this.lastInteractSub);
    if (this.lastTelemetry) this.updateTelemetryHUD(this.lastTelemetry);
  }

  private updateTelemetryHUD(t: WorldTelemetry): void {
    this.lastTelemetry = t;
    const speedo = this.hudLayer.querySelector('#hud-speedo') as HTMLElement | null;
    if (speedo) {
      if (t.mode === 'foot') {
        speedo.style.display = 'none';
      } else {
        speedo.style.display = 'flex';
        const val = this.hudLayer.querySelector('#spd-val');
        const nitro = this.hudLayer.querySelector('#spd-nitro') as HTMLElement | null;
        const modeEl = this.hudLayer.querySelector('#spd-mode');
        const altEl = this.hudLayer.querySelector('#spd-alt');
        if (val) val.textContent = String(t.speedKmh);
        if (nitro) nitro.style.width = `${t.nitroPct}%`;
        if (modeEl) modeEl.textContent = t.mode === 'heli' ? 'HELI' : t.mode === 'boat' ? 'BOAT' : `CAR · N${this.state.openWorld.nitroLevel}`;
        if (altEl) altEl.textContent = t.mode === 'heli' ? `${t.altitudeM}m ALT` : `MAX ${this.state.openWorld.topSpeedKmh}`;
      }
    }

    const wanted = this.hudLayer.querySelector('#hud-wanted') as HTMLElement | null;
    if (wanted) {
      if (t.wantedStars > 0) {
        wanted.style.display = 'flex';
        wanted.innerHTML = Array.from({ length: 5 }, (_, i) => `<span class="wanted-star ${i < t.wantedStars ? 'lit' : ''}">★</span>`).join('');
      } else {
        wanted.style.display = 'none';
      }
    }

    const act = this.hudLayer.querySelector('#hud-activity') as HTMLElement | null;
    if (act) {
      const lang = this.state.settings.language;
      if (t.raceActive) {
        act.style.display = 'block';
        act.className = 'activity-banner';
        act.textContent = `🏁 ${t.raceCheckpoint}/${t.raceTotal} · ⏱️ ${t.raceTimerSec}s`;
      } else if (t.vipActive && t.vipTargetName) {
        act.style.display = 'block';
        act.className = 'activity-banner vip';
        act.textContent = `🚕 ${lt(t.vipTargetName, lang)} · ⏱️ ${t.vipTimerSec}s`;
      } else {
        act.style.display = 'none';
      }
    }

    if (this.minimapCanvas) {
      drawCityMap(this.minimapCanvas, this.state, false, {
        policePositions: t.policePositions,
        activeTargetPos: t.activeTargetPos,
      });
    }
  }

  private refreshHUD(): void {
    const clock = this.hudLayer.querySelector('#hud-clock');
    const pc = this.hudLayer.querySelector('#hud-p-cash');
    const cc = this.hudLayer.querySelector('#hud-c-cash');
    if (!clock || !pc || !cc) {
      this.renderHUD();
      return;
    }
    const lang = this.state.settings.language;
    const cur = this.state.settings.currency;
    const club = getOwnedClub(this.state);
    clock.innerHTML = `${formatWeekday(this.state.clock.day, lang)} · ${formatClock(this.state.clock.hour, this.state.clock.minute)} <small>${getWeatherLabel(this.state.clock.weather, lang)}</small>`;
    pc.textContent = formatMoney(this.state.personalCashEur, cur, true, lang);
    cc.textContent = club ? formatMoney(club.budgetEur, cur, true, lang) : lt(UI.noClub, lang);
    if (this.minimapCanvas) {
      drawCityMap(this.minimapCanvas, this.state, false, {
        policePositions: this.lastTelemetry?.policePositions,
        activeTargetPos: this.lastTelemetry?.activeTargetPos,
      });
    }
  }

  private toggleControlsDrawer(): void {
    if (this.controlsEl) {
      this.controlsEl.remove();
      this.controlsEl = null;
      return;
    }
    const lang = this.state.settings.language;
    const ow = this.state.openWorld;
    const el = document.createElement('div');
    el.className = 'controls-drawer';
    el.innerHTML = `
      <div class="row-between"><strong>🎮 ${lang === 'he' ? 'מקשים וסטטיסטיקת GTA' : 'Controls & Open World Stats'}</strong><button class="btn" id="ctrl-close" style="padding:2px 7px;">✕</button></div>
      <div><kbd>WASD</kbd> ${lang === 'he' ? 'תנועה / נהיגה / טיסה' : 'Move / Drive / Fly'}</div>
      <div><kbd>Shift</kbd> ${lang === 'he' ? 'ריצה / ניטרו / ירידה במסוק' : 'Sprint / Nitro / Heli Down'}</div>
      <div><kbd>Space</kbd> ${lang === 'he' ? 'קפיצה / המראה במסוק' : 'Jump / Heli Rise'}</div>
      <div><kbd>C</kbd> ${lang === 'he' ? 'דריפט ובלם יד' : 'Handbrake Drift'}</div>
      <div><kbd>E</kbd> / <kbd>F</kbd> ${lang === 'he' ? 'כניסה/יציאה ממבנה, רכב, מסוק וסירה' : 'Enter/Exit Building, Car, Heli, Boat'}</div>
      <div><kbd>V</kbd> ${lang === 'he' ? 'זמן רכב לידך' : 'Summon Car'}</div>
      <div><kbd>T</kbd> ${lang === 'he' ? 'מרוץ רחוב' : 'Street Race'} · <kbd>J</kbd> VIP</div>
      <div><kbd>B</kbd> ${lang === 'he' ? 'בעיטת כדור בפארק' : 'Kick Park Football'}</div>
      <div><kbd>R</kbd> ${lang === 'he' ? 'רדיו' : 'Radio'} · <kbd>H</kbd> ${lang === 'he' ? 'צופר' : 'Horn'} · <kbd>Tab</kbd> ${lang === 'he' ? 'טלפון' : 'Phone'}</div>
      <div><kbd>G</kbd> ${lang === 'he' ? 'זיקוקים' : 'Fireworks'} · <kbd>L</kbd> ${lang === 'he' ? 'תותח כדורי זהב' : 'Golden Ball Cannon'}</div>
      <hr style="border-color:var(--border-subtle);margin:4px 0;"/>
      <div style="font-size:11px;color:var(--text-muted);">
        🏆 ${lang === 'he' ? 'מרוצים:' : 'Races:'} ${ow.racesWon} · 🚀 ${lang === 'he' ? 'פעלולים:' : 'Stunts:'} ${ow.stuntsLanded} · 💼 ${lang === 'he' ? 'אוצרות:' : 'Loot:'} ${ow.collectiblesFound}<br/>
        ⚡ ${lang === 'he' ? 'שיא מהירות:' : 'Top Speed:'} ${ow.topSpeedKmh} km/h · ⚽ ${lang === 'he' ? 'שערי רחוב:' : 'Street Goals:'} ${ow.streetGoalsScored}
      </div>
    `;
    el.querySelector('#ctrl-close')?.addEventListener('click', () => { el.remove(); this.controlsEl = null; });
    document.body.appendChild(el);
    this.controlsEl = el;
  }

  private showTurboGarage(): void {
    this.garageEl?.remove();
    const lang = this.state.settings.language;
    const cur = this.state.settings.currency;
    const ow = this.state.openWorld;
    const nitroCost = ow.nitroLevel * 35_000;
    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.innerHTML = `
      <div class="crisis-card" style="border-color:#f97316;">
        <h3>🔧 ${lang === 'he' ? 'מוסך טורבו ו-Pay & Spray' : 'Turbo Garage & Pay & Spray'}</h3>
        <div>
          <span class="field-label">${lang === 'he' ? 'צבע רכב מותאם אישית' : 'Custom Respray Color'}</span>
          <div class="suit-swatches" style="flex-wrap:wrap;">
            ${GARAGE_PAINT_SWATCHES.map((c) => `<button class="swatch ${(ow.carPaintColor || '') === c ? 'active' : ''}" data-paint="${c}" style="background:${c};"></button>`).join('')}
          </div>
        </div>
        <button class="btn btn-gold" id="gar-nitro" ${ow.nitroLevel >= 3 ? 'disabled' : ''}>
          ⚡ ${ow.nitroLevel >= 3 ? 'NITRO MAX (Lv 3)' : `${lang === 'he' ? `שדרג ניטרו לרמה ${ow.nitroLevel + 1}` : `Upgrade Nitro Lv ${ow.nitroLevel + 1}`} · ${formatMoney(nitroCost, cur, true, lang)}`}
        </button>
        <button class="btn btn-primary" id="gar-clear-wanted">
          🚨 ${lang === 'he' ? 'נקה כוכבי משטרה (Pay & Spray)' : 'Clear Police Wanted Stars'} (${formatMoney(ow.wantedStars > 0 ? 2500 : 0, cur, true, lang)})
        </button>
        <button class="btn" id="gar-close">${lt(UI.close, lang)}</button>
      </div>
    `;
    el.querySelectorAll<HTMLButtonElement>('[data-paint]').forEach((b) =>
      b.addEventListener('click', () => {
        this.state.openWorld.carPaintColor = b.dataset.paint!;
        this.world.syncState(this.state);
        this.audio.playCash();
        this.showTurboGarage();
      })
    );
    el.querySelector('#gar-nitro')?.addEventListener('click', () => {
      if (this.state.personalCashEur < nitroCost) {
        this.showToast({ kind: 'warn', text: { he: 'אין מספיק הון אישי', en: 'Insufficient personal cash' } });
        return;
      }
      this.state.personalCashEur -= nitroCost;
      this.state.openWorld.nitroLevel++;
      this.audio.playStunt();
      this.onStateUpdated();
      this.showTurboGarage();
    });
    el.querySelector('#gar-clear-wanted')?.addEventListener('click', () => {
      const fee = this.state.openWorld.wantedStars > 0 ? 2500 : 0;
      if (fee > 0 && this.state.personalCashEur >= fee) this.state.personalCashEur -= fee;
      this.world.clearWanted();
      this.audio.playCash();
      this.showEventPopup({ he: '✨ נקי ממשטרה! סע לשלום.', en: '✨ Wanted Stars Cleared!' }, 'evade');
      el.remove();
      this.garageEl = null;
      this.refreshHUD();
    });
    el.querySelector('#gar-close')?.addEventListener('click', () => { el.remove(); this.garageEl = null; });
    document.body.appendChild(el);
    this.garageEl = el;
  }

  private bindTouchControls(): void {
    const base = this.hudLayer.querySelector('#joy-base') as HTMLElement | null;
    const knob = this.hudLayer.querySelector('#joy-knob') as HTMLElement | null;
    if (base && knob) {
      let activeId: number | null = null;
      const updateStick = (cx: number, cy: number) => {
        const r = base.getBoundingClientRect();
        const mx = cx - (r.left + r.width / 2);
        const my = cy - (r.top + r.height / 2);
        const maxR = 34;
        const d = Math.hypot(mx, my);
        const nx = d > maxR ? (mx / d) * maxR : mx;
        const ny = d > maxR ? (my / d) * maxR : my;
        knob.style.transform = `translate(${nx}px, ${ny}px)`;
        this.world.setTouchMove(nx / maxR, ny / maxR);
      };
      base.addEventListener('pointerdown', (e) => { activeId = e.pointerId; base.setPointerCapture(e.pointerId); updateStick(e.clientX, e.clientY); });
      base.addEventListener('pointermove', (e) => { if (activeId === e.pointerId) updateStick(e.clientX, e.clientY); });
      const reset = () => { activeId = null; knob.style.transform = 'translate(0,0)'; this.world.setTouchMove(0, 0); };
      base.addEventListener('pointerup', reset);
      base.addEventListener('pointercancel', reset);
    }

    this.hudLayer.querySelector('#t-btn-e')?.addEventListener('click', () => this.world.triggerInteract());
    const jumpBtn = this.hudLayer.querySelector('#t-btn-jump');
    jumpBtn?.addEventListener('pointerdown', () => { this.world.triggerJump(); this.world.setTouchAscend(true); });
    jumpBtn?.addEventListener('pointerup', () => this.world.setTouchAscend(false));
    this.hudLayer.querySelector('#t-btn-car')?.addEventListener('click', () => this.world.toggleVehicleMount());
    const runBtn = this.hudLayer.querySelector('#t-btn-run');
    runBtn?.addEventListener('pointerdown', () => this.world.setSprint(true));
    runBtn?.addEventListener('pointerup', () => this.world.setSprint(false));
    const driftBtn = this.hudLayer.querySelector('#t-btn-drift');
    driftBtn?.addEventListener('pointerdown', () => this.world.setTouchDrift(true));
    driftBtn?.addEventListener('pointerup', () => this.world.setTouchDrift(false));
    this.hudLayer.querySelector('#t-btn-horn')?.addEventListener('click', () => { this.audio.unlock(); this.audio.playHorn(); });
  }

  private updateInteractPrompt(label: string | null, sub?: string): void {
    this.lastInteractLabel = label;
    this.lastInteractSub = sub;
    if (!this.promptEl) return;
    if (!label) { this.promptEl.style.display = 'none'; return; }
    this.promptEl.style.display = 'block';
    this.promptEl.innerHTML = `${label}${sub ? `<small>${sub}</small>` : ''}`;
  }

  private handleLandmarkInteract(lm: WorldLandmark): void {
    this.audio.unlock();
    if (lm.secret) {
      if (!isWednesdaySecretWindow(this.state.clock.day, this.state.clock.hour)) {
        this.showToast({ kind: 'warn', text: { he: 'השער חתום. האגדה אומרת שהוא נפתח רק ביום רביעי בין 04:00 ל־05:00.', en: 'Gate sealed. Opens only Wednesdays between 04:00 and 05:00.' } });
        return;
      }
      markLandmarkVisited(this.state, 'secret_stadium').forEach((t) => this.showToast(t));
      this.audio.playMissionComplete();
      this.openPhone('hall');
      return;
    }

    if (lm.category === 'bus') { this.showBusMenu(); return; }
    if (lm.id === 'nightclub') {
      this.state.reputation = Math.min(100, this.state.reputation + 2);
      this.handleRewardEvent(5000, 0, { he: '🎉 ערב VIP במועדון Eclipse! קשרים חדשים ובונוס +€5,000', en: '🎉 Eclipse VIP Lounge Party! +€5,000 & Rep!' }, 'collect');
      return;
    }
    if (lm.id === 'beach_west') {
      this.handleRewardEvent(2000, 1, { he: '🌴 רגע שקט בחוף הדקלים! +מוניטין', en: '🌴 Sunset Palm Beach vibes! +Rep' }, 'checkpoint');
      return;
    }

    const rewards = markLandmarkVisited(this.state, lm.id);
    rewards.forEach((t) => { this.showToast(t); if (t.kind === 'success') this.audio.playMissionComplete(); });

    if (lm.id === 'stadium') { this.startMatchday(); return; }
    if (lm.id === 'raanana_stadium') { this.startFifaMatch(); return; }
    if (lm.id === 'raanana_garage') { this.showTurboGarage(); return; }
    if (lm.id === 'bridge_gate') {
      this.world.teleportNear(this.state.player.x < 220 ? 'raanana_ahuza' : 'gas_station');
      return;
    }
    if (lm.interior && lm.interior !== 'none') {
      this.world.enterInterior(lm.interior);
      this.audio.playTone(300, 0.14, 'triangle', 0.06);
      return;
    }
    this.openPhone(lm.linkedApp ?? 'club');
  }

  private showBusMenu(): void {
    this.busEl?.remove();
    const lang = this.state.settings.language;
    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.innerHTML = `
      <div class="crisis-card" style="border-color:#22d3ee;">
        <h3>🚌 ${lang === 'he' ? 'תחבורה ציבורית — שתי הערים + רעננה!' : 'Public Bus Transit — Both Cities & Ra’anana!'}</h3>
        <div style="display:flex;flex-direction:column;gap:6px;max-height:58vh;overflow-y:auto;">
          ${[
            'bridge_gate', 'raanana_ahuza', 'raanana_park', 'raanana_stadium', 'raanana_hitech', 'raanana_villas', 'raanana_garage',
            'stadium', 'club_hq', 'helipad', 'gas_station', 'race_hub', 'central_park', 'nightclub', 'marina_pier', 'beach_west', 'airport', 'sky_plaza', 'highway_overlook',
          ]
            .map((id) => {
              const lm = LANDMARKS.find((l) => l.id === id);
              return lm ? `<button class="btn" data-bus-to="${id}">📍 ${lt(lm.name, lang)}</button>` : '';
            })
            .join('')}
        </div>
        <button class="btn btn-gold" id="bus-close">${lt(UI.close, lang)}</button>
      </div>
    `;
    el.querySelector('#bus-close')?.addEventListener('click', () => { el.remove(); this.busEl = null; });
    el.querySelectorAll<HTMLButtonElement>('[data-bus-to]').forEach((b) =>
      b.addEventListener('click', () => { this.world.teleportNear(b.dataset.busTo!); el.remove(); this.busEl = null; })
    );
    document.body.appendChild(el);
    this.busEl = el;
  }

  private showCrisisModal(): void {
    const cr = this.state.pendingCrisis;
    if (!cr) return;
    this.audio.playCrisisRing();
    const lang = this.state.settings.language;
    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.innerHTML = `
      <div class="crisis-card">
        <span class="tag danger">📞 ${lang === 'he' ? 'שיחת חירום נכנסת' : 'EMERGENCY CALL'} · ${cr.caller}</span>
        <h3>${lt(cr.title, lang)}</h3>
        <p style="font-size:13.5px;color:#e2e8f0;line-height:1.5;">${lt(cr.body, lang)}</p>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${cr.choices.map((c) => `<button class="btn btn-gold" data-cr="${c.id}">${lt(c.label, lang)}</button>`).join('')}
        </div>
      </div>
    `;
    el.querySelectorAll<HTMLButtonElement>('[data-cr]').forEach((b) =>
      b.addEventListener('click', () => {
        const choice = cr.choices.find((c) => c.id === b.dataset.cr)!;
        this.showToast(resolveCrisis(this.state, choice));
        this.onStateUpdated();
        el.remove();
        this.crisisEl = null;
      })
    );
    document.body.appendChild(el);
    this.crisisEl = el;
  }

  private startMatchday(): void {
    const fx = getNextPlayerFixture(this.state);
    if (!fx) { this.showToast({ kind: 'info', text: { he: 'אין משחקים פתוחים כרגע', en: 'No fixtures remaining' } }); return; }
    this.matchViewer.open(this.state, fx, {
      onGoal: () => this.audio.playGoalRoar(),
      onWhistle: () => this.audio.playWhistle(),
      onClose: () => {
        recordUserAction(this.state, 'צפייה במשחק חי באצטדיון');
        this.onStateUpdated();
      },
    });
  }

  private startFifaMatch(): void {
    this.audio.unlock();
    const fx = getNextPlayerFixture(this.state) ?? this.state.fixtures[0];
    if (!fx) { this.showToast({ kind: 'info', text: { he: 'אין משחקים זמינים כרגע', en: 'No fixtures available' } }); return; }
    this.fifaMatch.open(this.state, fx, {
      onGoal: () => this.audio.playGoalRoar(),
      onWhistle: () => this.audio.playWhistle(),
      onKick: () => this.audio.playTone(135, 0.08, 'triangle', 0.14),
      onClose: (homeScore, awayScore, userWon, userGoals) => {
        recordUserAction(
          this.state,
          `משחק 3D FIFA הסתיים: ${homeScore}–${awayScore}${userWon ? ' (ניצחון!)' : ''} (${userGoals} שערים)`
        );
        this.onStateUpdated();
        this.showToast({
          kind: userWon ? 'success' : 'info',
          text: {
            he: `סיום משחק 3D FIFA: ${homeScore}–${awayScore}${userWon ? ' — ניצחון ענק!' : ''}`,
            en: `3D FIFA Full Time: ${homeScore}–${awayScore}${userWon ? ' — Victory!' : ''}`,
          },
        });
      },
    });
  }

  private openPhone(app: PhoneAppId): void {
    this.audio.unlock();
    this.audio.playPhonePing();
    this.phone.updateState(this.state);
    this.phone.open(app);
  }

  private onStateUpdated(): void {
    this.applyDirection();
    this.world.syncState(this.state);
    this.renderHUD();
    saveToSlot(this.state, 'auto');
    saveForUsername(this.state, this.state.username || this.state.player.name || 'guest');
  }

  private showToast(toast: SimToast): void {
    if (toast.kind === 'success') this.audio.playCash();
    const div = document.createElement('div');
    div.className = `toast-item ${toast.kind}`;
    div.textContent = lt(toast.text, this.state.settings.language);
    this.toastStack.appendChild(div);
    setTimeout(() => div.remove(), 4200);
  }
}

new AgroiseApp();
