import {
  formatClock,
  formatDuration,
  pad2,
  parseClockToMinutes,
  parseDateKey,
  REGIME_PRESETS,
} from './defaults';
import {
  AppSettings,
  BreakInterval,
  DayConsolidation,
  DayOverride,
  LivePredictions,
  LiveWorkState,
  MonthConsolidation,
  PunchRecord,
  ScheduledAbsence,
  WorkSegment,
} from './types';

/**
 * Finds the first pre-configured vacation/leave/holiday/ponto facultativo covering `dateKey`.
 */
export function findScheduledAbsenceForDate(
  dateKey: string,
  settings: AppSettings,
): ScheduledAbsence | undefined {
  const list = settings.scheduledAbsences ?? [];
  return list.find(
    (item) => dateKey >= item.startDate && dateKey <= item.endDate,
  );
}

/**
 * Merges a per-day override with any pre-configured ScheduledAbsence in settings.
 * Explicit per-day non-normal override takes precedence; otherwise scheduled absence applies.
 */
export function resolveEffectiveDayOverride(
  dateKey: string,
  override: DayOverride | undefined,
  settings: AppSettings,
): DayOverride | undefined {
  const scheduled = findScheduledAbsenceForDate(dateKey, settings);
  if (!scheduled) return override;

  if (override && override.dayType !== 'normal') {
    return override;
  }

  return {
    date: dateKey,
    dayType: scheduled.type,
    authorizeOutsideWindow: override?.authorizeOutsideWindow,
    hasNocturnalSession: override?.hasNocturnalSession,
    nocturnalSessionEnd: override?.nocturnalSessionEnd,
    abonos: override?.abonos ?? [],
    note: override?.note || scheduled.label,
  };
}

const NOCTURNAL_WINDOW_START = 19 * 60; // 19:00
const NOCTURNAL_ENTRY_END = 19 * 60 + 30; // 19:30
const NOCTURNAL_EXIT_START = 21 * 60; // 21:00
const NOCTURNAL_EXIT_END = 21 * 60 + 30; // 21:30

function intervalOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): number {
  const start = Math.max(aStart, bStart);
  const end = Math.min(aEnd, bEnd);
  return Math.max(0, end - start);
}

/**
 * Splits a worked interval [start, end] against the authorized work window.
 */
function clipSegmentToWindow(
  start: number,
  end: number,
  windowStart: number,
  windowEnd: number,
  authorizeOutsideWindow: boolean,
): WorkSegment[] {
  if (end <= start) return [];
  if (authorizeOutsideWindow) {
    return [
      {
        startMinutes: start,
        endMinutes: end,
        durationMinutes: end - start,
        authorized: true,
        kind: 'worked',
      },
    ];
  }

  const out: WorkSegment[] = [];
  if (start < windowStart) {
    const segEnd = Math.min(end, windowStart);
    out.push({
      startMinutes: start,
      endMinutes: segEnd,
      durationMinutes: segEnd - start,
      authorized: false,
      kind: 'outside_window',
    });
  }

  const inStart = Math.max(start, windowStart);
  const inEnd = Math.min(end, windowEnd);
  if (inEnd > inStart) {
    out.push({
      startMinutes: inStart,
      endMinutes: inEnd,
      durationMinutes: inEnd - inStart,
      authorized: true,
      kind: 'worked',
    });
  }

  if (end > windowEnd) {
    const segStart = Math.max(start, windowEnd);
    out.push({
      startMinutes: segStart,
      endMinutes: end,
      durationMinutes: end - segStart,
      authorized: false,
      kind: 'outside_window',
    });
  }

  return out;
}

/**
 * Evaluates whether a break [gapStart, gapEnd] satisfies Câmara dos Deputados meal-break rules:
 * - Minimum 30 minutes (Q&A 1.2)
 * - Only counted from 10:00 onwards (Q&A 1.3a)
 * - On nocturnal session days, cannot occur inside 19:00-21:30 (Q&A 1.3b)
 */
