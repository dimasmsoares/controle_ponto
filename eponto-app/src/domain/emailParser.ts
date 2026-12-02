import { PunchRecord } from './types';

export interface RawEmailInput {
  id?: string;
  subject?: string;
  body?: string;
  receivedAt?: string;
}

export interface ParsedEmailPunch {
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  minutes: number;
  collector?: string;
  emailId?: string;
  receivedAt?: string;
}

/**
 * Normalizes text by removing accents and collapsing whitespace for tolerant matching.
 */
function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isValidDateTime(
  day: number,
  month: number,
  year: number,
  hour: number,
  minute: number,
): boolean {
  if (year < 2010 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return false;
  const maxDays = new Date(year, month, 0).getDate();
  return day >= 1 && day <= maxDays;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

/**
 * Parses Câmara dos Deputados e-Ponto notification emails.
 *
 * Supported formats (including forwarded/redirected Outlook messages):
 * - Subject: "[ePonto] Marcação: 02/12/2026 às 08:30"
 * - Forwarded subject: "FW: [ePonto] Marcação: 02/12/2026 às 08:30" / "ENC: ..." / "Fwd: ..."
 * - Body: "Marcação registrada no coletor 110 em 02/12/2026 às 08:30"
 */
export function parseEpontoEmail(email: RawEmailInput): ParsedEmailPunch | null {
  const subjectRaw = email.subject ?? '';
  const bodyRaw = email.body ?? '';

  const subjectNorm = normalizeText(subjectRaw);
  const bodyNorm = normalizeText(bodyRaw);

  // Extract collector number if present in body (e.g. "coletor 110" or "coletor: 110")
  const collectorMatch = bodyNorm.match(/coletor\s*:?\s*(\d+)/i);
  const collector = collectorMatch ? collectorMatch[1] : undefined;

  // Pattern 1: Body format "Marcacao registrada no coletor 110 em DD/MM/AAAA as HH:MM"
  const bodyPattern =
    /marcacao\s+registrada(?:\s+no\s+coletor\s+\d+)?\s+em\s+(\d{2})\/(\d{2})\/(\d{4})\s+(?:as|a)\s+(\d{2}):(\d{2})/i;
  const bodyMatch = bodyNorm.match(bodyPattern);
  if (bodyMatch) {
    const [, dd, mm, yyyy, hh, min] = bodyMatch;
    const day = Number(dd);
    const month = Number(mm);
    const year = Number(yyyy);
    const hour = Number(hh);
    const minute = Number(min);
    if (isValidDateTime(day, month, year, hour, minute)) {
      return {
        date: `${yyyy}-${pad2(month)}-${pad2(day)}`,
        time: `${pad2(hour)}:${pad2(minute)}`,
        minutes: hour * 60 + minute,
        collector,
        emailId: email.id,
        receivedAt: email.receivedAt,
      };
    }
  }

  // Pattern 2: Subject format "[ePonto] Marcacao: DD/MM/AAAA as HH:MM" (with optional FW:/ENC:/Fwd:)
  const subjectPattern =
    /\[?eponto\]?\s*marcacao\s*:?\s*(\d{2})\/(\d{2})\/(\d{4})\s+(?:as|a)\s+(\d{2}):(\d{2})/i;
  const subjectMatch =
    subjectNorm.match(subjectPattern) ?? bodyNorm.match(subjectPattern);
  if (subjectMatch) {
    const [, dd, mm, yyyy, hh, min] = subjectMatch;
    const day = Number(dd);
    const month = Number(mm);
    const year = Number(yyyy);
    const hour = Number(hh);
    const minute = Number(min);
    if (isValidDateTime(day, month, year, hour, minute)) {
      return {
        date: `${yyyy}-${pad2(month)}-${pad2(day)}`,
        time: `${pad2(hour)}:${pad2(minute)}`,
        minutes: hour * 60 + minute,
        collector,
        emailId: email.id,
        receivedAt: email.receivedAt,
      };
    }
  }

  return null;
}

/**
 * Extracts one or multiple e-Ponto punches from pasted free text (e.g. multiple email lines).
 */
export function parsePunchesFromText(text: string): ParsedEmailPunch[] {
  const results: ParsedEmailPunch[] = [];
  const seen = new Set<string>();

  // Scan line-by-line first so multi-line pasted logs preserve per-line collector & time
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const parsed = parseEpontoEmail({ subject: line, body: line });
    if (parsed) {
      const key = `${parsed.date}|${parsed.time}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push(parsed);
      } else if (parsed.collector) {
        const existing = results.find(
          (r) => `${r.date}|${r.time}` === key && !r.collector,
        );
        if (existing) existing.collector = parsed.collector;
      }
    }
  }

  // Fallback for single wrapped email split across lines
  if (results.length === 0) {
    const single = parseEpontoEmail({ subject: text, body: text });
    if (single) {
      results.push(single);
    }
  }

  results.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.minutes - b.minutes;
  });

  return results;
}

/**
 * Merges newly synced email punches into existing punches without duplicating
 * by emailId or by exact (date + minutes).
 */
export function mergePunches(
  existing: PunchRecord[],
  incoming: ParsedEmailPunch[],
): { merged: PunchRecord[]; addedCount: number } {
  const result = [...existing];
  let addedCount = 0;

  for (const item of incoming) {
    const byEmailId = item.emailId
      ? result.find((p) => p.emailId && p.emailId === item.emailId)
      : undefined;
    if (byEmailId) {
      if (!byEmailId.collector && item.collector) {
        byEmailId.collector = item.collector;
      }
      continue;
    }

    const byDateTime = result.find(
      (p) => p.date === item.date && p.minutes === item.minutes,
    );
    if (byDateTime) {
      // Upgrade manual record metadata if email confirms it
      if (!byDateTime.collector && item.collector) {
        byDateTime.collector = item.collector;
      }
      if (!byDateTime.emailId && item.emailId) {
        byDateTime.emailId = item.emailId;
      }
      continue;
    }

    result.push({
      id: item.emailId
        ? `email_${item.emailId}`
        : `email_${item.date}_${item.time.replace(':', '')}_${Math.random().toString(36).slice(2, 7)}`,
      date: item.date,
      time: item.time,
      minutes: item.minutes,
      collector: item.collector,
      source: 'email',
      emailId: item.emailId,
      receivedAt: item.receivedAt,
    });
    addedCount += 1;
  }

  result.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.minutes - b.minutes;
  });

  return { merged: result, addedCount };
}
