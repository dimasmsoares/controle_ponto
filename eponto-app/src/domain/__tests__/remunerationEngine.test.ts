import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateAgeOnDate,
  calculateProSaudeMonthly,
  createAdjustedProSaudeTable,
  createDefaultProSaudeSettings,
  PRO_SAUDE_TABLE_2026,
  resolveProSaudeTableForDate,
} from '../proSaude';
import {
  applyCompoundedStepAdjustment,
  buildPl6339Timeline,
  buildProgressionProjection,
  calculateFcValue,
  parseCamaraRemunerationCsv,
  simulateRemuneration,
  sumPayslipSheets,
} from '../remunerationEngine';
import { createDefaultSimulatorInput } from '../remunerationTables';

test('Lei 15.349/2026 simulator matches real Nov/2026 payslip of Analista Legislativo 73017 to the exact centavo', () => {
  const input = createDefaultSimulatorInput();
  const res = simulateRemuneration(input);

  // Real Nov/2026 CSV:
  // Fixa=33806,95; VP=4582,02; FC=5063,35; Prev=-3231,58; IR=-10099,84; Liquido=30120,90; Aux=3225,36
  assert.equal(res.vencimentoBasico, 15005.96);
  assert.equal(res.gal, 11104.41);
  assert.equal(res.gdae, 7636.71);
  assert.equal(res.vpi, 59.87);
  assert.equal(res.remuneracaoFixa, 33806.95);
  assert.equal(res.adicionalEspecializacao, 4582.02);
  assert.equal(res.funcaoComissionada, 5063.35);
  assert.equal(res.rpps, 988.07);
  assert.equal(res.funpresp, 2243.51);
  assert.equal(res.previdenciaTotal, 3231.58);
  assert.equal(res.irrf, 10099.84);
  assert.equal(res.liquidoAposDescontos, 30120.90);
  assert.equal(res.totalRecebidoComAuxilios, 33346.26);
});

test('Lei 15.349/2026 simulator matches Padrão 2 (Mar/2026) and Padrão 10 constitutional ceiling check', () => {
  const p2 = simulateRemuneration({
    ...createDefaultSimulatorInput(),
    padrao: 2,
    fcLevel: 'NONE',
  });
  assert.equal(p2.remuneracaoFixa, 32923.99);
  assert.equal(p2.adicionalEspecializacao, 4582.02);
  assert.equal(p2.previdenciaTotal, 3165.35);

  // Top server check: Padrão 10 + GDAE 40% = 40916.26
  const p10 = simulateRemuneration({
    ...createDefaultSimulatorInput(),
    padrao: 10,
    gdaePercent: 40,
    adicionalEspecializacaoPercent: 30,
  });
  assert.equal(p10.remuneracaoFixa, 40916.26);
  // 40916.26 + 5727.53 = 46643.79 > 46366.19 -> redutor 277.60
  assert.equal(p10.redutorConstitucional, 277.60);
});

test('parseCamaraRemunerationCsv extracts multiple sheets for Analista Legislativo 73017', () => {
  const csv = [
    'Cargo Individualizado do Servidor;Grupo Funcional;Folha de Pagamento;Ano Ingresso;Remuneração Fixa;Vantagens de Natureza Pessoal;Função ou Cargo em Comissão;Gratificação Natalina;Férias (1/3 Constitucional);Outras Remunerações Eventuais/Provisórias(*);Abono de Permanência;Redutor Constitucional;Constribuição Previdenciária;Imposto de Renda;Remuneração Após Descontos Obrigatórios;Diárias;Auxílios;Vantagens Indenizatórias',
    'Analista Legislativo 10293;Quadro Efetivo - RJU;Normal;1974;40916,26;9440,23;5063,35;0,00;0,00;0,00;7552,69;-3990,30;-7552,69;-13182,26;38247,28;0,00;1860,44;0,00',
    'Analista Legislativo 73017;Quadro Efetivo - RJU;Normal;2024;30157,54;2225,94;0,00;0,00;10794,49;971,50;0,00;0,00;-2781,16;-10467,56;30900,75;0,00;1784,42;0,00',
    'Analista Legislativo 73017;Quadro Efetivo - RJU;Adiantamento de Gratificação Natalina;2024;0,00;0,00;0,00;12953,39;0,00;0,00;0,00;0,00;0,00;0,00;12953,39;0,00;0,00;0,00',
  ].join('\n');

  const sheets = parseCamaraRemunerationCsv(csv, 'Analista Legislativo 73017');
  assert.equal(sheets.length, 2);
  const sum = sumPayslipSheets(sheets);
  assert.equal(sum.remuneracaoFixa, 30157.54);
  assert.equal(sum.gratificacaoNatalina, 12953.39);
  assert.equal(sum.remuneracaoAposDescontos, 43854.14);
  assert.equal(sum.auxilios, 1784.42);
});

test('buildProgressionProjection computes future steps from Padrão 3 to 10', () => {
  const proj = buildProgressionProjection(createDefaultSimulatorInput());
  assert.equal(proj.length, 8); // Padrões 3..10
  assert.equal(proj[0].padrao, 3);
  assert.equal(proj[0].deltaLiquido, 0);
  assert.equal(proj[proj.length - 1].padrao, 10);
  assert.ok(proj[proj.length - 1].liquido > proj[0].liquido);
});

