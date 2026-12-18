import {
  CareerRole,
  FcLevel,
  Pl6339Stage,
  Pl6339StageInfo,
  RemunerationSimulatorInput,
} from './remunerationTypes';

/**
 * Lei nº 15.349, de 17 de fevereiro de 2026 (DOU 18/02/2026)
 * Anexo Único — Tabela I: Vencimentos Básicos da Carreira Legislativa (em R$)
 */
export const VENCIMENTO_BASICO_2026: Record<
  CareerRole,
  Array<{ padrao: number; classe: 'A' | 'B' | 'Especial'; valor: number }>
> = {
  analista_legislativo: [
    { padrao: 1, classe: 'A', valor: 14008.22 },
    { padrao: 2, classe: 'A', valor: 14498.51 },
    { padrao: 3, classe: 'A', valor: 15005.96 },
    { padrao: 4, classe: 'A', valor: 15531.16 },
    { padrao: 5, classe: 'B', valor: 16074.75 },
    { padrao: 6, classe: 'B', valor: 16637.37 },
    { padrao: 7, classe: 'B', valor: 17219.68 },
    { padrao: 8, classe: 'B', valor: 17822.37 },
    { padrao: 9, classe: 'Especial', valor: 18446.15 },
    { padrao: 10, classe: 'Especial', valor: 19091.77 },
  ],
  tecnico_legislativo: [
    { padrao: 1, classe: 'A', valor: 8825.18 },
    { padrao: 2, classe: 'A', valor: 9279.04 },
    { padrao: 3, classe: 'A', valor: 9753.87 },
    { padrao: 4, classe: 'A', valor: 10405.88 },
    { padrao: 5, classe: 'B', valor: 11091.58 },
    { padrao: 6, classe: 'B', valor: 11812.53 },
    { padrao: 7, classe: 'B', valor: 12570.37 },
    { padrao: 8, classe: 'B', valor: 13366.78 },
    { padrao: 9, classe: 'Especial', valor: 14388.00 },
    { padrao: 10, classe: 'Especial', valor: 15464.33 },
  ],
};

/** Art. 4º Lei 15.349/2026: GAL = 0,74 * Vencimento Básico */
export const GAL_FACTOR_2026 = 0.74;

/** Art. 4º §1º Lei 15.349/2026: Acréscimo GAL Consultoria = 0,50 * maior VB do cargo */
export const GAL_CONSULTORIA_FACTOR_2026 = 0.50;

/** VPI (Vantagem Pecuniária Individual — Tabela Oficial Câmara Anexo II) */
export const VPI_VALUE = 59.87;

/** Anexo IV Oficial Câmara dos Deputados (vigência 18/02/2026, Lei 15.349/2026) */
export const FC_VALUES_2026: Record<FcLevel, { label: string; valor: number }> = {
  NONE: { label: 'Sem FC', valor: 0 },
  'FC-1': { label: 'FC-1', valor: 5063.35 },
  'FC-2': { label: 'FC-2', valor: 6944.01 },
  'FC-3': { label: 'FC-3', valor: 9692.68 },
  'FC-4': { label: 'FC-4', valor: 10994.70 },
  'FC-5': { label: 'FC-5', valor: 11862.69 },
  'FC-6': { label: 'FC-6', valor: 13642.09 },
  'CNE-09': { label: 'CNE-09 (Efetivo)', valor: 5063.35 },
  'CNE-07': { label: 'CNE-07 (Efetivo)', valor: 9692.68 },
};

/**
 * Projeto de Lei nº 6.339/2026 (Apresentação: 16/12/2026 - Mesa)
 * Anexo Único — Tabela V (Vigência a partir de 01/02/2027)
 * Art. 2º: Aplica-se o § 2º do art. 8º da Lei nº 12.777/2012 (55% vencimento + 100% representação mensal)
 * sendo a representação mensal igual ao vencimento (Art. 2º § 1º), logo retribuição FC = 1,55 × vencimento CD.
 * Correlação Art. 2º: FC-1=CD-07, FC-2=CD-10, FC-3=CD-13, FC-4=CD-15, FC-5=CD-17, FC-6=CD-20.
 */
