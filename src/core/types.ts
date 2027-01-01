export type Language = 'he' | 'en';
export type Currency = 'EUR' | 'ILS';
export type WeatherType = 'sunny' | 'cloudy' | 'rain' | 'fog';
export type StartPath = 'self-made' | 'club-owner';

export type PlayerPos =
  | 'GK'
  | 'CB'
  | 'LB'
  | 'RB'
  | 'LWB'
  | 'RWB'
  | 'CDM'
  | 'CM'
  | 'CAM'
  | 'LW'
  | 'RW'
  | 'ST';

export type PhoneAppId =
  | 'messages'
  | 'map'
  | 'missions'
  | 'inventory'
  | 'finances'
  | 'businesses'
  | 'club'
  | 'agency'
  | 'residences'
  | 'flights'
  | 'goals'
  | 'hall'
  | 'calendar'
  | 'contacts'
  | 'saves'
  | 'settings';

export type InteriorId =
  | 'none'
  | 'chairman_office'
  | 'locker_room'
  | 'residence'
  | 'vip_cafe'
  | 'museum'
  | 'agency_hq';

export interface LocalizedText {
  he: string;
  en: string;
}

export interface FootballPlayer {
  id: string;
  name: string;
  nationality: string;
  age: number;
  position: PlayerPos;
  rating: number;
  potential: number;
  marketValueEur: number;
  wageWeeklyEur: number;
  contractYears: number;
  fitness: number;
  morale: number;
  satisfaction: number;
  injuryGames: number;
  goals: number;
  assists: number;
  appearances: number;
  isStarter: boolean;
  isYouth: boolean;
  clubId: string;
  statusNote?: LocalizedText;
  releaseClauseEur: number;
  promisedRole: 'star' | 'starter' | 'rotation' | 'prospect';
}

export interface StaffMember {
  id: string;
  name: string;
  role: 'head_coach' | 'sporting_director' | 'head_scout' | 'chief_medic';
  rating: number;
  salaryWeeklyEur: number;
  morale: number;
  philosophy: LocalizedText;
}

export interface Club {
  id: string;
  name: LocalizedText;
  shortCode: string;
  city: LocalizedText;
  country: string;
  primaryColor: string;
  secondaryColor: string;
  reputation: number; // 1-100
  leagueTier: 1 | 2;
  budgetEur: number;
  debtEur: number;
  stadiumName: LocalizedText;
  stadiumLevel: number; // 1-5
  stadiumCapacity: number;
  stadiumUpgradeReadyAtMs: number; // 2-minute cooldown timestamp
  trainingLevel: number; // 1-5
  youthLevel: number; // 1-5
  medicalLevel: number; // 1-5
  innovationLevel: number; // 1-5
  fanCount: number;
  fanLoyalty: number; // 0-100
  ticketPriceEur: number;
  seasonTicketsSold: number;
  sponsorName: string | null;
  sponsorWeeklyEur: number;
  namingRightsName: string | null;
  namingRightsWeeklyEur: number;
  boardConfidence: number; // 0-100
  streak: number; // + wins, - losses
  points: number;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  gf: number;
  ga: number;
  staff: StaffMember[];
  trophies: LocalizedText[];
}

export interface MatchEvent {
  minute: number;
  type: 'goal' | 'save' | 'yellow' | 'red' | 'injury' | 'chance' | 'kickoff' | 'halftime' | 'fulltime';
  teamId: string;
  playerName?: string;
  text: LocalizedText;
}

export interface Fixture {
  id: string;
  round: number;
  competition: 'league' | 'cup' | 'continental';
  homeClubId: string;
  awayClubId: string;
  played: boolean;
  homeScore: number;
  awayScore: number;
  events: MatchEvent[];
  day: number;
}

export interface TransferOffer {
  id: string;
  playerId: string;
  fromClubId: string;
  toClubId: string;
  feeEur: number;
  wageWeeklyEur: number;
  incoming: boolean;
  status: 'pending' | 'accepted' | 'rejected';
  message: LocalizedText;
  createdDay: number;
}

