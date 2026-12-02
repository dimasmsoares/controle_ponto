import { AppSettings, RegimeType } from './types';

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
    notifications: {
      enabled: true,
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