test('Pro-Saude 2026 table calculates exact age brackets and matches real PDFs (33y=431.60, 34y=498.00)', () => {
  // Birthday transition: born 1992-03-20 -> 33y on 2026-03-01 (431.60), 34y on 2026-04-01 (498.00)
  assert.equal(calculateAgeOnDate('1992-03-20', '2026-03-01'), 33);
  assert.equal(calculateAgeOnDate('1992-03-20', '2026-04-01'), 34);

  const settings = createDefaultProSaudeSettings();
  settings.titularBirthDate = '1992-03-20';
  settings.dependents = [
    { id: 'd1', name: 'Filho', category: 'dependente_legal', birthDate: '2024-01-10' },
  ];

  const mar = calculateProSaudeMonthly(settings, '2026-03-01');
  assert.equal(mar.titularAge, 33);
  assert.equal(mar.titularValue, 431.60);
  assert.equal(mar.dependentsTotal, 166.00);
  assert.equal(mar.totalMonthly, 597.60);

  const apr = calculateProSaudeMonthly(settings, '2026-04-01');
  assert.equal(apr.titularAge, 34);
  assert.equal(apr.titularValue, 498.00);
  assert.equal(apr.totalMonthly, 664.00);
});

test('Pro-Saude versioned table history resolves the right table per effective date', () => {
  const table2027 = createAdjustedProSaudeTable(
    PRO_SAUDE_TABLE_2026,
    'Tabela Pró-Saúde 2027',
    '2027-01-01',
    8,
  );
  const history = [PRO_SAUDE_TABLE_2026, table2027];

  assert.equal(resolveProSaudeTableForDate(history, '2026-12-18').id, 'prosaude_2026');
  assert.equal(resolveProSaudeTableForDate(history, '2027-02-01').id, table2027.id);
  // 498.00 * 1.08 = 537.84
  assert.equal(table2027.titular[4], 537.84);
});

test('PL 6339/2026 applies 4 cumulative +5% steps to Tabela I and Tabela V (55%+100%) to FC-1..FC-6', () => {
  // Tabela V (01/02/2027, Art. 2º + Lei 12.777/2012 art. 8º §2º): 55% venc + 100% rep = 1.55 * venc
  assert.equal(calculateFcValue('FC-1', 'none'), 5063.35);
  assert.equal(calculateFcValue('FC-1', '2027'), 8062.12); // CD-07 5201.37 * 1.55
  assert.equal(calculateFcValue('FC-2', '2027'), 10734.56); // CD-10 6925.52 * 1.55
  assert.equal(calculateFcValue('FC-3', '2027'), 15188.64); // CD-13 9799.12 * 1.55
  assert.equal(calculateFcValue('FC-4', '2027'), 18751.88); // CD-15 12097.99 * 1.55
  assert.equal(calculateFcValue('FC-5', '2027'), 22315.15); // CD-17 14396.87 * 1.55
  assert.equal(calculateFcValue('FC-6', '2027'), 27660.03); // CD-20 17845.18 * 1.55

  // Art. 1º §2º: Tabela V only receives incisos II..IV (2028, 2029, 2030), NOT inciso I
  // 2028 CD-07 venc = round2(5201.37 * 1.05) = 5461.44 -> FC-1 = round2(5461.44 * 0.55) + 5461.44 = 8465.23
  assert.equal(calculateFcValue('FC-1', '2028'), 8465.23);

  // Career Tabela I Analista Padrão 3 (15005.96) receives all 4 compounded 5% steps
  const vb2027 = applyCompoundedStepAdjustment(15005.96, 1);
  const vb2028 = applyCompoundedStepAdjustment(15005.96, 2);
  const vb2029 = applyCompoundedStepAdjustment(15005.96, 3);
  const vb2030 = applyCompoundedStepAdjustment(15005.96, 4);
  assert.equal(vb2027, 15756.26);
  assert.equal(vb2028, 16544.07);
  assert.equal(vb2029, 17371.27);
  assert.equal(vb2030, 18239.83);

  const s2027 = simulateRemuneration({
    ...createDefaultSimulatorInput(),
    pl6339Stage: '2027',
  });
  assert.equal(s2027.vencimentoBasico, 15756.26);
  assert.equal(s2027.vpi, 59.87); // VPI stays fixed
  assert.equal(s2027.funcaoComissionada, 8062.12);

  const timeline = buildPl6339Timeline(createDefaultSimulatorInput(), false);
  assert.equal(timeline.length, 5);
  assert.equal(timeline[0].year, 2026);
  assert.equal(timeline[0].deltaLiquidoVs2026, 0);
  assert.equal(timeline[4].year, 2030);
  assert.ok(timeline[4].liquido > timeline[3].liquido);
  assert.ok(timeline[3].liquido > timeline[2].liquido);
  assert.ok(timeline[2].liquido > timeline[1].liquido);
  assert.ok(timeline[1].liquido > timeline[0].liquido);

  // Progression combined with PL 6339/2026 by year
  const projWithPl = buildProgressionProjection(createDefaultSimulatorInput(), {
    applyPl6339ByYear: true,
    startYear: 2026,
  });
  assert.equal(projWithPl[0].pl6339Stage, 'none');
  assert.equal(projWithPl[1].pl6339Stage, '2027');
  assert.equal(projWithPl[2].pl6339Stage, '2028');
  assert.equal(projWithPl[3].pl6339Stage, '2029');
  assert.equal(projWithPl[4].pl6339Stage, '2030');
  assert.equal(projWithPl[5].pl6339Stage, '2030');
});
