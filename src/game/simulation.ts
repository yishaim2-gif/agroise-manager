import type {
  Club,
  CrisisChoice,
  CrisisEvent,
  Fixture,
  FootballPlayer,
  FormationId,
  GameState,
  InventoryItem,
  LocalizedText,
  MatchEvent,
  WeatherType,
} from '../core/types';
import { FLIGHT_DESTINATIONS, LANDMARKS, NAMING_RIGHTS_OFFERS, SPONSOR_OFFERS } from '../data/worldData';

export const STADIUM_COOLDOWN_MS = 2 * 60 * 1000; // Authentic 2-minute upgrade cooldown from spec

export interface SimToast {
  text: LocalizedText;
  kind: 'info' | 'success' | 'warn' | 'crisis';
}

export function getOwnedClub(state: GameState): Club | null {
  if (!state.ownedClubId) return null;
  return state.clubs.find((c) => c.id === state.ownedClubId) ?? null;
}

export function getClubPlayers(state: GameState, clubId: string): FootballPlayer[] {
  return state.players
    .filter((p) => p.clubId === clubId)
    .sort((a, b) => {
      if (a.isStarter !== b.isStarter) return a.isStarter ? -1 : 1;
      return b.rating - a.rating;
    });
}

export function isTransferWindowOpen(state: GameState): boolean {
  if (state.transferWindowOverrideOpen) return true;
  const club = getOwnedClub(state) ?? state.clubs[0];
  const played = club?.played ?? 0;
  // Per specification: open after 20 league games for a 5-game window, or pre-season (0-3) / between seasons
  return played <= 3 || (played >= 20 && played <= 25);
}

export function getStadiumCooldownRemainingSec(club: Club): number {
  const diff = club.stadiumUpgradeReadyAtMs - Date.now();
  return diff > 0 ? Math.ceil(diff / 1000) : 0;
}

function addLedger(
  state: GameState,
  account: 'personal' | 'club',
  amountEur: number,
  label: LocalizedText
): void {
  state.ledger.unshift({
    id: `led_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    account,
    amountEur,
    label,
    day: state.clock.day,
  });
  if (state.ledger.length > 60) state.ledger.pop();
}

function pushNews(
  state: GameState,
  category: 'league' | 'transfer' | 'business' | 'fan' | 'rare',
  title: LocalizedText,
  body: LocalizedText
): void {
  state.news.unshift({
    id: `nw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    category,
    title,
    body,
    day: state.clock.day,
  });
  if (state.news.length > 40) state.news.pop();
}

function addInventoryItem(state: GameState, item: InventoryItem): void {
  const existing = state.inventory.find((i) => i.id === item.id);
  if (existing) {
    existing.quantity += item.quantity;
  } else {
    state.inventory.push({ ...item });
  }
}

export function computeNetWorthEur(state: GameState): number {
  let worth = state.personalCashEur - state.personalDebtEur;
  for (const b of state.businesses) {
    if (b.owned) worth += b.costEur + (b.level - 1) * b.upgradeCostEur * 0.7;
  }
  for (const r of state.residences) {
    if (r.owned) worth += r.costEur;
  }
  for (const v of state.vehicles) {
    if (v.owned) worth += v.costEur;
  }
  if (state.hasPrivateJet) worth += 1_200_000;
  const club = getOwnedClub(state);
  if (club) worth += club.budgetEur * 0.4;
  return Math.max(0, worth);
}

export function completeMissionCheck(state: GameState, toasts: SimToast[]): void {
  for (const m of state.missions) {
    if (m.status === 'completed') continue;
    let done = false;
    if (m.conditionType === 'buy_business' && state.businesses.some((b) => b.owned)) done = true;
    if (m.conditionType === 'own_club' && state.ownedClubId) done = true;
    if (m.conditionType === 'watch_match' && state.matchesWatched >= 1) done = true;
    if (m.conditionType === 'fly_abroad' && state.flightsTaken >= 1) done = true;
    if (m.conditionType === 'sign_agency_client' && state.agencyClients.length >= 1) done = true;
    if (m.conditionType === 'discover_secret' && state.secretStadiumVisited) done = true;
    if (m.conditionType === 'upgrade_stadium') {
      const club = getOwnedClub(state);
      if (club && club.stadiumLevel >= 2) done = true;
    }
    if (done) {
      m.progress = m.target;
      m.status = 'completed';
      state.personalCashEur += m.rewardCashEur;
      state.reputation = Math.min(100, state.reputation + m.rewardRep);
      addLedger(state, 'personal', m.rewardCashEur, {
        he: `פרס משימה: ${m.title.he}`,
        en: `Mission reward: ${m.title.en}`,
      });
      if (m.rewardItem) addInventoryItem(state, m.rewardItem);
      toasts.push({
        kind: 'success',
        text: {
          he: `המשימה הושלמה: ${m.title.he} (+€${m.rewardCashEur.toLocaleString()})`,
          en: `Mission Completed: ${m.title.en} (+€${m.rewardCashEur.toLocaleString()})`,
        },
      });
      if (state.trackedMissionId === m.id) {
        const next = state.missions.find((x) => x.status === 'active');
        state.trackedMissionId = next?.id ?? null;
        state.waypointLandmarkId = next?.targetLandmarkId ?? null;
      }
    }
  }

  // Update GOALS progress
  const ownedClub = getOwnedClub(state);
  const netWorth = computeNetWorthEur(state);
  const ownedBiz = state.businesses.filter((b) => b.owned).length;
  for (const g of state.goals) {
    if (g.id === 'g_richest') g.current = Math.round(netWorth);
    if (g.id === 'g_stadium_max') g.current = ownedClub ? ownedClub.stadiumLevel : 0;
    if (g.id === 'g_biz_empire') g.current = ownedBiz;
    if (g.id === 'g_global_icon') g.current = Math.round(state.reputation);
    if (g.id === 'g_penthouse') g.current = state.residences.find((r) => r.id === 'res_penthouse')?.owned ? 1 : 0;
    if (g.id === 'g_champion') g.current = ownedClub ? ownedClub.points : 0;

    if (!g.completed && g.current >= g.target) {
      g.completed = true;
      state.personalCashEur += g.rewardCashEur;
      state.reputation = Math.min(100, state.reputation + g.rewardRep);
      state.hallOfFame.unshift({
        id: `hof_${g.id}`,
        title: g.title,
        detail: g.desc,
        day: state.clock.day,
        badge: 'trophy',
      });
      addLedger(state, 'personal', g.rewardCashEur, {
        he: `השלמת יעד GOALS: ${g.title.he}`,
        en: `GOAL achieved: ${g.title.en}`,
      });
      toasts.push({
        kind: 'success',
        text: {
          he: `יעד הושג! ${g.title.he}`,
          en: `GOAL Achieved! ${g.title.en}`,
        },
      });
    }
  }
}