export const PL6339_FC_CORRELATION: Record<
  FcLevel,
  { cdLevel: string | null; vencimentoTabelaV2027: number }
> = {
  NONE: { cdLevel: null, vencimentoTabelaV2027: 0 },
  'FC-1': { cdLevel: 'CD-07', vencimentoTabelaV2027: 5201.37 },
  'FC-2': { cdLevel: 'CD-10', vencimentoTabelaV2027: 6925.52 },
  'FC-3': { cdLevel: 'CD-13', vencimentoTabelaV2027: 9799.12 },
  'FC-4': { cdLevel: 'CD-15', vencimentoTabelaV2027: 12097.99 },
  'FC-5': { cdLevel: 'CD-17', vencimentoTabelaV2027: 14396.87 },
  'FC-6': { cdLevel: 'CD-20', vencimentoTabelaV2027: 17845.18 },
  'CNE-09': { cdLevel: 'CD-07', vencimentoTabelaV2027: 5201.37 },
  'CNE-07': { cdLevel: 'CD-13', vencimentoTabelaV2027: 9799.12 },
};

/** Fator de retribuição FC sobre vencimento CD (55% venc. + 100% rep. mensal = 1,55) */
export const PL6339_FC_VENCIMENTO_RATIO = 0.55;
export const PL6339_FC_REPRESENTACAO_RATIO = 1.0;

/** Parcela anual cumulativa prevista no Art. 1º do PL nº 6.339/2026 */
export const PL6339_ANNUAL_STEP_RATE = 0.05;

export const PL6339_STAGES: Pl6339StageInfo[] = [
  {
    stage: 'none',
    year: 2026,
    shortLabel: 'Atual 2026',
    chipSubLabel: 'Lei 15.349',
    title: 'Vigente (Lei 15.349/2026)',
    effectiveLabel: 'Vigência atual (2026)',
    careerSteps: 0,
    useTabelaV: false,
    tabelaVSteps: 0,
    careerPercentLabel: 'Base 2026',
    fcPercentLabel: 'Anexo IV atual',
  },
  {
    stage: '2027',
    year: 2027,
    shortLabel: '2027',
    chipSubLabel: '+5% / Tab. V',
    title: 'PL 6339/2026 — 1ª Parcela (2027)',
    effectiveLabel: 'Publicação (+5%) • FCs Tab. V em 01/02/2027',
    careerSteps: 1,
    useTabelaV: true,
    tabelaVSteps: 0,
    careerPercentLabel: '+5,00%',
    fcPercentLabel: 'Nova Tab. V (Fev/27)',
  },
  {
    stage: '2028',
    year: 2028,
    shortLabel: '2028',
    chipSubLabel: '+10,25%',
    title: 'PL 6339/2026 — 2ª Parcela (Jan/2028)',
    effectiveLabel: 'A partir de 01/01/2028 (Art. 1º, II)',
    careerSteps: 2,
    useTabelaV: true,
    tabelaVSteps: 1,
    careerPercentLabel: '+10,25%',
    fcPercentLabel: 'Tab. V +5,00%',
  },
  {
    stage: '2029',
    year: 2029,
    shortLabel: '2029',
    chipSubLabel: '+15,76%',
    title: 'PL 6339/2026 — 3ª Parcela (Jan/2029)',
    effectiveLabel: 'A partir de 01/01/2029 (Art. 1º, III)',
    careerSteps: 3,
    useTabelaV: true,
    tabelaVSteps: 2,
    careerPercentLabel: '+15,76%',
    fcPercentLabel: 'Tab. V +10,25%',
  },
  {
    stage: '2030',
    year: 2030,
    shortLabel: '2030',
    chipSubLabel: '+21,55%',
    title: 'PL 6339/2026 — 4ª Parcela (Jan/2030)',
    effectiveLabel: 'A partir de 01/01/2030 (Art. 1º, IV)',
    careerSteps: 4,
    useTabelaV: true,
    tabelaVSteps: 3,
    careerPercentLabel: '+21,55%',
    fcPercentLabel: 'Tab. V +15,76%',
  },
];

