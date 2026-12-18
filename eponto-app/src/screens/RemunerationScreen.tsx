import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { pad2 } from '../domain/defaults';
import { calculateProSaudeMonthly } from '../domain/proSaude';
import {
  buildPl6339Timeline,
  buildProgressionProjection,
  formatBRL,
  getCargoPadraoInfo,
  parseBRNumber,
  round2,
  simulateRemuneration,
} from '../domain/remunerationEngine';
import { useApp } from '../state/AppContext';
import {
  createDefaultSimulatorInput,
  FC_VALUES_2026,
  getPl6339StageInfo,
  PL6339_FC_CORRELATION,
  PL6339_STAGES,
  TETO_CONSTITUCIONAL_2026,
} from '../domain/remunerationTables';
import {
  CareerRole,
  FcLevel,
  MonthlyPayslipRecord,
  RemunerationPersistedState,
  RemunerationSimulatorInput,
  SimulationMonthKind,
} from '../domain/remunerationTypes';
import {
  AvailableMonthCsv,
  fetchAvailableMonthsForYear,
  fetchMonthlyPayslip,
  loadRemunerationState,
  saveRemunerationState,
} from '../services/camaraRemuneration';
import { COLORS, SHADOW } from '../theme';

const YEARS = [2026, 2025, 2024, 2023];
const MONTH_SHORT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];
const FC_OPTIONS: FcLevel[] = [
  'NONE',
  'FC-1',
  'FC-2',
  'FC-3',
  'FC-4',
  'FC-5',
  'FC-6',
  'CNE-09',
  'CNE-07',
];
const GDAE_QUICK = [40, 50, 60, 70, 80, 90, 100];
const FUNPRESP_RATES = [0, 7.5, 8.0, 8.5];