export interface BusinessItem {
  id: string;
  type:
    | 'cafe'
    | 'fan_shop'
    | 'hotel'
    | 'mall'
    | 'dealership'
    | 'media'
    | 'agency'
    | 'innovation_lab';
  name: LocalizedText;
  desc: LocalizedText;
  costEur: number;
  upgradeCostEur: number;
  weeklyRevenueEur: number;
  owned: boolean;
  level: number;
  landmarkId: string;
  locationLabel: LocalizedText;
}

export interface ResidenceItem {
  id: string;
  tier: 1 | 2 | 3;
  name: LocalizedText;
  desc: LocalizedText;
  costEur: number;
  upgradeCostEur: number;
  owned: boolean;
  level: number;
  landmarkId: string;
  reputationBonus: number;
}

export interface VehicleItem {
  id: string;
  name: LocalizedText;
  costEur: number;
  maxSpeed: number;
  acceleration: number;
  color: string;
  style: 'compact' | 'sedan' | 'sports' | 'suv';
  owned: boolean;
}

export interface AgencyClient {
  id: string;
  playerId: string;
  playerName: string;
  position: PlayerPos;
  rating: number;
  clubName: LocalizedText;
  commissionRate: number; // e.g. 0.08
  contractValueEur: number;
  signedDay: number;
}

export interface WorldLandmark {
  id: string;
  name: LocalizedText;
  shortLabel: LocalizedText;
  category:
    | 'club'
    | 'stadium'
    | 'training'
    | 'fan'
    | 'business'
    | 'residence'
    | 'cafe'
    | 'dealership'
    | 'airport'
    | 'agency'
    | 'bus'
    | 'museum'
    | 'secret';
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  interactRadius: number;
  openHour: number;
  closeHour: number;
  roleDesc: LocalizedText;
  interior?: InteriorId;
  linkedApp?: PhoneAppId;
  color: string;
  secret?: boolean;
}

export interface NPCContact {
  id: string;
  name: string;
  role: LocalizedText;
  personality: LocalizedText;
  relationship: number; // 0-100
  locationLandmarkId: string;
  history: LocalizedText[];
  color: string;
  x: number;
  z: number;
}

export interface Mission {
  id: string;
  category: 'football' | 'business' | 'personal' | 'special';
  title: LocalizedText;
  desc: LocalizedText;
  targetLandmarkId?: string;
  rewardCashEur: number;
  rewardRep: number;
  rewardItem?: InventoryItem;
  progress: number;
  target: number;
  status: 'active' | 'completed';
  actionHint: LocalizedText;
  conditionType:
    | 'visit_landmark'
    | 'buy_business'
    | 'buy_vehicle'
    | 'own_club'
    | 'watch_match'
    | 'sign_player'
    | 'upgrade_stadium'
    | 'upgrade_residence'
    | 'fly_abroad'
    | 'sign_agency_client'
    | 'discover_secret'
    | 'hold_meeting';
}

export interface GoalQuest {
  id: string;
  title: LocalizedText;
  desc: LocalizedText;
  rewardRep: number;
  rewardCashEur: number;
  current: number;
  target: number;
  completed: boolean;
}

export interface MessageItem {
  id: string;
  senderName: string;
  senderRole: LocalizedText;
  subject: LocalizedText;
  body: LocalizedText;
  day: number;
  hour: number;
  minute: number;
  read: boolean;
  actionType?: 'meeting' | 'transfer' | 'crisis' | 'sponsor' | 'club_offer' | 'info';
  actionLandmarkId?: string;
  resolved?: boolean;
}

export interface NewsItem {
  id: string;
  category: 'league' | 'transfer' | 'business' | 'fan' | 'rare';
  title: LocalizedText;
  body: LocalizedText;
  day: number;
}

export interface LedgerEntry {
  id: string;
  account: 'personal' | 'club';
  amountEur: number; // + income, - expense
  label: LocalizedText;
  day: number;
}

export interface InventoryItem {
  id: string;
  name: LocalizedText;
  desc: LocalizedText;
  icon: string;
  quantity: number;
  rarity: 'common' | 'rare' | 'legendary';
}

export interface CalendarEvent {
  id: string;
  day: number;
  hour: number;
  title: LocalizedText;
  type: 'match' | 'meeting' | 'window' | 'vip' | 'conference';
  landmarkId?: string;
  completed?: boolean;
}