export function markLandmarkVisited(state: GameState, landmarkId: string): SimToast[] {
  const toasts: SimToast[] = [];
  for (const m of state.missions) {
    if (m.status === 'active' && m.conditionType === 'visit_landmark' && m.targetLandmarkId === landmarkId) {
      m.progress = 1;
      m.status = 'completed';
      state.personalCashEur += m.rewardCashEur;
      state.reputation = Math.min(100, state.reputation + m.rewardRep);
      addLedger(state, 'personal', m.rewardCashEur, {
        he: `פרס משימה: ${m.title.he}`,
        en: `Mission reward: ${m.title.en}`,
      });
      if (m.rewardItem) addInventoryItem(state, m.rewardItem);
      toasts.push({
        kind: 'success',
        text: { he: `המשימה הושלמה: ${m.title.he}!`, en: `Mission Completed: ${m.title.en}!` },
      });
      if (state.trackedMissionId === m.id) {
        const next = state.missions.find((x) => x.status === 'active');
        state.trackedMissionId = next?.id ?? null;
        state.waypointLandmarkId = next?.targetLandmarkId ?? null;
      }
    }
  }
  if (landmarkId === 'vip_cafe') {
    state.meetingsHeld++;
    const eli = state.contacts.find((c) => c.id === 'npc_eli');
    if (eli) eli.relationship = Math.min(100, eli.relationship + 4);
  }
  if (landmarkId === 'secret_stadium' && !state.secretStadiumVisited) {
    state.secretStadiumDiscovered = true;
    state.secretStadiumVisited = true;
    state.hallOfFame.unshift({
      id: 'hof_secret_stadium',
      title: { he: 'גילוי האצטדיון הנטוש הסודי', en: 'Discovered the Secret Abandoned Arena' },
      detail: {
        he: 'מצאת את השער הנסתר ביום רביעי בין 04:00 ל־05:00.',
        en: 'Entered the hidden arena during the Wednesday 04:00–05:00 window.',
      },
      day: state.clock.day,
      badge: 'key',
    });
    pushNews(
      state,
      'rare',
      { he: 'גילוי מסתורי בצפון העיר!', en: 'Mysterious Discovery in the North!' },
      {
        he: 'בעל המועדון מצא מסמכים נדירים באצטדיון הנטוש הסודי.',
        en: 'The chairman uncovered historic relics inside the abandoned stadium.',
      }
    );
  }
  completeMissionCheck(state, toasts);
  return toasts;
}

export function advanceGameTime(state: GameState, minutesToAdd: number): SimToast[] {
  const toasts: SimToast[] = [];
  const prevDay = state.clock.day;
  const totalMinutes = state.clock.minute + minutesToAdd;
  const extraHours = Math.floor(totalMinutes / 60);
  state.clock.minute = totalMinutes % 60;

  const totalHours = state.clock.hour + extraHours;
  const extraDays = Math.floor(totalHours / 24);
  state.clock.hour = totalHours % 24;

  if (extraDays > 0) {
    for (let d = 0; d < extraDays; d++) {
      state.clock.day++;
      toasts.push(...onNewDay(state));
    }
  } else if (state.clock.day !== prevDay) {
    toasts.push(...onNewDay(state));
  }

  return toasts;
}

function onNewDay(state: GameState): SimToast[] {
  const toasts: SimToast[] = [];
  const day = state.clock.day;

  // Dynamic weather change
  if (day % 2 === 0) {
    const weathers: WeatherType[] = ['sunny', 'sunny', 'cloudy', 'rain', 'fog'];
    state.clock.weather = weathers[Math.floor((day * 7 + state.clock.season) % weathers.length)];
  }

  // Weekly economy tick (every 7 days)
  if (day % 7 === 0) {
    let bizIncome = 0;
    for (const b of state.businesses) {
      if (!b.owned) continue;
      let rev = b.weeklyRevenueEur * (1 + (b.level - 1) * 0.55);
      // Fan synergy for fan shop & hotel
      const club = getOwnedClub(state);
      if (club && (b.type === 'fan_shop' || b.type === 'hotel')) {
        rev *= 0.9 + club.fanLoyalty / 200;
      }
      bizIncome += Math.round(rev);
    }
    if (bizIncome > 0) {
      state.personalCashEur += bizIncome;
      addLedger(state, 'personal', bizIncome, { he: 'רווחים שבועיים מעסקים', en: 'Weekly Business Revenue' });
      toasts.push({
        kind: 'info',
        text: {
          he: `הכנסות שבועיות מעסקים: +€${bizIncome.toLocaleString()}`,
          en: `Weekly business revenue: +€${bizIncome.toLocaleString()}`,
        },
      });
    }

    const club = getOwnedClub(state);
    if (club) {
      const wages = getClubPlayers(state, club.id).reduce((s, p) => s + p.wageWeeklyEur, 0);
      const staffWages = club.staff.reduce((s, st) => s + st.salaryWeeklyEur, 0);
      const sponsor = club.sponsorWeeklyEur + club.namingRightsWeeklyEur;
      const tickets = Math.round(club.seasonTicketsSold * club.ticketPriceEur * 0.35 + club.fanCount * 0.2);
      const net = sponsor + tickets - wages - staffWages;
      club.budgetEur = Math.max(-2_000_000, club.budgetEur + net);
      addLedger(state, 'club', net, { he: 'מאזן שבועי של המועדון', en: 'Weekly Club Balance' });
    }
  }

  // Background Living Football Universe simulation (AI clubs play their round fixtures)
  const pendingOther = state.fixtures.filter(
    (f) => !f.played && f.day <= day && f.homeClubId !== state.ownedClubId && f.awayClubId !== state.ownedClubId
  );
  for (const fx of pendingOther.slice(0, 7)) {
    simulateFixtureInstant(state, fx);
  }

  // Close initial transfer window after Day 6 so round-20 window cadence matters
  if (day === 7 && state.transferWindowOverrideOpen) {
    state.transferWindowOverrideOpen = false;
    pushNews(
      state,
      'transfer',
      { he: 'חלון ההעברות נסגר זמנית', en: 'Transfer Window Closed' },
      {
        he: 'החלון הבא ייפתח לאחר 20 משחקי ליגה (למשך 5 מחזורים) ובין העונות.',
        en: 'Next window opens after round 20 (for 5 matches) and between seasons.',
      }
    );
  }

  // Recovery from player injuries
  for (const p of state.players) {
    if (p.injuryGames > 0) p.injuryGames = Math.max(0, p.injuryGames - 1);
    p.fitness = Math.min(100, p.fitness + 4);
  }

  // Rare AI league news event
  if (day % 3 === 0) {
    const aiClub = state.clubs[Math.floor((day * 3) % state.clubs.length)];
    pushNews(
      state,
      'league',
      {
        he: `התפתחות בליגה: ${aiClub.name.he} מרשימה באימונים`,
        en: `League Pulse: ${aiClub.name.en} Impresses in Training`,
      },
      {
        he: 'מועדונים יריבים ממשיכים להתפתח, לשפר סגלים ולהתחזק במרוץ לאירופה.',
        en: 'Rival clubs continue developing youth, shifting coaches, and chasing Europe.',
      }
    );
  }

  // Rare surprise crisis call (never spammed — at least 5 in-game days apart!)
  if (!state.pendingCrisis && day >= 3 && day - state.lastCrisisDay >= 5 && Math.random() < 0.28) {
    state.pendingCrisis = createRandomCrisis(state);
    state.lastCrisisDay = day;
    toasts.push({
      kind: 'crisis',
      text: { he: 'שיחת חירום נכנסת!', en: 'Emergency Call Incoming!' },
    });
  }

  // End of season roll-over every 48 days
  if (day % 48 === 0) {
    state.clock.season++;
    state.transferWindowOverrideOpen = true;
    pushNews(
      state,
      'rare',
      { he: `עונת ${state.clock.season} נפתחת!`, en: `Season ${state.clock.season} Begins!` },
      {
        he: 'חלון ההעברות נפתח לבין העונות והמועדונים מתחדשים.',
        en: 'The between-seasons transfer window is open across Europe.',
      }
    );
  }

  completeMissionCheck(state, toasts);
  return toasts;
}