export function evaluateMealBreak(
  gapStart: number,
  gapEnd: number,
  settings: AppSettings,
  hasNocturnalSession: boolean,
): BreakInterval {
  const totalMinutes = Math.max(0, gapEnd - gapStart);
  if (totalMinutes === 0) {
    return {
      startMinutes: gapStart,
      endMinutes: gapEnd,
      totalMinutes: 0,
      validMealMinutes: 0,
      isValidMealBreak: false,
      invalidReason: 'Duração zero',
    };
  }

  // Portion at or after 10:00
  let validStart = Math.max(gapStart, settings.breakEarliestMinutes);
  let validEnd = gapEnd;
  let validMealMinutes = Math.max(0, validEnd - validStart);

  // Exclude nocturnal session window if applicable
  if (hasNocturnalSession && validMealMinutes > 0) {
    const overlapNocturnal = intervalOverlap(
      validStart,
      validEnd,
      NOCTURNAL_WINDOW_START,
      NOCTURNAL_EXIT_END,
    );
    validMealMinutes = Math.max(0, validMealMinutes - overlapNocturnal);
  }

  const isValidMealBreak = validMealMinutes >= settings.breakMinMinutes;
  let invalidReason: string | undefined;
  if (!isValidMealBreak) {
    if (gapEnd <= settings.breakEarliestMinutes) {
      invalidReason = `Antes das ${formatClock(settings.breakEarliestMinutes)} (não conta para alimentação)`;
    } else if (
      hasNocturnalSession &&
      intervalOverlap(
        gapStart,
        gapEnd,
        NOCTURNAL_WINDOW_START,
        NOCTURNAL_EXIT_END,
      ) > 0
    ) {
      invalidReason = 'Intervalo durante janela de sessão noturna (19h–21h30)';
    } else if (gapStart < settings.breakEarliestMinutes) {
      invalidReason = `Apenas ${validMealMinutes} min após as ${formatClock(settings.breakEarliestMinutes)} (mín. ${settings.breakMinMinutes} min)`;
    } else {
      invalidReason = `Menor que ${settings.breakMinMinutes} min (${validMealMinutes} min)`;
    }
  }

  return {
    startMinutes: gapStart,
    endMinutes: gapEnd,
    totalMinutes,
    validMealMinutes,
    isValidMealBreak,
    invalidReason,
  };
}

/**
 * Evaluates nocturnal session validation rules (Q&A Section 4):
 * - Entry between 19:00 and 19:30
 * - Exit between 21:00 and 21:30 (or within 30m after custom early end)
 * - No break/absence or abono between 19:00 and 21:00
 * - Day must not be blocked for missing meal break
 */
function evaluateNocturnalSession(
  punches: PunchRecord[],
  override: DayOverride | undefined,
  blockedNoBreak: boolean,
  settings: AppSettings,
): { validated: boolean; minutes: number; warning?: string } {
  if (!override?.hasNocturnalSession) {
    return { validated: false, minutes: 0 };
  }
  if (!REGIME_PRESETS[settings.regime].allowsBanco) {
    return {
      validated: false,
      minutes: 0,
      warning: 'Jornada reduzida não permite sessão noturna (Q&A 4.4).',
    };
  }
  if (blockedNoBreak) {
    return {
      validated: false,
      minutes: 0,
      warning: 'Sessão noturna invalidada por falta de intervalo de alimentação (Q&A 4.10e).',
    };
  }

  // Check abono during 19:00-21:00
  for (const abono of override.abonos) {
    const s = parseClockToMinutes(abono.startTime);
    const e = parseClockToMinutes(abono.endTime);
    if (
      s !== null &&
      e !== null &&
      intervalOverlap(s, e, NOCTURNAL_WINDOW_START, NOCTURNAL_EXIT_START) > 0
    ) {
      return {
        validated: false,
        minutes: 0,
        warning: 'Sessão noturna invalidada por abono entre 19h e 21h (Q&A 4.10d).',
      };
    }
  }

  const customEnd = override.nocturnalSessionEnd
    ? parseClockToMinutes(override.nocturnalSessionEnd)
    : null;
  const sessionEnd = customEnd ?? NOCTURNAL_EXIT_START;

  const hasEntry = punches.some(
    (p) =>
      p.minutes >= NOCTURNAL_WINDOW_START && p.minutes <= NOCTURNAL_ENTRY_END,
  );

  // Rule 4.6 Obs: If session ends by 19:30, a single punch between 19:00 and sessionEnd+30 suffices
  if (sessionEnd <= NOCTURNAL_ENTRY_END) {
    const validSingle = punches.some(
      (p) =>
        p.minutes >= NOCTURNAL_WINDOW_START && p.minutes <= sessionEnd + 30,
    );
    if (validSingle) {
      return {
        validated: true,
        minutes: Math.max(0, sessionEnd - NOCTURNAL_WINDOW_START),
      };
    }
    return {
      validated: false,
      minutes: 0,
      warning: 'Sessão noturna sem registro válido entre 19h00 e 30 min após o término.',
    };
  }

  const hasExit = punches.some(
    (p) => p.minutes >= sessionEnd && p.minutes <= sessionEnd + 30,
  );

  if (!hasEntry || !hasExit) {
    return {
      validated: false,
      minutes: 0,
      warning:
        'Sessão noturna pendente: exige entrada (19h00–19h30) e saída (21h00–21h30).',
    };
  }

  // Check for break/pause between 19:00 and sessionEnd (more than entry+exit punches inside)
  const sorted = [...punches].sort((a, b) => a.minutes - b.minutes);
  for (let i = 1; i < sorted.length - 1; i += 2) {
    const gapStart = sorted[i].minutes;
    const gapEnd = sorted[i + 1].minutes;
    if (
      intervalOverlap(gapStart, gapEnd, NOCTURNAL_WINDOW_START, sessionEnd) > 0
    ) {
      return {
        validated: false,
        minutes: 0,
        warning: 'Sessão noturna invalidada por pausa entre 19h e 21h (Q&A 4.10c).',
      };
    }
  }

  return {
    validated: true,
    minutes: Math.min(120, Math.max(0, sessionEnd - NOCTURNAL_WINDOW_START)),
  };
}

