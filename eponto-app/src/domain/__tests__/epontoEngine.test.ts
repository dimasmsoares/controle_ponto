import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultSettings } from '../defaults';
import {
  mergePunches,
  parseEpontoEmail,
  parsePunchesFromText,
} from '../emailParser';
import {
  calculateLivePredictions,
  consolidateDay,
  consolidateMonth,
  evaluateMealBreak,
} from '../epontoEngine';
import type { DayOverride, PunchRecord } from '../types';

function punch(date: string, time: string, collector = '110'): PunchRecord {
  const [h, m] = time.split(':').map(Number);
  return {
    id: `${date}_${time}`,
    date,
    time,
    minutes: h * 60 + m,
    collector,
    source: 'email',
  };
}

test('parseEpontoEmail parses exact Câmara .msg sample subject and body', () => {
  const parsed = parseEpontoEmail({
    id: 'msg-1',
    subject: '[ePonto] Marcação: 02/12/2026 às 08:30',
    body: 'Marcação registrada no coletor 110 em 02/12/2026 às 08:30\n----------\nCaso não queira receber...',
  });

  assert.ok(parsed);
  assert.equal(parsed.date, '2026-12-02');
  assert.equal(parsed.time, '08:30');
  assert.equal(parsed.minutes, 510);
  assert.equal(parsed.collector, '110');
});

test('parseEpontoEmail handles Outlook forwarded prefixes (FW:, ENC:, Fwd:)', () => {
  const fw = parseEpontoEmail({
    subject: 'ENC: [ePonto] Marcação: 02/12/2026 às 17:45',
    body: 'Encaminhado de Outlook...',
  });
  assert.ok(fw);
  assert.equal(fw.date, '2026-12-02');
  assert.equal(fw.time, '17:45');
  assert.equal(fw.minutes, 1065);

  const bulk = parsePunchesFromText(
    [
      'FW: [ePonto] Marcação: 01/12/2026 às 08:30',
      'Marcação registrada no coletor 110 em 01/12/2026 às 12:15',
      '[ePonto] Marcação: 01/12/2026 às 12:45',
      'Marcação registrada no coletor 110 em 01/12/2026 às 17:00',
    ].join('\n'),
  );
  assert.equal(bulk.length, 4);
  assert.equal(bulk[1].collector, '110');
});

test('mergePunches deduplicates by emailId and by date+time', () => {
  const initial: PunchRecord[] = [punch('2026-12-02', '08:30')];
  const { merged, addedCount } = mergePunches(initial, [
    { date: '2026-12-02', time: '08:30', minutes: 510, collector: '110', emailId: 'e1' },
    { date: '2026-12-02', time: '12:00', minutes: 720, collector: '110', emailId: 'e2' },
  ]);
  assert.equal(addedCount, 1);
  assert.equal(merged.length, 2);
});

test('Meal break rule (Q&A 1.1–1.4): <=7h10 needs no break; >7h10 without >=30m after 10:00 blocks day (-08h00)', () => {
  const settings = createDefaultSettings(new Date(2026, 11, 2));

  // User's exact real case: 08:18 -> 15:28 = 7h10 in-person (+1h sobreaviso = 8h10) -> +10 min to banco!
  const okDay = consolidateDay(
    '2026-12-01',
    [punch('2026-12-01', '08:18'), punch('2026-12-01', '15:28')],
    undefined,
    settings,
  );
  assert.equal(okDay.blockedNoBreak, false);
  assert.equal(okDay.totalEffectiveMinutes, 430);
  assert.equal(okDay.balanceMinutes, 10); // 7h10 + 1h00 sobreaviso - 8h00 = +00h10!

  // 7h11 continuous (08:30 -> 15:41): BLOCKED! Balance becomes -08h00 (-480)
  const blockedDay = consolidateDay(
    '2026-12-01',
    [punch('2026-12-01', '08:30'), punch('2026-12-01', '15:41')],
    undefined,
    settings,
  );
  assert.equal(blockedDay.blockedNoBreak, true);
  assert.equal(blockedDay.balanceMinutes, -480);

  // Break before 10:00 does NOT count (09:15 -> 09:50 = 35m, all before 10:00)
  const earlyBreak = evaluateMealBreak(9 * 60 + 15, 9 * 60 + 50, settings, false);
  assert.equal(earlyBreak.isValidMealBreak, false);
  assert.equal(earlyBreak.validMealMinutes, 0);

  // Break straddling 10:00 (09:45 -> 10:20 = 35m total, only 20m after 10:00 -> invalid)
  const straddleShort = evaluateMealBreak(9 * 60 + 45, 10 * 60 + 20, settings, false);
  assert.equal(straddleShort.isValidMealBreak, false);
  assert.equal(straddleShort.validMealMinutes, 20);

  // Break straddling 10:00 (09:50 -> 10:30 = 30m after 10:00 -> valid!)
  const straddleValid = evaluateMealBreak(9 * 60 + 50, 10 * 60 + 30, settings, false);
  assert.equal(straddleValid.isValidMealBreak, true);
  assert.equal(straddleValid.validMealMinutes, 30);

  // 29-min break at lunch -> invalid!
  const shortLunch = evaluateMealBreak(12 * 60, 12 * 60 + 29, settings, false);
  assert.equal(shortLunch.isValidMealBreak, false);
});

