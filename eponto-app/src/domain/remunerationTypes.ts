export type CareerRole = 'analista_legislativo' | 'tecnico_legislativo';

export type FcLevel =
  | 'NONE'
  | 'FC-1'
  | 'FC-2'
  | 'FC-3'
  | 'FC-4'
  | 'FC-5'
  | 'FC-6'
  | 'CNE-07'
  | 'CNE-09';

export type PrevidenciaRegime = 'rpc_funpresp' | 'rpps_integral';

export type SimulationMonthKind = 'normal' | 'ferias' | 'decimo_adiantamento' | 'decimo_final';

/**
 * Stages of Projeto de Lei nº 6.339/2026 (altera Lei nº 15.349/2026):
 * - 'none': Tabela vigente 2026 (Lei 15.349/2026)
 * - '2027': Art. 1º I (+5% Tabela I) + Art. 2º (Nova Tabela V FCs em 01/02/2027)
 * - '2028': Art. 1º II (+5% cum. Tabela I = +10,25%; +5% Tabela V)
 * - '2029': Art. 1º III (+5% cum. Tabela I = +15,76%; +10,25% Tabela V)
 * - '2030': Art. 1º IV (+5% cum. Tabela I = +21,55%; +15,76% Tabela V)
 */
export type Pl6339Stage = 'none' | '2027' | '2028' | '2029' | '2030';

export interface Pl6339StageInfo {
  stage: Pl6339Stage;
  year: number;
  shortLabel: string;
  chipSubLabel: string;
  title: string;
  effectiveLabel: string;
  /** Number of compounded +5% steps on Tabelas I, II e IV (Art. 1º §1º) */
  careerSteps: number;
  /** Whether Tabela V (Art. 2º, vigência 01/02/2027) applies to FC-1..FC-6 */
  useTabelaV: boolean;
  /** Number of compounded +5% steps on Tabela V (Art. 1º §2º: incisos II a IV) */
  tabelaVSteps: number;
  careerPercentLabel: string;
  fcPercentLabel: string;
}

export interface RemunerationSimulatorInput {
  cargo: CareerRole;
  /** 1..10 */
  padrao: number;
  /** 40..100 (% over max VB of cargo, Art. 3º Lei 15.349/2026) */
  gdaePercent: number;
  /** 0..30 (% over max VB of cargo, Art. 5º Lei 15.349/2026) */
  adicionalEspecializacaoPercent: number;
  /** Consultoria GAL extra (+0.50 * VB_max, Art. 4º §1º) */
  consultoriaExtra: boolean;
  /** Função Comissionada or CNE (opção efetivo) */
  fcLevel: FcLevel;
  /** Previdência regime */
  previdenciaRegime: PrevidenciaRegime;
  /** Funpresp-Exe rate over (base - RGPS cap): 0, 7.5, 8.0 or 8.5 */
  funprespRatePercent: number;
  /** Optional Funpresp facultativa % over base */
  funprespFacultativaPercent: number;
  /** Whether FC is included in Funpresp contribution base */
  includeFcInFunpresp: boolean;
  /** Number of IRRF dependents (R$ 189.59 each) */
  irrfDependents: number;
  /** Monthly tax-free allowances (auxílio-alimentação + pré-escolar + saúde) */
  auxilios: number;
  /** Extra taxable earnings (noturna, substituição, eventuais) */
  outrasEventuais: number;
  /** Abono de permanência (refunds RPPS contribution) */
  abonoPermanencia: boolean;
  /** Selected PL nº 6.339/2026 readjustment stage ('none' = current 2026 law) */
  pl6339Stage: Pl6339Stage;
  /** Hypothetical additional linear adjustment % (stacks on top of selected table) */
  reajustePercent: number;
  /** Month type (normal, férias 1/3, 13º adiantamento, 13º final) */
  monthKind: SimulationMonthKind;
  /** Constitutional ceiling (STF subsidy, default R$ 46.366,19) */
  tetoConstitucional: number;
}

export interface RemunerationSimulationResult {
  // Breakdown of fixed remuneration
  vencimentoBasico: number;
  gal: number;
  galConsultoria: number;
  gdae: number;
  vpi: number;
  remuneracaoFixa: number;
  // Additional taxable earnings
  adicionalEspecializacao: number;
  funcaoComissionada: number;
  outrasEventuais: number;
  tercoFerias: number;
  gratificacaoNatalina: number;
  abonoPermanenciaValor: number;
  // Totals before deductions
  brutoTributavel: number;
  redutorConstitucional: number;
  // Mandatory deductions
  rpps: number;
  funpresp: number;
  previdenciaTotal: number;
  baseIrrf: number;
  irrf: number;
  irrfDecimo: number;
  // Net values
  liquidoAposDescontos: number;
  auxilios: number;
  totalRecebidoComAuxilios: number;
  // Effective tax/deduction rates
  aliquotaEfetivaIrrf: number;
  aliquotaEfetivaTotal: number;
}

export interface PayslipSheetRow {
  cargoIndividualizado: string;
  grupoFuncional: string;
  folhaPagamento: string;
  anoIngresso: string;
  remuneracaoFixa: number;
  vantagensPessoais: number;
  funcaoComissionada: number;
  gratificacaoNatalina: number;
  feriasTerco: number;
  outrasEventuais: number;
  abonoPermanencia: number;
  redutorConstitucional: number;
  contribuicaoPrevidenciaria: number;
  impostoRenda: number;
  remuneracaoAposDescontos: number;
  diarias: number;
  auxilios: number;
  vantagensIndenizatorias: number;
}

export interface MonthlyPayslipRecord {
  /** YYYY-MM */
  monthKey: string;
  year: number;
  month: number;
  serverIdentifier: string;
  sourceUrl: string;
  fetchedAt: string;
  /** Individual rows (e.g. Normal + Adiantamento 13º + Suplementar) */
  sheets: PayslipSheetRow[];
  /** Consolidated sum across all sheets in the month */
  totals: PayslipSheetRow;
  /** liquidoAposDescontos + diarias + auxilios + vantagensIndenizatorias */
  totalRecebido: number;
}

export interface RemunerationPersistedState {
  serverIdentifier: string;
  simulator: RemunerationSimulatorInput;
  /** Cached monthly payslips keyed by YYYY-MM */
  payslipsByMonth: Record<string, MonthlyPayslipRecord>;
}