/**
 * Consolidates a single calendar day according to e-Ponto rules.
 */
export function consolidateDay(
  dateKey: string,
  punchesInput: PunchRecord[],
  overrideInput: DayOverride | undefined,
  settings: AppSettings,
  options?: { isToday?: boolean; isFuture?: boolean; nowMinutes?: number },
): DayConsolidation {
  const override = resolveEffectiveDayOverride(dateKey, overrideInput, settings);
  const dateObj = parseDateKey(dateKey);
  const dow = dateObj.getDay();
  const isWeekend = dow === 0 || dow === 6;
  const dayType = override?.dayType ?? 'normal';
  const isWorkday = !isWeekend && dayType === 'normal';
  const isToday = options?.isToday ?? false;
  const isFuture = options?.isFuture ?? false;
  const authorizeOutsideWindow = override?.authorizeOutsideWindow ?? false;
  const hasNocturnalSession = override?.hasNocturnalSession ?? false;

  const punches = [...punchesInput].sort((a, b) => a.minutes - b.minutes);
  const segments: WorkSegment[] = [];
  const breaks: BreakInterval[] = [];
  const warnings: string[] = [];

  // Pair punches into work segments & gaps into breaks
  for (let i = 0; i < punches.length; i += 2) {
    const startPunch = punches[i];
    const endPunch = punches[i + 1];

    if (endPunch) {
      const clipped = clipSegmentToWindow(
        startPunch.minutes,
        endPunch.minutes,
        settings.workWindow.startMinutes,
        settings.workWindow.endMinutes,
        authorizeOutsideWindow,
      );
      segments.push(...clipped);

      // Break between this exit and next entry
      const nextEntry = punches[i + 2];
      if (nextEntry) {
        breaks.push(
          evaluateMealBreak(
            endPunch.minutes,
            nextEntry.minutes,
            settings,
            hasNocturnalSession,
          ),
        );
      }
    } else if (
      isToday &&
      options?.nowMinutes !== undefined &&
      options.nowMinutes > startPunch.minutes
    ) {
      // Live in-progress segment for today
      const clipped = clipSegmentToWindow(
        startPunch.minutes,
        options.nowMinutes,
        settings.workWindow.startMinutes,
        settings.workWindow.endMinutes,
        authorizeOutsideWindow,
      );
      segments.push(...clipped);
    }
  }

  // Also check gap between abono and worked segments for meal break (Q&A 1.5)
  const abonos = override?.abonos ?? [];
  let abonoSaudeRawMinutes = 0;
  let abonoTrabalhoMinutes = 0;

  for (const abono of abonos) {
    const s = parseClockToMinutes(abono.startTime);
    const e = parseClockToMinutes(abono.endTime);
    if (s === null || e === null || e <= s) continue;
    const dur = e - s;
    if (abono.type === 'saude') {
      // Q&A 2.4: Health abono daily limit is 3h (180 min)
      const capped = Math.min(dur, 180);
      if (dur > 180) {
        warnings.push('Abono de saúde limitado a 3h00 diárias (Q&A 2.4).');
      }
      abonoSaudeRawMinutes += capped;
      segments.push({
        startMinutes: s,
        endMinutes: s + capped,
        durationMinutes: capped,
        authorized: true,
        kind: 'abono_saude',
      });
    } else {
      abonoTrabalhoMinutes += dur;
      segments.push({
        startMinutes: s,
        endMinutes: e,
        durationMinutes: dur,
        authorized: true,
        kind: 'abono_trabalho',
      });
    }
  }

  // If abono + punches exist, also evaluate gaps between sorted non-overlapping intervals
  if (abonos.length > 0 && punches.length >= 2) {
    const allIntervals = segments
      .filter((s) => s.authorized)
      .map((s) => ({ start: s.startMinutes, end: s.endMinutes }))
      .sort((a, b) => a.start - b.start);
    for (let i = 0; i < allIntervals.length - 1; i += 1) {
      const gapStart = allIntervals[i].end;
      const gapEnd = allIntervals[i + 1].start;
      if (gapEnd > gapStart) {
        const already = breaks.some(
          (b) => b.startMinutes === gapStart && b.endMinutes === gapEnd,
        );
        if (!already) {
          breaks.push(
            evaluateMealBreak(gapStart, gapEnd, settings, hasNocturnalSession),
          );
        }
      }
    }
  }

  const workedAuthorizedMinutes = segments
    .filter((s) => s.kind === 'worked')
    .reduce((acc, s) => acc + s.durationMinutes, 0);

  const workedOutsideWindowMinutes = segments
    .filter((s) => s.kind === 'outside_window')
    .reduce((acc, s) => acc + s.durationMinutes, 0);

  const expectedMinutes = isWorkday ? settings.dailyExpectedMinutes : 0;
  const sobreavisoDayMinutes =
    isWorkday && settings.sobreavisoEnabled ? settings.sobreavisoDailyMinutes : 0;
  const sobreavisoCreditedToday =
    settings.sobreavisoEnabled && settings.sobreavisoAlwaysCredited !== false
      ? sobreavisoDayMinutes
      : 0;
  const inPersonTargetMinutes = Math.max(
    0,
    expectedMinutes - sobreavisoCreditedToday,
  );

  // Q&A 2.5: Health abono cannot generate banco de horas — only completes daily expected workload
  const workedPlusTrabalho = workedAuthorizedMinutes + abonoTrabalhoMinutes;
  const maxHealthAbonoUseful = Math.max(
    0,
    inPersonTargetMinutes - workedPlusTrabalho,
  );
  const abonoSaudeCredited = Math.min(abonoSaudeRawMinutes, maxHealthAbonoUseful);
  if (abonoSaudeRawMinutes > abonoSaudeCredited && abonoSaudeRawMinutes > 0) {
    warnings.push(
      'Excedente de abono de saúde suprimido: não forma banco de horas (Q&A 2.5).',
    );
  }

  const abonoCreditedMinutes = abonoTrabalhoMinutes + abonoSaudeCredited;
  const totalEffectiveMinutes = workedAuthorizedMinutes + abonoCreditedMinutes;

  const hasValidMealBreak = breaks.some((b) => b.isValidMealBreak);
  const longestValidBreakMinutes = breaks.reduce(
    (max, b) => Math.max(max, b.validMealMinutes),
    0,
  );

  // Q&A 1.1 & 1.4: Mandatory >=30 min break (from 10:00) if daily IN-PERSON work > 7h10
  const exceedsBreakThreshold =
    totalEffectiveMinutes > settings.breakThresholdMinutes;
  const blockedNoBreak = exceedsBreakThreshold && !hasValidMealBreak;

  const hasMissingPunch = !isToday && !isFuture && punches.length % 2 === 1;
  const hasUnauthorizedPeriod = workedOutsideWindowMinutes > 0;

  if (blockedNoBreak) {
    warnings.push(
      `Jornada acima de ${formatDuration(settings.breakThresholdMinutes)} sem intervalo válido de ${settings.breakMinMinutes} min após ${formatClock(settings.breakEarliestMinutes)}: dia bloqueado (-${formatDuration(expectedMinutes)}) até ajuste (Q&A 1.4).`,
    );
  }
  if (hasMissingPunch) {
    warnings.push('Ausência de registro (número ímpar de marcações) — requer ajuste.');
  }
  if (hasUnauthorizedPeriod) {
    warnings.push(
      `${formatDuration(workedOutsideWindowMinutes)} fora da janela autorizada (${formatClock(settings.workWindow.startMinutes)}–${formatClock(settings.workWindow.endMinutes)}).`,
    );
  }

  const nocturnal = evaluateNocturnalSession(
    punches,
    override,
    blockedNoBreak,
    settings,
  );
  if (nocturnal.warning) {
    warnings.push(nocturnal.warning);
  }

  let balanceMinutes = 0;
  if (isFuture) {
    balanceMinutes = 0;
  } else if (blockedNoBreak) {
    // ePonto zeroes the day when break is missing -> balance = -expectedMinutes
    balanceMinutes = -expectedMinutes;
  } else {
    balanceMinutes =
      totalEffectiveMinutes + sobreavisoCreditedToday - expectedMinutes;
  }

  const needsAdjustment =
    hasMissingPunch || hasUnauthorizedPeriod || blockedNoBreak;

  return {
    date: dateKey,
    isWeekend,
    isWorkday,
    dayType,
    punches,
    segments,
    breaks,
    hasValidMealBreak,
    longestValidBreakMinutes,
    workedAuthorizedMinutes,
    workedOutsideWindowMinutes,
    abonoCreditedMinutes,
    totalEffectiveMinutes,
    expectedMinutes,
    balanceMinutes,
    blockedNoBreak,
    hasMissingPunch,
    hasUnauthorizedPeriod,
    needsAdjustment,
    hasNocturnalSession,
    nocturnalValidated: nocturnal.validated,
    nocturnalMinutes: nocturnal.minutes,
    sobreavisoDayMinutes,
    warnings,
  };
}

