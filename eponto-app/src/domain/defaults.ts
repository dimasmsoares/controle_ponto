import { createDefaultProSaudeSettings } from './proSaude';
import { AbsenceType, AppSettings, RegimeType, ScheduledAbsence } from './types';

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function toMonthKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function getPreviousMonthKey(date: Date): string {
  const prev = new Date(date.getFullYear(), date.getMonth() - 1, 1);
  return toMonthKey(prev);
}

export function parseClockToMinutes(clock: string): number | null {
  const match = clock.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function formatClock(minutes: number): string {
  const clamped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

export function formatDuration(minutes: number): string {
  const abs = Math.abs(Math.round(minutes));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${pad2(h)}h${pad2(m)}`;
}

export function formatMinutesSigned(minutes: number): string {
  const rounded = Math.round(minutes);
  const sign = rounded > 0 ? '+' : rounded < 0 ? '-' : '';
  return `${sign}${formatDuration(rounded)}`;
}

export function formatDateBR(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Parses DD/MM/AAAA into YYYY-MM-DD (validating real calendar dates).
 */
export function parseDateBRToKey(input: string): string | null {
  const match = input.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const d = Number(match[1]);
  const m = Number(match[2]);
  const y = Number(match[3]);
  if (y < 1900 || y > 2100 || m < 1 || m > 12) return null;
  const maxDay = new Date(y, m, 0).getDate();
  if (d < 1 || d > maxDay) return null;
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

export function countDaysInclusive(startKey: string, endKey: string): number {
  const s = parseDateKey(startKey);
  const e = parseDateKey(endKey);
  const diff = Math.round((e.getTime() - s.getTime()) / (24 * 60 * 60 * 1000));
  return diff >= 0 ? diff + 1 : 0;
}

export const ABSENCE_TYPE_META: Record<
  AbsenceType,
  { label: string; shortTag: string; isRangeDefault: boolean }
> = {
  ferias: { label: 'Férias', shortTag: 'FÉR', isRangeDefault: true },
  licenca: { label: 'Afastamento / Licença', shortTag: 'AFAS', isRangeDefault: true },
  recesso: { label: 'Recesso', shortTag: 'REC', isRangeDefault: true },
  feriado: { label: 'Feriado', shortTag: 'FER', isRangeDefault: false },
  ponto_facultativo: {
    label: 'Ponto Facultativo',
    shortTag: 'FAC',
    isRangeDefault: false,
  },
};

/**
 * Standard Brazilian national holidays + common Federal/DF optional days for 2026 & 2027.
 */
export function getNationalHolidaysPreset(year: number): ScheduledAbsence[] {
  if (year === 2027) {
    return [
      { id: 'nat_2027_0101', type: 'feriado', startDate: '2027-01-01', endDate: '2027-01-01', label: 'Confraternização Universal' },
      { id: 'nat_2027_0208', type: 'ponto_facultativo', startDate: '2027-02-08', endDate: '2027-02-09', label: 'Carnaval' },
      { id: 'nat_2027_0326', type: 'feriado', startDate: '2027-03-26', endDate: '2027-03-26', label: 'Sexta-Feira Santa' },
      { id: 'nat_2027_0421', type: 'feriado', startDate: '2027-04-21', endDate: '2027-04-21', label: 'Tiradentes' },
      { id: 'nat_2027_0501', type: 'feriado', startDate: '2027-05-01', endDate: '2027-05-01', label: 'Dia do Trabalho' },
      { id: 'nat_2027_0527', type: 'ponto_facultativo', startDate: '2027-05-27', endDate: '2027-05-27', label: 'Corpus Christi' },
      { id: 'nat_2027_0907', type: 'feriado', startDate: '2027-09-07', endDate: '2027-09-07', label: 'Independência do Brasil' },
      { id: 'nat_2027_1012', type: 'feriado', startDate: '2027-10-12', endDate: '2027-10-12', label: 'N. Sra. Aparecida' },
      { id: 'nat_2027_1028', type: 'ponto_facultativo', startDate: '2027-10-28', endDate: '2027-10-28', label: 'Dia do Servidor Público' },
      { id: 'nat_2027_1102', type: 'feriado', startDate: '2027-11-02', endDate: '2027-11-02', label: 'Finados' },
      { id: 'nat_2027_1115', type: 'feriado', startDate: '2027-11-15', endDate: '2027-11-15', label: 'Proclamação da República' },
      { id: 'nat_2027_1120', type: 'feriado', startDate: '2027-11-20', endDate: '2027-11-20', label: 'Dia da Consciência Negra' },
      { id: 'nat_2027_1225', type: 'feriado', startDate: '2027-12-25', endDate: '2027-12-25', label: 'Natal' },
    ];
  }
  return [
    { id: 'nat_2026_0101', type: 'feriado', startDate: '2026-01-01', endDate: '2026-01-01', label: 'Confraternização Universal' },
    { id: 'nat_2026_0216', type: 'ponto_facultativo', startDate: '2026-02-16', endDate: '2026-02-17', label: 'Carnaval' },
    { id: 'nat_2026_0403', type: 'feriado', startDate: '2026-04-03', endDate: '2026-04-03', label: 'Sexta-Feira Santa' },
    { id: 'nat_2026_0421', type: 'feriado', startDate: '2026-04-21', endDate: '2026-04-21', label: 'Tiradentes' },
    { id: 'nat_2026_0501', type: 'feriado', startDate: '2026-05-01', endDate: '2026-05-01', label: 'Dia do Trabalho' },
    { id: 'nat_2026_0604', type: 'ponto_facultativo', startDate: '2026-06-04', endDate: '2026-06-04', label: 'Corpus Christi' },
    { id: 'nat_2026_0907', type: 'feriado', startDate: '2026-09-07', endDate: '2026-09-07', label: 'Independência do Brasil' },
    { id: 'nat_2026_1012', type: 'feriado', startDate: '2026-10-12', endDate: '2026-10-12', label: 'N. Sra. Aparecida' },
    { id: 'nat_2026_1028', type: 'ponto_facultativo', startDate: '2026-10-28', endDate: '2026-10-28', label: 'Dia do Servidor Público' },
    { id: 'nat_2026_1102', type: 'feriado', startDate: '2026-11-02', endDate: '2026-11-02', label: 'Finados' },
    { id: 'nat_2026_1115', type: 'feriado', startDate: '2026-11-15', endDate: '2026-11-15', label: 'Proclamação da República' },
    { id: 'nat_2026_1120', type: 'feriado', startDate: '2026-11-20', endDate: '2026-11-20', label: 'Dia da Consciência Negra' },
    { id: 'nat_2026_1225', type: 'feriado', startDate: '2026-12-25', endDate: '2026-12-25', label: 'Natal' },
  ];
}

export function getWeekdayShortBR(dateKey: string): string {
  const names = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  return names[parseDateKey(dateKey).getDay()];
}

export function getMonthNameBR(monthKey: string): string {
  const months = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ];
  const [y, m] = monthKey.split('-').map(Number);
  return `${months[(m - 1) % 12]} ${y}`;
}

export interface RegimePreset {
  regime: RegimeType;
  label: string;
  shortLabel: string;
  description: string;
  dailyExpectedMinutes: number;
  sobreavisoEnabled: boolean;
  sobreavisoDailyMinutes: number;
  sobreavisoWeeklyLimitMinutes: number;
  allowsBanco: boolean;
}

export const REGIME_PRESETS: Record<RegimeType, RegimePreset> = {
  efetivo_40h_sobreaviso: {
    regime: 'efetivo_40h_sobreaviso',
    label: 'Efetivo 40h com Sobreaviso',
    shortLabel: '40h + Sobreaviso (7h pres. + 1h)',
    description:
      '7h presenciais/dia útil + 1h de sobreaviso sempre considerada (8h/dia). Excedente acima de 7h vai para o banco de horas.',
    dailyExpectedMinutes: 480,
    sobreavisoEnabled: true,
    sobreavisoDailyMinutes: 60,
    sobreavisoWeeklyLimitMinutes: 300,
    allowsBanco: true,
  },
  efetivo_40h_sem_sobreaviso: {
    regime: 'efetivo_40h_sem_sobreaviso',
    label: 'Efetivo / CNE 40h sem Sobreaviso',
    shortLabel: '40h (8h/dia)',
    description:
      'Jornada ordinária integral de 8h/dia útil (servidores com FC, substituição de FC ou CNE).',
    dailyExpectedMinutes: 480,
    sobreavisoEnabled: false,
    sobreavisoDailyMinutes: 0,
    sobreavisoWeeklyLimitMinutes: 0,
    allowsBanco: true,
  },
  medico_30h_sobreaviso: {
    regime: 'medico_30h_sobreaviso',
    label: 'Médico / Fisio 30h com Sobreaviso',
    shortLabel: '30h + Sobreaviso (26h15+3h45)',
    description:
      '6h/dia útil com até 45min/dia (3h45/sem) de sobreaviso. Banco acima de 30h/sem.',
    dailyExpectedMinutes: 360,
    sobreavisoEnabled: true,
    sobreavisoDailyMinutes: 45,
    sobreavisoWeeklyLimitMinutes: 225,
    allowsBanco: true,
  },
  medico_30h_sem_sobreaviso: {
    regime: 'medico_30h_sem_sobreaviso',
    label: 'Médico / Fisio 30h sem Sobreaviso',
    shortLabel: '30h (6h/dia)',
    description: 'Jornada integral de 6h/dia útil sem regime de sobreaviso.',
    dailyExpectedMinutes: 360,
    sobreavisoEnabled: false,
    sobreavisoDailyMinutes: 0,
    sobreavisoWeeklyLimitMinutes: 0,
    allowsBanco: true,
  },
  jornada_reduzida: {
    regime: 'jornada_reduzida',
    label: 'Jornada Especial / Reduzida',
    shortLabel: 'Reduzida (sem banco/sobreaviso)',
    description:
      'Lactantes (-1h/dia) ou redução por capacidade laborativa/deficiência. Sem acúmulo de banco ou sobreaviso.',
    dailyExpectedMinutes: 420,
    sobreavisoEnabled: false,
    sobreavisoDailyMinutes: 0,
    sobreavisoWeeklyLimitMinutes: 0,
    allowsBanco: false,
  },
};

export function applyRegimePreset(
  settings: AppSettings,
  regime: RegimeType,
): AppSettings {
  const preset = REGIME_PRESETS[regime];
  return {
    ...settings,
    regime,
    dailyExpectedMinutes: preset.dailyExpectedMinutes,
    sobreavisoEnabled: preset.sobreavisoEnabled,
    sobreavisoDailyMinutes: preset.sobreavisoDailyMinutes,
    sobreavisoWeeklyLimitMinutes: preset.sobreavisoWeeklyLimitMinutes,
  };
}

export function createDefaultSettings(referenceDate = new Date()): AppSettings {
  return {
    regime: 'efetivo_40h_sobreaviso',
    dailyExpectedMinutes: 480, // 8h00
    sobreavisoEnabled: true,
    sobreavisoAlwaysCredited: true,
    sobreavisoDailyMinutes: 60, // 1h00/dia útil
    sobreavisoWeeklyLimitMinutes: 300, // 5h00/semana
    workWindow: {
      startMinutes: 7 * 60, // 07:00
      endMinutes: 19 * 60, // 19:00
    },
    previousBancoMinutes: 0,
    previousMonthDeficitMinutes: 0,
    bancoMonthlyLimitMinutes: 24 * 60, // 24h00 (Ato da Mesa 24/2015)
    bancoTotalLimitMinutes: 48 * 60, // 48h00 (Ato da Mesa 24/2015)
    breakThresholdMinutes: 7 * 60 + 10, // 7h10 (Q&A 1.1)
    breakMinMinutes: 30, // 30 min (Q&A 1.2)
    breakEarliestMinutes: 10 * 60, // 10:00 (Q&A 1.3a)
    previousBancoMonth: getPreviousMonthKey(referenceDate),
    scheduledAbsences: [],
    proSaude: createDefaultProSaudeSettings(),
    notifications: {
      enabled: true,
      alarmStyle: 'alarm_loud',
      insistentRepeat: true,
      breakComplete30m: true,
      before7h10Warning: true,
      before7h10Minutes: 15,
      target7h00: true,
      targetFullDay: true,
      beforeWindowEnd: true,
    },
    gmail: {
      mode: 'apps_script',
      appsScriptUrl: '',
      appsScriptToken: '',
      gmailAccessToken: '',
      syncDaysBack: 45,
      autoSyncOnForeground: true,
    },
  };
}