function createRandomCrisis(state: GameState): CrisisEvent {
  const club = getOwnedClub(state);
  const templates: CrisisEvent[] = [
    {
      id: `cr_investor_${state.clock.day}`,
      title: { he: 'משקיע מאיים לעזוב ברגע האחרון', en: 'Lead Investor Threatens Walkout' },
      caller: 'דנה שפירא',
      isRare: false,
      body: {
        he: 'שני שותפים בכירים לוחצים למשוך השקעה היום בעקבות שמועות בתקשורת. איך אתה מגיב?',
        en: 'Two partners threaten to pull funding today over press rumors. How do you respond?',
      },
      choices: [
        {
          id: 'c_buy',
          label: { he: 'השקע €40K מכיסך להרגעה (+מוניטין)', en: 'Inject €40K Personally (+Rep)' },
          outcomeText: { he: 'שידרת עוצמה. המשקיעים נשארים ומעריכים את המנהיגות שלך.', en: 'Decisive move! Partners stay committed.' },
          personalCashDeltaEur: -40_000,
          repDelta: 6,
          boardDelta: 8,
        },
        {
          id: 'c_press',
          label: { he: 'מסיבת עיתונאים תקיפה (ללא עלות)', en: 'Hold Firm Press Briefing (Free)' },
          outcomeText: { he: 'שמרת על המזומן אך האוהדים והדירקטוריון חלוקים.', en: 'Saved cash, mixed reaction in the media.' },
          repDelta: -2,
          fanLoyaltyDelta: 3,
        },
      ],
    },
    {
      id: `cr_star_${state.clock.day}`,
      title: { he: 'שיחת חירום מחדר ההלבשה', en: 'Locker Room Crisis Call' },
      caller: club?.staff[0]?.name ?? 'המאמן הראשי',
      isRare: false,
      body: {
        he: 'שחקן מפתח דורש חוזה משופר או שהוא מאיים בבקשת עזיבה בחלון הקרוב.',
        en: 'A key player demands a wage bump or threatens a transfer request.',
      },
      choices: [
        {
          id: 'c_bonus',
          label: { he: 'שלם מענק שימור (€30K מקופת המועדון)', en: 'Pay Retention Bonus (€30K Club)' },
          outcomeText: { he: 'הכוכב מחייך ונשאר נאמן לקבוצה!', en: 'The star is happy and fully committed!' },
          clubCashDeltaEur: -30_000,
          fanLoyaltyDelta: 5,
          repDelta: 2,
        },
        {
          id: 'c_discipline',
          label: { he: 'עמוד על שלך: אין חריגות שכר', en: 'Hold the Line on Wages' },
          outcomeText: { he: 'ההנהלה מעריכה את המשמעת הכלכלית.', en: 'Board respects your financial discipline.' },
          boardDelta: 6,
          fanLoyaltyDelta: -4,
        },
      ],
    },
    {
      id: `cr_rare_offer_${state.clock.day}`,
      title: { he: 'הזדמנות נדירה: זכויות שידור חפוזות', en: 'Rare Flash Deal: Broadcast Rights' },
      caller: 'Hyperion Media',
      isRare: true,
      body: {
        he: 'ערוץ בינלאומי רוצה לרכוש סדרה דוקומנטרית מאחורי הקלעים של המסע שלך!',
        en: 'An international network wants a behind-the-scenes docuseries about your empire!',
      },
      choices: [
        {
          id: 'c_sign',
          label: { he: 'חתום מיד (+€120K אישי, +מוניטין)', en: 'Sign Deal (+€120K Personal, +Rep)' },
          outcomeText: { he: 'העולם כולו עוקב אחרי א גרויסע מנג׳ר!', en: 'Worldwide hype surges for Agroise Manager!' },
          personalCashDeltaEur: 120_000,
          repDelta: 8,
          fanLoyaltyDelta: 4,
        },
        {
          id: 'c_skip',
          label: { he: 'שמור על פרטיות המועדון (+דירקטוריון)', en: 'Protect Club Privacy (+Board)' },
          outcomeText: { he: 'שקט תעשייתי מלא במועדון.', en: 'Calm focus preserved inside the club.' },
          boardDelta: 10,
        },
      ],
    },
  ];
  return templates[state.clock.day % templates.length];
}

export function resolveCrisis(state: GameState, choice: CrisisChoice): SimToast {
  if (choice.personalCashDeltaEur) {
    state.personalCashEur += choice.personalCashDeltaEur;
    addLedger(state, 'personal', choice.personalCashDeltaEur, {
      he: `משבר: ${state.pendingCrisis?.title.he ?? ''}`,
      en: `Crisis: ${state.pendingCrisis?.title.en ?? ''}`,
    });
  }
  const club = getOwnedClub(state);
  if (club && choice.clubCashDeltaEur) {
    club.budgetEur += choice.clubCashDeltaEur;
    addLedger(state, 'club', choice.clubCashDeltaEur, {
      he: `החלטת חירום: ${choice.label.he}`,
      en: `Crisis decision: ${choice.label.en}`,
    });
  }
  if (choice.repDelta) state.reputation = Math.max(0, Math.min(100, state.reputation + choice.repDelta));
  if (club && choice.fanLoyaltyDelta) {
    club.fanLoyalty = Math.max(0, Math.min(100, club.fanLoyalty + choice.fanLoyaltyDelta));
  }
  if (club && choice.boardDelta) {
    club.boardConfidence = Math.max(0, Math.min(100, club.boardConfidence + choice.boardDelta));
  }
  state.pendingCrisis = null;
  return { kind: 'info', text: choice.outcomeText };
}

