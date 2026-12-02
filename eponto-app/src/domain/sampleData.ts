import { toDateKey } from './defaults';
import { DayOverride, PunchRecord } from './types';

/**
 * Sample data anchored on the user's real sample email:
 * "[ePonto] Marcação: 02/12/2026 às 08:30" (coletor 110)
 * Plus a realistic previous workday so all dashboards and predictions
 * can be immediately explored on the phone before connecting Gmail.
 */
export function createSampleData(today = new Date()): {
  punches: PunchRecord[];
  overrides: Record<string, DayOverride>;
} {
  const todayKey = toDateKey(today);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const yesterdayKey = toDateKey(yesterday);

  const punches: PunchRecord[] = [];

  // Yesterday (only if same month and weekday)
  if (
    yesterday.getMonth() === today.getMonth() &&
    yesterday.getDay() !== 0 &&
    yesterday.getDay() !== 6
  ) {
    punches.push(
      {
        id: 'sample_y_1',
        date: yesterdayKey,
        time: '08:35',
        minutes: 8 * 60 + 35,
        collector: '110',
        source: 'email',
      },
      {
        id: 'sample_y_2',
        date: yesterdayKey,
        time: '12:20',
        minutes: 12 * 60 + 20,
        collector: '110',
        source: 'email',
      },
      {
        id: 'sample_y_3',
        date: yesterdayKey,
        time: '13:05',
        minutes: 13 * 60 + 5,
        collector: '110',
        source: 'email',
      },
      {
        id: 'sample_y_4',
        date: yesterdayKey,
        time: '17:30',
        minutes: 17 * 60 + 30,
        collector: '110',
        source: 'email',
      },
    );
  }

  // Today — matching the actual .msg email from the user's workspace!
  punches.push({
    id: 'sample_today_1',
    date: todayKey,
    time: '08:30',
    minutes: 8 * 60 + 30,
    collector: '110',
    source: 'email',
    note: 'Importado do padrão real [ePonto] Marcação',
  });

  return {
    punches,
    overrides: {},
  };
}
