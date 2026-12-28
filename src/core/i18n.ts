import type { Language, LocalizedText, PhoneAppId, WeatherType } from './types';

export function lt(text: LocalizedText, lang: Language): string {
  return lang === 'he' ? text.he : text.en;
}

const WEEKDAYS_HE = ['יום ב׳', 'יום ג׳', 'יום ד׳', 'יום ה׳', 'יום ו׳', 'שבת', 'יום א׳'];
const WEEKDAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function getDayOfWeekIndex(day: number): number {
  return (Math.max(1, day) - 1) % 7; // 0 = Mon, 2 = Wed
}

export function isWednesdaySecretWindow(day: number, hour: number): boolean {
  return getDayOfWeekIndex(day) === 2 && hour >= 4 && hour < 5;
}

export function formatWeekday(day: number, lang: Language): string {
  const idx = getDayOfWeekIndex(day);
  return lang === 'he' ? WEEKDAYS_HE[idx] : WEEKDAYS_EN[idx];
}

export function formatClock(hour: number, minute: number): string {
  const h = String(Math.floor(hour) % 24).padStart(2, '0');
  const m = String(Math.floor(minute) % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export function getWeatherLabel(weather: WeatherType, lang: Language): string {
  const map: Record<WeatherType, LocalizedText> = {
    sunny: { he: 'שמשי', en: 'Sunny' },
    cloudy: { he: 'מעונן', en: 'Cloudy' },
    rain: { he: 'גשום', en: 'Rain' },
    fog: { he: 'ערפילי', en: 'Foggy' },
  };
  return lt(map[weather], lang);
}

export const APP_LABELS: Record<PhoneAppId, LocalizedText> = {
  messages: { he: 'הודעות', en: 'Messages' },
  map: { he: 'מפה', en: 'Map' },
  missions: { he: 'משימות', en: 'Missions' },
  inventory: { he: 'מלאי', en: 'Inventory' },
  finances: { he: 'כספים', en: 'Finances' },
  businesses: { he: 'עסקים', en: 'Businesses' },
  club: { he: 'מועדון', en: 'Club' },
  agency: { he: 'סוכנות', en: 'Agency' },
  residences: { he: 'מגורים', en: 'Homes' },
  flights: { he: 'טיסות', en: 'Flights' },
  goals: { he: 'יעדים', en: 'GOALS' },
  hall: { he: 'תהילה', en: 'Hall' },
  calendar: { he: 'יומן', en: 'Calendar' },
  contacts: { he: 'קשרים', en: 'Contacts' },
  saves: { he: 'שמירות', en: 'Saves' },
  settings: { he: 'הגדרות', en: 'Settings' },
};

export const UI = {
  titleMain: { he: 'א גרויסע מנג׳ר', en: 'AGROISE MANAGER' },
  titleSub: { he: 'OPEN WORLD FOOTBALL EMPIRE', en: 'OPEN WORLD FOOTBALL EMPIRE' },
  tagline: {
    he: 'אתה לא משחק רק בכדורגל. אתה חי בעולם הכדורגל.',
    en: 'You do not just play football. You live inside the football world.',
  },
  personalCash: { he: 'הון אישי', en: 'Personal' },
  clubCash: { he: 'תקציב מועדון', en: 'Club' },
  reputation: { he: 'מוניטין', en: 'Rep' },
  noClub: { he: 'ללא מועדון', en: 'No Club' },
  interact: { he: 'אינטראקציה', en: 'Interact' },
  enterVehicle: { he: 'כניסה לרכב', en: 'Enter Car' },
  exitVehicle: { he: 'יציאה מהרכב', en: 'Exit Car' },
  exitInterior: { he: 'יציאה לרחוב', en: 'Exit to Street' },
  buy: { he: 'רכישה', en: 'Buy' },
  upgrade: { he: 'שדרוג', en: 'Upgrade' },
  owned: { he: 'בבעלותך', en: 'Owned' },
  close: { he: 'סגור', en: 'Close' },
  rest: { he: 'מנוחה (+שעות)', en: 'Rest' },
  track: { he: 'נווט', en: 'Navigate' },
  openWindow: { he: 'חלון העברות פתוח', en: 'Transfer Window Open' },
  closedWindow: { he: 'חלון העברות סגור', en: 'Transfer Window Closed' },
  starters: { he: '11 הפותחים', en: 'Starting XI' },
  squadRest: { he: 'שאר הסגל', en: 'Bench & Squad' },
  season: { he: 'עונה', en: 'Season' },
  day: { he: 'יום', en: 'Day' },
};

export const DEV_STATUS_MATRIX: Array<{
  system: LocalizedText;
  status: 'live' | 'partial' | 'planned';
  note: LocalizedText;
}> = [
  {
    system: { he: 'עולם פתוח תלת־ממדי + דמות גוף שלישי + שליטה PC ומובייל', en: '3D Open World + Third-Person Avatar + PC & Mobile Controls' },
    status: 'live',
    note: { he: 'פעיל עם WASD, קפיצה, מצלמה, ג׳ויסטיק מגע, מזג אוויר ויום/לילה', en: 'Live with WASD, jump, camera orbit, touch stick, weather, and day/night' },
  },
  {
    system: { he: 'כלי רכב, תחנות אוטובוס, GPS בסגנון Waze ומפה חיה', en: 'Vehicles, Bus Fast-Travel, Waze-style GPS & Live Map' },
    status: 'live',
    note: { he: '4 רכבים לרכישה, נהיגה, נתיב GPS תלת־ממדי ותחבורה ציבורית', en: '4 buyable vehicles, driving physics, 3D GPS ribbon, bus network' },
  },
  {
    system: { he: 'מבנים שניתן להיכנס אליהם (משרד יו״ר, חדר הלבשה, בית, קפה, מוזיאון, סוכנות)', en: 'Enterable 3D Interiors (Office, Locker Room, Home, Café, Museum, Agency)' },
    status: 'live',
    note: { he: 'חדרים תלת־ממדיים נפרדים עם נקודות אינטראקציה', en: 'Dedicated 3D interior spaces with interactive stations' },
  },
  {
    system: { he: 'הפרדה כספית (אישי / מועדון) + המרת EUR ↔ ILS', en: 'Separate Personal / Club Finances + EUR ↔ ILS Conversion' },
    status: 'live',
    note: { he: 'כל הסכומים נשמרים ביורו ומומרים בזמן אמת לשקלים ביחס 1:4', en: 'All ledger balances stored in EUR with live 1:4 ILS conversion' },
  },
  {
    system: { he: 'סגל (GK..ST, 11 פותחים למעלה), העברות, מוניטין, חלונות וצוות', en: 'Squad (GK..ST, XI on top), Transfers, Reputation, Windows & Staff' },
    status: 'live',
    note: { he: 'משא ומתן אמיתי כולל סירוב לפי מוניטין מועדון וחלון העברות מחזורי', en: 'Negotiations check club reputation; league cycle transfer windows' },
  },
  {
    system: { he: 'אצטדיון עם 5 שלבי שדרוג + המתנה של 2 דקות', en: 'Stadium 5 Upgrade Levels + 2-Minute Cooldown' },
    status: 'live',
    note: { he: 'כל שדרוג משנה פיזית את מודל האצטדיון התלת־ממדי', en: 'Each upgrade physically evolves the 3D stadium model' },
  },
  {
    system: { he: 'האצטדיון הנטוש הסודי (רביעי 04:00–05:00)', en: 'Secret Abandoned Stadium (Wednesday 04:00–05:00)' },
    status: 'live',
    note: { he: 'אינו מסומן במפה עד לגילוי; נפתח במדויק בחלון הזמן', en: 'Unmarked on map until discovered; unlocks during exact window' },
  },
  {
    system: { he: '5 הרעיונות הראשונים: בתים, טיסות, שכונת אוהדים, סוכנות ספורט ומשברים', en: 'Top 5 Ideas: Homes, Flights, Fan District, Sports Agency & Crises' },
    status: 'live',
    note: { he: 'כולם ממומשים ומחוברים לכלכלת המשחק ולמערכת GOALS', en: 'All wired into game economy and GOALS tracker' },
  },
  {
    system: { he: 'משחקי יום משחק ויזואליים + ליגה חיה ברקע', en: 'Visual Matchday Viewer + Living AI League Simulation' },
    status: 'live',
    note: { he: 'מגרש חי עם 22 שחקנים, כדור, שופט, אירועים וטבלת ליגה', en: 'Live pitch with 22 players, ball, referee, events, and standings' },
  },
  {
    system: { he: 'שמירה אמינה (אוטומטי + 3 סלוטים + גיבוי + JSON)', en: 'Reliable Saves (Auto + 3 Slots + Backup + JSON Export/Import)' },
    status: 'live',
    note: { he: 'כולל שחזור מגיבוי ובדיקת גרסת קובץ שמירה', en: 'Includes backup restore and schema version migration' },
  },
  {
    system: { he: 'מלון, קניון, תקשורת ספורט, זכויות שם, מרכז חדשנות', en: 'Hotels, Mall, Sports Media, Naming Rights & Innovation Lab' },
    status: 'live',
    note: { he: 'זמינים לרכישה, שדרוג והכנסה שבועית אמיתית', en: 'Available to buy, upgrade, and generate real weekly revenue' },
  },
  {
    system: { he: 'משחקי כדורגל תלת־ממדיים מלאים מהיציע עם הבעות פנים ואנימציות AAA', en: 'Full AAA 3D Broadcast Matches & Facial Motion Capture' },
    status: 'partial',
    note: { he: 'מוצג כיום במגרש טקטי מונפש בתוך האצטדיון התלת־ממדי', en: 'Currently rendered as animated tactical pitch inside stadium flow' },
  },
  {
    system: { he: 'מדינות מלאות בתלת־ממד (לונדון/מדריד/טוקיו) + הקמת מועדון חדש מאפס', en: 'Walkable Foreign 3D Cities & Create-Your-Own Club Builder' },
    status: 'planned',
    note: { he: 'הטיסות הבינלאומיות, סקאוטינג וההשפעה העולמית פעילים כיום כאירועי יעד', en: 'Flights, overseas scouting, and global influence work as travel hubs today' },
  },
  {
    system: { he: 'אונליין מולטיפלייר ומערכת חברתית בין שחקנים', en: 'Online Multiplayer & Shared Club Market' },
    status: 'planned',
    note: { he: 'מחוץ לטווח גרסה 1 המקומית', en: 'Out of scope for local v1 release' },
  },
];