/**
 * Consolidates an entire month (YYYY-MM), implementing:
 * - Saldo da jornada ordinária (até ontem e incluindo hoje)
 * - Sobreaviso (1h/dia útil até 5h/semana; cobre J.O. e débito do mês anterior; não gera banco; expira no fim do mês)
 * - Banco de horas (limites 24h mensal e 48h total com alerta de glosa)
 * - Previsão de desconto e pagamento de sessão noturna
 */
export function consolidateMonth(
  monthKey: string,
  allPunches: PunchRecord[],
  overridesByDate: Record<string, DayOverride>,
  settings: AppSettings,
  todayKey: string,
  nowMinutes: number,
): MonthConsolidation {
  const [year, month] = monthKey.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();

  const punchesByDate: Record<string, PunchRecord[]> = {};
  for (const p of allPunches) {
    if (p.date.startsWith(monthKey)) {
      if (!punchesByDate[p.date]) punchesByDate[p.date] = [];
      punchesByDate[p.date].push(p);
    }
  }

  const days: DayConsolidation[] = [];
  let businessDaysTotal = 0;
  let businessDaysElapsed = 0;

  let joBalanceUpToYesterdayMinutes = 0;
  let joBalanceIncludingTodayMinutes = 0;

  let sobreavisoAvailableUpToYesterdayMinutes = 0;
  let sobreavisoAvailableIncludingTodayMinutes = 0;
  let sobreavisoFullMonthBudgetMinutes = 0;

  let nocturnalTotalMinutes = 0;
  let daysNeedingAdjustment = 0;
  let daysBlockedNoBreak = 0;

  for (let d = 1; d <= daysInMonth; d += 1) {
    const dateKey = `${year}-${pad2(month)}-${pad2(d)}`;
    const isToday = dateKey === todayKey;
    const isPast = dateKey < todayKey;
    const isFuture = dateKey > todayKey;

    const consolidated = consolidateDay(
      dateKey,
      punchesByDate[dateKey] ?? [],
      overridesByDate[dateKey],
      settings,
      { isToday, isFuture, nowMinutes: isToday ? nowMinutes : undefined },
    );

    days.push(consolidated);

    if (consolidated.isWorkday) {
      businessDaysTotal += 1;
      sobreavisoFullMonthBudgetMinutes += consolidated.sobreavisoDayMinutes;
      if (isPast || isToday) {
        businessDaysElapsed += 1;
      }
    }

    if (isPast) {
      joBalanceUpToYesterdayMinutes += consolidated.balanceMinutes;
      sobreavisoAvailableUpToYesterdayMinutes += consolidated.sobreavisoDayMinutes;
    }

    if (isPast || isToday) {
      joBalanceIncludingTodayMinutes += consolidated.balanceMinutes;
      sobreavisoAvailableIncludingTodayMinutes += consolidated.sobreavisoDayMinutes;
      if (consolidated.nocturnalValidated) {
        nocturnalTotalMinutes += consolidated.nocturnalMinutes;
      }
      if (consolidated.needsAdjustment) daysNeedingAdjustment += 1;
      if (consolidated.blockedNoBreak) daysBlockedNoBreak += 1;
    }
  }

  // Evaluate monthly banco de horas & sobreaviso using accumulated balance up to today
  // (for past months, todayKey > month end, so all days are included!)
  const joBalance = joBalanceIncludingTodayMinutes;
  const sobreavisoAvail = sobreavisoAvailableIncludingTodayMinutes;
  const prevBanco = settings.previousBancoMinutes;
  const prevDeficit = Math.min(0, settings.previousMonthDeficitMinutes); // <= 0
  const allowsBanco = REGIME_PRESETS[settings.regime].allowsBanco;

  // Step 1: Sobreaviso handling
  let sobreavisoUsedMinutes = 0;
  let sobreavisoExpiringMinutes = 0;
  let joAfterSobreaviso = joBalance;
  let prevDeficitRemaining = prevDeficit; // <= 0

  if (settings.sobreavisoEnabled && settings.sobreavisoAlwaysCredited !== false) {
    // Daily sobreaviso hour is already credited into every workday's balanceMinutes:
    // 7h00 in-person + 1h00 sobreaviso = 8h00 -> anything above 7h00 goes directly to banco!
    sobreavisoUsedMinutes = sobreavisoAvail;
    sobreavisoExpiringMinutes = 0;
    joAfterSobreaviso = joBalance;
  } else {
    // Legacy mode (Q&A 6.9–6.11): sobreaviso only offsets deficit between 35h and 40h
    let sobreavisoRemaining = sobreavisoAvail;

    if (joAfterSobreaviso < 0 && sobreavisoRemaining > 0) {
      const usedForCurrent = Math.min(-joAfterSobreaviso, sobreavisoRemaining);
      joAfterSobreaviso += usedForCurrent;
      sobreavisoRemaining -= usedForCurrent;
      sobreavisoUsedMinutes += usedForCurrent;
    }

    if (prevDeficitRemaining < 0 && sobreavisoRemaining > 0) {
      const usedForPrev = Math.min(-prevDeficitRemaining, sobreavisoRemaining);
      prevDeficitRemaining += usedForPrev;
      sobreavisoRemaining -= usedForPrev;
      sobreavisoUsedMinutes += usedForPrev;
    }

    // Unused sobreaviso expires at month end and NEVER becomes banco de horas
    sobreavisoExpiringMinutes = sobreavisoRemaining;
  }

  // Step 2: Banco de horas calculation
  let bancoMonthlyRawCreditMinutes = 0;
  let bancoMonthlyEffectiveDeltaMinutes = 0;
  let glosaMonthlyMinutes = 0;
  let glosaTotalMinutes = 0;
  let bancoPreviewTotalMinutes = prevBanco;

  if (joAfterSobreaviso > 0) {
    // Only hours exceeding 40h/week (i.e. joBalance > 0) can enter banco de horas
    bancoMonthlyRawCreditMinutes = joAfterSobreaviso;
    if (allowsBanco) {
      // Monthly cap: +24h00 (Q&A 3.8)
      const cappedMonthly = Math.min(
        joAfterSobreaviso,
        settings.bancoMonthlyLimitMinutes,
      );
      glosaMonthlyMinutes = Math.max(0, joAfterSobreaviso - cappedMonthly);
      bancoMonthlyEffectiveDeltaMinutes = cappedMonthly;

      const rawTotal = prevBanco + cappedMonthly;
      if (rawTotal > settings.bancoTotalLimitMinutes) {
        glosaTotalMinutes = rawTotal - settings.bancoTotalLimitMinutes;
        bancoPreviewTotalMinutes = settings.bancoTotalLimitMinutes;
      } else {
        bancoPreviewTotalMinutes = rawTotal;
      }
    } else {
      // Reduced workload cannot accumulate banco de horas (Q&A 3.3 / 8.4 / 9.7)
      glosaMonthlyMinutes = joAfterSobreaviso;
      bancoMonthlyEffectiveDeltaMinutes = 0;
      bancoPreviewTotalMinutes = prevBanco;
    }
  } else {
    // Deficit remaining after sobreaviso debits from banco de horas automatically (Q&A 3.4)
    bancoMonthlyEffectiveDeltaMinutes = joAfterSobreaviso; // <= 0
    bancoPreviewTotalMinutes = prevBanco + joAfterSobreaviso;
  }

  const netDeficitAfterSobreavisoMinutes = Math.min(0, joAfterSobreaviso);

  // Discount forecast: only if previous month deficit was NOT compensated, or negative beyond banco
  let discountForecastMinutes = 0;
  if (prevDeficitRemaining < 0) {
    // Previous month deficit not covered by sobreaviso must be covered by current month surplus
    const uncoveredPrev = Math.min(
      0,
      prevDeficitRemaining + Math.max(0, joBalance),
    );
    discountForecastMinutes = Math.abs(uncoveredPrev);
  }

  // Nocturnal session payment check (Q&A 4.11 & 6.6):
  // Must fulfill FULL 40h (including sobreaviso hours!) and not end month owing hours
  let nocturnalPayableMinutes = 0;
  if (nocturnalTotalMinutes > 0) {
    const fullCheckBalance = prevBanco + joBalance;
    if (fullCheckBalance >= 0) {
      nocturnalPayableMinutes = nocturnalTotalMinutes;
    } else {
      // Q&A 4.12 & 4.13: Entire daily sessions absorbed chronologically until deficit is covered
      let deficitToCover = -fullCheckBalance;
      const validatedNocturnalDays = days.filter(
        (d) => d.nocturnalValidated && d.nocturnalMinutes > 0,
      );
      for (const nd of validatedNocturnalDays) {
        if (deficitToCover > 0) {
          deficitToCover = Math.max(0, deficitToCover - nd.nocturnalMinutes);
        } else {
          nocturnalPayableMinutes += nd.nocturnalMinutes;
        }
      }
    }
  }

  return {
    monthKey,
    days,
    businessDaysElapsed,
    businessDaysTotal,
    joBalanceUpToYesterdayMinutes,
    joBalanceIncludingTodayMinutes,
    sobreavisoAvailableUpToYesterdayMinutes,
    sobreavisoAvailableIncludingTodayMinutes,
    sobreavisoFullMonthBudgetMinutes,
    sobreavisoUsedMinutes,
    sobreavisoExpiringMinutes,
    netDeficitAfterSobreavisoMinutes,
    bancoMonthlyRawCreditMinutes,
    bancoMonthlyEffectiveDeltaMinutes,
    bancoPreviewTotalMinutes,
    glosaMonthlyMinutes,
    glosaTotalMinutes,
    discountForecastMinutes,
    nocturnalTotalMinutes,
    nocturnalPayableMinutes,
    daysNeedingAdjustment,
    daysBlockedNoBreak,
  };
}

