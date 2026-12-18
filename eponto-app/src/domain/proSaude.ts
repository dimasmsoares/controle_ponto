import { parseDateKey } from './defaults';
import { round2 } from './remunerationEngine';

export type ProSaudeBeneficiaryCategory =
  | 'titular'
  | 'dependente_legal'
  | 'filho_21_33'
  | 'pai_mae_dep_econ'
  | 'irmao_invalido'
  | 'ex_conjuge'
  | 'pai_mae_nao_dep';

export type ProSaudeDependentCategory = Exclude<
  ProSaudeBeneficiaryCategory,
  'titular'
>;

export interface ProSaudeAgeBracket {
  label: string;
  minAge: number;
  maxAge: number; // 999 for >=59
}

export const PRO_SAUDE_AGE_BRACKETS: ProSaudeAgeBracket[] = [
  { label: '< 19', minAge: 0, maxAge: 18 },
  { label: '19 a 23', minAge: 19, maxAge: 23 },
  { label: '24 a 28', minAge: 24, maxAge: 28 },
  { label: '29 a 33', minAge: 29, maxAge: 33 },
  { label: '34 a 38', minAge: 34, maxAge: 38 },
  { label: '39 a 43', minAge: 39, maxAge: 43 },
  { label: '44 a 48', minAge: 44, maxAge: 48 },
  { label: '49 a 53', minAge: 49, maxAge: 53 },
  { label: '54 a 58', minAge: 54, maxAge: 58 },
  { label: '>= 59', minAge: 59, maxAge: 999 },
];

export interface ProSaudeTableVersion {
  id: string;
  /** Display name, e.g. "Tabela Pró-Saúde 2026" */
  name: string;
  /** Effective start date YYYY-MM-DD (used for historical lookup) */
  effectiveFrom: string;
  /** Source / note */
  source?: string;
  /** 10 values matching PRO_SAUDE_AGE_BRACKETS */
  titular: number[];
  dependente_legal: number[];
  pai_mae_dep_econ: number[];
  irmao_invalido: number[];
  ex_conjuge: number[];
  pai_mae_nao_dep: number[];
  /** Tabela 2: Filhos entre 21 e 33 anos */
  filho_21_33: {
    age21to23: number;
    age24to28: number;
    age29to33: number;
  };
}

export interface ProSaudeDependent {
  id: string;
  name: string;
  category: ProSaudeDependentCategory;
  /** YYYY-MM-DD */
  birthDate: string;
}

export interface ProSaudeSettings {
  enabled: boolean;
  /** Titular birth date YYYY-MM-DD (empty if not yet configured) */
  titularBirthDate: string;
  /** Additional dependents enrolled in Pró-Saúde */
  dependents: ProSaudeDependent[];
  /** Optional extra fixed monthly charge (e.g. Mensalidade Especial) */
  extraFixedMonthly: number;
  /** Historical & future Pró-Saúde monthly contribution tables */
  tableHistory: ProSaudeTableVersion[];
}

export const PRO_SAUDE_DEPENDENT_LABELS: Record<
  ProSaudeDependentCategory,
  string
> = {
  dependente_legal: 'Dependente Legal (Cônjuge / Filho)',
  filho_21_33: 'Filho (21 a 33 anos)',
  pai_mae_dep_econ: 'Pai / Mãe Dep. Econômico',
  irmao_invalido: 'Irmão Solteiro Inválido',
  ex_conjuge: 'Ex-Cônjuge / Ex-Companheiro',
  pai_mae_nao_dep: 'Pai / Mãe Não Dependente',
};

/**
 * Tabela oficial de Contribuição Mensal – 2026 do Pró-Saúde (Câmara dos Deputados)
 * Fonte: https://prosaude.camara.leg.br/beneficiarios/tabelas/tabela-de-contribuicao-mensal-2026/
 */