export function buyBusiness(state: GameState, businessId: string): SimToast {
  const b = state.businesses.find((x) => x.id === businessId);
  if (!b) return { kind: 'warn', text: { he: 'עסק לא נמצא', en: 'Business not found' } };
  if (b.owned) return { kind: 'info', text: { he: 'העסק כבר בבעלותך', en: 'Already owned' } };
  if (state.personalCashEur < b.costEur) {
    return { kind: 'warn', text: { he: 'אין מספיק הון אישי לרכישה', en: 'Insufficient personal funds' } };
  }
  state.personalCashEur -= b.costEur;
  b.owned = true;
  state.reputation = Math.min(100, state.reputation + 4);
  addLedger(state, 'personal', -b.costEur, { he: `רכישת ${b.name.he}`, en: `Bought ${b.name.en}` });
  pushNews(
    state,
    'business',
    { he: `עסקת ענק בעיר: ${state.player.name} רוכש את ${b.name.he}`, en: `City Deal: ${state.player.name} Acquires ${b.name.en}` },
    b.desc
  );
  const toasts: SimToast[] = [{ kind: 'success', text: { he: `רכשת את ${b.name.he}!`, en: `Acquired ${b.name.en}!` } }];
  completeMissionCheck(state, toasts);
  return toasts[0];
}

export function upgradeBusiness(state: GameState, businessId: string): SimToast {
  const b = state.businesses.find((x) => x.id === businessId);
  if (!b || !b.owned) return { kind: 'warn', text: { he: 'רכוש את העסק קודם', en: 'Buy business first' } };
  if (b.level >= 5) return { kind: 'info', text: { he: 'העסק ברמה המקסימלית', en: 'Max level reached' } };
  const cost = Math.round(b.upgradeCostEur * b.level);
  if (state.personalCashEur < cost) {
    return { kind: 'warn', text: { he: 'אין מספיק הון אישי לשדרוג', en: 'Not enough personal cash' } };
  }
  state.personalCashEur -= cost;
  b.level++;
  state.reputation = Math.min(100, state.reputation + 2);
  addLedger(state, 'personal', -cost, { he: `שדרוג ${b.name.he} לרמה ${b.level}`, en: `Upgraded ${b.name.en} to Lv ${b.level}` });
  return { kind: 'success', text: { he: `${b.name.he} שודרג לרמה ${b.level}!`, en: `${b.name.en} upgraded to Lv ${b.level}!` } };
}

export function getClubTakeoverPrice(club: Club): number {
  return Math.round((120_000 + Math.pow(Math.max(30, club.reputation) / 40, 2.5) * 140_000) / 10_000) * 10_000;
}

export function buyClub(state: GameState, clubId: string): SimToast {
  const club = state.clubs.find((c) => c.id === clubId);
  if (!club) return { kind: 'warn', text: { he: 'מועדון לא נמצא', en: 'Club not found' } };
  const price = getClubTakeoverPrice(club);
  if (state.personalCashEur < price) {
    return { kind: 'warn', text: { he: `נדרשים €${price.toLocaleString()} הון אישי לרכישת המועדון`, en: `Need €${price.toLocaleString()} personal capital` } };
  }
  state.personalCashEur -= price;
  state.ownedClubId = clubId;
  state.reputation = Math.min(100, state.reputation + 10);
  addLedger(state, 'personal', -price, { he: `רכישת השליטה ב${club.name.he}`, en: `Takeover of ${club.name.en}` });
  state.hallOfFame.unshift({
    id: `hof_club_${clubId}`,
    title: { he: `בעלים של ${club.name.he}`, en: `Owner of ${club.name.en}` },
    detail: { he: 'השתלטות היסטורית על המועדון.', en: 'Historic club takeover.' },
    day: state.clock.day,
    badge: 'crown',
  });
  const toasts: SimToast[] = [{ kind: 'success', text: { he: `מזל טוב! אתה הבעלים של ${club.name.he}!`, en: `You now own ${club.name.en}!` } }];
  completeMissionCheck(state, toasts);
  return toasts[0];
}

export function upgradeStadium(state: GameState): SimToast {
  const club = getOwnedClub(state);
  if (!club) return { kind: 'warn', text: { he: 'רכוש מועדון כדי לשדרג אצטדיון', en: 'Own a club first' } };
  if (club.stadiumLevel >= 5) return { kind: 'info', text: { he: 'האצטדיון כבר ברמה 5 המקסימלית', en: 'Stadium already at Level 5' } };
  const cd = getStadiumCooldownRemainingSec(club);
  if (cd > 0) {
    return {
      kind: 'warn',
      text: {
        he: `יש להמתין ${cd} שניות לפני השדרוג הבא (זמן המתנה 2 דקות).`,
        en: `Please wait ${cd}s before the next upgrade (2-min cooldown).`,
      },
    };
  }
  const cost = club.stadiumLevel * 450_000;
  if (club.budgetEur < cost) {
    return { kind: 'warn', text: { he: 'אין מספיק כסף בתקציב המועדון', en: 'Insufficient club funds' } };
  }
  club.budgetEur -= cost;
  club.stadiumLevel++;
  club.stadiumCapacity += 6_500;
  club.fanLoyalty = Math.min(100, club.fanLoyalty + 6);
  club.reputation = Math.min(100, club.reputation + 4);
  club.stadiumUpgradeReadyAtMs = Date.now() + STADIUM_COOLDOWN_MS;
  addLedger(state, 'club', -cost, {
    he: `שדרוג אצטדיון לשלב ${club.stadiumLevel}`,
    en: `Stadium upgrade to Level ${club.stadiumLevel}`,
  });
  pushNews(
    state,
    'fan',
    { he: `היסטוריה בעיר: האצטדיון שודרג לרמה ${club.stadiumLevel}!`, en: `Arena Evolution: Stadium Upgraded to Level ${club.stadiumLevel}!` },
    {
      he: `תכולת האצטדיון גדלה ל-${club.stadiumCapacity.toLocaleString()} מקומות והמראה התלת־ממדי השתנה!`,
      en: `Capacity grows to ${club.stadiumCapacity.toLocaleString()} and the 3D arena transforms!`,
    }
  );
  const toasts: SimToast[] = [];
  completeMissionCheck(state, toasts);
  return {
    kind: 'success',
    text: {
      he: `האצטדיון שודרג לרמה ${club.stadiumLevel}! צא החוצה לראות את השינוי!`,
      en: `Stadium upgraded to Level ${club.stadiumLevel}! Step outside to see it!`,
    },
  };
}