/**
 * Computes real-time guidance for today:
 * - Current state (not_started / working / on_break / finished_day)
 * - Break timer (when on break -> exact time when 30 valid min complete!)
 * - Exact exit times for 7h00 (sobreaviso), 7h10 (max without break), 8h00 (full day), and zeroing month deficit.
 */
export function calculateLivePredictions(
  todayKey: string,
  todayPunchesInput: PunchRecord[],
  todayOverride: DayOverride | undefined,
  monthBeforeTodayBalanceWithSobreaviso: number,
  settings: AppSettings,
  nowMinutes: number,
): LivePredictions {
  const punches = [...todayPunchesInput].sort((a, b) => a.minutes - b.minutes);
  const liveWarnings: string[] = [];

  const consolidated = consolidateDay(
    todayKey,
    punches,
    todayOverride,
    settings,
    { isToday: true, nowMinutes },
  );

  let state: LiveWorkState = 'not_started';
  if (punches.length === 0) {
    state = 'not_started';
  } else if (punches.length % 2 === 1) {
    state = 'working';
  } else {
    // Even number of punches: either on break or finished for the day
    const worked = consolidated.totalEffectiveMinutes;
    const minTarget = settings.sobreavisoEnabled
      ? settings.dailyExpectedMinutes - settings.sobreavisoDailyMinutes
      : settings.dailyExpectedMinutes;
    if (worked >= minTarget && !consolidated.blockedNoBreak) {
      state = 'finished_day';
    } else {
      state = 'on_break';
    }
  }

  let currentBreakStartMinutes: number | undefined;
  let currentBreakElapsedMinutes: number | undefined;
  let currentBreakValidElapsedMinutes: number | undefined;
  let breakReadyAtMinutes: number | undefined;

  if (state === 'on_break' && punches.length >= 2) {
    const lastExit = punches[punches.length - 1].minutes;
    currentBreakStartMinutes = lastExit;
    currentBreakElapsedMinutes = Math.max(0, nowMinutes - lastExit);
    const effectiveBreakStart = Math.max(
      lastExit,
      settings.breakEarliestMinutes,
    );
    currentBreakValidElapsedMinutes = Math.max(
      0,
      nowMinutes - effectiveBreakStart,
    );
    breakReadyAtMinutes = effectiveBreakStart + settings.breakMinMinutes;

    if (nowMinutes < breakReadyAtMinutes && !consolidated.hasValidMealBreak) {
      const remaining = breakReadyAtMinutes - nowMinutes;
      liveWarnings.push(
        `Intervalo em andamento: aguarde mais ${remaining} min (até ${formatClock(breakReadyAtMinutes)}) para validar os 30 min mínimos.`,
      );
    }
  }

  // Helper: given current worked authorized minutes and state, compute clock time to accumulate `targetMinutes`
  const workedSoFar = consolidated.totalEffectiveMinutes;
  const lastPunch = punches.length > 0 ? punches[punches.length - 1].minutes : null;

  function clockToReach(
    targetMinutes: number,
    needsFutureBreak: boolean,
  ): number | undefined {
    if (punches.length === 0 || lastPunch === null) return undefined;

    // Effective start of counting from now (clamped to work window start if working)
    const remainingWork = Math.max(0, targetMinutes - workedSoFar);
    if (remainingWork === 0 && !needsFutureBreak) {
      return state === 'working' ? nowMinutes : lastPunch;
    }

    if (state === 'working') {
      const activeClock = Math.max(
        nowMinutes,
        todayOverride?.authorizeOutsideWindow
          ? nowMinutes
          : settings.workWindow.startMinutes,
      );
      const breakPad = needsFutureBreak ? settings.breakMinMinutes : 0;
      return activeClock + remainingWork + breakPad;
    }

    if (state === 'on_break') {
      // Assume returning at breakReadyAtMinutes (if still completing 30m) or nowMinutes
      const resumeAt =
        !consolidated.hasValidMealBreak &&
        breakReadyAtMinutes !== undefined &&
        breakReadyAtMinutes > nowMinutes
          ? breakReadyAtMinutes
          : nowMinutes;
      const alreadyWillHaveBreak =
        consolidated.hasValidMealBreak ||
        (breakReadyAtMinutes !== undefined && resumeAt >= breakReadyAtMinutes);
      const breakPad =
        needsFutureBreak && !alreadyWillHaveBreak
          ? settings.breakMinMinutes
          : 0;
      return resumeAt + remainingWork + breakPad;
    }

    return undefined;
  }

  // 1. Limit 7h10 without break
  let limit7h10AtMinutes: number | undefined;
  if (!consolidated.hasValidMealBreak && state === 'working') {
    limit7h10AtMinutes = clockToReach(settings.breakThresholdMinutes, false);
    if (limit7h10AtMinutes !== undefined) {
      const minsLeft = limit7h10AtMinutes - nowMinutes;
      if (minsLeft <= 0) {
        liveWarnings.push(
          `ATENÇÃO: você ultrapassou ${formatDuration(settings.breakThresholdMinutes)} sem pausa! Registre um intervalo de ≥${settings.breakMinMinutes} min antes de sair ou o dia ficará bloqueado (-${formatDuration(settings.dailyExpectedMinutes)}).`,
        );
      } else if (minsLeft <= 30) {
        liveWarnings.push(
          `Faltam ${minsLeft} min para atingir ${formatDuration(settings.breakThresholdMinutes)} corridas (${formatClock(limit7h10AtMinutes)}). Saia até lá ou faça pausa de ≥${settings.breakMinMinutes} min.`,
        );
      }
    }
  }

  // 2. Sobreaviso daily target (e.g. 7h00 for 40h+sobreaviso, 5h15 for 30h+sobreaviso)
  let exitFor7h00AtMinutes: number | undefined;
  if (settings.sobreavisoEnabled) {
    const sobreavisoTarget =
      settings.dailyExpectedMinutes - settings.sobreavisoDailyMinutes;
    const needsBreakForSobreaviso =
      sobreavisoTarget > settings.breakThresholdMinutes &&
      !consolidated.hasValidMealBreak;
    exitFor7h00AtMinutes = clockToReach(
      sobreavisoTarget,
      needsBreakForSobreaviso,
    );
  }

  // 3. Full daily expected target (e.g. 8h00)
  const fullTargetNeedsBreak =
    settings.dailyExpectedMinutes > settings.breakThresholdMinutes &&
    !consolidated.hasValidMealBreak;
  const exitForFullDayAtMinutes = clockToReach(
    settings.dailyExpectedMinutes,
    fullTargetNeedsBreak,
  );

  // Check if predicted full-day exit exceeds work window
  if (
    exitForFullDayAtMinutes !== undefined &&
    !todayOverride?.authorizeOutsideWindow &&
    exitForFullDayAtMinutes > settings.workWindow.endMinutes
  ) {
    liveWarnings.push(
      `Meta de ${formatDuration(settings.dailyExpectedMinutes)} (${formatClock(exitForFullDayAtMinutes)}) ultrapassa sua janela autorizada (${formatClock(settings.workWindow.endMinutes)}).`,
    );
  }

  // 4. Exit time to zero out accumulated month deficit (if negative)
  let exitToZeroMonthDeficitAtMinutes: number | undefined;
  if (monthBeforeTodayBalanceWithSobreaviso < 0) {
    const dailyBase = settings.sobreavisoEnabled
      ? settings.dailyExpectedMinutes - settings.sobreavisoDailyMinutes
      : settings.dailyExpectedMinutes;
    const neededToday = dailyBase + -monthBeforeTodayBalanceWithSobreaviso;
    const needsBreak =
      neededToday > settings.breakThresholdMinutes &&
      !consolidated.hasValidMealBreak;
    exitToZeroMonthDeficitAtMinutes = clockToReach(neededToday, needsBreak);
  }

  return {
    date: todayKey,
    nowMinutes,
    state,
    workedSoFarMinutes: consolidated.totalEffectiveMinutes,
    workedOutsideWindowSoFarMinutes: consolidated.workedOutsideWindowMinutes,
    hasValidMealBreak: consolidated.hasValidMealBreak,
    currentBreakStartMinutes,
    currentBreakElapsedMinutes,
    currentBreakValidElapsedMinutes,
    breakReadyAtMinutes,
    limit7h10AtMinutes,
    exitFor7h00AtMinutes,
    exitForFullDayAtMinutes,
    exitForFullDayAssumesFutureBreak:
      fullTargetNeedsBreak && state === 'working',
    exitToZeroMonthDeficitAtMinutes,
    liveWarnings: [...liveWarnings, ...consolidated.warnings].filter(
      (v, i, arr) => arr.indexOf(v) === i,
    ),
  };
}