export const PRO_SAUDE_TABLE_2026: ProSaudeTableVersion = {
  id: 'prosaude_2026',
  name: 'Tabela Pró-Saúde 2026',
  effectiveFrom: '2026-01-01',
  source:
    'prosaude.camara.leg.br/beneficiarios/tabelas/tabela-de-contribuicao-mensal-2026/',
  titular: [
    332.0, 365.2, 398.4, 431.6, 498.0, 564.4, 630.8, 697.2, 763.6, 830.0,
  ],
  dependente_legal: [
    166.0, 182.6, 199.2, 215.8, 249.0, 282.2, 315.4, 348.6, 381.8, 415.0,
  ],
  pai_mae_dep_econ: [
    996.0, 1095.6, 1195.2, 1294.8, 1494.0, 1693.2, 1892.4, 2091.6, 2290.8,
    2490.0,
  ],
  irmao_invalido: [
    996.0, 1095.6, 1195.2, 1294.8, 1494.0, 1693.2, 1892.4, 2091.6, 2290.8,
    2490.0,
  ],
  ex_conjuge: [
    664.0, 730.4, 796.8, 863.2, 996.0, 1128.8, 1261.6, 1394.4, 1527.2, 1660.0,
  ],
  pai_mae_nao_dep: [
    2705.7, 2976.27, 3246.84, 3517.4, 4058.54, 4599.68, 5140.82, 5681.96,
    6223.1, 6764.24,
  ],
  filho_21_33: {
    age21to23: 849.78,
    age24to28: 898.27,
    age29to33: 941.23,
  },
};

export function createDefaultProSaudeSettings(): ProSaudeSettings {
  return {
    enabled: true,
    titularBirthDate: '',
    dependents: [],
    extraFixedMonthly: 0,
    tableHistory: [PRO_SAUDE_TABLE_2026],
  };
}

/**
 * Calculates completed age in years on `referenceDateKey` (YYYY-MM-DD).
 */
export function calculateAgeOnDate(
  birthDateKey: string,
  referenceDateKey: string,
): number | null {
  if (!birthDateKey || !/^\d{4}-\d{2}-\d{2}$/.test(birthDateKey)) return null;
  const b = parseDateKey(birthDateKey);
  const r = parseDateKey(referenceDateKey);
  let age = r.getFullYear() - b.getFullYear();
  const monthDiff = r.getMonth() - b.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && r.getDate() < b.getDate())) {
    age -= 1;
  }
  return Math.max(0, age);
}

export function getAgeBracketIndex(age: number): number {
  const safeAge = Math.max(0, Math.floor(age));
  for (let i = 0; i < PRO_SAUDE_AGE_BRACKETS.length; i += 1) {
    const b = PRO_SAUDE_AGE_BRACKETS[i];
    if (safeAge >= b.minAge && safeAge <= b.maxAge) return i;
  }
  return PRO_SAUDE_AGE_BRACKETS.length - 1;
}

/**
 * Picks the most recent Pró-Saúde table whose `effectiveFrom <= referenceDateKey`.
 * Falls back to the earliest table in history or the built-in 2026 table.
 */
export function resolveProSaudeTableForDate(
  tableHistory: ProSaudeTableVersion[] | undefined,
  referenceDateKey: string,
): ProSaudeTableVersion {
  const list =
    tableHistory && tableHistory.length > 0
      ? [...tableHistory].sort((a, b) =>
          a.effectiveFrom.localeCompare(b.effectiveFrom),
        )
      : [PRO_SAUDE_TABLE_2026];

  let chosen = list[0];
  for (const t of list) {
    if (t.effectiveFrom <= referenceDateKey) {
      chosen = t;
    }
  }
  return chosen;
}

export function lookupProSaudeFee(
  table: ProSaudeTableVersion,
  category: ProSaudeBeneficiaryCategory,
  age: number,
): { value: number; bracketLabel: string } {
  if (category === 'filho_21_33') {
    if (age <= 23) {
      return { value: table.filho_21_33.age21to23, bracketLabel: '21 a 23' };
    }
    if (age <= 28) {
      return { value: table.filho_21_33.age24to28, bracketLabel: '24 a 28' };
    }
    return { value: table.filho_21_33.age29to33, bracketLabel: '29 a 33' };
  }

  const idx = getAgeBracketIndex(age);
  const bracket = PRO_SAUDE_AGE_BRACKETS[idx];
  const arr = table[category];
  return {
    value: arr[idx] ?? 0,
    bracketLabel: bracket.label,
  };
}