test('Work window clipping (Manual p.12): period outside 07:00-19:00 is unauthorized unless authorized', () => {
  const settings = createDefaultSettings(new Date(2026, 11, 2));
  settings.sobreavisoEnabled = false;
  const day = consolidateDay(
    '2026-12-01',
    [
      punch('2026-12-01', '07:55'),
      punch('2026-12-01', '13:10'),
      punch('2026-12-01', '13:41'),
      punch('2026-12-01', '19:07'),
    ],
    undefined,
    settings,
  );
  // Matches exact example from Manual e-Ponto page 12!
  // 07:55-13:10 = 5h15 (315m), 13:41-19:00 = 5h19 (319m) -> 10h34 (634m), balance +02h34 (154m)
  // 19:00-19:07 = 7m unauthorized!
  assert.equal(day.workedAuthorizedMinutes, 634);
  assert.equal(day.workedOutsideWindowMinutes, 7);
  assert.equal(day.balanceMinutes, 154);
  assert.equal(day.needsAdjustment, true);
});

test('Health abono (Q&A 2.4 & 2.5): max 3h/day and cannot generate banco de horas', () => {
  const settings = createDefaultSettings(new Date(2026, 11, 2));
  settings.sobreavisoEnabled = false;
  const override: DayOverride = {
    date: '2026-12-01',
    dayType: 'normal',
    abonos: [
      { id: 'a1', type: 'saude', startTime: '08:00', endTime: '10:30' }, // 2h30
    ],
  };
  // Worked 7h00 (11:00-18:00) + 2h30 health abono -> capped at 8h00 (only 1h00 of abono credited!)
  const day = consolidateDay(
    '2026-12-01',
    [punch('2026-12-01', '11:00'), punch('2026-12-01', '18:00')],
    override,
    settings,
  );
  assert.equal(day.totalEffectiveMinutes, 480);
  assert.equal(day.balanceMinutes, 0);
  assert.equal(day.hasValidMealBreak, true); // 10:30 to 11:00 = 30m break between abono and work (Q&A 1.5!)
});

test('Sobreaviso always credited (default): 08:18-15:28 yields +10m directly to banco de horas', () => {
  const settings = createDefaultSettings(new Date(2026, 11, 2));
  settings.previousBancoMinutes = 600; // +10h00

  const month = consolidateMonth(
    '2026-12',
    [
      punch('2026-12-01', '08:18'),
      punch('2026-12-01', '15:28'), // 7h10 in-person + 1h sobreaviso -> +10m
      punch('2026-12-02', '08:30'),
      punch('2026-12-02', '15:30'), // 7h00 in-person + 1h sobreaviso -> 0m
    ],
    {},
    settings,
    '2026-12-02',
    16 * 60,
  );
  assert.equal(month.joBalanceIncludingTodayMinutes, 10);
  assert.equal(month.bancoMonthlyEffectiveDeltaMinutes, 10);
  assert.equal(month.bancoPreviewTotalMinutes, 610); // +10h10
});