export function getPl6339StageInfo(stage: Pl6339Stage | undefined): Pl6339StageInfo {
  return PL6339_STAGES.find((s) => s.stage === stage) ?? PL6339_STAGES[0];
}

export function getPl6339StageForYear(year: number): Pl6339Stage {
  if (year <= 2026) return 'none';
  if (year === 2027) return '2027';
  if (year === 2028) return '2028';
  if (year === 2029) return '2029';
  return '2030';
}

/** Teto Constitucional (Subsídio Ministro STF vigente em 2026) */
export const TETO_CONSTITUCIONAL_2026 = 46366.19;

/** Teto RGPS / INSS 2026 (Portaria Interministerial MPS/MF 2026) */
export const TETO_RGPS_2026 = 8475.55;

/**
 * Tabela Progressiva RPPS União 2026 (EC 103/2019 atualizada pelo reajuste RGPS 2026)
 * Para RPC (pós-2013), a base para no Teto RGPS (R$ 8.475,55 -> R$ 988,07).
 */
export const RPPS_BRACKETS_2026: Array<{ upTo: number; rate: number }> = [
  { upTo: 1621.00, rate: 0.075 },
  { upTo: 2902.84, rate: 0.09 },
  { upTo: 4354.27, rate: 0.12 },
  { upTo: 8475.55, rate: 0.14 },
  { upTo: 14514.30, rate: 0.145 },
  { upTo: 29028.59, rate: 0.165 },
  { upTo: 56605.73, rate: 0.19 },
  { upTo: Infinity, rate: 0.22 },
];

/**
 * Tabela Progressiva Mensal IRRF 2026 (Receita Federal)
 * Validada no centavo contra o contracheque real de Nov/2026 (parcela R$ 908,73, dep. R$ 189,59).
 */
export const IRRF_BRACKETS_2026: Array<{
  upTo: number;
  rate: number;
  deduction: number;
}> = [
  { upTo: 2428.80, rate: 0.0, deduction: 0.0 },
  { upTo: 2826.65, rate: 0.075, deduction: 182.16 },
  { upTo: 3751.05, rate: 0.15, deduction: 394.16 },
  { upTo: 4664.68, rate: 0.225, deduction: 675.49 },
  { upTo: Infinity, rate: 0.275, deduction: 908.73 },
];

export const IRRF_DEPENDENT_DEDUCTION_2026 = 189.59;

export const DEFAULT_SERVER_IDENTIFIER = 'Analista Legislativo 73017';

/**
 * Pre-calibrated to match the user's actual Nov/2026 Câmara payslip
 * ("Analista Legislativo 73017", Padrão 3, GDAE 40%, AQ 24%, FC-1, Funpresp 7.5%, 1 dependent).
 */
export function createDefaultSimulatorInput(): RemunerationSimulatorInput {
  return {
    cargo: 'analista_legislativo',
    padrao: 3,
    gdaePercent: 40,
    adicionalEspecializacaoPercent: 24,
    consultoriaExtra: false,
    fcLevel: 'FC-1',
    previdenciaRegime: 'rpc_funpresp',
    funprespRatePercent: 7.5,
    funprespFacultativaPercent: 0,
    includeFcInFunpresp: false,
    irrfDependents: 1,
    auxilios: 3225.36,
    outrasEventuais: 0,
    abonoPermanencia: false,
    pl6339Stage: 'none',
    reajustePercent: 0,
    monthKind: 'normal',
    tetoConstitucional: TETO_CONSTITUCIONAL_2026,
  };
}