export interface ProSaudeCalculationResult {
  enabled: boolean;
  tableUsed: ProSaudeTableVersion;
  titularAge: number | null;
  titularBracket: string | null;
  titularValue: number;
  dependentItems: Array<{
    id: string;
    name: string;
    category: ProSaudeDependentCategory;
    age: number | null;
    bracket: string | null;
    value: number;
  }>;
  dependentsTotal: number;
  extraFixedMonthly: number;
  totalMonthly: number;
}

export function calculateProSaudeMonthly(
  settings: ProSaudeSettings | undefined,
  referenceDateKey: string,
): ProSaudeCalculationResult {
  const safe = settings ?? createDefaultProSaudeSettings();
  const tableUsed = resolveProSaudeTableForDate(
    safe.tableHistory,
    referenceDateKey,
  );

  if (!safe.enabled) {
    return {
      enabled: false,
      tableUsed,
      titularAge: calculateAgeOnDate(safe.titularBirthDate, referenceDateKey),
      titularBracket: null,
      titularValue: 0,
      dependentItems: [],
      dependentsTotal: 0,
      extraFixedMonthly: 0,
      totalMonthly: 0,
    };
  }

  const titularAge = calculateAgeOnDate(
    safe.titularBirthDate,
    referenceDateKey,
  );
  let titularValue = 0;
  let titularBracket: string | null = null;
  if (titularAge !== null) {
    const res = lookupProSaudeFee(tableUsed, 'titular', titularAge);
    titularValue = res.value;
    titularBracket = res.bracketLabel;
  }

  const dependentItems = (safe.dependents ?? []).map((dep) => {
    const age = calculateAgeOnDate(dep.birthDate, referenceDateKey);
    if (age === null) {
      return {
        id: dep.id,
        name: dep.name,
        category: dep.category,
        age: null,
        bracket: null,
        value: 0,
      };
    }
    const res = lookupProSaudeFee(tableUsed, dep.category, age);
    return {
      id: dep.id,
      name: dep.name,
      category: dep.category,
      age,
      bracket: res.bracketLabel,
      value: res.value,
    };
  });

  const dependentsTotal = round2(
    dependentItems.reduce((acc, item) => acc + item.value, 0),
  );
  const extraFixedMonthly = Math.max(0, round2(safe.extraFixedMonthly || 0));
  const totalMonthly = round2(titularValue + dependentsTotal + extraFixedMonthly);

  return {
    enabled: true,
    tableUsed,
    titularAge,
    titularBracket,
    titularValue,
    dependentItems,
    dependentsTotal,
    extraFixedMonthly,
    totalMonthly,
  };
}

/**
 * Creates a new historical/future Pró-Saúde table version by applying a percentage adjustment
 * over an existing base table (preserving all previous versions in history).
 */
export function createAdjustedProSaudeTable(
  base: ProSaudeTableVersion,
  name: string,
  effectiveFrom: string,
  percentIncrease: number,
): ProSaudeTableVersion {
  const mult = 1 + percentIncrease / 100;
  const scale = (arr: number[]) => arr.map((v) => round2(v * mult));
  return {
    id: `prosaude_${effectiveFrom.replace(/-/g, '')}_${Date.now()}`,
    name: name.trim() || `Tabela Pró-Saúde (${effectiveFrom.slice(0, 4)})`,
    effectiveFrom,
    source: `Reajuste ${percentIncrease >= 0 ? '+' : ''}${percentIncrease.toFixed(1).replace('.', ',')}% sobre ${base.name}`,
    titular: scale(base.titular),
    dependente_legal: scale(base.dependente_legal),
    pai_mae_dep_econ: scale(base.pai_mae_dep_econ),
    irmao_invalido: scale(base.irmao_invalido),
    ex_conjuge: scale(base.ex_conjuge),
    pai_mae_nao_dep: scale(base.pai_mae_nao_dep),
    filho_21_33: {
      age21to23: round2(base.filho_21_33.age21to23 * mult),
      age24to28: round2(base.filho_21_33.age24to28 * mult),
      age29to33: round2(base.filho_21_33.age29to33 * mult),
    },
  };
}
