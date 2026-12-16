import AsyncStorage from '@react-native-async-storage/async-storage';
import { pad2 } from '../domain/defaults';
import {
  parseCamaraRemunerationCsv,
  round2,
  sumPayslipSheets,
} from '../domain/remunerationEngine';
import {
  createDefaultSimulatorInput,
  DEFAULT_SERVER_IDENTIFIER,
} from '../domain/remunerationTables';
import {
  MonthlyPayslipRecord,
  RemunerationPersistedState,
} from '../domain/remunerationTypes';

const STORAGE_KEY = '@eponto/remuneration_v1';
const BASE_URL =
  'https://www2.camara.leg.br/transparencia/recursos-humanos/remuneracao/relatorios-consolidados-por-ano-e-mes';

const MONTH_SLUGS: Array<{ month: number; name: string; slug: string }> = [
  { month: 1, name: 'Janeiro', slug: 'janeiro' },
  { month: 2, name: 'Fevereiro', slug: 'fevereiro' },
  { month: 3, name: 'Março', slug: 'marco' },
  { month: 4, name: 'Abril', slug: 'abril' },
  { month: 5, name: 'Maio', slug: 'maio' },
  { month: 6, name: 'Junho', slug: 'junho' },
  { month: 7, name: 'Julho', slug: 'julho' },
  { month: 8, name: 'Agosto', slug: 'agosto' },
  { month: 9, name: 'Setembro', slug: 'setembro' },
  { month: 10, name: 'Outubro', slug: 'outubro' },
  { month: 11, name: 'Novembro', slug: 'novembro' },
  { month: 12, name: 'Dezembro', slug: 'dezembro' },
];

export interface AvailableMonthCsv {
  year: number;
  month: number;
  monthKey: string;
  label: string;
  url: string;
}

/**
 * Decodes an ArrayBuffer as ISO-8859-1 / Latin-1 without relying on TextDecoder('latin1')
 * (Hermes in React Native only guarantees UTF-8 in TextDecoder).
 */
function decodeLatin1(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 16384;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const end = Math.min(i + chunkSize, bytes.length);
    const slice = bytes.subarray(i, end);
    let str = '';
    for (let j = 0; j < slice.length; j += 1) {
      str += String.fromCharCode(slice[j]);
    }
    parts.push(str);
  }
  return parts.join('');
}

function detectMonthFromUrl(url: string): number | null {
  const lower = url.toLowerCase();
  for (const m of MONTH_SLUGS) {
    if (
      lower.includes(`/${m.slug}-`) ||
      lower.includes(`/${m.slug}_`) ||
      lower.includes(m.slug)
    ) {
      return m.month;
    }
  }
  return null;
}

/**
 * Scrapes the official Câmara dos Deputados Transparency page for a given year
 * to discover all published monthly CSV URLs.
 */
export async function fetchAvailableMonthsForYear(
  year: number,
): Promise<AvailableMonthCsv[]> {
  const pageUrl = `${BASE_URL}/${year}`;
  const res = await fetch(pageUrl, {
    headers: { Accept: 'text/html' },
  });
  if (!res.ok) {
    throw new Error(`Erro HTTP ${res.status} ao consultar o portal da Câmara (${year}).`);
  }
  const html = await res.text();
  const hrefRegex = /href=["']([^"']*csv[^"']*)["']/gi;
  const foundByMonth = new Map<number, AvailableMonthCsv>();

  let match: RegExpExecArray | null;
  while ((match = hrefRegex.exec(html)) !== null) {
    let href = match[1].trim();
    if (!href) continue;
    if (href.startsWith('/')) {
      href = `https://www2.camara.leg.br${href}`;
    }
    if (!href.includes('relatorios-consolidados-por-ano-e-mes')) continue;
    if (!href.includes(`/${year}/`)) continue;

    const month = detectMonthFromUrl(href);
    if (!month) continue;
    // Prefer non-".lixeira" URL if both exist
    const existing = foundByMonth.get(month);
    if (existing && !existing.url.includes('.lixeira')) continue;

    const meta = MONTH_SLUGS[month - 1];
    foundByMonth.set(month, {
      year,
      month,
      monthKey: `${year}-${pad2(month)}`,
      label: `${meta.name}/${year}`,
      url: href,
    });
  }

  return Array.from(foundByMonth.values()).sort((a, b) => a.month - b.month);
}

/**
 * Downloads a single monthly CSV from Câmara Transparency and extracts the server's payslip.
 * Returns null if the server does not appear in that month's file.
 */
export async function fetchMonthlyPayslip(
  item: AvailableMonthCsv,
  serverIdentifier: string,
): Promise<MonthlyPayslipRecord | null> {
  const res = await fetch(item.url, {
    headers: { Accept: 'text/csv,text/plain,*/*' },
  });
  if (!res.ok) {
    throw new Error(`Erro HTTP ${res.status} ao baixar ${item.label}.`);
  }

  const buffer = await res.arrayBuffer();
  const csvText = decodeLatin1(buffer);

  // Guard against HTML wrapper instead of CSV
  if (csvText.slice(0, 200).toLowerCase().includes('<html')) {
    throw new Error(`Arquivo de ${item.label} não está em formato CSV direto.`);
  }

  const sheets = parseCamaraRemunerationCsv(csvText, serverIdentifier);
  if (sheets.length === 0) {
    return null;
  }

  const totals = sumPayslipSheets(sheets);
  const totalRecebido = round2(
    totals.remuneracaoAposDescontos +
      totals.diarias +
      totals.auxilios +
      totals.vantagensIndenizatorias,
  );

  return {
    monthKey: item.monthKey,
    year: item.year,
    month: item.month,
    serverIdentifier: totals.cargoIndividualizado || serverIdentifier,
    sourceUrl: item.url,
    fetchedAt: new Date().toISOString(),
    sheets,
    totals,
    totalRecebido,
  };
}

export async function loadRemunerationState(): Promise<RemunerationPersistedState> {
  const defaultState: RemunerationPersistedState = {
    serverIdentifier: DEFAULT_SERVER_IDENTIFIER,
    simulator: createDefaultSimulatorInput(),
    payslipsByMonth: {},
  };

  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState;
    const parsed = JSON.parse(raw) as Partial<RemunerationPersistedState>;
    return {
      serverIdentifier: parsed.serverIdentifier || DEFAULT_SERVER_IDENTIFIER,
      simulator: {
        ...defaultState.simulator,
        ...(parsed.simulator ?? {}),
      },
      payslipsByMonth: parsed.payslipsByMonth ?? {},
    };
  } catch {
    return defaultState;
  }
}

export async function saveRemunerationState(
  state: RemunerationPersistedState,
): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