export function RemunerationScreen() {
  const { settings, todayKey } = useApp();
  const [subTab, setSubTab] = useState<'history' | 'simulator'>('history');
  const [loaded, setLoaded] = useState(false);
  const [state, setState] = useState<RemunerationPersistedState>({
    serverIdentifier: 'Analista Legislativo 73017',
    simulator: createDefaultSimulatorInput(),
    payslipsByMonth: {},
  });

  // History state
  const [selectedYear, setSelectedYear] = useState(2026);
  const [availableByYear, setAvailableByYear] = useState<
    Record<number, AvailableMonthCsv[]>
  >({});
  const [loadingList, setLoadingList] = useState(false);
  const [syncProgress, setSyncProgress] = useState<string | null>(null);
  const [downloadingMonthKey, setDownloadingMonthKey] = useState<string | null>(
    null,
  );
  const [detailRecord, setDetailRecord] = useState<MonthlyPayslipRecord | null>(
    null,
  );
  const [editingId, setEditingId] = useState(false);
  const [idDraft, setIdDraft] = useState('Analista Legislativo 73017');

  // Simulator string inputs for free numeric fields
  const [auxiliosText, setAuxiliosText] = useState('3225,36');
  const [eventuaisText, setEventuaisText] = useState('0,00');
  const [tetoText, setTetoText] = useState('46366,19');
  const [plIncludeProgression, setPlIncludeProgression] = useState(false);
  const [projIncludePl6339, setProjIncludePl6339] = useState(true);

  useEffect(() => {
    loadRemunerationState().then((s) => {
      setState(s);
      setIdDraft(s.serverIdentifier);
      setAuxiliosText(s.simulator.auxilios.toFixed(2).replace('.', ','));
      setEventuaisText(s.simulator.outrasEventuais.toFixed(2).replace('.', ','));
      setTetoText(s.simulator.tetoConstitucional.toFixed(2).replace('.', ','));
      setLoaded(true);
    });
  }, []);

  const persist = (next: RemunerationPersistedState) => {
    setState(next);
    saveRemunerationState(next).catch(() => {});
  };

  const updateSimulator = (
    updater: (prev: RemunerationSimulatorInput) => RemunerationSimulatorInput,
  ) => {
    const nextSim = updater(state.simulator);
    persist({ ...state, simulator: nextSim });
  };

  // Load available CSV list for selected year when entering History or changing year
  const loadYearIndex = async (year: number, silent = false) => {
    setLoadingList(true);
    try {
      const items = await fetchAvailableMonthsForYear(year);
      setAvailableByYear((prev) => ({ ...prev, [year]: items }));
      return items;
    } catch (err) {
      if (!silent) {
        Alert.alert(
          'Erro ao consultar portal da Câmara',
          err instanceof Error ? err.message : String(err),
        );
      }
      return [];
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (!loaded || subTab !== 'history') return;
    if (!availableByYear[selectedYear]) {
      loadYearIndex(selectedYear, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, selectedYear, subTab]);

  const handleDownloadOne = async (item: AvailableMonthCsv) => {
    setDownloadingMonthKey(item.monthKey);
    try {
      const record = await fetchMonthlyPayslip(item, state.serverIdentifier);
      if (!record) {
        Alert.alert(
          'Sem registro nesse mês',
          `Não foi encontrado "${state.serverIdentifier}" em ${item.label}.`,
        );
        return;
      }
      const next = {
        ...state,
        payslipsByMonth: {
          ...state.payslipsByMonth,
          [record.monthKey]: record,
        },
      };
      persist(next);
      setDetailRecord(record);
    } catch (err) {
      Alert.alert(
        'Erro ao baixar contracheque',
        err instanceof Error ? err.message : String(err),
      );
    } finally {
      setDownloadingMonthKey(null);
    }
  };

  const handleSyncWholeYear = async (forceRefresh = false) => {
    let list = availableByYear[selectedYear];
    if (!list || list.length === 0 || forceRefresh) {
      list = await loadYearIndex(selectedYear, false);
    }
    if (list.length === 0) {
      Alert.alert(
        `Sem relatórios em ${selectedYear}`,
        'Nenhum arquivo CSV encontrado para esse ano no portal da Câmara.',
      );
      return;
    }

    const targets = forceRefresh
      ? list
      : list.filter((i) => !state.payslipsByMonth[i.monthKey]);

    if (targets.length === 0) {
      Alert.alert(
        `${selectedYear} já está em cache`,
        'Todos os meses publicados já foram baixados. Use o botão atualizar para rebaixar se desejar.',
      );
      return;
    }

    let updatedMap = { ...state.payslipsByMonth };
    let importedCount = 0;

    try {
      for (let i = 0; i < targets.length; i += 1) {
        const item = targets[i];
        setSyncProgress(`Baixando ${i + 1}/${targets.length}: ${item.label}...`);
        try {
          const rec = await fetchMonthlyPayslip(item, state.serverIdentifier);
          if (rec) {
            updatedMap[rec.monthKey] = rec;
            importedCount += 1;
            // Save incrementally so progress isn't lost if user switches tab
            persist({ ...state, payslipsByMonth: { ...updatedMap } });
          }
        } catch {
          // Continue other months even if one fails
        }
      }
      Alert.alert(
        'Sincronização concluída',
        importedCount > 0
          ? `${importedCount} contracheque(s) de ${selectedYear} salvos para consulta offline.`
          : `Nenhum registro encontrado para "${state.serverIdentifier}" em ${selectedYear}.`,
      );
    } finally {
      setSyncProgress(null);
    }
  };

  const handleSaveServerId = () => {
    const trimmed = idDraft.trim();
    if (!trimmed) {
      Alert.alert('Identificação vazia', 'Ex.: Analista Legislativo 73017');
      return;
    }
    const changed = trimmed !== state.serverIdentifier;
    persist({
      ...state,
      serverIdentifier: trimmed,
      payslipsByMonth: changed ? {} : state.payslipsByMonth,
    });
    setEditingId(false);
  };

  // Cached records for selectedYear
  const yearRecords = useMemo(() => {
    return Object.values(state.payslipsByMonth)
      .filter((r) => r.year === selectedYear)
      .sort((a, b) => a.month - b.month);
  }, [state.payslipsByMonth, selectedYear]);

  const yearSummary = useMemo(() => {
    if (yearRecords.length === 0) return null;
    const totalRecebido = round2(
      yearRecords.reduce((acc, r) => acc + r.totalRecebido, 0),
    );
    const totalLiquido = round2(
      yearRecords.reduce((acc, r) => acc + r.totals.remuneracaoAposDescontos, 0),
    );
    const totalIrrf = round2(
      yearRecords.reduce((acc, r) => acc + Math.abs(r.totals.impostoRenda), 0),
    );
    const totalPrev = round2(
      yearRecords.reduce(
        (acc, r) => acc + Math.abs(r.totals.contribuicaoPrevidenciaria),
        0,
      ),
    );
    const maxRecebido = Math.max(
      1,
      ...yearRecords.map((r) => r.totalRecebido),
    );
    return {
      count: yearRecords.length,
      totalRecebido,
      mediaMensal: round2(totalRecebido / yearRecords.length),
      totalLiquido,
      totalIrrf,
      totalPrev,
      maxRecebido,
    };
  }, [yearRecords]);

  // Simulator derived calculations
  const plStageInfo = useMemo(
    () => getPl6339StageInfo(state.simulator.pl6339Stage),
    [state.simulator.pl6339Stage],
  );
  const simResult = useMemo(
    () => simulateRemuneration(state.simulator),
    [state.simulator],
  );
  const simBaseline2026 = useMemo(
    () =>
      simulateRemuneration({
        ...state.simulator,
        pl6339Stage: 'none',
      }),
    [state.simulator],
  );
  const simDateKeyForProSaude = useMemo(() => {
    const [, curMonth, curDay] = todayKey.split('-').map(Number);
    const refYear = plStageInfo.stage === 'none' ? Number(todayKey.slice(0, 4)) : plStageInfo.year;
    return `${refYear}-${pad2(curMonth)}-${pad2(Math.min(28, curDay))}`;
  }, [todayKey, plStageInfo]);
  const proSaudeToday = useMemo(
    () => calculateProSaudeMonthly(settings.proSaude, simDateKeyForProSaude),
    [settings.proSaude, simDateKeyForProSaude],
  );
  const simLiquidoEmConta = useMemo(
    () => round2(simResult.totalRecebidoComAuxilios - proSaudeToday.totalMonthly),
    [simResult.totalRecebidoComAuxilios, proSaudeToday.totalMonthly],
  );
  const simDeltaLiquidoVs2026 = useMemo(
    () => round2(simResult.liquidoAposDescontos - simBaseline2026.liquidoAposDescontos),
    [simResult.liquidoAposDescontos, simBaseline2026.liquidoAposDescontos],
  );
  const padraoInfo = useMemo(
    () => getCargoPadraoInfo(state.simulator.cargo, state.simulator.padrao),
    [state.simulator.cargo, state.simulator.padrao],
  );
  const pl6339TimelineRows = useMemo(() => {
    const base = buildPl6339Timeline(state.simulator, plIncludeProgression);
    const [, curMonth, curDay] = todayKey.split('-').map(Number);
    return base.map((row) => {
      const dateKey = `${row.year}-${pad2(curMonth)}-${pad2(Math.min(28, curDay))}`;
      const ps = calculateProSaudeMonthly(settings.proSaude, dateKey);
      return {
        ...row,
        proSaudeMonthly: ps.totalMonthly,
        titularAge: ps.titularAge,
        liquidoEmConta: round2(row.totalComAuxilios - ps.totalMonthly),
      };
    });
  }, [state.simulator, plIncludeProgression, settings.proSaude, todayKey]);
  const progressionRows = useMemo(() => {
    const [curYear, curMonth, curDay] = todayKey.split('-').map(Number);
    const base = buildProgressionProjection(state.simulator, {
      applyPl6339ByYear: projIncludePl6339,
      startYear: curYear,
    });
    return base.map((row) => {
      const futureDateKey = `${row.year}-${pad2(curMonth)}-${pad2(Math.min(28, curDay))}`;
      const ps = calculateProSaudeMonthly(settings.proSaude, futureDateKey);
      return {
        ...row,
        futureYear: row.year,
        proSaudeMonthly: ps.totalMonthly,
        titularAge: ps.titularAge,
        liquidoEmConta: round2(row.totalComAuxilios - ps.totalMonthly),
      };
    });
  }, [state.simulator, projIncludePl6339, settings.proSaude, todayKey]);
  const gdaeScenarios = useMemo(() => {
    const base = simulateRemuneration({ ...state.simulator, monthKind: 'normal' });
    return [40, 60, 80, 100].map((pct) => {
      const s = simulateRemuneration({
        ...state.simulator,
        gdaePercent: pct,
        monthKind: 'normal',
      });
      return {
        pct,
        bruto: s.brutoTributavel,
        liquido: s.liquidoAposDescontos,
        total: s.totalRecebidoComAuxilios,
        delta: round2(s.liquidoAposDescontos - base.liquidoAposDescontos),
      };
    });
  }, [state.simulator]);

  const handleResetSimulator = () => {
    const def = createDefaultSimulatorInput();
    setAuxiliosText(def.auxilios.toFixed(2).replace('.', ','));
    setEventuaisText('0,00');
    setTetoText(TETO_CONSTITUCIONAL_2026.toFixed(2).replace('.', ','));
    persist({ ...state, simulator: def });
  };

  if (!loaded) {
    return (
      <View style={styles.centerLoading}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Sub-tab header */}
      <View style={styles.topHeader}>
        <Text style={styles.pageTitle}>Remuneração • Câmara</Text>
        <View style={styles.segmentRow}>
          <Pressable
            style={[
              styles.segBtn,
              subTab === 'history' && styles.segBtnActive,
            ]}
            onPress={() => setSubTab('history')}
          >
            <Ionicons
              name="document-text-outline"
              size={15}
              color={subTab === 'history' ? COLORS.primary : COLORS.textSecondary}
            />
            <Text
              style={[
                styles.segText,
                subTab === 'history' && styles.segTextActive,
              ]}
            >
              Contracheques
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.segBtn,
              subTab === 'simulator' && styles.segBtnActive,
            ]}
            onPress={() => setSubTab('simulator')}
          >
            <Ionicons
              name="calculator-outline"
              size={15}
              color={
                subTab === 'simulator' ? COLORS.primary : COLORS.textSecondary
              }
            />
            <Text
              style={[
                styles.segText,
                subTab === 'simulator' && styles.segTextActive,
              ]}
            >
              Simulador (Lei 15.349)
            </Text>
          </Pressable>
        </View>
      </View>

      {subTab === 'history' ? (
        <ScrollView contentContainerStyle={styles.scroll}>
          {/* Server Identifier Card */}
          <View style={[styles.card, SHADOW]}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.miniLabel}>Servidor (Portal Transparência)</Text>
                <Text style={styles.serverIdText}>
                  {state.serverIdentifier}
                </Text>
              </View>
              <Pressable
                style={styles.ghostChip}
                onPress={() => setEditingId((v) => !v)}
              >
                <Text style={styles.ghostChipText}>
                  {editingId ? 'Fechar' : 'Alterar'}
                </Text>
              </Pressable>
            </View>

            {editingId && (
              <View style={{ marginTop: 10, gap: 8 }}>
                <TextInput
                  style={styles.input}
                  value={idDraft}
                  onChangeText={setIdDraft}
                  placeholder="Ex.: Analista Legislativo 73017"
                />
                <Pressable style={styles.primaryBtn} onPress={handleSaveServerId}>
                  <Text style={styles.primaryBtnText}>Salvar Identificação</Text>
                </Pressable>
              </View>
            )}
          </View>

          {/* Year Selector & Sync */}
          <View style={[styles.card, SHADOW, { marginTop: 12 }]}>
            <View style={styles.yearRow}>
              {YEARS.map((y) => {
                const active = selectedYear === y;
                return (
                  <Pressable
                    key={y}
                    style={[styles.yearChip, active && styles.yearChipActive]}
                    onPress={() => setSelectedYear(y)}
                  >
                    <Text
                      style={[
                        styles.yearChipText,
                        active && styles.yearChipTextActive,
                      ]}
                    >
                      {y}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.btnRow}>
              <Pressable
                style={[styles.primaryBtn, { flex: 1 }]}
                onPress={() => handleSyncWholeYear(false)}
                disabled={Boolean(syncProgress)}
              >
                {syncProgress ? (
                  <ActivityIndicator size="small" color={COLORS.white} />
                ) : (
                  <Ionicons
                    name="cloud-download-outline"
                    size={16}
                    color={COLORS.white}
                  />
                )}
                <Text style={styles.primaryBtnText}>
                  {syncProgress ? 'Baixando...' : `Baixar ${selectedYear}`}
                </Text>
              </Pressable>

              <Pressable
                style={styles.outlineBtn}
                onPress={() => loadYearIndex(selectedYear, false)}
                disabled={loadingList || Boolean(syncProgress)}
              >
                <Ionicons name="refresh" size={17} color={COLORS.primary} />
              </Pressable>
            </View>

            {syncProgress && (
              <Text style={styles.progressMsg}>{syncProgress}</Text>
            )}
          </View>

          {/* Annual Summary + Mini Bar Chart */}
          {yearSummary && (
            <View style={[styles.card, SHADOW, { marginTop: 12 }]}>
              <Text style={styles.cardTitle}>
                Resumo {selectedYear} ({yearSummary.count} mês(es) em cache)
              </Text>

              <View style={styles.kpiRow}>
                <View style={styles.kpiBox}>
                  <Text style={styles.kpiLabel}>Total Recebido</Text>
                  <Text style={[styles.kpiValue, { color: COLORS.primary }]}>
                    {formatBRL(yearSummary.totalRecebido)}
                  </Text>
                </View>
                <View style={styles.kpiBox}>
                  <Text style={styles.kpiLabel}>Média Mensal</Text>
                  <Text style={[styles.kpiValue, { color: COLORS.success }]}>
                    {formatBRL(yearSummary.mediaMensal)}
                  </Text>
                </View>
              </View>

              <View style={[styles.kpiRow, { marginTop: 8 }]}>
                <View style={styles.kpiBox}>
                  <Text style={styles.kpiLabel}>Previdência (ano)</Text>
                  <Text style={[styles.kpiValue, { color: COLORS.textSecondary }]}>
                    {formatBRL(yearSummary.totalPrev)}
                  </Text>
                </View>
                <View style={styles.kpiBox}>
                  <Text style={styles.kpiLabel}>IRRF (ano)</Text>
                  <Text style={[styles.kpiValue, { color: COLORS.danger }]}>
                    {formatBRL(yearSummary.totalIrrf)}
                  </Text>
                </View>
              </View>

              {/* Bar Chart */}
              <View style={styles.chartWrap}>
                {yearRecords.map((rec) => {
                  const pct = Math.max(
                    12,
                    Math.round((rec.totalRecebido / yearSummary.maxRecebido) * 100),
                  );
                  return (
                    <Pressable
                      key={rec.monthKey}
                      style={styles.chartCol}
                      onPress={() => setDetailRecord(rec)}
                    >
                      <View style={styles.chartBarTrack}>
                        <View
                          style={[
                            styles.chartBarFill,
                            { height: `${pct}%` },
                          ]}
                        />
                      </View>
                      <Text style={styles.chartLabel}>
                        {MONTH_SHORT[rec.month - 1]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.facultNote}>
                Obs.: O Portal da Transparência considera apenas descontos
                obrigatórios (Previdência e IRRF). O valor líquido depositado em
                conta ainda terá descontos facultativos/pessoais (ex.:
                Pró-Saúde — mensalidade e participação).
              </Text>
            </View>
          )}

          {/* Monthly List */}
          <View style={[styles.card, SHADOW, { marginTop: 12 }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>
                Relatórios Publicados ({selectedYear})
              </Text>
              {loadingList && (
                <ActivityIndicator size="small" color={COLORS.primary} />
              )}
            </View>

            {!availableByYear[selectedYear] ||
            availableByYear[selectedYear].length === 0 ? (
              <Text style={styles.emptyText}>
                {loadingList
                  ? `Consultando meses disponíveis de ${selectedYear} na Câmara...`
                  : 'Toque em "Baixar" ou no ícone de atualizar para consultar os relatórios da Câmara.'}
              </Text>
            ) : (
              <View style={{ gap: 8 }}>
                {[...availableByYear[selectedYear]].reverse().map((item) => {
                  const cached = state.payslipsByMonth[item.monthKey];
                  const isBusy = downloadingMonthKey === item.monthKey;
                  return (
                    <Pressable
                      key={item.monthKey}
                      style={styles.monthRow}
                      onPress={() =>
                        cached
                          ? setDetailRecord(cached)
                          : handleDownloadOne(item)
                      }
                      disabled={isBusy || Boolean(syncProgress)}
                    >
                      <View style={{ flex: 1 }}>
                        <View style={styles.rowGap}>
                          <Text style={styles.monthRowTitle}>{item.label}</Text>
                          {cached && cached.sheets.length > 1 && (
                            <Text style={styles.miniTag}>
                              {cached.sheets.length} folhas
                            </Text>
                          )}
                          {cached && cached.totals.gratificacaoNatalina > 0 && (
                            <Text style={styles.miniTagGreen}>13º</Text>
                          )}
                          {cached && cached.totals.feriasTerco > 0 && (
                            <Text style={styles.miniTagGreen}>Férias</Text>
                          )}
                        </View>
                        {cached ? (
                          <Text style={styles.monthRowSub}>
                            Líquido: {formatBRL(cached.totals.remuneracaoAposDescontos)}{' '}
                            • Auxílios: {formatBRL(cached.totals.auxilios)}
                          </Text>
                        ) : (
                          <Text style={styles.monthRowMuted}>
                            Disponível no portal da Câmara (toque para consultar)
                          </Text>
                        )}
                      </View>

                      {isBusy ? (
                        <ActivityIndicator size="small" color={COLORS.primary} />
                      ) : cached ? (
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={styles.monthTotalValue}>
                            {formatBRL(cached.totalRecebido)}
                          </Text>
                          <Text style={styles.monthDetailHint}>Ver holerite ›</Text>
                        </View>
                      ) : (
                        <View style={styles.dlPill}>
                          <Ionicons
                            name="download-outline"
                            size={14}
                            color={COLORS.primary}
                          />
                          <Text style={styles.dlPillText}>Baixar</Text>
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        </ScrollView>
      ) : (
        /* ==================== SIMULATOR TAB (LEI 15.349/2026) ==================== */
        <ScrollView contentContainerStyle={styles.scroll}>
          {/* Live Result Hero Card */}
          <View style={[styles.heroCard, SHADOW]}>
            <View style={styles.rowBetween}>
              <Text style={styles.heroKicker}>
                {plStageInfo.stage === 'none'
                  ? 'SIMULAÇÃO • LEI Nº 15.349/2026'
                  : `SIMULAÇÃO • PL 6339/2026 (${plStageInfo.year} • ${plStageInfo.careerPercentLabel})`}
              </Text>
              <Pressable onPress={handleResetSimulator}>
                <Text style={styles.heroReset}>Meu perfil atual</Text>
              </Pressable>
            </View>

            <Text style={styles.heroCaption}>
              {proSaudeToday.totalMonthly > 0
                ? 'Líquido Estimado em Conta (após Pró-Saúde Fixo)'
                : 'Total Recebido Estimado (Líquido + Auxílios)'}
            </Text>
            <Text style={styles.heroBig}>
              {formatBRL(
                proSaudeToday.totalMonthly > 0
                  ? simLiquidoEmConta
                  : simResult.totalRecebidoComAuxilios,
              )}
            </Text>

            {plStageInfo.stage !== 'none' && (
              <View style={styles.plHeroBadge}>
                <Ionicons name="trending-up" size={14} color="#A7F3D0" />
                <Text style={styles.plHeroBadgeText}>
                  PL 6339 ({plStageInfo.year}): {formatBRL(simDeltaLiquidoVs2026, true)}/mês líquidos vs. 2026
                </Text>
              </View>
            )}

            <View style={styles.heroGrid}>
              <View style={styles.heroMiniBox}>
                <Text style={styles.heroMiniLabel}>
                  {proSaudeToday.totalMonthly > 0
                    ? 'Obrigatório + Auxílios'
                    : 'Líquido (após desc.)'}
                </Text>
                <Text style={styles.heroMiniVal}>
                  {formatBRL(
                    proSaudeToday.totalMonthly > 0
                      ? simResult.totalRecebidoComAuxilios
                      : simResult.liquidoAposDescontos,
                  )}
                </Text>
              </View>
              <View style={styles.heroMiniBox}>
                <Text style={styles.heroMiniLabel}>
                  {proSaudeToday.totalMonthly > 0
                    ? `Pró-Saúde (${proSaudeToday.titularAge !== null ? `${proSaudeToday.titularAge}a` : 'Fixo'})`
                    : 'Bruto Tributável'}
                </Text>
                <Text style={styles.heroMiniVal}>
                  {proSaudeToday.totalMonthly > 0
                    ? `-${formatBRL(proSaudeToday.totalMonthly)}`
                    : formatBRL(simResult.brutoTributavel)}
                </Text>
              </View>
              <View style={styles.heroMiniBox}>
                <Text style={styles.heroMiniLabel}>Prev. (RPPS+Funp)</Text>
                <Text style={styles.heroMiniVal}>
                  -{formatBRL(simResult.previdenciaTotal)}
                </Text>
              </View>
              <View style={styles.heroMiniBox}>
                <Text style={styles.heroMiniLabel}>
                  IRRF ({simResult.aliquotaEfetivaIrrf.toFixed(1)}%)
                </Text>
                <Text style={styles.heroMiniVal}>
                  -{formatBRL(simResult.irrf)}
                </Text>
              </View>
            </View>

            {simResult.redutorConstitucional > 0 && (
              <View style={styles.tetoAlert}>
                <Ionicons name="warning" size={15} color="#FEF3C7" />
                <Text style={styles.tetoAlertText}>
                  Abate-teto STF aplicado: -{formatBRL(simResult.redutorConstitucional)}
                </Text>
              </View>
            )}

            <Text style={styles.heroDisclaimer}>
              {proSaudeToday.totalMonthly > 0
                ? `Obs.: Já desconta a contribuição fixa do Pró-Saúde (${proSaudeToday.tableUsed.name}). Coparticipação variável (cód. 503) e outros descontos pessoais ainda podem incidir.`
                : 'Obs.: O valor líquido depositado em conta ainda terá descontos facultativos/pessoais (ex.: Pró-Saúde). Informe sua data de nascimento na aba Config para calcular o Pró-Saúde fixo automaticamente.'}
            </Text>
          </View>

          {/* PL nº 6.339/2026 Forecast Selector & Timeline */}
          <View style={[styles.card, SHADOW, { marginTop: 12 }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>
                Previsão PL nº 6.339/2026
              </Text>
              <Text style={styles.plPillTag}>4× 5% + Tab. V</Text>
            </View>
            <Text style={styles.subHint}>
              Altera a Lei 15.349/2026: reajustes cumulativos de 5% (Tabela I) e
              nova Tabela V para CNE/FC-1 a FC-6 a partir de 01/02/2027 (55% venc.
              + 100% rep. mensal).
            </Text>

            <View style={[styles.plStageRow, { marginTop: 10 }]}>
              {PL6339_STAGES.map((st) => {
                const active = plStageInfo.stage === st.stage;
                return (
                  <Pressable
                    key={st.stage}
                    style={[styles.plStageChip, active && styles.plStageChipActive]}
                    onPress={() =>
                      updateSimulator((p) => ({ ...p, pl6339Stage: st.stage }))
                    }
                  >
                    <Text
                      style={[
                        styles.plStageChipTitle,
                        active && styles.plStageChipTitleActive,
                      ]}
                    >
                      {st.shortLabel}
                    </Text>
                    <Text
                      style={[
                        styles.plStageChipSub,
                        active && styles.plStageChipSubActive,
                      ]}
                    >
                      {st.chipSubLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.plInfoBanner}>
              <Text style={styles.plInfoBannerTitle}>{plStageInfo.title}</Text>
              <Text style={styles.plInfoBannerSub}>
                {plStageInfo.effectiveLabel} • Carreira: {plStageInfo.careerPercentLabel}
                {state.simulator.fcLevel !== 'NONE'
                  ? ` • ${FC_VALUES_2026[state.simulator.fcLevel].label}${
                      plStageInfo.useTabelaV &&
                      PL6339_FC_CORRELATION[state.simulator.fcLevel].cdLevel
                        ? ` (${PL6339_FC_CORRELATION[state.simulator.fcLevel].cdLevel})`
                        : ''
                    }: ${formatBRL(simResult.funcaoComissionada)} (${plStageInfo.fcPercentLabel})`
                  : ''}
              </Text>
            </View>

            <View style={[styles.switchRow, { marginTop: 8 }]}>
              <Text style={styles.switchLabel}>
                Incluir progressão anual (+1 Padrão/ano) no cronograma
              </Text>
              <Switch
                value={plIncludeProgression}
                onValueChange={setPlIncludeProgression}
                trackColor={{ true: COLORS.primary }}
              />
            </View>

            <View style={{ marginTop: 6, gap: 6 }}>
              {pl6339TimelineRows.map((row) => {
                const isSelected = plStageInfo.stage === row.stage;
                return (
                  <Pressable
                    key={row.stage}
                    style={[
                      styles.projRow,
                      isSelected && styles.projRowSelected,
                    ]}
                    onPress={() =>
                      updateSimulator((p) => ({ ...p, pl6339Stage: row.stage }))
                    }
                  >
                    <View
                      style={[
                        styles.projBadge,
                        { width: 52 },
                        isSelected && { backgroundColor: COLORS.primary },
                      ]}
                    >
                      <Text
                        style={[
                          styles.projBadgeText,
                          isSelected && { color: COLORS.white },
                        ]}
                      >
                        {row.year}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.projMain}>
                        {row.proSaudeMonthly > 0
                          ? `Conta ${formatBRL(row.liquidoEmConta)}`
                          : `Líq. ${formatBRL(row.liquido)}`}{' '}
                        <Text style={styles.projTotalSub}>
                          {row.proSaudeMonthly > 0
                            ? `(c/ aux ${formatBRL(row.totalComAuxilios)})`
                            : `(c/ aux: ${formatBRL(row.totalComAuxilios)})`}
                        </Text>
                      </Text>
                      <Text style={styles.projSub}>
                        P{row.padrao} • {row.careerPercentLabel}
                        {row.funcaoComissionada > 0
                          ? ` • FC ${formatBRL(row.funcaoComissionada)}`
                          : ''}
                        {row.redutorConstitucional > 0
                          ? ` • Teto -${formatBRL(row.redutorConstitucional)}`
                          : ''}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.projDelta,
                        row.deltaLiquidoVs2026 > 0 && { color: COLORS.success },
                      ]}
                    >
                      {row.stage === 'none'
                        ? 'Base'
                        : formatBRL(row.deltaLiquidoVs2026, true)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.facultNote}>
              Obs.: Previsão baseada no texto do PL nº 6.339/2026 (Art. 1º e
              Tabela V — sujeito a sanção/publicação). Os valores de IRRF, Teto
              RGPS e Teto STF utilizam os parâmetros configurados abaixo.
            </Text>
          </View>

          {/* Career Parameters */}
          <View style={[styles.card, SHADOW, { marginTop: 12 }]}>
            <Text style={styles.cardTitle}>Carreira & Parcelas (Lei 15.349/2026)</Text>

            {/* Cargo */}
            <Text style={styles.label}>Cargo Efetivo</Text>
            <View style={styles.chipWrap}>
              {(
                [
                  { key: 'analista_legislativo', label: 'Analista Legislativo' },
                  { key: 'tecnico_legislativo', label: 'Técnico Legislativo' },
                ] as Array<{ key: CareerRole; label: string }>
              ).map((c) => {
                const active = state.simulator.cargo === c.key;
                return (
                  <Pressable
                    key={c.key}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() =>
                      updateSimulator((p) => ({ ...p, cargo: c.key }))
                    }
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {c.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Padrão stepper */}
            <View style={styles.stepperRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>
                  Padrão {state.simulator.padrao} (Classe {padraoInfo.classe})
                </Text>
                <Text style={styles.subHint}>
                  VB: {formatBRL(simResult.vencimentoBasico)} • GAL (0,74):{' '}
                  {formatBRL(simResult.gal)}
                </Text>
              </View>
              <View style={styles.stepperControls}>
                <Pressable
                  style={styles.stepBtn}
                  onPress={() =>
                    updateSimulator((p) => ({
                      ...p,
                      padrao: Math.max(1, p.padrao - 1),
                    }))
                  }
                >
                  <Text style={styles.stepBtnText}>-</Text>
                </Pressable>
                <Text style={styles.stepVal}>P{state.simulator.padrao}</Text>
                <Pressable
                  style={styles.stepBtn}
                  onPress={() =>
                    updateSimulator((p) => ({
                      ...p,
                      padrao: Math.min(10, p.padrao + 1),
                    }))
                  }
                >
                  <Text style={styles.stepBtnText}>+</Text>
                </Pressable>
              </View>
            </View>

            {/* GDAE (Art. 3º: 40% to 100% of VB_max) */}
            <View style={{ marginTop: 12 }}>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>
                  GDAE (Art. 3º): {state.simulator.gdaePercent}%
                </Text>
                <Text style={styles.valRight}>{formatBRL(simResult.gdae)}</Text>
              </View>
              <View style={styles.chipWrap}>
                {GDAE_QUICK.map((pct) => {
                  const active = state.simulator.gdaePercent === pct;
                  return (
                    <Pressable
                      key={pct}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() =>
                        updateSimulator((p) => ({ ...p, gdaePercent: pct }))
                      }
                    >
                      <Text
                        style={[
                          styles.chipText,
                          active && styles.chipTextActive,
                        ]}
                      >
                        {pct}%
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Adicional de Especialização (Art. 5º: 0% to 30% of VB_max) */}
            <View style={styles.stepperRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>
                  Adicional de Especialização (AQ):{' '}
                  {state.simulator.adicionalEspecializacaoPercent}%
                </Text>
                <Text style={styles.subHint}>
                  Sobre maior VB do cargo: {formatBRL(simResult.adicionalEspecializacao)}
                </Text>
              </View>
              <View style={styles.stepperControls}>
                <Pressable
                  style={styles.stepBtn}
                  onPress={() =>
                    updateSimulator((p) => ({
                      ...p,
                      adicionalEspecializacaoPercent: Math.max(
                        0,
                        p.adicionalEspecializacaoPercent - 1,
                      ),
                    }))
                  }
                >
                  <Text style={styles.stepBtnText}>-</Text>
                </Pressable>
                <Text style={styles.stepVal}>
                  {state.simulator.adicionalEspecializacaoPercent}%
                </Text>
                <Pressable
                  style={styles.stepBtn}
                  onPress={() =>
                    updateSimulator((p) => ({
                      ...p,
                      adicionalEspecializacaoPercent: Math.min(
                        30,
                        p.adicionalEspecializacaoPercent + 1,
                      ),
                    }))
                  }
                >
                  <Text style={styles.stepBtnText}>+</Text>
                </Pressable>
              </View>
            </View>

            {/* FC Level */}
            <View style={{ marginTop: 12 }}>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>
                  {plStageInfo.useTabelaV
                    ? `Função Comissionada (Tab. V • PL 6339 ${plStageInfo.year})`
                    : 'Função Comissionada (Anexo IV)'}
                </Text>
                <Text style={styles.valRight}>
                  {formatBRL(simResult.funcaoComissionada)}
                </Text>
              </View>
              <View style={styles.chipWrap}>
                {FC_OPTIONS.map((fc) => {
                  const active = state.simulator.fcLevel === fc;
                  return (
                    <Pressable
                      key={fc}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() =>
                        updateSimulator((p) => ({ ...p, fcLevel: fc }))
                      }
                    >
                      <Text
                        style={[
                          styles.chipText,
                          active && styles.chipTextActive,
                        ]}
                      >
                        {FC_VALUES_2026[fc].label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Month Type & Future Reajuste */}
            <View style={{ marginTop: 12 }}>
              <Text style={styles.label}>Tipo de Folha Simulada</Text>
              <View style={styles.chipWrap}>
                {(
                  [
                    { key: 'normal', label: 'Mês Normal' },
                    { key: 'ferias', label: 'Férias (+1/3)' },
                    { key: 'decimo_adiantamento', label: '13º Adiant.' },
                    { key: 'decimo_final', label: '13º Dezembro' },
                  ] as Array<{ key: SimulationMonthKind; label: string }>
                ).map((mk) => {
                  const active = state.simulator.monthKind === mk.key;
                  return (
                    <Pressable
                      key={mk.key}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() =>
                        updateSimulator((p) => ({ ...p, monthKind: mk.key }))
                      }
                    >
                      <Text
                        style={[
                          styles.chipText,
                          active && styles.chipTextActive,
                        ]}
                      >
                        {mk.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.stepperRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>
                  Simular Reajuste Linear Futuro: +{state.simulator.reajustePercent}%
                </Text>
                <Text style={styles.subHint}>
                  Aplica sobre VB, GAL, GDAE, AQ e FC
                </Text>
              </View>
              <View style={styles.stepperControls}>
                <Pressable
                  style={styles.stepBtn}
                  onPress={() =>
                    updateSimulator((p) => ({
                      ...p,
                      reajustePercent: Math.max(0, p.reajustePercent - 1),
                    }))
                  }
                >
                  <Text style={styles.stepBtnText}>-</Text>
                </Pressable>
                <Text style={styles.stepVal}>
                  {state.simulator.reajustePercent}%
                </Text>
                <Pressable
                  style={styles.stepBtn}
                  onPress={() =>
                    updateSimulator((p) => ({
                      ...p,
                      reajustePercent: Math.min(50, p.reajustePercent + 1),
                    }))
                  }
                >
                  <Text style={styles.stepBtnText}>+</Text>
                </Pressable>
              </View>
            </View>
          </View>

          {/* Previdência, IRRF & Auxílios */}
          <View style={[styles.card, SHADOW, { marginTop: 12 }]}>
            <Text style={styles.cardTitle}>Previdência, IRRF e Auxílios</Text>

            <View style={styles.chipWrap}>
              <Pressable
                style={[
                  styles.chip,
                  state.simulator.previdenciaRegime === 'rpc_funpresp' &&
                    styles.chipActive,
                ]}
                onPress={() =>
                  updateSimulator((p) => ({
                    ...p,
                    previdenciaRegime: 'rpc_funpresp',
                  }))
                }
              >
                <Text
                  style={[
                    styles.chipText,
                    state.simulator.previdenciaRegime === 'rpc_funpresp' &&
                      styles.chipTextActive,
                  ]}
                >
                  RPC (Pós-2013 + Funpresp)
                </Text>
              </Pressable>
              <Pressable
                style={[
                  styles.chip,
                  state.simulator.previdenciaRegime === 'rpps_integral' &&
                    styles.chipActive,
                ]}
                onPress={() =>
                  updateSimulator((p) => ({
                    ...p,
                    previdenciaRegime: 'rpps_integral',
                  }))
                }
              >
                <Text
                  style={[
                    styles.chipText,
                    state.simulator.previdenciaRegime === 'rpps_integral' &&
                      styles.chipTextActive,
                  ]}
                >
                  RPPS Integral (Pré-2013)
                </Text>
              </Pressable>
            </View>

            {state.simulator.previdenciaRegime === 'rpc_funpresp' && (
              <View style={{ marginTop: 10 }}>
                <Text style={styles.label}>
                  Alíquota Funpresp-Exe (sobre excedente do teto RGPS)
                </Text>
                <View style={styles.chipWrap}>
                  {FUNPRESP_RATES.map((rate) => {
                    const active = state.simulator.funprespRatePercent === rate;
                    return (
                      <Pressable
                        key={rate}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() =>
                          updateSimulator((p) => ({
                            ...p,
                            funprespRatePercent: rate,
                          }))
                        }
                      >
                        <Text
                          style={[
                            styles.chipText,
                            active && styles.chipTextActive,
                          ]}
                        >
                          {rate === 0 ? 'Não participa' : `${rate.toFixed(1).replace('.', ',')}%`}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>
                    Incluir FC na base da Funpresp
                  </Text>
                  <Switch
                    value={state.simulator.includeFcInFunpresp}
                    onValueChange={(v) =>
                      updateSimulator((p) => ({ ...p, includeFcInFunpresp: v }))
                    }
                    trackColor={{ true: COLORS.primary }}
                  />
                </View>
              </View>
            )}

            <View style={styles.stepperRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Dependentes IRRF</Text>
                <Text style={styles.subHint}>Dedução de R$ 189,59 cada</Text>
              </View>
              <View style={styles.stepperControls}>
                <Pressable
                  style={styles.stepBtn}
                  onPress={() =>
                    updateSimulator((p) => ({
                      ...p,
                      irrfDependents: Math.max(0, p.irrfDependents - 1),
                    }))
                  }
                >
                  <Text style={styles.stepBtnText}>-</Text>
                </Pressable>
                <Text style={styles.stepVal}>{state.simulator.irrfDependents}</Text>
                <Pressable
                  style={styles.stepBtn}
                  onPress={() =>
                    updateSimulator((p) => ({
                      ...p,
                      irrfDependents: Math.min(10, p.irrfDependents + 1),
                    }))
                  }
                >
                  <Text style={styles.stepBtnText}>+</Text>
                </Pressable>
              </View>
            </View>

            <View style={[styles.twoCol, { marginTop: 10 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Auxílios Isentos (R$)</Text>
                <TextInput
                  style={styles.input}
                  value={auxiliosText}
                  onChangeText={(v) => {
                    setAuxiliosText(v);
                    updateSimulator((p) => ({
                      ...p,
                      auxilios: Math.max(0, parseBRNumber(v)),
                    }));
                  }}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Eventuais / Noturna (R$)</Text>
                <TextInput
                  style={styles.input}
                  value={eventuaisText}
                  onChangeText={(v) => {
                    setEventuaisText(v);
                    updateSimulator((p) => ({
                      ...p,
                      outrasEventuais: Math.max(0, parseBRNumber(v)),
                    }));
                  }}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>

            <View style={{ marginTop: 8 }}>
              <Text style={styles.label}>Teto Constitucional STF (R$)</Text>
              <TextInput
                style={styles.input}
                value={tetoText}
                onChangeText={(v) => {
                  setTetoText(v);
                  const n = parseBRNumber(v);
                  if (n > 0) {
                    updateSimulator((p) => ({ ...p, tetoConstitucional: n }));
                  }
                }}
                keyboardType="decimal-pad"
              />
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>
                Especialidade Consultoria (+0,50 GAL)
              </Text>
              <Switch
                value={state.simulator.consultoriaExtra}
                onValueChange={(v) =>
                  updateSimulator((p) => ({ ...p, consultoriaExtra: v }))
                }
                trackColor={{ true: COLORS.primary }}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Abono de Permanência</Text>
              <Switch
                value={state.simulator.abonoPermanencia}
                onValueChange={(v) =>
                  updateSimulator((p) => ({ ...p, abonoPermanencia: v }))
                }
                trackColor={{ true: COLORS.primary }}
              />
            </View>
          </View>

          {/* Detailed Simulated Payslip Breakdown */}
          <View style={[styles.card, SHADOW, { marginTop: 12 }]}>
            <Text style={styles.cardTitle}>Detalhamento do Contracheque Simulado</Text>
            <View style={styles.sheetBox}>
              <SheetLine label="Vencimento Básico" value={simResult.vencimentoBasico} />
              <SheetLine label="GAL (0,74 × VB)" value={simResult.gal} />
              {simResult.galConsultoria > 0 && (
                <SheetLine label="Acréscimo GAL Consultoria" value={simResult.galConsultoria} />
              )}
              <SheetLine
                label={`GDAE (${state.simulator.gdaePercent}% × VB máx)`}
                value={simResult.gdae}
              />
              <SheetLine label="VPI" value={simResult.vpi} />
              <SheetLine
                label="Subtotal Remuneração Fixa"
                value={simResult.remuneracaoFixa}
                bold
              />
              <SheetLine
                label={`Adic. Especialização (${state.simulator.adicionalEspecializacaoPercent}%)`}
                value={simResult.adicionalEspecializacao}
              />
              {simResult.funcaoComissionada > 0 && (
                <SheetLine
                  label={
                    plStageInfo.useTabelaV &&
                    PL6339_FC_CORRELATION[state.simulator.fcLevel].cdLevel
                      ? `Função (${FC_VALUES_2026[state.simulator.fcLevel].label} • ${PL6339_FC_CORRELATION[state.simulator.fcLevel].cdLevel} Tab. V)`
                      : `Função (${FC_VALUES_2026[state.simulator.fcLevel].label})`
                  }
                  value={simResult.funcaoComissionada}
                />
              )}
              {simResult.outrasEventuais > 0 && (
                <SheetLine label="Eventuais / Noturna" value={simResult.outrasEventuais} />
              )}
              {simResult.tercoFerias > 0 && (
                <SheetLine label="Férias (1/3 Constitucional)" value={simResult.tercoFerias} />
              )}
              {simResult.gratificacaoNatalina > 0 && (
                <SheetLine label="Gratificação Natalina (13º)" value={simResult.gratificacaoNatalina} />
              )}
              {simResult.abonoPermanenciaValor > 0 && (
                <SheetLine label="Abono de Permanência" value={simResult.abonoPermanenciaValor} />
              )}
              {simResult.redutorConstitucional > 0 && (
                <SheetLine
                  label="Redutor Constitucional"
                  value={-simResult.redutorConstitucional}
                  danger
                />
              )}
              <View style={styles.divider} />
              <SheetLine label="RPPS (Previdência)" value={-simResult.rpps} danger />
              {simResult.funpresp > 0 && (
                <SheetLine label="Funpresp-Exe" value={-simResult.funpresp} danger />
              )}
              <SheetLine label="Imposto de Renda (IRRF)" value={-simResult.irrf} danger />
              <View style={styles.divider} />
              <SheetLine
                label="Líquido Após Descontos"
                value={simResult.liquidoAposDescontos}
                bold
                highlight
              />
              <SheetLine label="Auxílios (Isentos)" value={simResult.auxilios} />
              <SheetLine
                label="TOTAL (OBRIGATÓRIO + AUXÍLIOS)"
                value={simResult.totalRecebidoComAuxilios}
                bold
                highlight
              />
              {proSaudeToday.totalMonthly > 0 && (
                <>
                  <View style={styles.divider} />
                  <Text style={styles.sheetGroupTitle}>
                    PRÓ-SAÚDE FIXO ({proSaudeToday.tableUsed.name.toUpperCase()})
                  </Text>
                  {proSaudeToday.titularValue > 0 && (
                    <SheetLine
                      label={`Titular (${proSaudeToday.titularAge} anos • ${proSaudeToday.titularBracket})`}
                      value={-proSaudeToday.titularValue}
                      danger
                    />
                  )}
                  {proSaudeToday.dependentItems.map((d) => (
                    <SheetLine
                      key={d.id}
                      label={`${d.name}${d.age !== null ? ` (${d.age}a)` : ''}`}
                      value={-d.value}
                      danger
                    />
                  ))}
                  {proSaudeToday.extraFixedMonthly > 0 && (
                    <SheetLine
                      label="Mensalidade Especial / Extra"
                      value={-proSaudeToday.extraFixedMonthly}
                      danger
                    />
                  )}
                  <SheetLine
                    label="LÍQUIDO EM CONTA (APÓS PRÓ-SAÚDE)"
                    value={simLiquidoEmConta}
                    bold
                    highlight
                  />
                </>
              )}
            </View>
          </View>

          {/* Future Career Progression Table (Current Padrão -> Padrão 10) */}
          <View style={[styles.card, SHADOW, { marginTop: 12 }]}>
            <Text style={styles.cardTitle}>
              Projeção Futura por Progressão (P{state.simulator.padrao} → P10)
            </Text>
            <Text style={styles.subHint}>
              Mantendo GDAE {state.simulator.gdaePercent}%, AQ{' '}
              {state.simulator.adicionalEspecializacaoPercent}% e{' '}
              {FC_VALUES_2026[state.simulator.fcLevel].label}
            </Text>

            <View style={[styles.switchRow, { marginTop: 6 }]}>
              <Text style={styles.switchLabel}>
                Aplicar reajustes do PL 6339/2026 ano a ano (2027–2030)
              </Text>
              <Switch
                value={projIncludePl6339}
                onValueChange={setProjIncludePl6339}
                trackColor={{ true: COLORS.primary }}
              />
            </View>

            <View style={{ marginTop: 6, gap: 6 }}>
              {progressionRows.map((row) => (
                <View key={row.padrao} style={styles.projRow}>
                  <View style={styles.projBadge}>
                    <Text style={styles.projBadgeText}>P{row.padrao}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.projMain}>
                      {row.proSaudeMonthly > 0
                        ? `Conta ${formatBRL(row.liquidoEmConta)}`
                        : `Líq. ${formatBRL(row.liquido)}`}{' '}
                      <Text style={styles.projTotalSub}>
                        {row.proSaudeMonthly > 0
                          ? `(Pró-Saúde: -${formatBRL(row.proSaudeMonthly)})`
                          : `(c/ aux: ${formatBRL(row.totalComAuxilios)})`}
                      </Text>
                    </Text>
                    <Text style={styles.projSub}>
                      {row.futureYear} • Classe {row.classe}
                      {row.pl6339Stage !== 'none'
                        ? ` • PL ${getPl6339StageInfo(row.pl6339Stage).careerPercentLabel}`
                        : ''}
                      {row.titularAge !== null ? ` • ${row.titularAge}a` : ''} •
                      Bruto {formatBRL(row.bruto)}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.projDelta,
                      row.deltaLiquido > 0 && { color: COLORS.success },
                    ]}
                  >
                    {row.deltaLiquido === 0
                      ? 'Atual'
                      : formatBRL(row.deltaLiquido, true)}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {/* Future GDAE Scenarios */}
          <View style={[styles.card, SHADOW, { marginTop: 12 }]}>
            <Text style={styles.cardTitle}>
              Cenários Futuros da GDAE (Padrão {state.simulator.padrao})
            </Text>
            <View style={{ gap: 6 }}>
              {gdaeScenarios.map((sc) => (
                <View key={sc.pct} style={styles.projRow}>
                  <View style={[styles.projBadge, { backgroundColor: COLORS.infoBg }]}>
                    <Text style={[styles.projBadgeText, { color: COLORS.info }]}>
                      {sc.pct}%
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.projMain}>
                      Líq. {formatBRL(sc.liquido)}{' '}
                      <Text style={styles.projTotalSub}>
                        (c/ aux: {formatBRL(sc.total)})
                      </Text>
                    </Text>
                    <Text style={styles.projSub}>
                      Bruto {formatBRL(sc.bruto)}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.projDelta,
                      sc.delta > 0 && { color: COLORS.success },
                      sc.delta < 0 && { color: COLORS.danger },
                    ]}
                  >
                    {sc.delta === 0 ? 'Atual' : formatBRL(sc.delta, true)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      )}

      {/* Historical Payslip Detail Modal */}
      <Modal
        visible={detailRecord !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setDetailRecord(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            {detailRecord && (
              <ScrollView>
                <View style={styles.rowBetween}>
                  <View>
                    <Text style={styles.modalTitle}>
                      Contracheque {MONTH_SHORT[detailRecord.month - 1]}/
                      {detailRecord.year}
                    </Text>
                    <Text style={styles.subHint}>
                      {detailRecord.serverIdentifier} • Ingresso{' '}
                      {detailRecord.totals.anoIngresso}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => setDetailRecord(null)}
                    hitSlop={10}
                  >
                    <Ionicons
                      name="close"
                      size={24}
                      color={COLORS.textSecondary}
                    />
                  </Pressable>
                </View>

                <View style={[styles.sheetBox, { marginTop: 12 }]}>
                  <Text style={styles.sheetGroupTitle}>PROVENTOS</Text>
                  <SheetLine
                    label="Remuneração Fixa"
                    value={detailRecord.totals.remuneracaoFixa}
                  />
                  <SheetLine
                    label="Vantagens Pessoais (AQ)"
                    value={detailRecord.totals.vantagensPessoais}
                  />
                  {detailRecord.totals.funcaoComissionada !== 0 && (
                    <SheetLine
                      label="Função / Cargo em Comissão"
                      value={detailRecord.totals.funcaoComissionada}
                    />
                  )}
                  {detailRecord.totals.gratificacaoNatalina !== 0 && (
                    <SheetLine
                      label="Gratificação Natalina (13º)"
                      value={detailRecord.totals.gratificacaoNatalina}
                    />
                  )}
                  {detailRecord.totals.feriasTerco !== 0 && (
                    <SheetLine
                      label="Férias (1/3 Constitucional)"
                      value={detailRecord.totals.feriasTerco}
                    />
                  )}
                  {detailRecord.totals.outrasEventuais !== 0 && (
                    <SheetLine
                      label="Outras Remunerações Eventuais"
                      value={detailRecord.totals.outrasEventuais}
                    />
                  )}
                  {detailRecord.totals.abonoPermanencia !== 0 && (
                    <SheetLine
                      label="Abono de Permanência"
                      value={detailRecord.totals.abonoPermanencia}
                    />
                  )}

                  <View style={styles.divider} />
                  <Text style={styles.sheetGroupTitle}>DESCONTOS OBRIGATÓRIOS</Text>
                  {detailRecord.totals.redutorConstitucional !== 0 && (
                    <SheetLine
                      label="Redutor Constitucional"
                      value={detailRecord.totals.redutorConstitucional}
                      danger
                    />
                  )}
                  <SheetLine
                    label="Contribuição Previdenciária"
                    value={detailRecord.totals.contribuicaoPrevidenciaria}
                    danger
                  />
                  <SheetLine
                    label="Imposto de Renda (IRRF)"
                    value={detailRecord.totals.impostoRenda}
                    danger
                  />

                  <View style={styles.divider} />
                  <SheetLine
                    label="Líquido Após Descontos"
                    value={detailRecord.totals.remuneracaoAposDescontos}
                    bold
                    highlight
                  />

                  <Text style={[styles.sheetGroupTitle, { marginTop: 8 }]}>
                    INDENIZATÓRIAS E AUXÍLIOS
                  </Text>
                  <SheetLine label="Auxílios" value={detailRecord.totals.auxilios} />
                  {detailRecord.totals.diarias !== 0 && (
                    <SheetLine label="Diárias" value={detailRecord.totals.diarias} />
                  )}
                  {detailRecord.totals.vantagensIndenizatorias !== 0 && (
                    <SheetLine
                      label="Vantagens Indenizatórias"
                      value={detailRecord.totals.vantagensIndenizatorias}
                    />
                  )}

                  <View style={styles.divider} />
                  <SheetLine
                    label="TOTAL RECEBIDO NO MÊS"
                    value={detailRecord.totalRecebido}
                    bold
                    highlight
                  />
                  {(() => {
                    const histDate = `${detailRecord.year}-${pad2(detailRecord.month)}-15`;
                    const histPS = calculateProSaudeMonthly(
                      settings.proSaude,
                      histDate,
                    );
                    if (!histPS.enabled || histPS.totalMonthly <= 0) return null;
                    return (
                      <>
                        <View style={styles.divider} />
                        <SheetLine
                          label={`Pró-Saúde fixo est. (${histPS.titularAge !== null ? `${histPS.titularAge}a • ` : ''}${histPS.tableUsed.name})`}
                          value={-histPS.totalMonthly}
                          danger
                        />
                        <SheetLine
                          label="Estimativa em conta (s/ copart.)"
                          value={round2(
                            detailRecord.totalRecebido - histPS.totalMonthly,
                          )}
                          bold
                        />
                      </>
                    );
                  })()}
                </View>

                <Text style={styles.facultNote}>
                  Obs.: Valores oficiais do Portal da Transparência (apenas
                  descontos obrigatórios). O líquido depositado em conta terá
                  descontos facultativos/pessoais (ex.: Pró-Saúde — mensalidade,
                  mensalidade especial e participação).
                </Text>

                {detailRecord.sheets.length > 1 && (
                  <View style={{ marginTop: 14, gap: 8 }}>
                    <Text style={styles.cardTitle}>
                      Folhas que compõem este mês ({detailRecord.sheets.length})
                    </Text>
                    {detailRecord.sheets.map((s, idx) => (
                      <View key={idx} style={styles.subSheetCard}>
                        <Text style={styles.subSheetTitle}>
                          {s.folhaPagamento}
                        </Text>
                        <Text style={styles.subHint}>
                          Líquido: {formatBRL(s.remuneracaoAposDescontos)} •
                          Auxílios: {formatBRL(s.auxilios)}
                          {s.gratificacaoNatalina > 0
                            ? ` • 13º: ${formatBRL(s.gratificacaoNatalina)}`
                            : ''}
                          {s.feriasTerco > 0
                            ? ` • Férias: ${formatBRL(s.feriasTerco)}`
                            : ''}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function SheetLine({
  label,
  value,
  bold,
  danger,
  highlight,
}: {
  label: string;
  value: number;
  bold?: boolean;
  danger?: boolean;
  highlight?: boolean;
}) {
  return (
    <View style={styles.sheetRow}>
      <Text
        style={[
          styles.sheetLabel,
          bold && { fontWeight: '800', color: COLORS.text },
        ]}
      >
        {label}
      </Text>
      <Text
        style={[
          styles.sheetVal,
          bold && { fontWeight: '800' },
          danger && { color: COLORS.danger },
          highlight && { color: COLORS.primaryDark, fontSize: 15 },
        ]}
      >
        {formatBRL(value)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  centerLoading: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  topHeader: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
    backgroundColor: COLORS.bg,
  },
  pageTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: 10,
  },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.border,
    borderRadius: 12,
    padding: 4,
  },
  segBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 9,
  },
  segBtnActive: { backgroundColor: COLORS.card },
  segText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  segTextActive: { color: COLORS.primary },
  scroll: { padding: 16, paddingTop: 6, paddingBottom: 34 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 15,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  rowGap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  miniLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  serverIdText: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.primaryDark,
    marginTop: 2,
  },
  ghostChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
  },
  ghostChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  yearRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  yearChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  yearChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  yearChipText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textSecondary,
  },
  yearChipTextActive: { color: COLORS.white },
  btnRow: { flexDirection: 'row', gap: 8 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 13.5,
  },
  outlineBtn: {
    width: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
    backgroundColor: COLORS.primarySoft,
  },
  progressMsg: {
    fontSize: 12,
    color: COLORS.primaryDark,
    fontWeight: '600',
    marginTop: 8,
    textAlign: 'center',
  },
  kpiRow: { flexDirection: 'row', gap: 8 },
  kpiBox: {
    flex: 1,
    backgroundColor: COLORS.cardAlt,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  kpiValue: {
    fontSize: 14.5,
    fontWeight: '800',
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  chartWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    height: 92,
    marginTop: 14,
    paddingTop: 6,
  },
  chartCol: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
  },
  chartBarTrack: {
    flex: 1,
    width: '100%',
    maxWidth: 22,
    backgroundColor: COLORS.bg,
    borderRadius: 6,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  chartBarFill: {
    width: '100%',
    backgroundColor: COLORS.primary,
    borderRadius: 6,
  },
  chartLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
    paddingVertical: 14,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.cardAlt,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  monthRowTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.text,
  },
  monthRowSub: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  monthRowMuted: {
    fontSize: 11.5,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  monthTotalValue: {
    fontSize: 14.5,
    fontWeight: '800',
    color: COLORS.primaryDark,
    fontVariant: ['tabular-nums'],
  },
  monthDetailHint: {
    fontSize: 11,
    color: COLORS.primary,
    fontWeight: '700',
  },
  dlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
  },
  dlPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  miniTag: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.info,
    backgroundColor: COLORS.infoBg,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  miniTagGreen: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.success,
    backgroundColor: COLORS.successBg,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  heroCard: {
    backgroundColor: COLORS.primaryDark,
    borderRadius: 20,
    padding: 16,
  },
  heroKicker: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#A7F3D0',
    letterSpacing: 0.7,
  },
  heroReset: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.white,
    textDecorationLine: 'underline',
  },
  heroCaption: {
    fontSize: 12,
    color: '#CCFBF1',
    marginTop: 8,
  },
  heroBig: {
    fontSize: 34,
    fontWeight: '800',
    color: COLORS.white,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
    marginBottom: 12,
  },
  heroGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  heroMiniBox: {
    width: '48.5%',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    padding: 10,
  },
  heroMiniLabel: {
    fontSize: 11,
    color: '#CCFBF1',
  },
  heroMiniVal: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.white,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  tetoAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    backgroundColor: 'rgba(217, 119, 6, 0.35)',
    borderRadius: 10,
    padding: 8,
  },
  tetoAlertText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FEF3C7',
  },
  label: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 5,
  },
  subHint: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
  },
  valRight: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primaryDark,
    fontVariant: ['tabular-nums'],
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  chipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  chipTextActive: { color: COLORS.white },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  stepVal: {
    minWidth: 34,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.text,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 5,
    marginTop: 4,
  },
  switchLabel: {
    flex: 1,
    fontSize: 13,
    color: COLORS.text,
  },
  twoCol: { flexDirection: 'row', gap: 10 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: COLORS.text,
    backgroundColor: COLORS.cardAlt,
  },
  sheetBox: {
    backgroundColor: COLORS.cardAlt,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 6,
  },
  sheetGroupTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.7,
    marginBottom: 2,
  },
  sheetRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  sheetLabel: {
    flex: 1,
    fontSize: 12.5,
    color: COLORS.textSecondary,
  },
  sheetVal: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
    fontVariant: ['tabular-nums'],
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 4,
  },
  projRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.cardAlt,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  projBadge: {
    width: 42,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
  },
  projBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  projMain: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.text,
    fontVariant: ['tabular-nums'],
  },
  projTotalSub: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  projSub: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  projDelta: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '88%',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.text,
  },
  subSheetCard: {
    backgroundColor: COLORS.cardAlt,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  subSheetTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: 2,
  },
  facultNote: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    lineHeight: 16,
    marginTop: 10,
    fontStyle: 'italic',
  },
  heroDisclaimer: {
    fontSize: 11,
    color: '#CCFBF1',
    lineHeight: 15,
    marginTop: 10,
    opacity: 0.9,
  },
  plHeroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.25)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 10,
    alignSelf: 'flex-start',
  },
  plHeroBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#D1FAE5',
    fontVariant: ['tabular-nums'],
  },
  plPillTag: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.primaryDark,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  plStageRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  plStageChip: {
    flexGrow: 1,
    minWidth: '18%',
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 11,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
  },
  plStageChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  plStageChipTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.text,
  },
  plStageChipTitleActive: {
    color: COLORS.white,
  },
  plStageChipSub: {
    fontSize: 9.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  plStageChipSubActive: {
    color: '#CCFBF1',
  },
  plInfoBanner: {
    marginTop: 10,
    backgroundColor: COLORS.primarySoft,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
  },
  plInfoBannerTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  plInfoBannerSub: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  projRowSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
});