export function attemptTransferBuy(
  state: GameState,
  playerId: string,
  offerFeeEur: number,
  offeredWageEur: number
): SimToast {
  const club = getOwnedClub(state);
  if (!club) return { kind: 'warn', text: { he: 'אין מועדון בבעלותך', en: 'You do not own a club' } };
  if (!isTransferWindowOpen(state)) {
    return {
      kind: 'warn',
      text: {
        he: 'חלון ההעברות סגור כרגע (נפתח אחרי מחזור 20 ל-5 משחקים ובין עונות).',
        en: 'Transfer window is closed (opens after round 20 for 5 games and between seasons).',
      },
    };
  }
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.clubId === club.id) {
    return { kind: 'warn', text: { he: 'שחקן לא זמין להעברה', en: 'Player unavailable' } };
  }
  if (club.budgetEur < offerFeeEur) {
    return { kind: 'warn', text: { he: 'אין מספיק כסף בתקציב המועדון (נפרד מהכסף האישי!)', en: 'Insufficient club budget (separate from personal cash!)' } };
  }
  if (offerFeeEur < player.marketValueEur * 0.85) {
    return {
      kind: 'warn',
      text: {
        he: `${player.name}: המועדון המוכר דחה את ההצעה — דמי העברה נמוכים מדי.`,
        en: `${player.name}: Selling club rejected — fee below valuation.`,
      },
    };
  }

  // Authentic reputation check per spec (e.g. star refuses low-rep club even for high wages!)
  const requiredRep = Math.max(20, Math.round((player.rating - 50) * 2.1));
  if (club.reputation + 6 < requiredRep) {
    return {
      kind: 'warn',
      text: {
        he: `${player.name} סירב! הוא מעדיף מועדון עם מוניטין ${requiredRep}+ (שלכם: ${club.reputation}), אפילו עם שכר גבוה.`,
        en: `${player.name} declined! Wants a club with reputation ${requiredRep}+ (yours: ${club.reputation}), even for higher wages.`,
      },
    };
  }

  if (offeredWageEur < player.wageWeeklyEur * 0.9) {
    return {
      kind: 'warn',
      text: { he: `הסוכן של ${player.name} דורש שכר גבוה יותר.`, en: `${player.name}'s agent demands higher wages.` },
    };
  }

  const seller = state.clubs.find((c) => c.id === player.clubId);
  club.budgetEur -= offerFeeEur;
  if (seller) seller.budgetEur += offerFeeEur;
  player.clubId = club.id;
  player.wageWeeklyEur = offeredWageEur;
  player.morale = 90;
  player.satisfaction = 92;
  player.isStarter = true;
  addLedger(state, 'club', -offerFeeEur, {
    he: `החתמת ${player.name}`,
    en: `Signed ${player.name}`,
  });

  // Agency commission if player is represented by user's agency!
  const client = state.agencyClients.find((c) => c.playerId === player.id);
  if (client) {
    const commission = Math.round(offerFeeEur * client.commissionRate);
    state.personalCashEur += commission;
    addLedger(state, 'personal', commission, {
      he: `עמלת סוכנות על ${player.name}`,
      en: `Agency commission for ${player.name}`,
    });
  }

  pushNews(
    state,
    'transfer',
    { he: `החתמה רשמית: ${player.name} הצטרף ל${club.name.he}!`, en: `OFFICIAL: ${player.name} Joins ${club.name.en}!` },
    {
      he: `דמי העברה: €${offerFeeEur.toLocaleString()} | שכר שבועי: €${offeredWageEur.toLocaleString()}`,
      en: `Transfer fee: €${offerFeeEur.toLocaleString()} | Weekly wage: €${offeredWageEur.toLocaleString()}`,
    }
  );
  return { kind: 'success', text: { he: `ברוך הבא ${player.name}!`, en: `Welcome ${player.name}!` } };
}

export function sellPlayer(state: GameState, playerId: string): SimToast {
  const club = getOwnedClub(state);
  const player = state.players.find((p) => p.id === playerId && club && p.clubId === club.id);
  if (!club || !player) return { kind: 'warn', text: { he: 'שחקן לא נמצא בסגל', en: 'Player not found' } };
  const myCount = state.players.filter((p) => p.clubId === club.id).length;
  if (myCount <= 12) {
    return { kind: 'warn', text: { he: 'לא ניתן למכור מתחת לסגל מינימום של 12 שחקנים.', en: 'Cannot sell below 12-player minimum squad.' } };
  }
  const salePrice = Math.round(player.marketValueEur * 0.92);
  const buyers = state.clubs.filter((c) => c.id !== club.id);
  const buyer = buyers[Math.floor(Math.random() * buyers.length)];
  player.clubId = buyer.id;
  club.budgetEur += salePrice;
  addLedger(state, 'club', salePrice, { he: `מכירת ${player.name} ל${buyer.name.he}`, en: `Sold ${player.name} to ${buyer.name.en}` });
  pushNews(
    state,
    'transfer',
    { he: `${player.name} נמכר ל${buyer.name.he}`, en: `${player.name} Sold to ${buyer.name.en}` },
    { he: `תמורת €${salePrice.toLocaleString()} לקופת המועדון.`, en: `Fee of €${salePrice.toLocaleString()} added to club budget.` }
  );
  return { kind: 'success', text: { he: `נמכר ב-€${salePrice.toLocaleString()}!`, en: `Sold for €${salePrice.toLocaleString()}!` } };
}

export function signSponsor(state: GameState, index: number): SimToast {
  const club = getOwnedClub(state);
  const offer = SPONSOR_OFFERS[index];
  if (!club || !offer) return { kind: 'warn', text: { he: 'רכוש מועדון תחילה', en: 'Own a club first' } };
  if (club.reputation < offer.minRep) {
    return { kind: 'warn', text: { he: `נדרש מוניטין מועדון ${offer.minRep}+`, en: `Requires club reputation ${offer.minRep}+` } };
  }
  club.sponsorName = offer.name;
  club.sponsorWeeklyEur = offer.weeklyEur;
  return { kind: 'success', text: { he: `נחתם הסכם חסות עם ${offer.name}!`, en: `Sponsor signed: ${offer.name}!` } };
}

export function signNamingRights(state: GameState, index: number): SimToast {
  const club = getOwnedClub(state);
  const offer = NAMING_RIGHTS_OFFERS[index];
  if (!club || !offer) return { kind: 'warn', text: { he: 'רכוש מועדון תחילה', en: 'Own a club first' } };
  if (club.reputation < offer.minRep) {
    return { kind: 'warn', text: { he: `נדרש מוניטין מועדון ${offer.minRep}+`, en: `Requires club reputation ${offer.minRep}+` } };
  }
  club.namingRightsName = offer.name;
  club.namingRightsWeeklyEur = offer.weeklyEur;
  club.stadiumName = { he: offer.name, en: offer.name };
  return { kind: 'success', text: { he: `זכויות שם נמכרו: ${offer.name}!`, en: `Naming rights sold: ${offer.name}!` } };
}

export function buyResidence(state: GameState, resId: string): SimToast {
  const res = state.residences.find((r) => r.id === resId);
  if (!res) return { kind: 'warn', text: { he: 'נכס לא נמצא', en: 'Residence not found' } };
  if (res.owned) {
    state.activeResidenceId = res.id;
    return { kind: 'info', text: { he: `עברת להתגורר ב${res.name.he}`, en: `Moved into ${res.name.en}` } };
  }
  if (state.personalCashEur < res.costEur) {
    return { kind: 'warn', text: { he: 'אין מספיק הון אישי לרכישה', en: 'Not enough personal cash' } };
  }
  state.personalCashEur -= res.costEur;
  res.owned = true;
  state.activeResidenceId = res.id;
  state.reputation = Math.min(100, state.reputation + res.reputationBonus);
  addLedger(state, 'personal', -res.costEur, { he: `רכישת ${res.name.he}`, en: `Bought ${res.name.en}` });
  const toasts: SimToast[] = [{ kind: 'success', text: { he: `תתחדש! ${res.name.he} בבעלותך.`, en: `Congrats! You own ${res.name.en}.` } }];
  completeMissionCheck(state, toasts);
  return toasts[0];
}

