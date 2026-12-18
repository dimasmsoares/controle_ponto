import type { ProSaudeSettings } from './proSaude';

export type RegimeType =
  | 'efetivo_40h_sobreaviso'
  | 'efetivo_40h_sem_sobreaviso'
  | 'medico_30h_sobreaviso'
  | 'medico_30h_sem_sobreaviso'
  | 'jornada_reduzida';

export type PunchSource = 'email' | 'manual';

export interface PunchRecord {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  time: string;
  /** Minutes since 00:00 (0..1439) */
  minutes: number;
  collector?: string;
  source: PunchSource;
  emailId?: string;
  receivedAt?: string;
  note?: string;
}

export type DayType =
  | 'normal'
  | 'feriado'
  | 'ponto_facultativo'
  | 'ferias'
  | 'recesso'
  | 'licenca';

export type AbsenceType = Exclude<DayType, 'normal'>;

export interface ScheduledAbsence {
  id: string;
  type: AbsenceType;
  /** YYYY-MM-DD */
  startDate: string;
  /** YYYY-MM-DD (inclusive) */
  endDate: string;
  label?: string;
}

export type AbonoType = 'saude' | 'trabalho';

export interface AbonoEntry {
  id: string;
  type: AbonoType;
  /** HH:MM */
  startTime: string;
  /** HH:MM */
  endTime: string;
  description?: string;
}

export interface DayOverride {
  /** YYYY-MM-DD */
  date: string;
  dayType: DayType;
  authorizeOutsideWindow?: boolean;
  hasNocturnalSession?: boolean;
  /** Optional custom end of nocturnal session if ended before 21:00 (HH:MM) */
  nocturnalSessionEnd?: string;
  abonos: AbonoEntry[];
  note?: string;
}

export interface WorkWindow {
  /** Minutes from midnight, e.g. 420 = 07:00 */
  startMinutes: number;
  /** Minutes from midnight, e.g. 1140 = 19:00 */
  endMinutes: number;
}

export type AlarmStyle = 'alarm_loud' | 'vibrate_strong' | 'gentle';

export interface NotificationSettings {
  enabled: boolean;
  /** Loud alarm chime + strong vibration, strong vibrate-only, or gentle */
  alarmStyle: AlarmStyle;
  /** Repeat critical alarms 3x (every 20s) until dismissed on phone or Galaxy Watch */
  insistentRepeat: boolean;
  /** Warn when 30-min mandatory break completes */
  breakComplete30m: boolean;
  /** Warn N minutes before hitting 7h10 continuous work without break */
  before7h10Warning: boolean;
  before7h10Minutes: number;
  /** Notify when reaching 7h00 (sobreaviso target) */
  target7h00: boolean;
  /** Notify when reaching daily expected hours (e.g. 8h00) */
  targetFullDay: boolean;
  /** Warn 15 min before end of authorized work window */
  beforeWindowEnd: boolean;
}

export type GmailSyncMode = 'apps_script' | 'gmail_api';

export interface GmailSyncConfig {
  mode: GmailSyncMode;
  /** Google Apps Script Web App URL */
  appsScriptUrl: string;
  /** Shared secret token configured in Apps Script */
  appsScriptToken: string;
  /** Optional Gmail API OAuth access token */
  gmailAccessToken: string;
  /** Days of history to fetch on sync */
  syncDaysBack: number;
  /** Auto-sync when app returns to foreground */
  autoSyncOnForeground: boolean;
  lastSyncAt?: string;
  lastSyncStatus?: 'ok' | 'error';
  lastSyncMessage?: string;
}

export interface AppSettings {
  regime: RegimeType;
  /** Daily expected minutes for a normal workday (480 = 8h, 420 = 7h, 360 = 6h) */
  dailyExpectedMinutes: number;
  /** Whether sobreaviso applies (effective server without FC/reduced hours) */
  sobreavisoEnabled: boolean;
  /**
   * When true (default): the daily sobreaviso hour (e.g. 1h/day) is always credited,
   * so effective daily in-person target is 7h00 and any time above 7h00 goes to banco de horas.
   * When false (legacy mode): sobreaviso only offsets deficit between 35h and 40h and never feeds banco.
   */
  sobreavisoAlwaysCredited: boolean;
  /** Daily sobreaviso allowance in minutes (60 for 40h, 45 for 30h) */
  sobreavisoDailyMinutes: number;
  /** Max weekly sobreaviso minutes (300 = 5h for 40h, 225 = 3h45 for 30h) */
  sobreavisoWeeklyLimitMinutes: number;
  /** Work window (Mon-Fri) */
  workWindow: WorkWindow;
  /** Consolidated banco de horas balance at end of previous month (in minutes, can be negative) */
  previousBancoMinutes: number;
  /** Previous month pending deficit (negative or 0) that can still be compensated this month */
  previousMonthDeficitMinutes: number;
  /** Monthly banco de horas cap (default 24h = 1440 min) */
  bancoMonthlyLimitMinutes: number;
  /** Total banco de horas cap (default 48h = 2880 min) */
  bancoTotalLimitMinutes: number;
  /** Mandatory break threshold (7h10 = 430 min per updated Q&A) */
  breakThresholdMinutes: number;
  /** Minimum valid break duration (30 min) */
  breakMinMinutes: number;
  /** Earliest time of day a break counts for meal (10:00 = 600 min) */
  breakEarliestMinutes: number;
  /** Reference month for previousBancoMinutes, e.g. '2026-11' */
  previousBancoMonth: string;
  /** Pre-configured vacations, leaves, holidays and optional days off */
  scheduledAbsences: ScheduledAbsence[];
  /** Pró-Saúde health plan configuration (birth date, dependents, versioned tables) */
  proSaude: ProSaudeSettings;
  notifications: NotificationSettings;
  gmail: GmailSyncConfig;
}

