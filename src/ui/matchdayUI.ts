import type { Fixture, GameState } from '../core/types';
import { lt } from '../core/i18n';
import { buildMatchEvents, commitFixtureResult } from '../game/simulation';
import { formatMoney } from '../core/currency';

export interface MatchdayHooks {
  onGoal: () => void;
  onWhistle: () => void;
  onClose: () => void;
}

export class MatchdayViewer {
  private overlay: HTMLElement | null = null;
  private timer: number | null = null;
  private raf: number | null = null;

  public open(state: GameState, fixture: Fixture, hooks: MatchdayHooks): void {
    this.close();
    const lang = state.settings.language;
    const home = state.clubs.find((c) => c.id === fixture.homeClubId)!;
    const away = state.clubs.find((c) => c.id === fixture.awayClubId)!;
    const ticketEur = home.ticketPriceEur;

    // Charge match ticket from personal funds only if player has enough
    if (state.personalCashEur >= ticketEur) {
      state.personalCashEur -= ticketEur;
    }

    const events = buildMatchEvents(state, fixture);
    let currentMin = 0;
    let shownEvents = 0;
    let homeScore = 0;
    let awayScore = 0;
    let pausedHalf = false;
    let finished = false;

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="match-modal" role="dialog">
        <div class="row-between">
          <div>
            <span class="tag gold">${lang === 'he' ? 'יום משחק · תא הכבוד' : 'MATCHDAY · OWNER BOX'}</span>
            <h2 style="margin-top:4px;font-size:18px;">${lt(home.stadiumName, lang)} · ${lang === 'he' ? 'כרטיס:' : 'Ticket:'} ${formatMoney(ticketEur, state.settings.currency, false, lang)}</h2>
          </div>
          <button class="btn" id="md-skip">${lang === 'he' ? 'דלג לסיום' : 'Skip to FT'}</button>
        </div>

        <div class="scoreboard">
          <span style="color:${home.primaryColor}">${lt(home.name, lang)}</span>
          <span id="md-score">0 – 0</span>
          <span class="min-pill" id="md-min">0'</span>
          <span style="color:${away.primaryColor === '#111827' ? '#f59e0b' : away.primaryColor}">${lt(away.name, lang)}</span>
        </div>

        <canvas class="pitch-canvas" id="md-pitch" width="760" height="420"></canvas>

        <div id="md-halftime-bar" style="display:none;background:rgba(216,173,76,0.14);border:1px solid var(--gold);border-radius:12px;padding:10px 14px;" class="row-between">
          <strong>${lang === 'he' ? 'מחצית! החלטת בעלים:' : 'Halftime! Chairman Call:'}</strong>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-primary" id="md-ht-bonus">${lang === 'he' ? 'הבטח מענק ניצחון (+מורל)' : 'Promise Win Bonus (+Morale)'}</button>
            <button class="btn" id="md-ht-calm">${lang === 'he' ? 'תן למאמן שקט' : 'Let Coach Handle It'}</button>
          </div>
        </div>

        <div class="commentary-box" id="md-feed"></div>

        <div class="row-between">
          <span style="font-size:12px;color:var(--text-muted);" id="md-status">${lang === 'he' ? 'המשחק משודר חי מתוך האצטדיון...' : 'Live from the stadium stands...'}</span>
          <button class="btn btn-gold" id="md-done" style="display:none;">${lang === 'he' ? 'חזור לעיר' : 'Return to City'}</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
    this.overlay = backdrop;

    const pitch = backdrop.querySelector('#md-pitch') as HTMLCanvasElement;
    const scoreEl = backdrop.querySelector('#md-score') as HTMLElement;
    const minEl = backdrop.querySelector('#md-min') as HTMLElement;
    const feedEl = backdrop.querySelector('#md-feed') as HTMLElement;
    const htBar = backdrop.querySelector('#md-halftime-bar') as HTMLElement;
    const doneBtn = backdrop.querySelector('#md-done') as HTMLButtonElement;
    const skipBtn = backdrop.querySelector('#md-skip') as HTMLButtonElement;
    const statusEl = backdrop.querySelector('#md-status') as HTMLElement;

    hooks.onWhistle();

    const finishMatch = () => {
      if (finished) return;
      finished = true;
      if (this.timer) clearInterval(this.timer);
      currentMin = 90;
      homeScore = fixture.homeScore;
      awayScore = fixture.awayScore;
      scoreEl.textContent = `${homeScore} – ${awayScore}`;
      minEl.textContent = 'FT';
      htBar.style.display = 'none';
      skipBtn.style.display = 'none';
      doneBtn.style.display = 'inline-flex';
      statusEl.textContent =
        lang === 'he'
          ? 'שריקת הסיום! הטבלה, האוהדים וההכנסות עודכנו.'
          : 'Full time! Table, fans, and gate revenue updated.';
      while (shownEvents < events.length) {
        const ev = events[shownEvents++];
        const div = document.createElement('div');
        div.innerHTML = `<strong style="color:${ev.type === 'goal' ? '#f2cc6c' : '#6ee7b7'}">${ev.minute}'</strong> ${lt(ev.text, lang)}`;
        feedEl.prepend(div);
      }
      commitFixtureResult(state, fixture, true);
      hooks.onWhistle();
    };

    skipBtn.onclick = finishMatch;
    doneBtn.onclick = () => {
      this.close();
      hooks.onClose();
    };

    backdrop.querySelector('#md-ht-bonus')?.addEventListener('click', () => {
      const club = state.ownedClubId ? state.clubs.find((c) => c.id === state.ownedClubId) : null;
      if (club) {
        club.fanLoyalty = Math.min(100, club.fanLoyalty + 2);
      }
      pausedHalf = false;
      htBar.style.display = 'none';
    });
    backdrop.querySelector('#md-ht-calm')?.addEventListener('click', () => {
      pausedHalf = false;
      htBar.style.display = 'none';
    });

    this.timer = window.setInterval(() => {
      if (pausedHalf || finished) return;
      currentMin += 2;
      minEl.textContent = `${Math.min(90, currentMin)}'`;
      while (shownEvents < events.length && events[shownEvents].minute <= currentMin) {
        const ev = events[shownEvents++];
        const div = document.createElement('div');
        div.innerHTML = `<strong style="color:${ev.type === 'goal' ? '#f2cc6c' : '#6ee7b7'}">${ev.minute}'</strong> ${lt(ev.text, lang)}`;
        feedEl.prepend(div);
        if (ev.type === 'goal') {
          if (ev.teamId === home.id) homeScore++;
          else awayScore++;
          scoreEl.textContent = `${homeScore} – ${awayScore}`;
          hooks.onGoal();
        }
        if (ev.type === 'halftime') {
          pausedHalf = true;
          htBar.style.display = 'flex';
        }
      }
      if (currentMin >= 90) finishMatch();
    }, 150);

    // Animated 22-player tactical pitch
    const ctx = pitch.getContext('2d')!;
    const drawPitch = (t: number) => {
      if (!this.overlay) return;
      const w = pitch.width;
      const h = pitch.height;
      // Mown grass stripes
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#166534' : '#15803d';
        ctx.fillRect((i * w) / 12, 0, w / 12 + 1, h);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 3;
      ctx.strokeRect(24, 20, w - 48, h - 40);
      ctx.beginPath();
      ctx.moveTo(w / 2, 20);
      ctx.lineTo(w / 2, h - 20);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 52, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeRect(24, h / 2 - 90, 96, 180);
      ctx.strokeRect(w - 120, h / 2 - 90, 96, 180);

      // Ball oscillation
      const bx = w / 2 + Math.sin(t * 0.0018) * (w * 0.34);
      const by = h / 2 + Math.cos(t * 0.0029) * (h * 0.3);

      // 11 home & 11 away dots tracking ball softly
      const homeForm = [
        [0.06, 0.5], [0.22, 0.2], [0.2, 0.4], [0.2, 0.6], [0.22, 0.8],
        [0.42, 0.3], [0.44, 0.5], [0.42, 0.7], [0.62, 0.22], [0.62, 0.78], [0.68, 0.5],
      ];
      homeForm.forEach(([fx, fy], i) => {
        const px = fx * w + (bx - w / 2) * 0.2 + Math.sin(t * 0.002 + i) * 14;
        const py = fy * h + Math.cos(t * 0.0022 + i * 2) * 12;
        ctx.fillStyle = home.primaryColor;
        ctx.beginPath();
        ctx.arc(px, py, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Away mirror
        const ax = (1 - fx) * w + (bx - w / 2) * 0.2 + Math.cos(t * 0.0021 + i) * 14;
        const ay = (1 - fy) * h + Math.sin(t * 0.0024 + i * 1.5) * 12;
        ctx.fillStyle = away.primaryColor;
        ctx.beginPath();
        ctx.arc(ax, ay, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 2;
        ctx.stroke();
      });

      // Referee
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(bx - 30, by + 18, 6, 0, Math.PI * 2);
      ctx.fill();

      // Ball
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(bx, by, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      this.raf = requestAnimationFrame(drawPitch);
    };
    this.raf = requestAnimationFrame(drawPitch);
  }

  public close(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.timer = null;
    this.raf = null;
    this.overlay?.remove();
    this.overlay = null;
  }
}