export function buyVehicle(state: GameState, vehicleId: string): SimToast {
  const v = state.vehicles.find((x) => x.id === vehicleId);
  if (!v) return { kind: 'warn', text: { he: 'רכב לא נמצא', en: 'Vehicle not found' } };
  if (v.owned) {
    state.player.activeVehicleId = v.id;
    return { kind: 'info', text: { he: `בחרת ב${v.name.he}`, en: `Selected ${v.name.en}` } };
  }
  if (state.personalCashEur < v.costEur) {
    return { kind: 'warn', text: { he: 'אין מספיק הון אישי לרכב', en: 'Insufficient personal cash' } };
  }
  state.personalCashEur -= v.costEur;
  v.owned = true;
  state.player.activeVehicleId = v.id;
  addLedger(state, 'personal', -v.costEur, { he: `רכישת רכב: ${v.name.he}`, en: `Bought vehicle: ${v.name.en}` });
  return { kind: 'success', text: { he: `תתחדש על ${v.name.he}!`, en: `Enjoy your new ${v.name.en}!` } };
}

export function bookFlight(state: GameState, destId: string): SimToast {
  const dest = FLIGHT_DESTINATIONS.find((d) => d.id === destId);
  if (!dest) return { kind: 'warn', text: { he: 'יעד לא נמצא', en: 'Destination not found' } };
  const cost = state.hasPrivateJet ? 0 : dest.ticketCostEur;
  if (state.personalCashEur < cost) {
    return { kind: 'warn', text: { he: 'אין מספיק הון אישי לכרטיס טיסה', en: 'Insufficient personal funds for flight' } };
  }
  state.personalCashEur -= cost;
  state.personalCashEur += dest.investorBonusEur;
  state.flightsTaken++;
  state.reputation = Math.min(100, state.reputation + dest.repBoost);
  state.countryInfluence[dest.country.en] = Math.min(
    100,
    (state.countryInfluence[dest.country.en] ?? 5) + dest.countryInfluenceGain
  );
  addLedger(state, 'personal', dest.investorBonusEur - cost, {
    he: `טיסת עסקים ל${dest.city.he}`,
    en: `Business trip to ${dest.city.en}`,
  });
  advanceGameTime(state, 360);
  const toasts: SimToast[] = [
    {
      kind: 'success',
      text: {
        he: `חזרת מ${dest.city.he}! רווח מפגישות: +€${(dest.investorBonusEur - cost).toLocaleString()}`,
        en: `Back from ${dest.city.en}! Net deal gain: +€${(dest.investorBonusEur - cost).toLocaleString()}`,
      },
    },
  ];
  completeMissionCheck(state, toasts);
  return toasts[0];
}

export function buyPrivateJet(state: GameState): SimToast {
  if (state.hasPrivateJet) return { kind: 'info', text: { he: 'מטוס פרטי כבר בבעלותך', en: 'You already own a private jet' } };
  const price = 1_200_000;
  if (state.personalCashEur < price) {
    return { kind: 'warn', text: { he: 'מחיר מטוס פרטי: €1,200,000', en: 'Private jet costs €1,200,000' } };
  }
  state.personalCashEur -= price;
  state.hasPrivateJet = true;
  state.reputation = Math.min(100, state.reputation + 10);
  addLedger(state, 'personal', -price, { he: 'רכישת מטוס פרטי', en: 'Purchased Private Jet' });
  addInventoryItem(state, {
    id: 'item_jet',
    name: { he: 'מטוס פרטי Agroise One', en: 'Agroise One Private Jet' },
    desc: { he: 'טיסות בינלאומיות ללא עלות כרטיס.', en: 'Zero-fee global flights anytime.' },
    icon: 'plane',
    quantity: 1,
    rarity: 'legendary',
  });
  return { kind: 'success', text: { he: 'Agroise One מוכן בהאנגר!', en: 'Agroise One is fueled and ready!' } };
}

export function signAgencyClient(state: GameState, playerId: string): SimToast {
  const agency = state.businesses.find((b) => b.type === 'agency');
  if (!agency?.owned) {
    return { kind: 'warn', text: { he: 'רכוש קודם את סוכנות הספורט בעסקים', en: 'Acquire the Sports Agency business first' } };
  }
  if (state.agencyClients.some((c) => c.playerId === playerId)) {
    return { kind: 'info', text: { he: 'השחקן כבר מיוצג בסוכנות שלך', en: 'Already signed to your agency' } };
  }
  const p = state.players.find((x) => x.id === playerId);
  if (!p) return { kind: 'warn', text: { he: 'שחקן לא נמצא', en: 'Player not found' } };
  const club = state.clubs.find((c) => c.id === p.clubId);
  const fee = Math.round(p.marketValueEur * 0.04);
  state.personalCashEur += fee;
  state.agencyClients.push({
    id: `agc_${p.id}`,
    playerId: p.id,
    playerName: p.name,
    position: p.position,
    rating: p.rating,
    clubName: club ? club.name : { he: 'שחקן חופשי', en: 'Free Agent' },
    commissionRate: 0.08,
    contractValueEur: p.marketValueEur,
    signedDay: state.clock.day,
  });
  addLedger(state, 'personal', fee, { he: `מענק החתמת לקוח סוכנות: ${p.name}`, en: `Agency signing fee: ${p.name}` });
  const toasts: SimToast[] = [{ kind: 'success', text: { he: `${p.name} חתם בסוכנות (+€${fee.toLocaleString()})`, en: `${p.name} signed (+€${fee.toLocaleString()})` } }];
  completeMissionCheck(state, toasts);
  return toasts[0];
}

export function takeLoan(state: GameState, account: 'personal' | 'club', amountEur: number): SimToast {
  if (account === 'personal') {
    state.personalCashEur += amountEur;
    state.personalDebtEur += amountEur;
    addLedger(state, 'personal', amountEur, { he: 'הלוואה אישית', en: 'Personal Loan' });
  } else {
    const club = getOwnedClub(state);
    if (!club) return { kind: 'warn', text: { he: 'אין מועדון בבעלותך', en: 'No owned club' } };
    club.budgetEur += amountEur;
    club.debtEur += amountEur;
    addLedger(state, 'club', amountEur, { he: 'הלוואת מועדון', en: 'Club Loan' });
  }
  return { kind: 'info', text: { he: `הלוואה אושרה: €${amountEur.toLocaleString()}`, en: `Loan approved: €${amountEur.toLocaleString()}` } };
}