export interface WorkSegment {
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
  authorized: boolean;
  kind: 'worked' | 'outside_window' | 'abono_saude' | 'abono_trabalho' | 'open';
}

export interface BreakInterval {
  startMinutes: number;
  endMinutes: number;
  totalMinutes: number;
  /** Minutes occurring at or after 10:00 (and outside nocturnal session) */
  validMealMinutes: number;
  isValidMealBreak: boolean;
  invalidReason?: string;
}

export interface DayConsolidation {
  date: string;
  isWeekend: boolean;
  isWorkday: boolean;
  dayType: DayType;
  punches: PunchRecord[];
  segments: WorkSegment[];
  breaks: BreakInterval[];
  hasValidMealBreak: boolean;
  longestValidBreakMinutes: number;
  /** Total minutes worked within authorized window (or all if authorized) */
  workedAuthorizedMinutes: number;
  /** Minutes worked outside authorized window */
  workedOutsideWindowMinutes: number;
  /** Credited abono minutes (after 2.5 suppression for health abono) */
  abonoCreditedMinutes: number;
  /** Total effective credited minutes before break-block check */
  totalEffectiveMinutes: number;
  /** Expected minutes for this day (0 on weekends/holidays/leave) */
  expectedMinutes: number;
  /** Daily balance (effective - expected), or -expected if blockedNoBreak */
  balanceMinutes: number;
  /** True if > 7h10 without valid >=30m meal break after 10:00 */
  blockedNoBreak: boolean;
  /** True if odd number of punches on a past day */
  hasMissingPunch: boolean;
  /** True if worked outside authorized window without authorization */
  hasUnauthorizedPeriod: boolean;
  /** Orange header indicator in ePonto */
  needsAdjustment: boolean;
  /** Nocturnal session status */
  hasNocturnalSession: boolean;
  nocturnalValidated: boolean;
  nocturnalMinutes: number;
  /** Sobreaviso allowance earned on this day (0 if weekend/holiday/leave) */
  sobreavisoDayMinutes: number;
  /** Warnings specific to this day */
  warnings: string[];
}

export interface MonthConsolidation {
  /** YYYY-MM */
  monthKey: string;
  days: DayConsolidation[];
  /** Number of business days elapsed (up to cutoff date) */
  businessDaysElapsed: number;
  /** Total business days in the full month */
  businessDaysTotal: number;
  /** Sum of daily balances up to yesterday (matching ePonto "Prévia") */
  joBalanceUpToYesterdayMinutes: number;
  /** Sum of daily balances including today */
  joBalanceIncludingTodayMinutes: number;
  /** Sobreaviso available up to yesterday (ePonto style) */
  sobreavisoAvailableUpToYesterdayMinutes: number;
  /** Sobreaviso available up to today */
  sobreavisoAvailableIncludingTodayMinutes: number;
  /** Full month sobreaviso budget */
  sobreavisoFullMonthBudgetMinutes: number;
  /** How much sobreaviso is used to cover J.O. deficit and/or prev month deficit */
  sobreavisoUsedMinutes: number;
  /** Sobreaviso remaining that expires at end of month */
  sobreavisoExpiringMinutes: number;
  /** Net monthly deficit after sobreaviso (<= 0) */
  netDeficitAfterSobreavisoMinutes: number;
  /** Positive hours exceeding 40h/week eligible for banco de horas (before cap) */
  bancoMonthlyRawCreditMinutes: number;
  /** Monthly banco change after monthly 24h cap (can be negative if drawing from banco) */
  bancoMonthlyEffectiveDeltaMinutes: number;
  /** Preview of accumulated banco de horas (previous + month delta, capped at 48h) */
  bancoPreviewTotalMinutes: number;
  /** Hours lost to monthly 24h cap */
  glosaMonthlyMinutes: number;
  /** Hours lost to total 48h cap */
  glosaTotalMinutes: number;
  /** Discount forecast if still negative after previous banco & sobreaviso */
  discountForecastMinutes: number;
  /** Validated nocturnal session minutes */
  nocturnalTotalMinutes: number;
  /** Nocturnal minutes expected to be paid (0 if monthly balance < 0) */
  nocturnalPayableMinutes: number;
  /** Days that need adjustment (orange header) */
  daysNeedingAdjustment: number;
  /** Days blocked for missing 30m break */
  daysBlockedNoBreak: number;
}

export type LiveWorkState =
  | 'not_started'
  | 'working'
  | 'on_break'
  | 'finished_day';

export interface LivePredictions {
  date: string;
  nowMinutes: number;
  state: LiveWorkState;
  workedSoFarMinutes: number;
  workedOutsideWindowSoFarMinutes: number;
  hasValidMealBreak: boolean;
  /** If currently on break (even punches during the day) */
  currentBreakStartMinutes?: number;
  currentBreakElapsedMinutes?: number;
  currentBreakValidElapsedMinutes?: number;
  /** Clock time (minutes from midnight) when current break reaches 30 valid min */
  breakReadyAtMinutes?: number;
  /** Clock time when continuous work hits 7h10 (430 min) without a valid break */
  limit7h10AtMinutes?: number;
  /** Clock time to reach 7h00 (sobreaviso daily target) */
  exitFor7h00AtMinutes?: number;
  /** Clock time to reach full expected day (e.g. 8h00) — includes +30m break if needed */
  exitForFullDayAtMinutes?: number;
  /** Whether exitForFullDayAtMinutes assumes adding a future 30m break */
  exitForFullDayAssumesFutureBreak: boolean;
  /** Clock time to break even on the month (if monthly balance < 0) */
  exitToZeroMonthDeficitAtMinutes?: number;
  /** Active warnings for today */
  liveWarnings: string[];
}
