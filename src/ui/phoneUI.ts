import type { FormationId, GameState, PhoneAppId } from '../core/types';
import {
  APP_LABELS,
  DEV_STATUS_MATRIX,
  UI,
  formatClock,
  formatWeekday,
  lt,
} from '../core/i18n';
import { formatMoney } from '../core/currency';
import {
  FLIGHT_DESTINATIONS,
  LANDMARKS,
  NAMING_RIGHTS_OFFERS,
  SPONSOR_OFFERS,
} from '../data/worldData';
import { getClubCrestSvg } from '../data/clubCrests';
import {
  STAFF_MARKET_POOL,
  advanceGameTime,
  attemptTransferBuy,
  bookFlight,
  buyBusiness,
  buyClub,
  buyPrivateJet,
  buyResidence,
  buyVehicle,
  computeNetWorthEur,
  fireStaff,
  getClubPlayers,
  getClubTakeoverPrice,
  getNextPlayerFixture,
  getOwnedClub,
  getStadiumCooldownRemainingSec,
  getTopScorers,
  hireStaff,
  isTransferWindowOpen,
  repayLoan,
  sellPlayer,
  setFormation,
  signAgencyClient,
  signNamingRights,
  signSponsor,
  takeLoan,
  upgradeBusiness,
  upgradeFacility,
  upgradeStadium,
  type SimToast,
} from '../game/simulation';
import {
  deleteSlot,
  deleteUsernameProfile,
  exportSaveJson,
  importSaveJson,
  listSaveSlots,
  listUsernameProfiles,
  loadBackup,
  loadForUsername,
  loadFromSlot,
  saveForUsername,
  saveToSlot,
  setActiveUsername,
  type SaveSlotId,
} from '../core/saveManager';
import { drawCityMap, hitTestMapLandmark } from './mapCanvas';

export interface PhoneCallbacks {
  onClose: () => void;
  onToast: (toast: SimToast) => void;
  onStateChanged: () => void;
  onStartMatch: () => void;
  onStartFifaMatch: () => void;
  onTeleport: (landmarkId: string) => void;
  onLoadState: (newState: GameState) => void;
  onSoundChange: () => void;
}

const APP_ORDER: PhoneAppId[] = [
  'messages',
  'map',
  'missions',
  'inventory',
  'finances',
  'businesses',
  'club',
  'agency',
  'residences',
  'flights',
  'goals',
  'hall',
  'calendar',
  'contacts',
  'saves',
  'settings',
];

const APP_EMOJIS: Record<PhoneAppId, string> = {
  messages: '💬',
  map: '🗺️',
  missions: '🎯',
  inventory: '🎒',
  finances: '💳',
  businesses: '🏢',
  club: '⚽',
  agency: '🤝',
  residences: '🏠',
  flights: '✈️',
  goals: '🏆',
  hall: '👑',
  calendar: '📅',
  contacts: '👥',
  saves: '💾',
  settings: '⚙️',
};

const INV_EMOJIS: Record<string, string> = {
  smartphone: '📱',
  car: '🔑',
  home: '🏠',
  shield: '🛡️',
  card: '🪪',
  ticket: '🎟️',
  key: '🗝️',
  plane: '✈️',
};

export class PhoneOverlay {
  private backdrop: HTMLElement | null = null;
  private activeApp: PhoneAppId = 'club';
  private clubTab: 'overview' | 'squad' | 'transfers' | 'tactics' | 'staff' | 'stadium' | 'table' = 'overview';
  private state: GameState;
  private hooks: PhoneCallbacks;
  private cdInterval: number | null = null;

  constructor(state: GameState, hooks: PhoneCallbacks) {
    this.state = state;
    this.hooks = hooks;
  }

  public isOpen(): boolean {
    return Boolean(this.backdrop);
  }

  public open(app: PhoneAppId = 'messages'): void {
    this.activeApp = app;
    this.render();
    if (this.cdInterval) clearInterval(this.cdInterval);
    this.cdInterval = window.setInterval(() => {
      if (this.backdrop && this.activeApp === 'club' && this.clubTab === 'stadium') {
        const el = this.backdrop.querySelector('#stad-cd-label');
        const btn = this.backdrop.querySelector('#btn-upg-stadium') as HTMLButtonElement | null;
        const club = getOwnedClub(this.state);
        if (el && club) {
          const sec = getStadiumCooldownRemainingSec(club);
          if (btn) btn.disabled = club.stadiumLevel >= 5 || sec > 0;
          el.textContent =
            sec > 0
              ? this.state.settings.language === 'he'
                ? `המתנה לשדרוג הבא: ${sec} שניות`
                : `Next upgrade in: ${sec}s`
              : this.state.settings.language === 'he'
                ? 'מוכן לשדרוג!'
                : 'Ready to upgrade!';
        }
      }
    }, 1000);
  }

  public updateState(state: GameState): void {
    this.state = state;
    if (this.backdrop) this.render();
  }

  public close(): void {
    if (this.cdInterval) clearInterval(this.cdInterval);
    this.cdInterval = null;
    this.backdrop?.remove();
    this.backdrop = null;
    this.hooks.onClose();
  }

