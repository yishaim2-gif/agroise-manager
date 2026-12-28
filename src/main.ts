import './styles/main.css';
import type { Currency, GameState, Language, PhoneAppId, StartPath, WorldLandmark } from './core/types';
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
import { hasAnySave, loadLatestSave, saveToSlot } from './core/saveManager';
import { LANDMARKS, STARTER_CLUB_OPTIONS, createNewGameState } from './data/worldData';
import {
  advanceGameTime,
  getNextPlayerFixture,
  getOwnedClub,
  markLandmarkVisited,
  resolveCrisis,
  type SimToast,
} from './game/simulation';
import { AgroiseWorld3D } from './game/world3d';
import { drawCityMap } from './ui/mapCanvas';
import { PhoneOverlay } from './ui/phoneUI';
import { MatchdayViewer } from './ui/matchdayUI';

const SUIT_COLORS = ['#1e3a5f', '#0f172a', '#065f46', '#7c2d12', '#78350f'];

class AgroiseApp {
  private root: HTMLElement;
  private worldWrap!: HTMLElement;
  private hudLayer!: HTMLElement;
  private toastStack!: HTMLElement;
  private world!: AgroiseWorld3D;
  private phone!: PhoneOverlay;
  private matchViewer = new MatchdayViewer();
  private audio = new SoundEngine();
  private state: GameState;
  private titleEl: HTMLElement | null = null;
  private busEl: HTMLElement | null = null;
  private crisisEl: HTMLElement | null = null;
  private promptEl: HTMLButtonElement | null = null;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private lastInteractLabel: string | null = null;
  private lastInteractSub: string | undefined;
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
    });

    this.phone = new PhoneOverlay(this.state, {
      onClose: () => this.refreshHUD(),
      onToast: (t) => this.showToast(t),
      onStateChanged: () => this.onStateUpdated(),
      onStartMatch: () => this.startMatchday(),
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
      } else if (e.code === 'Escape' && this.phone.isOpen()) {
        this.phone.close();
      } else if (e.code === 'Digit1') this.openPhone('messages');
      else if (e.code === 'Digit2') this.openPhone('map');
      else if (e.code === 'Digit3') this.openPhone('missions');
      else if (e.code === 'Digit4') this.openPhone('club');
      else if (e.code === 'Digit5') this.openPhone('inventory');
      else if (e.code === 'Digit6') this.openPhone('goals');
    });
  }

  private showTitleScreen(): void {
    let startPath: StartPath = 'club-owner';
    let chosenClubId = 'ironi_tiberias';
    let lang: Language = this.state.settings.language;
    let cur: Currency = this.state.settings.currency;
    let suit = SUIT_COLORS[0];
    let nameVal = lang === 'he' ? 'יו״ר צעיר' : 'Young Chairman';
    const hasSave = hasAnySave();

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
          <p class="title-tagline">${lt(UI.tagline, lang)}</p>

          <div style="margin-bottom:14px;">
            <label class="field-label">${lang === 'he' ? 'שם הדמות שלך' : 'Your Character Name'}</label>
            <input class="text-input" id="t-name" value="${nameVal}" maxlength="28" />
          </div>

          <label class="field-label">${lang === 'he' ? 'בחר מסלול התחלה' : 'Choose Starting Path'}</label>
          <div class="path-grid">
            <button class="path-btn ${startPath === 'self-made' ? 'active' : ''}" id="t-self">
              <strong>🚀 ${lang === 'he' ? 'דרך עצמאית (בלי מועדון)' : 'Self-Made (No Club)'}</strong>
              <span>${lang === 'he' ? 'תתחיל ברחוב, בנה עסקים והון ורכוש מועדון בכוחות עצמך.' : 'Start independent, grow businesses, and buy a struggling club.'}</span>
            </button>
            <button class="path-btn ${startPath === 'club-owner' ? 'active' : ''}" id="t-owner">
              <strong>👑 ${lang === 'he' ? 'התחל כבעל מועדון' : 'Start as Club Owner'}</strong>
              <span>${lang === 'he' ? 'קבל שליטה מיידית על אצטדיון, סגל, תקציב ומשרד יו״ר.' : 'Take immediate command of a stadium, squad, and boardroom.'}</span>
            </button>
          </div>

          ${
            startPath === 'club-owner'
              ? `<div style="margin-bottom:14px;">
                   <label class="field-label">${lang === 'he' ? 'בחר מועדון פתיחה' : 'Starter Club'}</label>
                   <select class="select-input" id="t-club">
                     ${STARTER_CLUB_OPTIONS.map((o) => `<option value="${o.id}" ${o.id === chosenClubId ? 'selected' : ''}>${lt(o.label, lang)}</option>`).join('')}
                   </select>
                 </div>`
              : ''
          }

          <div style="margin-bottom:20px;">
            <label class="field-label">${lang === 'he' ? 'צבע חליפת הבעלים' : 'Chairman Suit Color'}</label>
            <div class="suit-swatches">
              ${SUIT_COLORS.map((c) => `<button class="swatch ${c === suit ? 'active' : ''}" data-suit="${c}" style="background:${c};" aria-label="suit color"></button>`).join('')}
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:8px;">
            <button class="btn btn-primary btn-lg" id="t-start">▶ ${lang === 'he' ? 'התחל לשחק בעולם הפתוח' : 'Enter the Open World'}</button>
            ${hasSave ? `<button class="btn btn-gold btn-lg" id="t-continue">↺ ${lang === 'he' ? 'המשך מהשמירה האחרונה' : 'Continue Saved Game'}</button>` : ''}
          </div>
          <p style="margin-top:14px;font-size:11.5px;color:var(--text-muted);text-align:center;">
            ${lang === 'he' ? 'PC: WASD תנועה · עכבר מצלמה · Space קפיצה · E אינטראקציה · F רכב · Tab טלפון ומלאי' : 'PC: WASD Move · Drag Camera · Space Jump · E Interact · F Car · Tab Phone & Inventory'}
          </p>
        </div>
      `;

      el.querySelector('#t-name')?.addEventListener('input', (ev) => {
        nameVal = (ev.target as HTMLInputElement).value;
      });
      el.querySelector('#t-he')?.addEventListener('click', () => { lang = 'he'; drawTitle(); });
      el.querySelector('#t-en')?.addEventListener('click', () => { lang = 'en'; drawTitle(); });
      el.querySelector('#t-eur')?.addEventListener('click', () => { cur = 'EUR'; drawTitle(); });
      el.querySelector('#t-ils')?.addEventListener('click', () => { cur = 'ILS'; drawTitle(); });
      el.querySelector('#t-self')?.addEventListener('click', () => { startPath = 'self-made'; drawTitle(); });
      el.querySelector('#t-owner')?.addEventListener('click', () => { startPath = 'club-owner'; drawTitle(); });
      el.querySelector('#t-club')?.addEventListener('change', (ev) => {
        chosenClubId = (ev.target as HTMLSelectElement).value;
      });
      el.querySelectorAll<HTMLButtonElement>('[data-suit]').forEach((b) =>
        b.addEventListener('click', () => { suit = b.dataset.suit!; drawTitle(); })
      );
      el.querySelector('#t-start')?.addEventListener('click', () => {
        const next = createNewGameState({
          playerName: nameVal,
          startPath,
          chosenClubId,
          language: lang,
          currency: cur,
          suitColor: suit,
        });
        this.beginGame(next);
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
    this.applyDirection();
    this.world.syncState(this.state);
    this.phone.updateState(this.state);
    this.world.setTitleMode(false);
    this.hudLayer.style.display = 'block';
    this.renderHUD();
    this.startLoops();
    this.showToast({
      kind: 'success',
      text: {
        he: `ברוך הבא לא גרויסע מנג׳ר, ${this.state.player.name}!`,
        en: `Welcome to Agroise Manager, ${this.state.player.name}!`,
      },
    });
  }

  private loadGameState(newState: GameState): void {
    this.state = newState;
    this.applyDirection();
    this.world.syncState(this.state);
    this.phone.updateState(this.state);
    this.phone.close();
    this.renderHUD();
    this.showToast({ kind: 'success', text: { he: 'השמירה נטענה בהצלחה!', en: 'Save loaded!' } });
  }

  private startLoops(): void {
    if (this.clockTimer) clearInterval(this.clockTimer);
    if (this.autosaveTimer) clearInterval(this.autosaveTimer);

    // 1 real second = 2 in-game minutes -> natural day/night flow
    this.clockTimer = window.setInterval(() => {
      if (!this.state.started || this.phone.isOpen()) return;
      const toasts = advanceGameTime(this.state, 2);
      toasts.forEach((t) => this.showToast(t));
      if (this.state.pendingCrisis && !this.crisisEl) {
        this.showCrisisModal();
      }
      this.refreshHUD();
      this.updateAmbience();
    }, 1000);

    // Reliable autosave every 25 seconds
    this.autosaveTimer = window.setInterval(() => {
      if (this.state.started) {
        saveToSlot(this.state, 'auto');
      }
    }, 25_000);
  }

  private updateAmbience(): void {
    if (this.state.player.interior !== 'none') {
      this.audio.updateAmbience('interior');
    } else if (this.state.clock.weather === 'rain') {
      this.audio.updateAmbience('rain');
    } else if (Math.hypot(this.state.player.x + 30, this.state.player.z + 32) < 36) {
      this.audio.updateAmbience('stadium');
    } else if (Math.hypot(this.state.player.x + 100, this.state.player.z + 94) < 32) {
      this.audio.updateAmbience('secret');
    } else {
      this.audio.updateAmbience('city');
    }
  }

  private renderHUD(): void {
    const s = this.state;
    const lang = s.settings.language;
    const cur = s.settings.currency;
    const club = getOwnedClub(s);
    const unread = s.messages.filter((m) => !m.read).length;
    const mission = s.missions.find((m) => m.id === s.trackedMissionId && m.status === 'active');

    let distText = '';
    if (mission?.targetLandmarkId) {
      const lm = LANDMARKS.find((l) => l.id === mission.targetLandmarkId);
      if (lm) {
        const d = Math.round(Math.hypot(s.player.x - lm.x, s.player.z - lm.z));
        distText = ` · ${d}m`;
      }
    }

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
          <button class="hud-pill" id="hud-mute" style="cursor:pointer;">${s.settings.muted ? '🔇' : '🔊'}</button>
          <button class="hud-pill" id="hud-lang" style="cursor:pointer;">${lang === 'he' ? 'EN' : 'עב'}</button>
        </div>

        <div class="minimap-wrap">
          <div class="minimap-box" id="hud-minimap-btn" title="${lang === 'he' ? 'פתח מפת Waze' : 'Open Waze Map'}">
            <canvas id="hud-minimap" width="144" height="144"></canvas>
          </div>
        </div>
      </div>

      ${
        mission
          ? `<div class="mission-chip" id="hud-mission-chip">
               <strong>🎯 ${lt(mission.title, lang)}${distText}</strong>
               <span>${lt(mission.actionHint, lang)}</span>
             </div>`
          : ''
      }

      <button class="interact-prompt" id="hud-interact" style="display:none;"></button>

      <div class="${touchCls}" id="hud-touch">
        <div class="joystick-base" id="joy-base">
          <div class="joystick-knob" id="joy-knob"></div>
        </div>
        <div class="touch-actions">
          <button class="touch-btn" id="t-btn-e">E</button>
          <button class="touch-btn" id="t-btn-jump">⬆</button>
          <button class="touch-btn" id="t-btn-car">🚗</button>
          <button class="touch-btn" id="t-btn-run">⚡</button>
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
    this.hudLayer.querySelector('#hud-mission-chip')?.addEventListener('click', () => this.openPhone('missions'));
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
    if (this.minimapCanvas) drawCityMap(this.minimapCanvas, this.state, false);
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
      base.addEventListener('pointerdown', (e) => {
        activeId = e.pointerId;
        base.setPointerCapture(e.pointerId);
        updateStick(e.clientX, e.clientY);
      });
      base.addEventListener('pointermove', (e) => {
        if (activeId !== e.pointerId) return;
        updateStick(e.clientX, e.clientY);
      });
      const reset = () => {
        activeId = null;
        knob.style.transform = 'translate(0,0)';
        this.world.setTouchMove(0, 0);
      };
      base.addEventListener('pointerup', reset);
      base.addEventListener('pointercancel', reset);
    }

    this.hudLayer.querySelector('#t-btn-e')?.addEventListener('click', () => this.world.triggerInteract());
    this.hudLayer.querySelector('#t-btn-jump')?.addEventListener('click', () => this.world.triggerJump());
    this.hudLayer.querySelector('#t-btn-car')?.addEventListener('click', () => this.world.toggleVehicleMount());
    const runBtn = this.hudLayer.querySelector('#t-btn-run');
    runBtn?.addEventListener('pointerdown', () => this.world.setSprint(true));
    runBtn?.addEventListener('pointerup', () => this.world.setSprint(false));
  }

  private updateInteractPrompt(label: string | null, sub?: string): void {
    this.lastInteractLabel = label;
    this.lastInteractSub = sub;
    if (!this.promptEl) return;
    if (!label) {
      this.promptEl.style.display = 'none';
      return;
    }
    this.promptEl.style.display = 'block';
    this.promptEl.innerHTML = `${label}${sub ? `<small>${sub}</small>` : ''}`;
  }

  private handleLandmarkInteract(lm: WorldLandmark): void {
    this.audio.unlock();
    if (lm.secret) {
      if (!isWednesdaySecretWindow(this.state.clock.day, this.state.clock.hour)) {
        this.showToast({
          kind: 'warn',
          text: {
            he: 'השער חתום. האגדה אומרת שהוא נפתח רק ביום רביעי בין 04:00 ל־05:00.',
            en: 'Gate sealed. Legend says it opens only on Wednesdays between 04:00 and 05:00.',
          },
        });
        return;
      }
      const rewards = markLandmarkVisited(this.state, 'secret_stadium');
      rewards.forEach((t) => this.showToast(t));
      this.audio.playMissionComplete();
      this.openPhone('hall');
      return;
    }

    if (lm.category === 'bus') {
      this.showBusMenu();
      return;
    }

    const rewards = markLandmarkVisited(this.state, lm.id);
    rewards.forEach((t) => {
      this.showToast(t);
      if (t.kind === 'success') this.audio.playMissionComplete();
    });

    if (lm.id === 'stadium') {
      this.startMatchday();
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
        <h3>🚌 ${lang === 'he' ? 'תחבורה ציבורית — בחר יעד' : 'Public Bus Transit — Pick Destination'}</h3>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${['stadium', 'club_hq', 'fan_district', 'vip_cafe', 'business_hq', 'airport', 'hotel_mall', 'training']
            .map((id) => {
              const lm = LANDMARKS.find((l) => l.id === id)!;
              return `<button class="btn" data-bus-to="${id}">📍 ${lt(lm.name, lang)}</button>`;
            })
            .join('')}
        </div>
        <button class="btn btn-gold" id="bus-close">${lt(UI.close, lang)}</button>
      </div>
    `;
    el.querySelector('#bus-close')?.addEventListener('click', () => {
      el.remove();
      this.busEl = null;
    });
    el.querySelectorAll<HTMLButtonElement>('[data-bus-to]').forEach((b) =>
      b.addEventListener('click', () => {
        this.world.teleportNear(b.dataset.busTo!);
        el.remove();
        this.busEl = null;
      })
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
        const toast = resolveCrisis(this.state, choice);
        this.showToast(toast);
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
    if (!fx) {
      this.showToast({ kind: 'info', text: { he: 'אין משחקים פתוחים כרגע', en: 'No fixtures remaining' } });
      return;
    }
    this.matchViewer.open(this.state, fx, {
      onGoal: () => this.audio.playGoalRoar(),
      onWhistle: () => this.audio.playWhistle(),
      onClose: () => {
        this.onStateUpdated();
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