test('Sobreaviso legacy mode & Banco de horas caps (+24h monthly / +48h total)', () => {
  const settings = createDefaultSettings(new Date(2026, 11, 2));
  settings.sobreavisoAlwaysCredited = false;
  settings.previousBancoMinutes = 600; // +10h00
  settings.previousMonthDeficitMinutes = 0;

  // 2 business days (Dec 1 & Dec 2): works 7h00 each day (08:30-15:30) -> J.O. = -2h00, Sobreaviso = +2h00
  const punches: PunchRecord[] = [
    punch('2026-12-01', '08:30'),
    punch('2026-12-01', '15:30'),
    punch('2026-12-02', '08:30'),
    punch('2026-12-02', '15:30'),
  ];
  const month = consolidateMonth(
    '2026-12',
    punches,
    {},
    settings,
    '2026-12-02',
    16 * 60,
  );
  assert.equal(month.joBalanceIncludingTodayMinutes, -120); // -2h00
  assert.equal(month.sobreavisoAvailableIncludingTodayMinutes, 120); // +2h00
  assert.equal(month.sobreavisoUsedMinutes, 120);
  assert.equal(month.netDeficitAfterSobreavisoMinutes, 0);
  assert.equal(month.bancoPreviewTotalMinutes, 600); // Banco untouched (+10h00)

  // Now test monthly cap (+24h) and total cap (+48h) glosa
  settings.previousBancoMinutes = 30 * 60; // +30h
  // Simulate 26h surplus in one month (e.g. 26 extra hours across 13 workdays of +2h)
  const heavyPunches: PunchRecord[] = [];
  const dates = [
    '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04',
    '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11',
    '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17',
  ];
  for (const d of dates) {
    heavyPunches.push(
      punch(d, '08:00'),
      punch(d, '12:00'),
      punch(d, '12:30'),
      punch(d, '18:30'), // 10h worked -> +2h/day * 13 = +26h
    );
  }
  const heavyMonth = consolidateMonth(
    '2026-12',
    heavyPunches,
    {},
    settings,
    '2026-12-17',
    19 * 60,
  );
  assert.equal(heavyMonth.bancoMonthlyRawCreditMinutes, 26 * 60);
  assert.equal(heavyMonth.glosaMonthlyMinutes, 2 * 60); // 26h - 24h cap = 2h glosa
  assert.equal(heavyMonth.glosaTotalMinutes, 6 * 60); // 30h + 24h = 54h -> 6h over 48h cap!
  assert.equal(heavyMonth.bancoPreviewTotalMinutes, 48 * 60);
});

test('Live predictions: 08:30 entry gives 15:30 (7h sobreaviso), 15:40 (7h10 max no break), 17:00 (8h + 30m break)', () => {
  const settings = createDefaultSettings(new Date(2026, 11, 2));
  const pred = calculateLivePredictions(
    '2026-12-02',
    [punch('2026-12-02', '08:30')],
    undefined,
    0,
    settings,
    9 * 60, // 09:00 now
  );
  assert.equal(pred.state, 'working');
  assert.equal(pred.workedSoFarMinutes, 30);
  assert.equal(pred.exitFor7h00AtMinutes, 15 * 60 + 30); // 15:30
  assert.equal(pred.limit7h10AtMinutes, 15 * 60 + 40); // 15:40
  assert.equal(pred.exitForFullDayAtMinutes, 17 * 60); // 17:00 (8h + 30m future break)
  assert.equal(pred.exitForFullDayAssumesFutureBreak, true);
});

test('Scheduled absences (vacations, leaves, holidays & ponto facultativo) zero out expected workload and sobreaviso', () => {
  const settings = createDefaultSettings(new Date(2026, 11, 2));
  settings.scheduledAbsences = [
    {
      id: 'vac1',
      type: 'ferias',
      startDate: '2026-12-14',
      endDate: '2026-12-18', // 5 business days
      label: 'Férias 1ª parcela',
    },
    {
      id: 'fac1',
      type: 'ponto_facultativo',
      startDate: '2026-12-24',
      endDate: '2026-12-24',
      label: 'Véspera de Natal',
    },
    {
      id: 'hol1',
      type: 'feriado',
      startDate: '2026-12-25',
      endDate: '2026-12-25',
      label: 'Natal',
    },
  ];

  // Check single vacation day
  const vacDay = consolidateDay('2026-12-15', [], undefined, settings);
  assert.equal(vacDay.dayType, 'ferias');
  assert.equal(vacDay.isWorkday, false);
  assert.equal(vacDay.expectedMinutes, 0);
  assert.equal(vacDay.sobreavisoDayMinutes, 0);
  assert.equal(vacDay.balanceMinutes, 0);

  // Check ponto facultativo day
  const facDay = consolidateDay('2026-12-24', [], undefined, settings);
  assert.equal(facDay.dayType, 'ponto_facultativo');
  assert.equal(facDay.isWorkday, false);
  assert.equal(facDay.expectedMinutes, 0);
  assert.equal(facDay.balanceMinutes, 0);

  // December 2026 has 23 weekdays total; minus 5 vacation + 2 holiday/facultativo = 16 business days!
  const month = consolidateMonth(
    '2026-12',
    [],
    {},
    settings,
    '2026-12-31',
    18 * 60,
  );
  assert.equal(month.businessDaysTotal, 16);
  assert.equal(month.sobreavisoFullMonthBudgetMinutes, 16 * 60);
});
