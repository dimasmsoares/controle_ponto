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
  buildProgressionProjection,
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
