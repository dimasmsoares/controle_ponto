import {
  FC_VALUES_2026,
  GAL_CONSULTORIA_FACTOR_2026,
  GAL_FACTOR_2026,
  IRRF_BRACKETS_2026,
  IRRF_DEPENDENT_DEDUCTION_2026,
  RPPS_BRACKETS_2026,
  TETO_RGPS_2026,
  VENCIMENTO_BASICO_2026,
  VPI_VALUE,
} from './remunerationTables';
import {
  CareerRole,
  PayslipSheetRow,
  RemunerationSimulationResult,
  RemunerationSimulatorInput,
} from './remunerationTypes';

export function round2(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

export function trunc2(v: number): number {
  return Math.trunc((v + 1e-9) * 100) / 100;
}

export function formatBRL(value: number, signed = false): string {
  const abs = Math.abs(value);
  const fixed = abs.toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const withDots = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const prefix = value < -0.004 ? '-R$ ' : signed && value > 0.004 ? '+R$ ' : 'R$ ';
  return `${prefix}${withDots},${decPart}`;
}

export function getCargoMaxVB(cargo: CareerRole): number {
  const table = VENCIMENTO_BASICO_2026[cargo];
  return table[table.length - 1].valor;
}

export function getCargoPadraoInfo(cargo: CareerRole, padrao: number) {
  const table = VENCIMENTO_BASICO_2026[cargo];
  const clamped = Math.max(1, Math.min(table.length, Math.round(padrao)));
  return table[clamped - 1];
}

/**
 * Progressive RPPS contribution (EC 103/2019).
 * Uses 2-decimal per-bracket truncation matching Câmara's folha calculation.
 */
export function calculateRpps(
  base: number,
  cappedToRgps: boolean,
): number {
  if (base <= 0) return 0;
  const effectiveBase = cappedToRgps ? Math.min(base, TETO_RGPS_2026) : base;
  let total = 0;
  let prevLimit = 0;

  for (const bracket of RPPS_BRACKETS_2026) {
    if (effectiveBase <= prevLimit) break;
    const upper = Math.min(effectiveBase, bracket.upTo);
    const slice = Math.max(0, upper - prevLimit);
    total += trunc2(slice * bracket.rate);
    prevLimit = bracket.upTo;
  }

  return round2(total);
}

/**
 * Monthly progressive IRRF calculation (2026 Receita Federal table).
 */
export function calculateIrrf(baseIrrf: number): number {
  if (baseIrrf <= 0) return 0;
  for (const b of IRRF_BRACKETS_2026) {
    if (baseIrrf <= b.upTo) {
      return Math.max(0, round2(baseIrrf * b.rate - b.deduction));
    }
  }
  return 0;
}

/**
 * Simulates a Câmara dos Deputados payslip under Lei nº 15.349/2026.
 */
export function simulateRemuneration(
  input: RemunerationSimulatorInput,
): RemunerationSimulationResult {
  const mult = 1 + (input.reajustePercent || 0) / 100;
  const padraoInfo = getCargoPadraoInfo(input.cargo, input.padrao);
  const vbMax = round2(getCargoMaxVB(input.cargo) * mult);
  const vencimentoBasico = round2(padraoInfo.valor * mult);

  const gal = round2(vencimentoBasico * GAL_FACTOR_2026);
  const galConsultoria = input.consultoriaExtra
    ? round2(vbMax * GAL_CONSULTORIA_FACTOR_2026)
    : 0;

  const gdaePct = Math.max(40, Math.min(100, input.gdaePercent));
  const gdae = round2((vbMax * gdaePct) / 100);
  const vpi = VPI_VALUE;

  const remuneracaoFixa = round2(vencimentoBasico + gal + galConsultoria + gdae + vpi);

  const aqPct = Math.max(0, Math.min(30, input.adicionalEspecializacaoPercent));
  const adicionalEspecializacao = round2((vbMax * aqPct) / 100);

  const fcBase = FC_VALUES_2026[input.fcLevel]?.valor ?? 0;
  const funcaoComissionada = round2(fcBase * mult);

  const outrasEventuais = Math.max(0, round2(input.outrasEventuais || 0));

  // Constitutional ceiling check on permanent remuneration (Fixa + AQ; Câmara treats FC separately in observed sheet)
  const permanentBase = round2(remuneracaoFixa + adicionalEspecializacao);
  const teto = input.tetoConstitucional > 0 ? input.tetoConstitucional : Infinity;
  const redutorConstitucional =
    permanentBase > teto ? round2(permanentBase - teto) : 0;

  // Base remuneratória regular (para 1/3 férias e 13º)
  const baseMensalRegular = round2(
    remuneracaoFixa + adicionalEspecializacao + funcaoComissionada - redutorConstitucional,
  );

  // Month-specific extras
  const tercoFerias =
    input.monthKind === 'ferias' ? round2(baseMensalRegular / 3) : 0;

  let gratificacaoNatalina = 0;
  let irrfDecimo = 0;
  if (input.monthKind === 'decimo_adiantamento') {
    gratificacaoNatalina = round2(baseMensalRegular / 2);
  } else if (input.monthKind === 'decimo_final') {
    gratificacaoNatalina = round2(baseMensalRegular / 2);
  }

  // Previdência (RPPS + Funpresp)
  const prevBaseFixa = Math.max(0, round2(remuneracaoFixa + adicionalEspecializacao - redutorConstitucional));
  const prevBaseComFc = input.includeFcInFunpresp
    ? round2(prevBaseFixa + funcaoComissionada)
    : prevBaseFixa;

  let rpps = 0;
  let funpresp = 0;

  if (input.previdenciaRegime === 'rpc_funpresp') {
    rpps = calculateRpps(prevBaseFixa, true);
    const excessOverCap = Math.max(0, round2(prevBaseComFc - TETO_RGPS_2026));
    const patRate = Math.max(0, Math.min(8.5, input.funprespRatePercent)) / 100;
    const facRate = Math.max(0, Math.min(20, input.funprespFacultativaPercent || 0)) / 100;
    funpresp = round2(excessOverCap * patRate + prevBaseComFc * facRate);
  } else {
    rpps = calculateRpps(prevBaseFixa, false);
    funpresp = 0;
  }

  const previdenciaTotal = round2(rpps + funpresp);
  const abonoPermanenciaValor = input.abonoPermanencia ? rpps : 0;

  // Taxable gross for normal monthly IRRF (13º has exclusive taxation at source in Dec)
  const brutoTributavelMensal = round2(
    remuneracaoFixa +
      adicionalEspecializacao +
      funcaoComissionada +
      outrasEventuais +
      tercoFerias +
      abonoPermanenciaValor -
      redutorConstitucional,
  );

  const depDeduction = round2(
    Math.max(0, Math.round(input.irrfDependents || 0)) * IRRF_DEPENDENT_DEDUCTION_2026,
  );

  const baseIrrf = Math.max(0, round2(brutoTributavelMensal - previdenciaTotal - depDeduction));
  const irrf = calculateIrrf(baseIrrf);

  // Exclusive IRRF + Previdência on 13º (2ª parcela, taxed over full 13º)
  let prevDecimo = 0;
  if (input.monthKind === 'decimo_final') {
    prevDecimo =
      input.previdenciaRegime === 'rpc_funpresp'
        ? round2(
            calculateRpps(prevBaseFixa, true) +
              Math.max(0, prevBaseComFc - TETO_RGPS_2026) *
                (Math.max(0, Math.min(8.5, input.funprespRatePercent)) / 100),
          )
        : calculateRpps(prevBaseFixa, false);
    const baseIrrf13 = Math.max(0, round2(baseMensalRegular - prevDecimo - depDeduction));
    irrfDecimo = calculateIrrf(baseIrrf13);
  }

  const brutoTotalExibido = round2(brutoTributavelMensal + gratificacaoNatalina);
  const totalPrevidenciaExibido = round2(previdenciaTotal + prevDecimo);
  const totalIrrfExibido = round2(irrf + irrfDecimo);

  const liquidoAposDescontos = round2(
    brutoTotalExibido - totalPrevidenciaExibido - totalIrrfExibido,
  );
  const auxilios = Math.max(0, round2(input.auxilios || 0));
  const totalRecebidoComAuxilios = round2(liquidoAposDescontos + auxilios);

  const aliquotaEfetivaIrrf =
    brutoTotalExibido > 0 ? round2((totalIrrfExibido / brutoTotalExibido) * 100) : 0;
  const aliquotaEfetivaTotal =
    brutoTotalExibido > 0
      ? round2(
          ((totalPrevidenciaExibido + totalIrrfExibido) / brutoTotalExibido) * 100,
        )
      : 0;

  return {
    vencimentoBasico,
    gal,
    galConsultoria,
    gdae,
    vpi,
    remuneracaoFixa,
    adicionalEspecializacao,
    funcaoComissionada,
    outrasEventuais,
    tercoFerias,
    gratificacaoNatalina,
    abonoPermanenciaValor,
    brutoTributavel: brutoTotalExibido,
    redutorConstitucional,
    rpps: round2(rpps + (input.monthKind === 'decimo_final' ? calculateRpps(prevBaseFixa, input.previdenciaRegime === 'rpc_funpresp') : 0)),
    funpresp: round2(funpresp + (input.monthKind === 'decimo_final' && input.previdenciaRegime === 'rpc_funpresp' ? round2(Math.max(0, prevBaseComFc - TETO_RGPS_2026) * (Math.max(0, Math.min(8.5, input.funprespRatePercent)) / 100)) : 0)),
    previdenciaTotal: totalPrevidenciaExibido,
    baseIrrf,
    irrf: totalIrrfExibido,
    irrfDecimo,
    liquidoAposDescontos,
    auxilios,
    totalRecebidoComAuxilios,
    aliquotaEfetivaIrrf,
    aliquotaEfetivaTotal,
  };
}

/**
 * Generates future progression projections from current padrão up to Padrão 10.
 */
export function buildProgressionProjection(
  baseInput: RemunerationSimulatorInput,
): Array<{
  padrao: number;
  classe: string;
  bruto: number;
  liquido: number;
  totalComAuxilios: number;
  deltaLiquido: number;
}> {
  const current = simulateRemuneration({ ...baseInput, monthKind: 'normal' });
  const rows: Array<{
    padrao: number;
    classe: string;
    bruto: number;
    liquido: number;
    totalComAuxilios: number;
    deltaLiquido: number;
  }> = [];

  for (let p = baseInput.padrao; p <= 10; p += 1) {
    const info = getCargoPadraoInfo(baseInput.cargo, p);
    const sim = simulateRemuneration({
      ...baseInput,
      padrao: p,
      monthKind: 'normal',
    });
    rows.push({
      padrao: p,
      classe: info.classe,
      bruto: sim.brutoTributavel,
      liquido: sim.liquidoAposDescontos,
      totalComAuxilios: sim.totalRecebidoComAuxilios,
      deltaLiquido: round2(sim.liquidoAposDescontos - current.liquidoAposDescontos),
    });
  }
  return rows;
}

/**
 * Parses a Brazilian formatted decimal number ("33806,95" or "-3.231,58") into number.
 */
export function parseBRNumber(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.trim().replace(/"/g, '').replace(/\./g, '').replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function normalizeLookup(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Parses a Câmara dos Deputados consolidated remuneration CSV (semicolon-delimited)
 * and extracts all rows matching `serverIdentifier` (e.g. "Analista Legislativo 73017").
 */
export function parseCamaraRemunerationCsv(
  csvText: string,
  serverIdentifier: string,
): PayslipSheetRow[] {
  const needle = normalizeLookup(serverIdentifier);
  if (!needle) return [];

  const lines = csvText.split(/\r?\n/);
  const matches: PayslipSheetRow[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line || !line.includes(';')) continue;

    // Fast pre-check before splitting all 18 columns (CSVs have ~22,000 lines!)
    const firstSep = line.indexOf(';');
    const col0 = line.slice(0, firstSep);
    if (!normalizeLookup(col0).includes(needle)) continue;

    const cols = line.split(';');
    if (cols.length < 18) continue;

    matches.push({
      cargoIndividualizado: cols[0].trim().replace(/^"|"$/g, ''),
      grupoFuncional: cols[1].trim().replace(/^"|"$/g, ''),
      folhaPagamento: cols[2].trim().replace(/^"|"$/g, ''),
      anoIngresso: cols[3].trim().replace(/^"|"$/g, ''),
      remuneracaoFixa: parseBRNumber(cols[4]),
      vantagensPessoais: parseBRNumber(cols[5]),
      funcaoComissionada: parseBRNumber(cols[6]),
      gratificacaoNatalina: parseBRNumber(cols[7]),
      feriasTerco: parseBRNumber(cols[8]),
      outrasEventuais: parseBRNumber(cols[9]),
      abonoPermanencia: parseBRNumber(cols[10]),
      redutorConstitucional: parseBRNumber(cols[11]),
      contribuicaoPrevidenciaria: parseBRNumber(cols[12]),
      impostoRenda: parseBRNumber(cols[13]),
      remuneracaoAposDescontos: parseBRNumber(cols[14]),
      diarias: parseBRNumber(cols[15]),
      auxilios: parseBRNumber(cols[16]),
      vantagensIndenizatorias: parseBRNumber(cols[17]),
    });
  }

  return matches;
}

export function sumPayslipSheets(sheets: PayslipSheetRow[]): PayslipSheetRow {
  const first = sheets[0];
  const acc: PayslipSheetRow = {
    cargoIndividualizado: first?.cargoIndividualizado ?? '',
    grupoFuncional: first?.grupoFuncional ?? '',
    folhaPagamento:
      sheets.length > 1
        ? sheets.map((s) => s.folhaPagamento).join(' + ')
        : first?.folhaPagamento ?? 'Normal',
    anoIngresso: first?.anoIngresso ?? '',
    remuneracaoFixa: 0,
    vantagensPessoais: 0,
    funcaoComissionada: 0,
    gratificacaoNatalina: 0,
    feriasTerco: 0,
    outrasEventuais: 0,
    abonoPermanencia: 0,
    redutorConstitucional: 0,
    contribuicaoPrevidenciaria: 0,
    impostoRenda: 0,
    remuneracaoAposDescontos: 0,
    diarias: 0,
    auxilios: 0,
    vantagensIndenizatorias: 0,
  };

  for (const s of sheets) {
    acc.remuneracaoFixa = round2(acc.remuneracaoFixa + s.remuneracaoFixa);
    acc.vantagensPessoais = round2(acc.vantagensPessoais + s.vantagensPessoais);
    acc.funcaoComissionada = round2(acc.funcaoComissionada + s.funcaoComissionada);
    acc.gratificacaoNatalina = round2(acc.gratificacaoNatalina + s.gratificacaoNatalina);
    acc.feriasTerco = round2(acc.feriasTerco + s.feriasTerco);
    acc.outrasEventuais = round2(acc.outrasEventuais + s.outrasEventuais);
    acc.abonoPermanencia = round2(acc.abonoPermanencia + s.abonoPermanencia);
    acc.redutorConstitucional = round2(acc.redutorConstitucional + s.redutorConstitucional);
    acc.contribuicaoPrevidenciaria = round2(acc.contribuicaoPrevidenciaria + s.contribuicaoPrevidenciaria);
    acc.impostoRenda = round2(acc.impostoRenda + s.impostoRenda);
    acc.remuneracaoAposDescontos = round2(acc.remuneracaoAposDescontos + s.remuneracaoAposDescontos);
    acc.diarias = round2(acc.diarias + s.diarias);
    acc.auxilios = round2(acc.auxilios + s.auxilios);
    acc.vantagensIndenizatorias = round2(acc.vantagensIndenizatorias + s.vantagensIndenizatorias);
  }

  return acc;
}