export interface CrisisChoice {
  id: string;
  label: LocalizedText;
  outcomeText: LocalizedText;
  personalCashDeltaEur?: number;
  clubCashDeltaEur?: number;
  repDelta?: number;
  fanLoyaltyDelta?: number;
  boardDelta?: number;
}

export interface CrisisEvent {
  id: string;
  title: LocalizedText;
  caller: string;
  body: LocalizedText;
  choices: CrisisChoice[];
  isRare: boolean;
}

export interface HallOfFameEntry {
  id: string;
  title: LocalizedText;
  detail: LocalizedText;
  day: number;
  badge: string;
}

export interface FlightDestination {
  id: string;
  city: LocalizedText;
  country: LocalizedText;
  ticketCostEur: number;
  repBoost: number;
  investorBonusEur: number;
  countryInfluenceGain: number;
}

export interface ScoutingReport {
  id: string;
  playerId: string;
  region: LocalizedText;
  readyDay: number;
  potentialEstimate: string;
}

export interface GameSettings {
  language: Language;
  currency: Currency;
  muted: boolean;
  volume: number;
  graphics: 'high' | 'balanced';
  touchControls: 'auto' | 'on' | 'off';
  suitColor: string;
}

export interface PlayerAvatarState {
  name: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  inVehicle: boolean;
  activeVehicleId: string;
  interior: InteriorId;
  exteriorReturnX: number;
  exteriorReturnZ: number;
}

export interface ClockState {
  day: number; // starts 1 (Monday = 0, Tuesday = 1, Wednesday = 2...)
  hour: number; // 0-23
  minute: number; // 0-59
  season: number;
  weather: WeatherType;
}

export type RadioStation = 'off' | 'stadium' | 'chill' | 'synth';
export type VehicleMode = 'foot' | 'car' | 'heli' | 'boat';

export type FormationId = '4-3-3' | '4-4-2' | '4-2-3-1' | '3-5-2';

export interface ActionLogEntry {
  ts: number;
  day: number;
  text: string;
}

export interface OpenWorldStats {
  nitroLevel: number; // 1-3
  carPaintColor: string | null;
  wantedStars: number; // 0-5
  stuntsLanded: number;
  maxAirtimeSec: number;
  topSpeedKmh: number;
  racesWon: number;
  collectiblesFound: number;
  vipRidesCompleted: number;
  streetGoalsScored: number;
  speedTrapsTriggered: number;
  radioStation: RadioStation;
  visitedRaanana?: boolean;
  fifaWins?: number;
  fifaGoals?: number;
}

export interface GameState {
  version: number;
  createdAt: number;
  updatedAt: number;
  started: boolean;
  username?: string;
  formation?: FormationId;
  actionLog?: ActionLogEntry[];
  startPath: StartPath;
  player: PlayerAvatarState;
  clock: ClockState;
  personalCashEur: number;
  personalDebtEur: number;
  reputation: number; // 0-100 global personal rep
  countryInfluence: Record<string, number>;
  ownedClubId: string | null;
  activeResidenceId: string;
  hasPrivateJet: boolean;
  secretStadiumDiscovered: boolean;
  secretStadiumVisited: boolean;
  transferWindowOverrideOpen: boolean;
  flightsTaken: number;
  meetingsHeld: number;
  matchesWatched: number;
  trackedMissionId: string | null;
  waypointLandmarkId: string | null;
  clubs: Club[];
  players: FootballPlayer[];
  fixtures: Fixture[];
  incomingOffers: TransferOffer[];
  businesses: BusinessItem[];
  residences: ResidenceItem[];
  vehicles: VehicleItem[];
  agencyClients: AgencyClient[];
  missions: Mission[];
  goals: GoalQuest[];
  messages: MessageItem[];
  news: NewsItem[];
  ledger: LedgerEntry[];
  inventory: InventoryItem[];
  calendar: CalendarEvent[];
  contacts: NPCContact[];
  scoutingReports: ScoutingReport[];
  hallOfFame: HallOfFameEntry[];
  pendingCrisis: CrisisEvent | null;
  lastCrisisDay: number;
  settings: GameSettings;
  openWorld: OpenWorldStats;
}

export interface SaveSlotMeta {
  slot: string;
  label: string;
  updatedAt: number;
  playerName: string;
  day: number;
  season: number;
  clubName: LocalizedText | null;
  personalCashEur: number;
}
