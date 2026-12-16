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
  /** Hypothetical future linear adjustment % (0 = current Lei 15.349/2026) */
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
