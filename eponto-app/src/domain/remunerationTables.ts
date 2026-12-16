import {
  CareerRole,
  FcLevel,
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
    reajustePercent: 0,
    monthKind: 'normal',
    tetoConstitucional: TETO_CONSTITUCIONAL_2026,
  };
}