  private render(): void {
    const scrollEl = this.backdrop?.querySelector('.phone-body');
    const prevScroll = scrollEl ? scrollEl.scrollTop : 0;

    if (!this.backdrop) {
      this.backdrop = document.createElement('div');
      this.backdrop.className = 'modal-backdrop';
      this.backdrop.addEventListener('click', (e) => {
        if (e.target === this.backdrop) this.close();
      });
      document.body.appendChild(this.backdrop);
    }

    const s = this.state;
    const lang = s.settings.language;
    const cur = s.settings.currency;
    const unread = s.messages.filter((m) => !m.read).length;

    this.backdrop.innerHTML = `
      <div class="phone-shell" role="dialog" aria-label="Agroise Phone">
        <aside class="phone-sidebar">
          <div class="phone-brand">
            <strong>${lt(UI.titleMain, lang)}</strong>
            <span>${formatWeekday(s.clock.day, lang)} · ${formatClock(s.clock.hour, s.clock.minute)}</span>
          </div>
          ${APP_ORDER.map(
            (id) => `
            <button class="app-nav-btn ${this.activeApp === id ? 'active' : ''}" data-app="${id}">
              <span>${APP_EMOJIS[id]} ${lt(APP_LABELS[id], lang)}</span>
              ${id === 'messages' && unread > 0 ? `<span class="tag danger">${unread}</span>` : ''}
            </button>`
          ).join('')}
        </aside>
        <section class="phone-main">
          <header class="phone-header">
            <h2>${APP_EMOJIS[this.activeApp]} ${lt(APP_LABELS[this.activeApp], lang)}</h2>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <span class="tag gold">${lt(UI.personalCash, lang)}: ${formatMoney(s.personalCashEur, cur, true, lang)}</span>
              <button class="btn" id="ph-close">${lt(UI.close, lang)} ✕</button>
            </div>
          </header>
          <div class="phone-body" id="ph-body">
            ${this.renderBody()}
          </div>
        </section>
      </div>
    `;

    this.backdrop.querySelector('#ph-close')?.addEventListener('click', () => this.close());
    this.backdrop.querySelectorAll<HTMLButtonElement>('[data-app]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeApp = btn.dataset.app as PhoneAppId;
        if (this.activeApp === 'messages') {
          for (const m of s.messages) m.read = true;
        }
        this.render();
      });
    });

    this.wireBodyEvents();
    const nextScroll = this.backdrop.querySelector('.phone-body');
    if (nextScroll) nextScroll.scrollTop = prevScroll;
  }

  private renderBody(): string {
    switch (this.activeApp) {
      case 'messages': return this.renderMessages();
      case 'map': return this.renderMap();
      case 'missions': return this.renderMissions();
      case 'inventory': return this.renderInventory();
      case 'finances': return this.renderFinances();
      case 'businesses': return this.renderBusinesses();
      case 'club': return this.renderClub();
      case 'agency': return this.renderAgency();
      case 'residences': return this.renderResidences();
      case 'flights': return this.renderFlights();
      case 'goals': return this.renderGoals();
      case 'hall': return this.renderHall();
      case 'calendar': return this.renderCalendar();
      case 'contacts': return this.renderContacts();
      case 'saves': return this.renderSaves();
      case 'settings': return this.renderSettings();
    }
  }

  private renderMessages(): string {
    const lang = this.state.settings.language;
    return `
      <div class="grid-cards" style="grid-template-columns:1fr;">
        ${this.state.messages
          .map(
            (m) => `
          <div class="card ${m.read ? '' : 'gold-ring'}">
            <div class="row-between">
              <strong>${m.senderName} <span class="tag">${lt(m.senderRole, lang)}</span></strong>
              <span style="font-size:11px;color:var(--text-muted);">${lt(UI.day, lang)} ${m.day} · ${formatClock(m.hour, m.minute)}</span>
            </div>
            <h3>${lt(m.subject, lang)}</h3>
            <p>${lt(m.body, lang)}</p>
            ${
              m.actionLandmarkId
                ? `<div style="display:flex;gap:8px;">
                     <button class="btn btn-primary" data-route="${m.actionLandmarkId}">📍 ${lang === 'he' ? 'סמן מסלול ב-Waze' : 'Set Waze Route'}</button>
                     <button class="btn" data-tp="${m.actionLandmarkId}">🚌 ${lang === 'he' ? 'קח אוטובוס לשם' : 'Take Bus'}</button>
                   </div>`
                : ''
            }
          </div>`
          )
          .join('')}
        <div class="card">
          <h3>📰 ${lang === 'he' ? 'חדשות העולם החי (Football Universe)' : 'Living Football Universe News'}</h3>
          ${this.state.news
            .slice(0, 8)
            .map(
              (n) => `
            <div style="border-top:1px solid var(--border-subtle);padding-top:8px;margin-top:4px;">
              <div class="row-between">
                <strong style="font-size:13px;">${lt(n.title, lang)}</strong>
                <span class="tag ${n.category === 'rare' ? 'gold' : 'sky'}">${lt(UI.day, lang)} ${n.day}</span>
              </div>
              <p>${lt(n.body, lang)}</p>
            </div>`
            )
            .join('')}
        </div>
      </div>
    `;
  }

  private renderMap(): string {
    const lang = this.state.settings.language;
    return `
      <p style="color:var(--text-muted);font-size:13px;margin-bottom:10px;">
        ${
          lang === 'he'
            ? 'לחץ על כל נקודה במפה כדי להפעיל ניווט Waze תלת־ממדי בעיר (מקומות סודיים אינם מופיעים עד לגילוים!).'
            : 'Click any landmark to activate 3D Waze navigation (secret locations remain hidden until discovered!).'
        }
      </p>
      <canvas class="map-full-canvas" id="ph-map-canvas" width="820" height="420"></canvas>
      <div class="grid-cards" style="margin-top:14px;">
        ${LANDMARKS.filter((l) => (!l.secret || this.state.secretStadiumDiscovered) && l.category !== 'bus')
          .map(
            (l) => `
          <div class="card">
            <div class="row-between">
              <strong style="font-size:13.5px;">${lt(l.name, lang)}</strong>
              <span class="tag" style="border:1px solid ${l.color};">${lt(l.shortLabel, lang)}</span>
            </div>
            <p>${lt(l.roleDesc, lang)}</p>
            <div style="display:flex;gap:6px;">
              <button class="btn btn-primary" data-route="${l.id}">📍 ${lt(UI.track, lang)}</button>
              <button class="btn" data-tp="${l.id}">🚌 ${lang === 'he' ? 'הגע עכשיו' : 'Go Now'}</button>
            </div>
          </div>`
          )
          .join('')}
      </div>
    `;
  }

  private renderMissions(): string {
    const lang = this.state.settings.language;
    const cur = this.state.settings.currency;
    return `
      <div class="grid-cards">
        ${this.state.missions
          .map(
            (m) => `
          <div class="card ${m.status === 'completed' ? 'owned' : this.state.trackedMissionId === m.id ? 'gold-ring' : ''}">
            <div class="row-between">
              <span class="tag ${m.status === 'completed' ? 'emerald' : 'gold'}">${m.category.toUpperCase()}</span>
              <span class="tag">${m.status === 'completed' ? (lang === 'he' ? 'הושלמה ✓' : 'Done ✓') : (lang === 'he' ? 'פעילה' : 'Active')}</span>
            </div>
            <h3>${lt(m.title, lang)}</h3>
            <p>${lt(m.desc, lang)}</p>
            <p style="color:#6ee7b7;font-size:12px;">🎁 ${formatMoney(m.rewardCashEur, cur, true, lang)} · +${m.rewardRep} ${lt(UI.reputation, lang)}</p>
            ${
              m.status === 'active'
                ? `<div style="display:flex;gap:6px;flex-wrap:wrap;">
                     <button class="btn btn-primary" data-track-mission="${m.id}">🎯 ${lt(UI.track, lang)}</button>
                     ${m.targetLandmarkId ? `<button class="btn" data-tp="${m.targetLandmarkId}">🚌 ${lang === 'he' ? 'נסיעה מהירה' : 'Fast Travel'}</button>` : ''}
                   </div>`
                : ''
            }
          </div>`
          )
          .join('')}
      </div>
    `;
  }

  private renderInventory(): string {
    const lang = this.state.settings.language;
    const slots = [...this.state.inventory];
    const emptyCount = Math.max(0, 12 - slots.length);
    return `
      <p style="color:var(--text-muted);font-size:13px;margin-bottom:12px;">
        ${lang === 'he' ? 'מערכת מלאי בסגנון חלון עולם פתוח — מפתחות, אישורים, פריטים נדירים ונכסים.' : 'Open-world inventory grid — keys, credentials, rare relics, and equipment.'}
      </p>
      <div class="inv-grid">
        ${slots
          .map(
            (item) => `
          <div class="inv-slot ${item.rarity}" title="${lt(item.desc, lang)}">
            <div style="font-size:30px;">${INV_EMOJIS[item.icon] ?? '📦'}</div>
            <strong style="font-size:12px;">${lt(item.name, lang)}</strong>
            <span style="font-size:10.5px;color:var(--text-muted);line-height:1.25;">${lt(item.desc, lang)}</span>
            <span class="inv-qty">×${item.quantity}</span>
          </div>`
          )
          .join('')}
        ${Array.from({ length: emptyCount })
          .map(() => `<div class="inv-slot empty"><span style="font-size:11px;">${lang === 'he' ? 'פנוי' : 'Empty'}</span></div>`)
          .join('')}
      </div>
    `;
  }

  private renderFinances(): string {
    const s = this.state;
    const lang = s.settings.language;
    const cur = s.settings.currency;
    const club = getOwnedClub(s);
    const worth = computeNetWorthEur(s);

    return `
      <div class="row-between" style="margin-bottom:12px;">
        <span style="font-size:13px;color:var(--text-muted);">
          ${lang === 'he' ? 'הפרדה מלאה בין כספים אישיים לכספי המועדון · יחס המרה פעיל: €1 = ₪4.00' : 'Strict Personal vs Club wallet separation · Rate: €1 = ₪4.00'}
        </span>
        <button class="btn btn-gold" id="fin-cur-toggle">${cur === 'EUR' ? `${lang === 'he' ? 'החלף' : 'Switch'} <span class="num-ltr">€ → ₪</span>` : `${lang === 'he' ? 'החלף' : 'Switch'} <span class="num-ltr">₪ → €</span>`}</button>
      </div>
      <div class="grid-cards" style="margin-bottom:16px;">
        <div class="card gold-ring">
          <span class="tag gold">${lang === 'he' ? 'הון אישי (רכבים, נדל״ן, עסקים)' : 'Personal Cash (Cars, Homes, Businesses)'}</span>
          <h3 style="font-size:24px;"><span class="num-ltr">${formatMoney(s.personalCashEur, cur, false, lang)}</span></h3>
          <p>${lang === 'he' ? 'חוב אישי:' : 'Personal Debt:'} <span class="num-ltr">${formatMoney(s.personalDebtEur, cur, false, lang)}</span></p>
          <p>${lang === 'he' ? 'שווי נטו כולל:' : 'Total Net Worth:'} <strong class="num-ltr">${formatMoney(worth, cur, true, lang)}</strong></p>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn" id="loan-p-take"><span class="num-ltr">+ ${formatMoney(100_000, cur, true, lang)}</span></button>
            <button class="btn" id="loan-p-pay">- ${lang === 'he' ? 'החזר' : 'Repay'}</button>
          </div>
        </div>
        <div class="card owned">
          <span class="tag emerald">${lang === 'he' ? 'תקציב המועדון (שחקנים, שכר, אצטדיון)' : 'Club Budget (Transfers, Wages, Stadium)'}</span>
          <h3 style="font-size:24px;">${club ? `<span class="num-ltr">${formatMoney(club.budgetEur, cur, false, lang)}</span>` : lt(UI.noClub, lang)}</h3>
          <p>${club ? `${lang === 'he' ? 'חוב מועדון:' : 'Club Debt:'} <span class="num-ltr">${formatMoney(club.debtEur, cur, false, lang)}</span>` : (lang === 'he' ? 'רכוש מועדון לפתיחת החשבון' : 'Acquire a club to unlock')}</p>
          ${
            club
              ? `<div style="display:flex;gap:6px;flex-wrap:wrap;">
                   <button class="btn" id="loan-c-take"><span class="num-ltr">+ ${formatMoney(300_000, cur, true, lang)}</span></button>
                   <button class="btn" id="loan-c-pay">- ${lang === 'he' ? 'החזר' : 'Repay'}</button>
                 </div>`
              : ''
          }
        </div>
      </div>
      <div class="card">
        <h3>${lang === 'he' ? 'יומן תנועות כספיות אחרונות' : 'Recent Financial Ledger'}</h3>
        <table class="data-table">
          <thead><tr><th>${lt(UI.day, lang)}</th><th>${lang === 'he' ? 'חשבון' : 'Account'}</th><th>${lang === 'he' ? 'פירוט' : 'Detail'}</th><th>${lang === 'he' ? 'סכום' : 'Amount'}</th></tr></thead>
          <tbody>
            ${s.ledger
              .slice(0, 14)
              .map(
                (l) => `
              <tr>
                <td>${l.day}</td>
                <td><span class="tag ${l.account === 'personal' ? 'gold' : 'emerald'}">${l.account === 'personal' ? (lang === 'he' ? 'אישי' : 'Personal') : (lang === 'he' ? 'מועדון' : 'Club')}</span></td>
                <td>${lt(l.label, lang)}</td>
                <td dir="ltr" style="color:${l.amountEur >= 0 ? '#6ee7b7' : '#fca5a5'};font-weight:700;text-align:end;"><span class="num-ltr">${l.amountEur >= 0 ? '+' : ''}${formatMoney(l.amountEur, cur, false, lang)}</span></td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  private renderBusinesses(): string {
    const lang = this.state.settings.language;
    const cur = this.state.settings.currency;
    return `
      <h3 style="margin-bottom:10px;">🏢 ${lang === 'he' ? 'עסקים, מלונות, קניון, מדיה וסוכנות' : 'Businesses, Hotels, Mall, Media & Agency'}</h3>
      <div class="grid-cards" style="margin-bottom:20px;">
        ${this.state.businesses
          .map((b) => {
            const upCost = Math.round(b.upgradeCostEur * b.level);
            const rev = Math.round(b.weeklyRevenueEur * (1 + (b.level - 1) * 0.55));
            return `
            <div class="card ${b.owned ? 'owned' : ''}">
              <div class="row-between">
                <h3>${lt(b.name, lang)}</h3>
                <span class="tag ${b.owned ? 'emerald' : ''}">${b.owned ? `Lv ${b.level}` : lt(b.locationLabel, lang)}</span>
              </div>
              <p>${lt(b.desc, lang)}</p>
              <p style="color:#f2cc6c;">${lang === 'he' ? 'הכנסה שבועית:' : 'Weekly:'} <strong>${formatMoney(rev, cur, true, lang)}</strong></p>
              ${
                !b.owned
                  ? `<button class="btn btn-primary" data-buy-biz="${b.id}">${lt(UI.buy, lang)} · ${formatMoney(b.costEur, cur, true, lang)}</button>`
                  : `<button class="btn btn-gold" data-upg-biz="${b.id}" ${b.level >= 5 ? 'disabled' : ''}>${b.level >= 5 ? 'MAX' : `${lt(UI.upgrade, lang)} · ${formatMoney(upCost, cur, true, lang)}`}</button>`
              }
            </div>`;
          })
          .join('')}
      </div>
      <h3 style="margin-bottom:10px;">🚗 ${lang === 'he' ? 'סוכנות רכבים (לנהיגה חופשית בעיר)' : 'Dealership (Drivable Vehicles)'}</h3>
      <div class="grid-cards">
        ${this.state.vehicles
          .map((v) => {
            const active = this.state.player.activeVehicleId === v.id;
            return `
            <div class="card ${active ? 'gold-ring' : v.owned ? 'owned' : ''}">
              <div class="row-between">
                <h3>${lt(v.name, lang)}</h3>
                <span style="width:16px;height:16px;border-radius:50%;background:${v.color};border:1px solid #fff;"></span>
              </div>
              <p>${lang === 'he' ? 'מהירות מרבית:' : 'Top Speed:'} ${v.maxSpeed * 6} km/h</p>
              <button class="btn ${active ? 'btn-gold' : v.owned ? '' : 'btn-primary'}" data-buy-car="${v.id}">
                ${active ? (lang === 'he' ? 'רכב פעיל ✓' : 'Active ✓') : v.owned ? (lang === 'he' ? 'בחר רכב' : 'Select') : `${lt(UI.buy, lang)} · ${formatMoney(v.costEur, cur, true, lang)}`}
              </button>
            </div>`;
          })
          .join('')}
      </div>
    `;
  }

  private renderClub(): string {
    const s = this.state;
    const lang = s.settings.language;
    const cur = s.settings.currency;
    const club = getOwnedClub(s);

    if (!club) {
      return `
        <div class="card gold-ring" style="margin-bottom:14px;">
          <h3>${lang === 'he' ? 'התחלת ללא מועדון — בחר מועדון מליגת העל!' : 'Self-Made Mode — Choose Any Israeli Premier League Club!'}</h3>
          <p>${lang === 'he' ? 'צבור הון אישי מעסקים ומהשקעות ורכוש כל אחד מ־14 המועדונים.' : 'Grow personal wealth via businesses and acquire any of the 14 clubs.'}</p>
        </div>
        <div class="grid-cards">
          ${s.clubs
            .slice(0, 14)
            .map((c) => {
              const price = getClubTakeoverPrice(c);
              return `
              <div class="card">
                <div class="row-between" style="align-items:center;gap:8px;">
                  <div style="display:flex;align-items:center;gap:8px;">
                    ${getClubCrestSvg(c.id, 34)}
                    <h3 style="margin:0;">${lt(c.name, lang)}</h3>
                  </div>
                  <span class="tag sky">${lt(UI.reputation, lang)} ${c.reputation}</span>
                </div>
                <p>${lt(c.city, lang)} · ${lang === 'he' ? 'תקציב:' : 'Budget:'} ${formatMoney(c.budgetEur, cur, true, lang)}</p>
                <p>${lang === 'he' ? 'אצטדיון:' : 'Stadium:'} ${c.stadiumCapacity.toLocaleString()} · ${lang === 'he' ? 'אוהדים:' : 'Fans:'} ${c.fanCount.toLocaleString()}</p>
                <button class="btn btn-primary" data-buy-club="${c.id}">${lt(UI.buy, lang)} · ${formatMoney(price, cur, true, lang)}</button>
              </div>`;
            })
            .join('')}
        </div>
      `;
    }

    const roster = getClubPlayers(s, club.id);
    const starters = roster.filter((p) => p.isStarter);
    const bench = roster.filter((p) => !p.isStarter);
    const windowOpen = isTransferWindowOpen(s);
    const nextFx = getNextPlayerFixture(s);
    const cdSec = getStadiumCooldownRemainingSec(club);

    let tabHtml = '';
    if (this.clubTab === 'overview') {
      tabHtml = `
        <div class="grid-cards" style="margin-bottom:14px;">
          <div class="card gold-ring">
            <div style="display:flex;align-items:center;gap:12px;margin-bottom:6px;">
              ${getClubCrestSvg(club.id, 46)}
              <div>
                <h3 style="margin:0;">${lt(club.name, lang)} (${club.shortCode})</h3>
                <small style="color:var(--text-muted);">${lt(club.city, lang)} · ${lang === 'he' ? 'מערך:' : 'Formation:'} <strong>${s.formation ?? '4-3-3'}</strong></small>
              </div>
            </div>
            <p>${lt(UI.reputation, lang)}: <strong>${club.reputation}</strong> · ${lang === 'he' ? 'ביטחון הנהלה:' : 'Board:'} <strong>${club.boardConfidence}%</strong></p>
            <p>${lang === 'he' ? 'אוהדים:' : 'Fans:'} <strong>${club.fanCount.toLocaleString()}</strong> · ${lang === 'he' ? 'נאמנות:' : 'Loyalty:'} <strong>${club.fanLoyalty}%</strong></p>
            <p>${lang === 'he' ? 'תקציב מועדון:' : 'Club Cash:'} <strong style="color:#6ee7b7">${formatMoney(club.budgetEur, cur, true, lang)}</strong></p>
            <p style="font-size:12px;color:#facc15;margin-top:4px;">🏆 FIFA 3D: ${s.openWorld.fifaWins ?? 0} ${lang === 'he' ? 'ניצחונות' : 'wins'} · ${s.openWorld.fifaGoals ?? 0} ${lang === 'he' ? 'שערים' : 'goals'}</p>
          </div>
          <div class="card">
            <h3>⚽ ${lang === 'he' ? 'המשחק הבא' : 'Next Matchday'}</h3>
            ${
              nextFx
                ? `<p style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    ${getClubCrestSvg(nextFx.homeClubId, 24)}
                    <strong>${lt(s.clubs.find((c) => c.id === nextFx.homeClubId)!.name, lang)}</strong>
                    <span>vs</span>
                    ${getClubCrestSvg(nextFx.awayClubId, 24)}
                    <strong>${lt(s.clubs.find((c) => c.id === nextFx.awayClubId)!.name, lang)}</strong>
                    <span class="tag sky">${lt(UI.day, lang)} ${nextFx.day}</span>
                   </p>
                   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
                     <button class="btn btn-gold" id="club-play-fifa">🎮 ${lang === 'he' ? 'שחק בעצמך (3D FIFA)' : 'Play 3D FIFA Match'}</button>
                     <button class="btn btn-primary" id="club-play-match">🏟️ ${lang === 'he' ? 'צפה במשחק חי באצטדיון' : 'Watch Live Match'}</button>
                   </div>`
                : `<p>${lang === 'he' ? 'כל המשחקים הושלמו לעונה זו.' : 'Season fixtures completed.'}</p>`
            }
          </div>
        </div>
        <div class="grid-cards">
          <div class="card">
            <h3>🤝 ${lang === 'he' ? 'חסויות ראשיות' : 'Shirt Sponsors'}</h3>
            <p>${lang === 'he' ? 'נוכחי:' : 'Active:'} <strong>${club.sponsorName ?? '—'}</strong> (${formatMoney(club.sponsorWeeklyEur, cur, true, lang)}/${lang === 'he' ? 'שבוע' : 'wk'})</p>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${SPONSOR_OFFERS.map((o, idx) => `<button class="btn" data-sponsor="${idx}">${o.name} (${o.minRep}+)</button>`).join('')}
            </div>
          </div>
          <div class="card">
            <h3>🏟️ ${lang === 'he' ? 'זכויות שם לאצטדיון' : 'Stadium Naming Rights'}</h3>
            <p>${lang === 'he' ? 'נוכחי:' : 'Active:'} <strong>${club.namingRightsName ?? lt(club.stadiumName, lang)}</strong></p>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${NAMING_RIGHTS_OFFERS.map((o, idx) => `<button class="btn" data-naming="${idx}">${o.name} (${o.minRep}+)</button>`).join('')}
            </div>
          </div>
        </div>
      `;
    } else if (this.clubTab === 'squad') {
      const rows = (list: typeof roster) =>
        list
          .map(
            (p) => `
          <tr>
            <td><span class="pos-badge pos-${p.position}">${p.position}</span></td>
            <td><strong>${p.name}</strong>${p.isYouth ? ' <span class="tag sky">Y</span>' : ''}</td>
            <td>${p.age}</td>
            <td><span class="num-ltr"><strong>${p.rating}</strong> / <span style="color:var(--text-muted)">${p.potential}</span></span></td>
            <td><span class="num-ltr">${formatMoney(p.marketValueEur, cur, true, lang)}</span></td>
            <td><span class="num-ltr">${formatMoney(p.wageWeeklyEur, cur, true, lang)}</span></td>
            <td>${p.morale}%</td>
            <td><button class="btn btn-danger" data-sell-player="${p.id}">${lang === 'he' ? 'מכור' : 'Sell'}</button></td>
          </tr>`
          )
          .join('');
      tabHtml = `
        <h3 style="margin-bottom:6px;color:var(--gold-bright);">⭐ ${lt(UI.starters, lang)} (${starters.length})</h3>
        <div style="overflow-x:auto;margin-bottom:14px;">
          <table class="data-table">
            <thead><tr><th>POS</th><th>${lang === 'he' ? 'שחקן' : 'Player'}</th><th>${lang === 'he' ? 'גיל' : 'Age'}</th><th>OVR/POT</th><th>${lang === 'he' ? 'שווי' : 'Value'}</th><th>${lang === 'he' ? 'שכר' : 'Wage'}</th><th>${lang === 'he' ? 'מורל' : 'Morale'}</th><th></th></tr></thead>
            <tbody>${rows(starters)}</tbody>
          </table>
        </div>
        <h3 style="margin-bottom:6px;">🪑 ${lt(UI.squadRest, lang)} (${bench.length})</h3>
        <div style="overflow-x:auto;">
          <table class="data-table">
            <thead><tr><th>POS</th><th>${lang === 'he' ? 'שחקן' : 'Player'}</th><th>${lang === 'he' ? 'גיל' : 'Age'}</th><th>OVR/POT</th><th>${lang === 'he' ? 'שווי' : 'Value'}</th><th>${lang === 'he' ? 'שכר' : 'Wage'}</th><th>${lang === 'he' ? 'מורל' : 'Morale'}</th><th></th></tr></thead>
            <tbody>${rows(bench)}</tbody>
          </table>
        </div>
      `;
    } else if (this.clubTab === 'transfers') {
      const targets = s.players.filter((p) => p.clubId !== club.id).slice(0, 18);
      tabHtml = `
        <div class="row-between" style="margin-bottom:10px;">
          <span class="tag ${windowOpen ? 'emerald' : 'danger'}">${windowOpen ? lt(UI.openWindow, lang) : lt(UI.closedWindow, lang)}</span>
          <span style="font-size:12px;color:var(--text-muted);">${lang === 'he' ? 'כוכבים דורשים מוניטין מועדון מתאים (לא רק כסף!)' : 'Stars weigh club reputation, not wages alone!'}</span>
        </div>
        <div style="overflow-x:auto;">
          <table class="data-table">
            <thead><tr><th>POS</th><th>${lang === 'he' ? 'שחקן' : 'Player'}</th><th>${lang === 'he' ? 'מועדון' : 'Club'}</th><th>OVR</th><th>${lang === 'he' ? 'שווי' : 'Fee'}</th><th></th></tr></thead>
            <tbody>
              ${targets
                .map((p) => {
                  const seller = s.clubs.find((c) => c.id === p.clubId);
                  return `
                  <tr>
                    <td><span class="pos-badge pos-${p.position}">${p.position}</span></td>
                    <td><strong>${p.name}</strong></td>
                    <td>${seller ? lt(seller.name, lang) : '—'}</td>
                    <td>${p.rating}</td>
                    <td>${formatMoney(p.marketValueEur, cur, true, lang)}</td>
                    <td><button class="btn btn-primary" data-buy-player="${p.id}" ${!windowOpen ? 'disabled' : ''}>${lang === 'he' ? 'הגש הצעה' : 'Sign Offer'}</button></td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } else if (this.clubTab === 'tactics') {
      const formations: FormationId[] = ['4-3-3', '4-4-2', '4-2-3-1', '3-5-2'];
      const activeF = s.formation ?? '4-3-3';
      const facs: Array<{ key: 'training' | 'youth' | 'medical' | 'innovation'; lv: number; base: number; label: string }> = [
        { key: 'training', lv: club.trainingLevel, base: 280_000, label: lang === 'he' ? 'מתקני אימונים' : 'Training Center' },
        { key: 'youth', lv: club.youthLevel, base: 240_000, label: lang === 'he' ? 'אקדמיית נוער' : 'Youth Academy' },
        { key: 'medical', lv: club.medicalLevel, base: 220_000, label: lang === 'he' ? 'מרכז רפואי' : 'Medical Center' },
        { key: 'innovation', lv: club.innovationLevel, base: 320_000, label: lang === 'he' ? 'מעבדת דאטה ו-AI' : 'Data & AI Lab' },
      ];
      tabHtml = `
        <div class="card gold-ring" style="margin-bottom:14px;">
          <h3>🧭 ${lang === 'he' ? 'מערך טקטי (משפיע על משחק ה-3D FIFA!)' : 'Tactical Formation (Applied in 3D FIFA!)'}</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
            ${formations.map((fm) => `<button class="btn ${activeF === fm ? 'btn-gold' : ''}" data-formation="${fm}">${fm}</button>`).join('')}
          </div>
        </div>
        <div class="grid-cards">
          ${facs
            .map(
              (f) => `
            <div class="card">
              <div class="row-between"><strong>${f.label}</strong><span class="tag sky">Lv ${f.lv}/5</span></div>
              <div class="progress-track" style="margin:8px 0;"><div class="progress-fill" style="width:${(f.lv / 5) * 100}%"></div></div>
              <button class="btn btn-primary" data-upg-fac="${f.key}" ${f.lv >= 5 ? 'disabled' : ''}>
                ${f.lv >= 5 ? 'MAX' : `${lt(UI.upgrade, lang)} · ${formatMoney(f.lv * f.base, cur, true, lang)}`}
              </button>
            </div>`
            )
            .join('')}
        </div>
      `;
    } else if (this.clubTab === 'staff') {
      tabHtml = `
        <h3 style="margin-bottom:8px;">👔 ${lang === 'he' ? 'צוות מקצועי פעיל' : 'Active Staff'} (${club.staff.length})</h3>
        <div class="grid-cards" style="margin-bottom:16px;">
          ${club.staff
            .map(
              (st) => `
            <div class="card owned">
              <div class="row-between"><strong>${st.name}</strong><span class="tag">${st.rating} OVR</span></div>
              <p>${st.role.replace('_', ' ')} · ${formatMoney(st.salaryWeeklyEur, cur, true, lang)}/${lang === 'he' ? 'שב' : 'wk'}</p>
              <button class="btn btn-danger" data-fire-staff="${st.id}">${lang === 'he' ? 'שחרר' : 'Release'}</button>
            </div>`
            )
            .join('')}
        </div>
        <h3 style="margin-bottom:8px;">➕ ${lang === 'he' ? 'שוק המאמנים והסקאוטים' : 'Staff Market'}</h3>
        <div class="grid-cards">
          ${STAFF_MARKET_POOL.map(
            (cand, idx) => `
            <div class="card">
              <div class="row-between"><strong>${cand.name}</strong><span class="tag sky">${cand.rating} OVR</span></div>
              <p>${lt(cand.philosophy, lang)}</p>
              <p>${formatMoney(cand.salaryWeeklyEur, cur, true, lang)}/${lang === 'he' ? 'שב' : 'wk'}</p>
              <button class="btn btn-primary" data-hire-staff="${idx}">${lang === 'he' ? 'החתם' : 'Hire'} · ${formatMoney(cand.salaryWeeklyEur * 3, cur, true, lang)}</button>
            </div>`
          ).join('')}
        </div>
      `;
    } else if (this.clubTab === 'stadium') {
      const upCost = club.stadiumLevel * 450_000;
      tabHtml = `
        <div class="card gold-ring">
          <h3>🏟️ ${lt(club.stadiumName, lang)} — ${lang === 'he' ? 'שלב' : 'Level'} ${club.stadiumLevel} / 5</h3>
          <p>${lang === 'he' ? 'תכולה:' : 'Capacity:'} <strong>${club.stadiumCapacity.toLocaleString()}</strong> · ${lang === 'he' ? 'כל שדרוג משנה את מודל האצטדיון התלת־ממדי בעולם!' : 'Every upgrade transforms the 3D arena outside!'}</p>
          <div class="progress-track"><div class="progress-fill" style="width:${(club.stadiumLevel / 5) * 100}%"></div></div>
          <p id="stad-cd-label" style="color:var(--gold-bright);">${cdSec > 0 ? (lang === 'he' ? `המתנה לשדרוג הבא: ${cdSec} שניות` : `Next upgrade in: ${cdSec}s`) : (lang === 'he' ? 'מוכן לשדרוג!' : 'Ready to upgrade!')}</p>
          <button class="btn btn-gold" id="btn-upg-stadium" ${club.stadiumLevel >= 5 || cdSec > 0 ? 'disabled' : ''}>
            ${club.stadiumLevel >= 5 ? 'MAX LEVEL 5' : `${lt(UI.upgrade, lang)} · ${formatMoney(upCost, cur, true, lang)}`}
          </button>
        </div>
      `;
    } else {
      const israeliIds = s.clubs.slice(0, 14).map((c) => c.id);
      const sorted = s.clubs
        .filter((c) => israeliIds.includes(c.id))
        .sort((a, b) => b.points - a.points || b.gf - b.ga - (a.gf - a.ga));
      const topScorers = getTopScorers(s, 8);
      tabHtml = `
        <h3 style="margin-bottom:8px;">🇮🇱 ${lang === 'he' ? 'טבלת ליגת העל (14 קבוצות)' : 'Israeli Premier League Table (14 Clubs)'}</h3>
        <div style="overflow-x:auto;margin-bottom:16px;">
          <table class="data-table">
            <thead><tr><th>#</th><th>${lang === 'he' ? 'מועדון' : 'Club'}</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>PTS</th></tr></thead>
            <tbody>
              ${sorted
                .map(
                  (c, i) => `
                <tr style="${c.id === club.id ? 'background:rgba(16,185,129,0.16);' : ''}">
                  <td>${i + 1}</td>
                  <td><div style="display:flex;align-items:center;gap:8px;">${getClubCrestSvg(c.id, 22)}<strong>${lt(c.name, lang)}</strong></div></td>
                  <td>${c.played}</td><td>${c.wins}</td><td>${c.draws}</td><td>${c.losses}</td>
                  <td>${c.gf - c.ga}</td><td><strong>${c.points}</strong></td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
        <h3 style="margin-bottom:8px;">👟 ${lang === 'he' ? 'מלכי השערים' : 'Top Scorers'}</h3>
        <table class="data-table">
          <thead><tr><th>#</th><th>${lang === 'he' ? 'שחקן' : 'Player'}</th><th>${lang === 'he' ? 'קבוצה' : 'Club'}</th><th>⚽</th><th>OVR</th></tr></thead>
          <tbody>
            ${topScorers
              .map(
                (t, i) => `
              <tr>
                <td>${i + 1}</td>
                <td><strong>${t.player.name}</strong></td>
                <td>${t.club ? `<span style="display:inline-flex;align-items:center;gap:6px;">${getClubCrestSvg(t.club.id, 18)}${lt(t.club.name, lang)}</span>` : '—'}</td>
                <td><strong>${t.player.goals}</strong></td>
                <td>${t.player.rating}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `;
    }

    return `
      <div class="subtabs">
        ${(['overview', 'squad', 'transfers', 'tactics', 'staff', 'stadium', 'table'] as const)
          .map(
            (t) => `<button class="subtab ${this.clubTab === t ? 'active' : ''}" data-club-tab="${t}">
              ${
                t === 'overview' ? (lang === 'he' ? 'סקירה' : 'Overview')
                : t === 'squad' ? (lang === 'he' ? 'סגל' : 'Squad')
                : t === 'transfers' ? (lang === 'he' ? 'העברות' : 'Transfers')
                : t === 'tactics' ? (lang === 'he' ? 'טקטיקה' : 'Tactics')
                : t === 'staff' ? (lang === 'he' ? 'צוות' : 'Staff')
                : t === 'stadium' ? (lang === 'he' ? 'אצטדיון' : 'Stadium')
                : (lang === 'he' ? 'טבלה' : 'Table')
              }
            </button>`
          )
          .join('')}
      </div>
      ${tabHtml}
    `;
  }

  private renderAgency(): string {
    const lang = this.state.settings.language;
    const cur = this.state.settings.currency;
    const agencyOwned = this.state.businesses.find((b) => b.type === 'agency')?.owned ?? false;
    const candidates = this.state.players.filter((p) => !this.state.agencyClients.some((c) => c.playerId === p.id)).slice(0, 8);

    return `
      ${
        !agencyOwned
          ? `<div class="card gold-ring" style="margin-bottom:14px;">
               <h3>${lang === 'he' ? 'סוכנות הספורט עוד לא בבעלותך' : 'Sports Agency Not Owned Yet'}</h3>
               <p>${lang === 'he' ? 'רכוש את סוכנות הספורט בלשונית עסקים כדי לייצג שחקנים ולהרוויח 8% עמלת העברה!' : 'Acquire the Sports Agency in Businesses to represent players and earn 8% commissions!'}</p>
               <button class="btn btn-primary" data-jump-app="businesses">${lang === 'he' ? 'עבור לעסקים' : 'Open Businesses'}</button>
             </div>`
          : ''
      }
      <h3 style="margin-bottom:8px;">🤝 ${lang === 'he' ? 'הלקוחות שלי' : 'Signed Clients'} (${this.state.agencyClients.length})</h3>
      <div class="grid-cards" style="margin-bottom:16px;">
        ${
          this.state.agencyClients.length === 0
            ? `<p style="color:var(--text-muted);">${lang === 'he' ? 'עדיין אין לקוחות חתומים.' : 'No clients signed yet.'}</p>`
            : this.state.agencyClients
                .map(
                  (c) => `
              <div class="card owned">
                <strong>${c.playerName} <span class="pos-badge pos-${c.position}">${c.position}</span></strong>
                <p>OVR ${c.rating} · ${lang === 'he' ? 'עמלה:' : 'Commission:'} ${Math.round(c.commissionRate * 100)}%</p>
              </div>`
                )
                .join('')
        }
      </div>
      <h3 style="margin-bottom:8px;">${lang === 'he' ? 'החתמת כישרונות לייצוג' : 'Sign Players to Agency'}</h3>
      <div class="grid-cards">
        ${candidates
          .map(
            (p) => `
          <div class="card">
            <div class="row-between">
              <strong>${p.name}</strong>
              <span class="pos-badge pos-${p.position}">${p.position}</span>
            </div>
            <p>OVR ${p.rating} · ${formatMoney(p.marketValueEur, cur, true, lang)}</p>
            <button class="btn btn-primary" data-sign-client="${p.id}" ${!agencyOwned ? 'disabled' : ''}>${lang === 'he' ? 'החתם לסוכנות' : 'Sign Client'}</button>
          </div>`
          )
          .join('')}
      </div>
    `;
  }

  private renderResidences(): string {
    const lang = this.state.settings.language;
    const cur = this.state.settings.currency;
    return `
      <div class="card gold-ring" style="margin-bottom:14px;">
        <h3>⏰ ${lang === 'he' ? 'מנוחה והקדמת זמן (לדוגמה כדי לתפוס את חלון רביעי 04:00!)' : 'Rest & Advance Time (Catch Wed 04:00 Secret Window!)'}</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn" id="rest-2h">+2h</button>
          <button class="btn" id="rest-6h">+6h</button>
          <button class="btn btn-primary" id="rest-wed04">${lang === 'he' ? 'קפוץ לרביעי 04:05 🌙' : 'Jump to Wed 04:05 🌙'}</button>
        </div>
      </div>
      <div class="grid-cards">
        ${this.state.residences
          .map((r) => {
            const active = this.state.activeResidenceId === r.id;
            return `
            <div class="card ${active ? 'gold-ring' : r.owned ? 'owned' : ''}">
              <h3>${lt(r.name, lang)}</h3>
              <p>${lt(r.desc, lang)}</p>
              <p>${lang === 'he' ? 'בונוס מוניטין:' : 'Rep Bonus:'} +${r.reputationBonus}</p>
              <button class="btn ${active ? 'btn-gold' : 'btn-primary'}" data-buy-res="${r.id}">
                ${active ? (lang === 'he' ? 'בית פעיל ✓' : 'Current Home ✓') : r.owned ? (lang === 'he' ? 'עבור לגור כאן' : 'Move In') : `${lt(UI.buy, lang)} · ${formatMoney(r.costEur, cur, true, lang)}`}
              </button>
            </div>`;
          })
          .join('')}
      </div>
    `;
  }

  private renderFlights(): string {
    const lang = this.state.settings.language;
    const cur = this.state.settings.currency;
    return `
      <div class="card ${this.state.hasPrivateJet ? 'owned' : 'gold-ring'}" style="margin-bottom:14px;">
        <div class="row-between">
          <div>
            <h3>✈️ ${lang === 'he' ? 'מטוס פרטי — Agroise One' : 'Private Jet — Agroise One'}</h3>
            <p>${lang === 'he' ? 'טוס לכל יעד בעולם בעלות אפס והגדל את המוניטין הבינלאומי ב-+10.' : 'Zero-cost global flights and +10 global reputation.'}</p>
          </div>
          <button class="btn btn-gold" id="btn-buy-jet" ${this.state.hasPrivateJet ? 'disabled' : ''}>
            ${this.state.hasPrivateJet ? (lang === 'he' ? 'בהאנגר ✓' : 'Owned ✓') : `${lt(UI.buy, lang)} · ${formatMoney(1_200_000, cur, true, lang)}`}
          </button>
        </div>
      </div>
      <div class="grid-cards">
        ${FLIGHT_DESTINATIONS.map((d) => {
          const infl = this.state.countryInfluence[d.country.en] ?? 5;
          const cost = this.state.hasPrivateJet ? 0 : d.ticketCostEur;
          return `
          <div class="card">
            <div class="row-between">
              <h3>${lt(d.city, lang)} (${lt(d.country, lang)})</h3>
              <span class="tag sky">${lang === 'he' ? 'השפעה:' : 'Influence:'} ${infl}%</span>
            </div>
            <p>${lang === 'he' ? 'פוטנציאל עסקאות משקיעים:' : 'Investor Deal Gain:'} +${formatMoney(d.investorBonusEur, cur, true, lang)}</p>
            <button class="btn btn-primary" data-fly="${d.id}">🛫 ${lang === 'he' ? 'טוס עכשיו' : 'Fly'} (${cost === 0 ? (lang === 'he' ? 'חינם' : 'Free') : formatMoney(cost, cur, true, lang)})</button>
          </div>`;
        }).join('')}
      </div>
    `;
  }

  private renderGoals(): string {
    const lang = this.state.settings.language;
    const cur = this.state.settings.currency;
    return `
      <p style="color:var(--text-muted);font-size:13px;margin-bottom:12px;">
        ${lang === 'he' ? 'מערכת GOALS — החיים שלך, החוקים שלך. תמיד יש חלום גדול יותר להשיג.' : 'GOALS System — Your life, your rules. There is always a bigger dream ahead.'}
      </p>
      <div class="grid-cards">
        ${this.state.goals
          .map((g) => {
            const pct = Math.min(100, Math.round((g.current / g.target) * 100));
            return `
            <div class="card ${g.completed ? 'owned' : 'gold-ring'}">
              <div class="row-between">
                <h3>${lt(g.title, lang)}</h3>
                <span class="tag ${g.completed ? 'emerald' : 'gold'}">${pct}%</span>
              </div>
              <p>${lt(g.desc, lang)}</p>
              <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
              <small style="color:var(--text-muted);">${g.current.toLocaleString()} / ${g.target.toLocaleString()} · 🎁 ${formatMoney(g.rewardCashEur, cur, true, lang)}</small>
            </div>`;
          })
          .join('')}
      </div>
    `;
  }

  private renderHall(): string {
    const lang = this.state.settings.language;
    if (this.state.hallOfFame.length === 0) {
      return `<p style="color:var(--text-muted);">${lang === 'he' ? 'היכל התהילה מחכה לרגעים הגדולים שלך — זכה בתואר, רכוש מועדון או גלה סוד!' : 'Your Hall of Fame awaits trophies, takeovers, and secret discoveries!'}</p>`;
    }
    return `
      <div class="grid-cards">
        ${this.state.hallOfFame
          .map(
            (h) => `
          <div class="card gold-ring">
            <span class="tag gold">👑 ${lt(UI.day, lang)} ${h.day}</span>
            <h3>${lt(h.title, lang)}</h3>
            <p>${lt(h.detail, lang)}</p>
          </div>`
          )
          .join('')}
      </div>
    `;
  }

  private renderCalendar(): string {
    const lang = this.state.settings.language;
    return `
      <div class="grid-cards">
        ${this.state.calendar
          .map(
            (c) => `
          <div class="card">
            <div class="row-between">
              <span class="tag ${c.type === 'match' ? 'emerald' : 'gold'}">${c.type.toUpperCase()}</span>
              <span style="font-size:12px;color:var(--text-muted);">${lt(UI.day, lang)} ${c.day} · ${formatClock(c.hour, 0)}</span>
            </div>
            <h3>${lt(c.title, lang)}</h3>
            ${c.landmarkId ? `<button class="btn" data-route="${c.landmarkId}">📍 ${lt(UI.track, lang)}</button>` : ''}
          </div>`
          )
          .join('')}
      </div>
    `;
  }

  private renderContacts(): string {
    const lang = this.state.settings.language;
    return `
      <div class="grid-cards">
        ${this.state.contacts
          .map(
            (npc) => `
          <div class="card">
            <div class="row-between">
              <h3>${npc.name}</h3>
              <span class="tag sky">${npc.relationship}%</span>
            </div>
            <p><strong>${lt(npc.role, lang)}</strong> · ${lt(npc.personality, lang)}</p>
            <div class="progress-track"><div class="progress-fill" style="width:${npc.relationship}%"></div></div>
            <button class="btn btn-primary" data-tp="${npc.locationLandmarkId}">🚌 ${lang === 'he' ? 'סע לפגישה' : 'Go Meet'}</button>
          </div>`
          )
          .join('')}
      </div>
    `;
  }

  private renderSaves(): string {
    const lang = this.state.settings.language;
    const saved = listSaveSlots();
    const slots: SaveSlotId[] = ['auto', 'slot1', 'slot2', 'slot3'];
    const profiles = listUsernameProfiles();
    const activeUser = this.state.username || this.state.player.name || 'guest';
    const actionLog = (this.state.actionLog ?? []).slice(0, 14);

    return `
      <div class="card gold-ring" style="margin-bottom:14px;">
        <div class="row-between" style="flex-wrap:wrap;gap:8px;">
          <div>
            <h3 style="margin:0;">👤 ${lang === 'he' ? 'פרופיל שמירה חיצוני (ללא הרשמה)' : 'External Username Vault (No Signup)'}</h3>
            <p style="margin:4px 0 0;color:var(--text-muted);">${lang === 'he' ? 'משתמש פעיל:' : 'Active username:'} <strong style="color:#facc15;">${activeUser}</strong> · ${lang === 'he' ? 'שמירה כפולה: LocalStorage + IndexedDB' : 'Dual persist: LocalStorage + IndexedDB'}</p>
          </div>
          <button class="btn btn-gold" id="btn-save-profile">💾 ${lang === 'he' ? 'שמור לפרופיל שלי' : 'Save to Profile'}</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
          <input id="inp-switch-username" type="text" placeholder="${lang === 'he' ? 'הקלד שם משתמש חדש/קיים...' : 'Switch/save username...'}" value="${activeUser}" style="flex:1;min-width:160px;padding:7px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.2);background:rgba(15,23,42,0.85);color:#fff;" />
          <button class="btn btn-primary" id="btn-switch-profile">${lang === 'he' ? 'החלף / טען משתמש' : 'Switch / Load'}</button>
        </div>
        ${
          profiles.length > 0
            ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;">
                ${profiles
                  .map(
                    (pf) => `<span class="tag" style="display:inline-flex;align-items:center;gap:6px;padding:5px 8px;">
                      <button class="btn" style="padding:2px 6px;font-size:11px;" data-load-user="${pf.username}">👤 ${pf.username} (D${pf.day})</button>
                      <button class="btn btn-danger" style="padding:1px 5px;font-size:10px;" data-del-user="${pf.username}">✕</button>
                    </span>`
                  )
                  .join('')}
              </div>`
            : ''
        }
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
        <button class="btn btn-gold" id="btn-export-json">⬇️ ${lang === 'he' ? 'ייצוא גיבוי JSON' : 'Export JSON Backup'}</button>
        <label class="btn" style="cursor:pointer;">
          ⬆️ ${lang === 'he' ? 'ייבוא שמירה JSON' : 'Import JSON Save'}
          <input type="file" id="inp-import-json" accept="application/json" style="display:none;" />
        </label>
        <button class="btn" id="btn-restore-backup">♻️ ${lang === 'he' ? 'שחזר מגיבוי אוטומטי' : 'Restore Backup'}</button>
      </div>
      <div class="grid-cards" style="margin-bottom:14px;">
        ${slots
          .map((slot) => {
            const meta = saved.find((x) => x.slot === slot);
            return `
            <div class="card ${meta ? 'owned' : ''}">
              <h3>💾 ${slot === 'auto' ? (lang === 'he' ? 'שמירה אוטומטית' : 'Autosave') : slot.toUpperCase()}</h3>
              ${
                meta
                  ? `<p>${meta.playerName} · ${lt(UI.season, lang)} ${meta.season}, ${lt(UI.day, lang)} ${meta.day}</p>
                     <p>${meta.clubName ? lt(meta.clubName, lang) : lt(UI.noClub, lang)}</p>`
                  : `<p>${lang === 'he' ? 'סלוט ריק' : 'Empty slot'}</p>`
              }
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${slot !== 'auto' ? `<button class="btn btn-primary" data-save-slot="${slot}">${lang === 'he' ? 'שמור' : 'Save'}</button>` : ''}
                ${meta ? `<button class="btn" data-load-slot="${slot}">${lang === 'he' ? 'טען' : 'Load'}</button>` : ''}
                ${meta && slot !== 'auto' ? `<button class="btn btn-danger" data-del-slot="${slot}">✕</button>` : ''}
              </div>
            </div>`;
          })
          .join('')}
      </div>
      <div class="card">
        <h3>📜 ${lang === 'he' ? `יומן פעולות של ${activeUser}` : `Action Log (${activeUser})`}</h3>
        ${
          actionLog.length === 0
            ? `<p style="color:var(--text-muted);">${lang === 'he' ? 'עדיין לא נרשמו פעולות.' : 'No actions recorded yet.'}</p>`
            : `<ul style="margin:6px 0 0;padding-inline-start:18px;font-size:12px;line-height:1.7;">
                ${actionLog.map((e) => `<li><strong>${lt(UI.day, lang)} ${e.day}:</strong> ${e.text}</li>`).join('')}
              </ul>`
        }
      </div>
    `;
  }

  private renderSettings(): string {
    const s = this.state;
    const lang = s.settings.language;
    return `
      <div class="grid-cards" style="margin-bottom:18px;">
        <div class="card">
          <h3>🌐 ${lang === 'he' ? 'שפה ומטבע' : 'Language & Currency'}</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn ${lang === 'he' ? 'btn-primary' : ''}" id="set-he">עברית (RTL)</button>
            <button class="btn ${lang === 'en' ? 'btn-primary' : ''}" id="set-en">English (LTR)</button>
            <button class="btn ${s.settings.currency === 'EUR' ? 'btn-gold' : ''}" id="set-eur">€ EUR</button>
            <button class="btn ${s.settings.currency === 'ILS' ? 'btn-gold' : ''}" id="set-ils">₪ ILS</button>
          </div>
        </div>
        <div class="card">
          <h3>🔊 ${lang === 'he' ? 'שמע וגרפיקה' : 'Audio & Graphics'}</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn" id="set-mute">${s.settings.muted ? (lang === 'he' ? 'הפעל שמע' : 'Unmute') : (lang === 'he' ? 'השתק' : 'Mute')}</button>
            <button class="btn" id="set-gfx">${lang === 'he' ? 'איכות:' : 'Graphics:'} ${s.settings.graphics.toUpperCase()}</button>
            <button class="btn" id="set-touch">${lang === 'he' ? 'ג׳ויסטיק:' : 'Touch:'} ${s.settings.touchControls.toUpperCase()}</button>
          </div>
        </div>
      </div>
      <div class="card">
        <h3>📋 ${lang === 'he' ? 'סטטוס פיתוח שקוף (סעיף 31 במסמך האב)' : 'Transparent Dev Status Matrix (Doc Section 31)'}</h3>
        <table class="data-table">
          <thead><tr><th>${lang === 'he' ? 'מערכת' : 'System'}</th><th>${lang === 'he' ? 'מצב' : 'Status'}</th><th>${lang === 'he' ? 'הערה' : 'Notes'}</th></tr></thead>
          <tbody>
            ${DEV_STATUS_MATRIX.map(
              (r) => `
              <tr>
                <td><strong>${lt(r.system, lang)}</strong></td>
                <td><span class="tag ${r.status === 'live' ? 'emerald' : r.status === 'partial' ? 'gold' : 'sky'}">${r.status === 'live' ? (lang === 'he' ? 'קיים' : 'LIVE') : r.status === 'partial' ? (lang === 'he' ? 'קיים חלקית' : 'PARTIAL') : (lang === 'he' ? 'בתכנון' : 'PLANNED')}</span></td>
                <td>${lt(r.note, lang)}</td>
              </tr>`
            ).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  private wireBodyEvents(): void {
    const root = this.backdrop;
    if (!root) return;
    const s = this.state;

    // Map canvas setup
    const mapCanvas = root.querySelector('#ph-map-canvas') as HTMLCanvasElement | null;
    if (mapCanvas) {
      drawCityMap(mapCanvas, s, true);
      mapCanvas.addEventListener('click', (ev) => {
        const hit = hitTestMapLandmark(mapCanvas, ev.clientX, ev.clientY, s);
        if (hit) {
          s.waypointLandmarkId = hit.id;
          this.hooks.onToast({
            kind: 'info',
            text: { he: `Waze מנווט אל: ${hit.name.he}`, en: `Waze routing to: ${hit.name.en}` },
          });
          this.hooks.onStateChanged();
          drawCityMap(mapCanvas, s, true);
        }
      });
    }

    root.querySelectorAll<HTMLButtonElement>('[data-route]').forEach((b) =>
      b.addEventListener('click', () => {
        s.waypointLandmarkId = b.dataset.route!;
        const lm = LANDMARKS.find((l) => l.id === s.waypointLandmarkId);
        if (lm) {
          this.hooks.onToast({ kind: 'info', text: { he: `מסלול פעיל אל: ${lm.name.he}`, en: `Routing to: ${lm.name.en}` } });
        }
        this.hooks.onStateChanged();
        this.close();
      })
    );

    root.querySelectorAll<HTMLButtonElement>('[data-tp]').forEach((b) =>
      b.addEventListener('click', () => {
        this.hooks.onTeleport(b.dataset.tp!);
        this.close();
      })
    );

    root.querySelectorAll<HTMLButtonElement>('[data-track-mission]').forEach((b) =>
      b.addEventListener('click', () => {
        const m = s.missions.find((x) => x.id === b.dataset.trackMission);
        if (m) {
          s.trackedMissionId = m.id;
          s.waypointLandmarkId = m.targetLandmarkId ?? null;
          this.hooks.onToast({ kind: 'info', text: { he: `עוקב אחרי: ${m.title.he}`, en: `Tracking: ${m.title.en}` } });
          this.hooks.onStateChanged();
          this.render();
        }
      })
    );

    root.querySelector('#fin-cur-toggle')?.addEventListener('click', () => {
      s.settings.currency = s.settings.currency === 'EUR' ? 'ILS' : 'EUR';
      this.hooks.onStateChanged();
      this.render();
    });
    root.querySelector('#loan-p-take')?.addEventListener('click', () => {
      this.hooks.onToast(takeLoan(s, 'personal', 100_000));
      this.hooks.onStateChanged();
      this.render();
    });
    root.querySelector('#loan-p-pay')?.addEventListener('click', () => {
      this.hooks.onToast(repayLoan(s, 'personal', 100_000));
      this.hooks.onStateChanged();
      this.render();
    });
    root.querySelector('#loan-c-take')?.addEventListener('click', () => {
      this.hooks.onToast(takeLoan(s, 'club', 300_000));
      this.hooks.onStateChanged();
      this.render();
    });
    root.querySelector('#loan-c-pay')?.addEventListener('click', () => {
      this.hooks.onToast(repayLoan(s, 'club', 300_000));
      this.hooks.onStateChanged();
      this.render();
    });

    root.querySelectorAll<HTMLButtonElement>('[data-buy-biz]').forEach((b) =>
      b.addEventListener('click', () => {
        this.hooks.onToast(buyBusiness(s, b.dataset.buyBiz!));
        this.hooks.onStateChanged();
        this.render();
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-upg-biz]').forEach((b) =>
      b.addEventListener('click', () => {
        this.hooks.onToast(upgradeBusiness(s, b.dataset.upgBiz!));
        this.hooks.onStateChanged();
        this.render();
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-buy-car]').forEach((b) =>
      b.addEventListener('click', () => {
        this.hooks.onToast(buyVehicle(s, b.dataset.buyCar!));
        this.hooks.onStateChanged();
        this.render();
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-buy-club]').forEach((b) =>
      b.addEventListener('click', () => {
        this.hooks.onToast(buyClub(s, b.dataset.buyClub!));
        this.hooks.onStateChanged();
        this.render();
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-club-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        this.clubTab = b.dataset.clubTab as typeof this.clubTab;
        this.render();
      })
    );
    root.querySelector('#club-play-fifa')?.addEventListener('click', () => {
      this.close();
      this.hooks.onStartFifaMatch();
    });
    root.querySelector('#club-play-match')?.addEventListener('click', () => {
      this.close();
      this.hooks.onStartMatch();
    });
    root.querySelectorAll<HTMLButtonElement>('[data-formation]').forEach((b) =>
      b.addEventListener('click', () => {
        this.hooks.onToast(setFormation(s, b.dataset.formation as FormationId));
        this.hooks.onStateChanged();
        this.render();
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-upg-fac]').forEach((b) =>
      b.addEventListener('click', () => {
        this.hooks.onToast(upgradeFacility(s, b.dataset.upgFac as 'training' | 'youth' | 'medical' | 'innovation'));
        this.hooks.onStateChanged();
        this.render();
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-hire-staff]').forEach((b) =>
      b.addEventListener('click', () => {
        this.hooks.onToast(hireStaff(s, Number(b.dataset.hireStaff)));
        this.hooks.onStateChanged();
        this.render();
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-fire-staff]').forEach((b) =>
      b.addEventListener('click', () => {
        this.hooks.onToast(fireStaff(s, b.dataset.fireStaff!));
        this.hooks.onStateChanged();
        this.render();
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-sponsor]').forEach((b) =>
      b.addEventListener('click', () => {
        this.hooks.onToast(signSponsor(s, Number(b.dataset.sponsor)));
        this.hooks.onStateChanged();
        this.render();
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-naming]').forEach((b) =>
      b.addEventListener('click', () => {
        this.hooks.onToast(signNamingRights(s, Number(b.dataset.naming)));
        this.hooks.onStateChanged();
        this.render();
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-sell-player]').forEach((b) =>
      b.addEventListener('click', () => {
        this.hooks.onToast(sellPlayer(s, b.dataset.sellPlayer!));
        this.hooks.onStateChanged();
        this.render();
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-buy-player]').forEach((b) =>
      b.addEventListener('click', () => {
        const p = s.players.find((x) => x.id === b.dataset.buyPlayer);
        if (p) {
          this.hooks.onToast(attemptTransferBuy(s, p.id, p.marketValueEur, p.wageWeeklyEur));
          this.hooks.onStateChanged();
          this.render();
        }
      })
    );
    root.querySelector('#btn-upg-stadium')?.addEventListener('click', () => {
      this.hooks.onToast(upgradeStadium(s));
      this.hooks.onStateChanged();
      this.render();
    });
    root.querySelectorAll<HTMLButtonElement>('[data-jump-app]').forEach((b) =>
      b.addEventListener('click', () => {
        this.activeApp = b.dataset.jumpApp as PhoneAppId;
        this.render();
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-sign-client]').forEach((b) =>
      b.addEventListener('click', () => {
        this.hooks.onToast(signAgencyClient(s, b.dataset.signClient!));
        this.hooks.onStateChanged();
        this.render();
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-buy-res]').forEach((b) =>
      b.addEventListener('click', () => {
        this.hooks.onToast(buyResidence(s, b.dataset.buyRes!));
        this.hooks.onStateChanged();
        this.render();
      })
    );
    root.querySelector('#rest-2h')?.addEventListener('click', () => {
      advanceGameTime(s, 120).forEach((t) => this.hooks.onToast(t));
      this.hooks.onStateChanged();
      this.render();
    });
    root.querySelector('#rest-6h')?.addEventListener('click', () => {
      advanceGameTime(s, 360).forEach((t) => this.hooks.onToast(t));
      this.hooks.onStateChanged();
      this.render();
    });
    root.querySelector('#rest-wed04')?.addEventListener('click', () => {
      // Advance cleanly to next Wednesday 04:05
      const dow = (s.clock.day - 1) % 7;
      let deltaDays = (2 - dow + 7) % 7;
      if (deltaDays === 0 && s.clock.hour >= 5) deltaDays = 7;
      s.clock.day += deltaDays;
      s.clock.hour = 4;
      s.clock.minute = 5;
      this.hooks.onToast({
        kind: 'info',
        text: { he: 'יום רביעי 04:05 לפנות בוקר — בדוק את הצפון-מערב הערפילי...', en: 'Wednesday 04:05 AM — check the foggy northwest grove...' },
      });
      this.hooks.onStateChanged();
      this.render();
    });
    root.querySelector('#btn-buy-jet')?.addEventListener('click', () => {
      this.hooks.onToast(buyPrivateJet(s));
      this.hooks.onStateChanged();
      this.render();
    });
    root.querySelectorAll<HTMLButtonElement>('[data-fly]').forEach((b) =>
      b.addEventListener('click', () => {
        this.hooks.onToast(bookFlight(s, b.dataset.fly!));
        this.hooks.onStateChanged();
        this.render();
      })
    );

    // Saves + External Username Profile Vault
    root.querySelector('#btn-save-profile')?.addEventListener('click', () => {
      const uname = (s.username || s.player.name || 'guest').trim();
      s.username = uname;
      setActiveUsername(uname);
      const ok = saveForUsername(s, uname);
      this.hooks.onToast({
        kind: ok ? 'success' : 'warn',
        text: ok
          ? { he: `הפעולות נשמרו תחת המשתמש "${uname}"!`, en: `Saved under username "${uname}"!` }
          : { he: 'השמירה נכשלה', en: 'Save failed' },
      });
      this.render();
    });
    root.querySelector('#btn-switch-profile')?.addEventListener('click', () => {
      const input = root.querySelector('#inp-switch-username') as HTMLInputElement | null;
      const uname = (input?.value ?? '').trim();
      if (!uname) return;
      const existing = loadForUsername(uname);
      if (existing) {
        setActiveUsername(uname);
        this.hooks.onLoadState(existing);
        this.hooks.onToast({ kind: 'success', text: { he: `נטען פרופיל "${uname}"!`, en: `Loaded profile "${uname}"!` } });
      } else {
        s.username = uname;
        setActiveUsername(uname);
        saveForUsername(s, uname);
        this.hooks.onStateChanged();
        this.hooks.onToast({ kind: 'info', text: { he: `נוצר פרופיל חדש "${uname}" ונשמר!`, en: `Created & saved profile "${uname}"!` } });
        this.render();
      }
    });
    root.querySelectorAll<HTMLButtonElement>('[data-load-user]').forEach((b) =>
      b.addEventListener('click', () => {
        const uname = b.dataset.loadUser!;
        const loaded = loadForUsername(uname);
        if (loaded) {
          setActiveUsername(uname);
          this.hooks.onLoadState(loaded);
          this.hooks.onToast({ kind: 'success', text: { he: `נטען פרופיל "${uname}"!`, en: `Loaded profile "${uname}"!` } });
        }
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-del-user]').forEach((b) =>
      b.addEventListener('click', () => {
        deleteUsernameProfile(b.dataset.delUser!);
        this.render();
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-save-slot]').forEach((b) =>
      b.addEventListener('click', () => {
        const ok = saveToSlot(s, b.dataset.saveSlot as SaveSlotId);
        this.hooks.onToast({
          kind: ok ? 'success' : 'warn',
          text: ok ? { he: 'המשחק נשמר בהצלחה!', en: 'Game saved successfully!' } : { he: 'השמירה נכשלה', en: 'Save failed' },
        });
        this.render();
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-load-slot]').forEach((b) =>
      b.addEventListener('click', () => {
        const loaded = loadFromSlot(b.dataset.loadSlot as SaveSlotId);
        if (loaded) this.hooks.onLoadState(loaded);
      })
    );
    root.querySelectorAll<HTMLButtonElement>('[data-del-slot]').forEach((b) =>
      b.addEventListener('click', () => {
        deleteSlot(b.dataset.delSlot as SaveSlotId);
        this.render();
      })
    );
    root.querySelector('#btn-export-json')?.addEventListener('click', () => exportSaveJson(s));
    root.querySelector('#btn-restore-backup')?.addEventListener('click', () => {
      const bak = loadBackup();
      if (bak) this.hooks.onLoadState(bak);
      else this.hooks.onToast({ kind: 'warn', text: { he: 'לא נמצא גיבוי קודם', en: 'No backup found yet' } });
    });
    root.querySelector('#inp-import-json')?.addEventListener('change', async (ev) => {
      const input = ev.target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file) return;
      const loaded = await importSaveJson(file);
      if (loaded) this.hooks.onLoadState(loaded);
      else this.hooks.onToast({ kind: 'warn', text: { he: 'קובץ שמירה לא תקין', en: 'Invalid save file' } });
    });

    // Settings
    root.querySelector('#set-he')?.addEventListener('click', () => {
      s.settings.language = 'he';
      this.hooks.onStateChanged();
      this.render();
    });
    root.querySelector('#set-en')?.addEventListener('click', () => {
      s.settings.language = 'en';
      this.hooks.onStateChanged();
      this.render();
    });
    root.querySelector('#set-eur')?.addEventListener('click', () => {
      s.settings.currency = 'EUR';
      this.hooks.onStateChanged();
      this.render();
    });
    root.querySelector('#set-ils')?.addEventListener('click', () => {
      s.settings.currency = 'ILS';
      this.hooks.onStateChanged();
      this.render();
    });
    root.querySelector('#set-mute')?.addEventListener('click', () => {
      s.settings.muted = !s.settings.muted;
      this.hooks.onSoundChange();
      this.render();
    });
    root.querySelector('#set-gfx')?.addEventListener('click', () => {
      s.settings.graphics = s.settings.graphics === 'high' ? 'balanced' : 'high';
      this.hooks.onStateChanged();
      this.render();
    });
    root.querySelector('#set-touch')?.addEventListener('click', () => {
      s.settings.touchControls =
        s.settings.touchControls === 'auto' ? 'on' : s.settings.touchControls === 'on' ? 'off' : 'auto';
      this.hooks.onStateChanged();
      this.render();
    });
  }
}