export function repayLoan(state: GameState, account: 'personal' | 'club', amountEur: number): SimToast {
  if (account === 'personal') {
    const pay = Math.min(amountEur, state.personalDebtEur, state.personalCashEur);
    if (pay <= 0) return { kind: 'warn', text: { he: 'אין חוב או יתרה מספיקה', en: 'No debt or insufficient cash' } };
    state.personalCashEur -= pay;
    state.personalDebtEur -= pay;
    addLedger(state, 'personal', -pay, { he: 'החזר הלוואה אישית', en: 'Repaid Personal Loan' });
    return { kind: 'success', text: { he: `הוחזר €${pay.toLocaleString()}`, en: `Repaid €${pay.toLocaleString()}` } };
  }
  const club = getOwnedClub(state);
  if (!club) return { kind: 'warn', text: { he: 'אין מועדון', en: 'No club' } };
  const pay = Math.min(amountEur, club.debtEur, Math.max(0, club.budgetEur));
  if (pay <= 0) return { kind: 'warn', text: { he: 'אין חוב מועדון או תקציב מספיק', en: 'No club debt or insufficient funds' } };
  club.budgetEur -= pay;
  club.debtEur -= pay;
  addLedger(state, 'club', -pay, { he: 'החזר חוב מועדון', en: 'Repaid Club Debt' });
  return { kind: 'success', text: { he: `הוחזר חוב €${pay.toLocaleString()}`, en: `Repaid club debt €${pay.toLocaleString()}` } };
}

export function getNextPlayerFixture(state: GameState): Fixture | null {
  const targetClubId = state.ownedClubId ?? 'ironi_tiberias';
  return (
    state.fixtures.find(
      (f) => !f.played && (f.homeClubId === targetClubId || f.awayClubId === targetClubId)
    ) ?? state.fixtures.find((f) => !f.played) ?? null
  );
}

export function buildMatchEvents(state: GameState, fx: Fixture): MatchEvent[] {
  const home = state.clubs.find((c) => c.id === fx.homeClubId)!;
  const away = state.clubs.find((c) => c.id === fx.awayClubId)!;
  const homePlayers = getClubPlayers(state, home.id);
  const awayPlayers = getClubPlayers(state, away.id);

  const homePower = home.reputation * 0.6 + (home.trainingLevel * 2) + 4;
  const awayPower = away.reputation * 0.6 + (away.trainingLevel * 2);

  const events: MatchEvent[] = [
    {
      minute: 1,
      type: 'kickoff',
      teamId: home.id,
      text: { he: `שריקת פתיחה! ${home.name.he} מארחת את ${away.name.he}.`, en: `Kickoff! ${home.name.en} host ${away.name.en}.` },
    },
  ];

  let hs = 0;
  let as = 0;
  const keyMinutes = [8, 17, 26, 35, 43, 52, 61, 70, 79, 86];
  for (const min of keyMinutes) {
    const roll = Math.random();
    const homeEdge = homePower / (homePower + awayPower);
    const isHome = Math.random() < homeEdge;
    const team = isHome ? home : away;
    const roster = isHome ? homePlayers : awayPlayers;
    const p = roster[Math.floor(Math.random() * Math.min(11, roster.length))];

    if (roll < 0.28) {
      if (isHome) hs++;
      else as++;
      p.goals++;
      events.push({
        minute: min,
        type: 'goal',
        teamId: team.id,
        playerName: p.name,
        text: {
          he: `גווווול! ${p.name} כובש עבור ${team.name.he}! (${hs}–${as})`,
          en: `GOAL! ${p.name} scores for ${team.name.en}! (${hs}–${as})`,
        },
      });
    } else if (roll < 0.56) {
      events.push({
        minute: min,
        type: 'save',
        teamId: team.id,
        playerName: p.name,
        text: {
          he: `הצלה גדולה! בעיטה מסוכנת של ${p.name} נהדפה לקרן.`,
          en: `Big save! ${p.name}'s fierce strike is tipped wide.`,
        },
      });
    } else if (roll < 0.72) {
      events.push({
        minute: min,
        type: 'yellow',
        teamId: team.id,
        playerName: p.name,
        text: { he: `כרטיס צהוב ל${p.name} (${team.shortCode}).`, en: `Yellow card shown to ${p.name} (${team.shortCode}).` },
      });
    } else {
      events.push({
        minute: min,
        type: 'chance',
        teamId: team.id,
        playerName: p.name,
        text: {
          he: `לחץ אדיר של ${team.name.he} — ${p.name} מתקרב לרחבה.`,
          en: `Sustained pressure from ${team.name.en} — ${p.name} drives into the box.`,
        },
      });
    }
    if (min === 43) {
      events.push({
        minute: 45,
        type: 'halftime',
        teamId: home.id,
        text: { he: `מחצית באצטדיון: ${hs}–${as}.`, en: `Halftime score: ${hs}–${as}.` },
      });
    }
  }

  events.push({
    minute: 90,
    type: 'fulltime',
    teamId: home.id,
    text: { he: `שריקת סיום! תוצאה סופית: ${home.name.he} ${hs}–${as} ${away.name.he}`, en: `Full time! ${home.name.en} ${hs}–${as} ${away.name.en}` },
  });

  fx.homeScore = hs;
  fx.awayScore = as;
  fx.events = events;
  return events;
}

export function commitFixtureResult(state: GameState, fx: Fixture, watchedLive: boolean): void {
  if (fx.played) return;
  fx.played = true;
  const home = state.clubs.find((c) => c.id === fx.homeClubId)!;
  const away = state.clubs.find((c) => c.id === fx.awayClubId)!;

  home.played++;
  away.played++;
  home.gf += fx.homeScore;
  home.ga += fx.awayScore;
  away.gf += fx.awayScore;
  away.ga += fx.homeScore;

  if (fx.homeScore > fx.awayScore) {
    home.wins++;
    away.losses++;
    home.points += 3;
    home.streak = Math.max(1, home.streak + 1);
    away.streak = Math.min(-1, away.streak - 1);
    home.fanLoyalty = Math.min(100, home.fanLoyalty + 3);
    away.fanLoyalty = Math.max(0, away.fanLoyalty - 2);
  } else if (fx.awayScore > fx.homeScore) {
    away.wins++;
    home.losses++;
    away.points += 3;
    away.streak = Math.max(1, away.streak + 1);
    home.streak = Math.min(-1, home.streak - 1);
    away.fanLoyalty = Math.min(100, away.fanLoyalty + 3);
    home.fanLoyalty = Math.max(0, home.fanLoyalty - 2);
  } else {
    home.draws++;
    away.draws++;
    home.points++;
    away.points++;
    home.streak = 0;
    away.streak = 0;
  }

  // Gate revenue for home club
  const attendance = Math.round(home.stadiumCapacity * (0.55 + home.fanLoyalty / 240));
  const gateEur = attendance * home.ticketPriceEur;
  home.budgetEur += gateEur;
  if (home.id === state.ownedClubId) {
    addLedger(state, 'club', gateEur, {
      he: `הכנסת כרטיסים (${attendance.toLocaleString()} צופים)`,
      en: `Matchday tickets (${attendance.toLocaleString()} fans)`,
    });
  }

  if (watchedLive) {
    state.matchesWatched++;
    state.reputation = Math.min(100, state.reputation + 2);
    const toasts: SimToast[] = [];
    completeMissionCheck(state, toasts);
  }

  pushNews(
    state,
    'league',
    {
      he: `סיום משחק: ${home.name.he} ${fx.homeScore}–${fx.awayScore} ${away.name.he}`,
      en: `FT: ${home.name.en} ${fx.homeScore}–${fx.awayScore} ${away.name.en}`,
    },
    {
      he: `נוכחות: ${attendance.toLocaleString()} אוהדים באצטדיון.`,
      en: `Attendance: ${attendance.toLocaleString()} fans at the ground.`,
    }
  );
}