/**
 * Simulates leaving at a hypothetical clock time today (for the Bank/Simulator tab).
 */
export function simulateExitAt(
  todayKey: string,
  todayPunches: PunchRecord[],
  todayOverride: DayOverride | undefined,
  settings: AppSettings,
  exitMinutes: number,
  extraBreakMinutes = 0,
): DayConsolidation {
  const sorted = [...todayPunches].sort((a, b) => a.minutes - b.minutes);
  const simPunches: PunchRecord[] = [...sorted];

  if (simPunches.length === 0) {
    return consolidateDay(todayKey, [], todayOverride, settings);
  }

  if (simPunches.length % 2 === 1) {
    const lastEntry = simPunches[simPunches.length - 1].minutes;
    if (extraBreakMinutes > 0 && exitMinutes > lastEntry + extraBreakMinutes + 60) {
      // Insert simulated meal break at 12:00 (or midpoint >= 10:00)
      const breakStart = Math.max(
        10 * 60,
        Math.min(12 * 60, Math.floor((lastEntry + exitMinutes - extraBreakMinutes) / 2)),
      );
      const breakEnd = breakStart + extraBreakMinutes;
      if (breakStart > lastEntry && breakEnd < exitMinutes) {
        simPunches.push({
          id: 'sim_break_out',
          date: todayKey,
          time: formatClock(breakStart),
          minutes: breakStart,
          source: 'manual',
        });
        simPunches.push({
          id: 'sim_break_in',
          date: todayKey,
          time: formatClock(breakEnd),
          minutes: breakEnd,
          source: 'manual',
        });
      }
    }
    if (exitMinutes > simPunches[simPunches.length - 1].minutes) {
      simPunches.push({
        id: 'sim_exit',
        date: todayKey,
        time: formatClock(exitMinutes),
        minutes: exitMinutes,
        source: 'manual',
      });
    }
  }

  return consolidateDay(todayKey, simPunches, todayOverride, settings);
}