export function simulateFixtureInstant(state: GameState, fx: Fixture): void {
  buildMatchEvents(state, fx);
  commitFixtureResult(state, fx, false);
}

export function getLandmarkById(id: string) {
  return LANDMARKS.find((l) => l.id === id) ?? null;
}

export function upgradeFacility(
  state: GameState,
  facility: 'training' | 'youth' | 'medical' | 'innovation'
): SimToast {
  const club = getOwnedClub(state);
  if (!club) return { kind: 'warn', text: { he: 'רכוש מועדון קודם', en: 'Own a club first' } };
  const map = {
    training: { key: 'trainingLevel' as const, he: 'מתקני אימונים', en: 'Training Center', base: 280_000 },
    youth: { key: 'youthLevel' as const, he: 'אקדמיית נוער', en: 'Youth Academy', base: 240_000 },
    medical: { key: 'medicalLevel' as const, he: 'מרכז רפואי', en: 'Medical Center', base: 220_000 },
    innovation: { key: 'innovationLevel' as const, he: 'מעבדת דאטה ו-AI', en: 'Data & AI Lab', base: 320_000 },
  }[facility];
  const current = club[map.key];
  if (current >= 5) return { kind: 'info', text: { he: `${map.he} כבר ברמה 5!`, en: `${map.en} already max Lv 5!` } };
  const cost = current * map.base;
  if (club.budgetEur < cost) {
    return { kind: 'warn', text: { he: `נדרשים €${cost.toLocaleString()} בתקציב המועדון`, en: `Need €${cost.toLocaleString()} in club budget` } };
  }
  club.budgetEur -= cost;
  club[map.key] = current + 1;
  club.reputation = Math.min(100, club.reputation + 2);
  if (facility === 'medical') {
    for (const p of getClubPlayers(state, club.id)) p.fitness = Math.min(100, p.fitness + 8);
  }
  addLedger(state, 'club', -cost, { he: `שדרוג ${map.he} לרמה ${current + 1}`, en: `Upgraded ${map.en} to Lv ${current + 1}` });
  return { kind: 'success', text: { he: `${map.he} שודרג לרמה ${current + 1}!`, en: `${map.en} upgraded to Lv ${current + 1}!` } };
}

export const STAFF_MARKET_POOL: Array<{
  name: string;
  role: 'head_coach' | 'sporting_director' | 'head_scout' | 'chief_medic';
  rating: number;
  salaryWeeklyEur: number;
  philosophy: LocalizedText;
}> = [
  { name: 'רועי קלינגר', role: 'head_coach', rating: 76, salaryWeeklyEur: 12_500, philosophy: { he: 'התקפה מהירה ו-4-3-3', en: 'High-tempo 4-3-3 attack' } },
  { name: 'מיגל סילבה', role: 'head_coach', rating: 82, salaryWeeklyEur: 21_000, philosophy: { he: 'לחץ גבוה והחזקת כדור', en: 'High press & possession' } },
  { name: 'עידו בן־דוד', role: 'sporting_director', rating: 74, salaryWeeklyEur: 6_800, philosophy: { he: 'ניהול רכש וטקטיקה', en: 'Transfers & tactical vision' } },
  { name: 'לוקה מורטי', role: 'head_scout', rating: 80, salaryWeeklyEur: 8_200, philosophy: { he: 'איתור כשרונות צעירים באירופה', en: 'European wonderkid discovery' } },
  { name: 'ד״ר נועה אלמוג', role: 'chief_medic', rating: 79, salaryWeeklyEur: 7_500, philosophy: { he: 'מניעת פציעות והתאוששות מהירה', en: 'Injury prevention & recovery' } },
  { name: 'שחר אברהם', role: 'head_scout', rating: 75, salaryWeeklyEur: 6_200, philosophy: { he: 'פיתוח שחקני בית לבוגרים', en: 'Academy pathway development' } },
];

export function hireStaff(state: GameState, poolIndex: number): SimToast {
  const club = getOwnedClub(state);
  const candidate = STAFF_MARKET_POOL[poolIndex];
  if (!club || !candidate) return { kind: 'warn', text: { he: 'רכוש מועדון תחילה', en: 'Own a club first' } };
  if (club.staff.some((s) => s.name === candidate.name)) {
    return { kind: 'info', text: { he: `${candidate.name} כבר בצוות`, en: `${candidate.name} is already on staff` } };
  }
  const signingFee = candidate.salaryWeeklyEur * 3;
  if (club.budgetEur < signingFee) {
    return { kind: 'warn', text: { he: `דמי חתימה: €${signingFee.toLocaleString()}`, en: `Signing fee: €${signingFee.toLocaleString()}` } };
  }
  club.budgetEur -= signingFee;
  club.staff.push({
    id: `st_${Date.now()}_${poolIndex}`,
    name: candidate.name,
    role: candidate.role,
    rating: candidate.rating,
    salaryWeeklyEur: candidate.salaryWeeklyEur,
    morale: 85,
    philosophy: candidate.philosophy,
  });
  addLedger(state, 'club', -signingFee, { he: `החתמת איש צוות: ${candidate.name}`, en: `Hired staff: ${candidate.name}` });
  return { kind: 'success', text: { he: `${candidate.name} הצטרף לצוות המקצועי!`, en: `${candidate.name} joined your staff!` } };
}

export function fireStaff(state: GameState, staffId: string): SimToast {
  const club = getOwnedClub(state);
  if (!club) return { kind: 'warn', text: { he: 'אין מועדון בבעלותך', en: 'No owned club' } };
  const idx = club.staff.findIndex((s) => s.id === staffId);
  if (idx < 0) return { kind: 'warn', text: { he: 'איש צוות לא נמצא', en: 'Staff member not found' } };
  const [removed] = club.staff.splice(idx, 1);
  return { kind: 'info', text: { he: `${removed.name} שוחרר מהצוות`, en: `${removed.name} released from staff` } };
}

export function setFormation(state: GameState, formation: FormationId): SimToast {
  state.formation = formation;
  return { kind: 'success', text: { he: `המערך עודכן ל-${formation}!`, en: `Formation set to ${formation}!` } };
}

export function getTopScorers(state: GameState, limit = 12): Array<{ player: FootballPlayer; club: Club | undefined }> {
  const euroIds = new Set(['fc_barcelona', 'arsenal_north', 'milano_calcio']);
  return [...state.players]
    .filter((p) => !euroIds.has(p.clubId) && (p.goals > 0 || p.rating >= 64))
    .sort((a, b) => (b.goals !== a.goals ? b.goals - a.goals : b.rating - a.rating))
    .slice(0, limit)
    .map((player) => ({
      player,
      club: state.clubs.find((c) => c.id === player.clubId),
    }));
}
