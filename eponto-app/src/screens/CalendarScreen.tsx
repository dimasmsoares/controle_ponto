import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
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
import { AddPunchModal } from '../components/AddPunchModal';
import {
  ABSENCE_TYPE_META,
  formatClock,
  formatDateBR,
  formatDuration,
  formatMinutesSigned,
  getMonthNameBR,
  pad2,
  parseClockToMinutes,
  parseDateKey,
} from '../domain/defaults';
import { findScheduledAbsenceForDate } from '../domain/epontoEngine';
import {
  AbonoType,
  DayConsolidation,
  DayOverride,
  DayType,
} from '../domain/types';
import { useApp } from '../state/AppContext';
import { COLORS, SHADOW } from '../theme';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const DAY_TYPES: Array<{ value: DayType; label: string }> = [
  { value: 'normal', label: 'Normal' },
  { value: 'feriado', label: 'Feriado' },
  { value: 'ponto_facultativo', label: 'Ponto Fac.' },
  { value: 'ferias', label: 'Férias' },
  { value: 'recesso', label: 'Recesso' },
  { value: 'licenca', label: 'Afastamento' },
];

export function CalendarScreen() {
  const {
    todayKey,
    settings,
    overrides,
    selectedMonthKey,
    setSelectedMonthKey,
    selectedMonthConsolidation,
    upsertDayOverride,
    deletePunch,
  } = useApp();

  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [addPunchVisible, setAddPunchVisible] = useState(false);

  // Abono quick form inside Day Detail modal
  const [abonoType, setAbonoType] = useState<AbonoType>('saude');
  const [abonoStart, setAbonoStart] = useState('08:00');
  const [abonoEnd, setAbonoEnd] = useState('10:00');

  const shiftMonth = (delta: number) => {
    const [y, m] = selectedMonthKey.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setSelectedMonthKey(`${d.getFullYear()}-${pad2(d.getMonth() + 1)}`);
  };

  const calendarCells = useMemo(() => {
    const days = selectedMonthConsolidation.days;
    if (days.length === 0) return [];
    const firstDow = parseDateKey(days[0].date).getDay();
    const cells: Array<DayConsolidation | null> = [];
    for (let i = 0; i < firstDow; i += 1) cells.push(null);
    for (const d of days) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [selectedMonthConsolidation]);

  const selectedDay = useMemo(
    () =>
      selectedDayKey
        ? selectedMonthConsolidation.days.find((d) => d.date === selectedDayKey) ??
          null
        : null,
    [selectedDayKey, selectedMonthConsolidation],
  );

  const currentOverride: DayOverride | null = selectedDayKey
    ? overrides[selectedDayKey] ?? {
        date: selectedDayKey,
        dayType: 'normal',
        abonos: [],
      }
    : null;

  const updateCurrentOverride = (patch: Partial<DayOverride>) => {
    if (!currentOverride) return;
    upsertDayOverride({ ...currentOverride, ...patch });
  };

  const handleAddAbono = () => {
    if (!currentOverride) return;
    const s = parseClockToMinutes(abonoStart);
    const e = parseClockToMinutes(abonoEnd);
    if (s === null || e === null || e <= s) {
      Alert.alert(
        'Intervalo inválido',
        'Informe início e fim no formato HH:MM com fim maior que início.',
      );
      return;
    }
    const nextAbonos = [
      ...currentOverride.abonos,
      {
        id: `abono_${Date.now()}`,
        type: abonoType,
        startTime: formatClock(s),
        endTime: formatClock(e),
      },
    ];
    updateCurrentOverride({ abonos: nextAbonos });
  };

  const handleDeleteAbono = (id: string) => {
    if (!currentOverride) return;
    updateCurrentOverride({
      abonos: currentOverride.abonos.filter((a) => a.id !== id),
    });
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Month Header */}
        <View style={styles.monthHeader}>
          <Pressable
            style={styles.monthArrow}
            onPress={() => shiftMonth(-1)}
            hitSlop={10}
          >
            <Ionicons name="chevron-back" size={22} color={COLORS.text} />
          </Pressable>
          <Text style={styles.monthTitle}>
            {getMonthNameBR(selectedMonthKey)}
          </Text>
          <Pressable
            style={styles.monthArrow}
            onPress={() => shiftMonth(1)}
            hitSlop={10}
          >
            <Ionicons name="chevron-forward" size={22} color={COLORS.text} />
          </Pressable>
        </View>

        {/* Monthly e-Ponto Summary Bar */}
        <View style={[styles.summaryCard, SHADOW]}>
          <View style={styles.summaryRow}>
            <View style={styles.summaryCol}>
              <Text style={styles.summaryLabel}>Saldo J.O.</Text>
              <Text
                style={[
                  styles.summaryValue,
                  {
                    color:
                      selectedMonthConsolidation.joBalanceIncludingTodayMinutes >=
                      0
                        ? COLORS.success
                        : COLORS.danger,
                  },
                ]}
              >
                {formatMinutesSigned(
                  selectedMonthConsolidation.joBalanceIncludingTodayMinutes,
                )}
              </Text>
            </View>
            {settings.sobreavisoEnabled && (
              <View style={styles.summaryCol}>
                <Text style={styles.summaryLabel}>Sobreaviso</Text>
                <Text style={[styles.summaryValue, { color: COLORS.primary }]}>
                  +
                  {formatDuration(
                    selectedMonthConsolidation.sobreavisoAvailableIncludingTodayMinutes,
                  )}
                </Text>
              </View>
            )}
            <View style={styles.summaryCol}>
              <Text style={styles.summaryLabel}>Prévia Banco</Text>
              <Text
                style={[
                  styles.summaryValue,
                  {
                    color:
                      selectedMonthConsolidation.bancoPreviewTotalMinutes >= 0
                        ? COLORS.success
                        : COLORS.danger,
                  },
                ]}
              >
                {formatMinutesSigned(
                  selectedMonthConsolidation.bancoPreviewTotalMinutes,
                )}
              </Text>
            </View>
          </View>

          <View style={styles.summaryFooter}>
            <Text style={styles.summaryFootText}>
              Dias úteis: {selectedMonthConsolidation.businessDaysElapsed}/
              {selectedMonthConsolidation.businessDaysTotal}
            </Text>
            {selectedMonthConsolidation.daysNeedingAdjustment > 0 && (
              <Text style={[styles.summaryFootText, { color: COLORS.warning }]}>
                • {selectedMonthConsolidation.daysNeedingAdjustment} dia(s) p/
                ajuste
              </Text>
            )}
          </View>
        </View>

        {/* Calendar Grid */}
        <View style={[styles.calendarCard, SHADOW]}>
          <View style={styles.weekRow}>
            {WEEKDAYS.map((w) => (
              <Text key={w} style={styles.weekLabel}>
                {w}
              </Text>
            ))}
          </View>

          <View style={styles.grid}>
            {calendarCells.map((day, index) => {
              if (!day) {
                return <View key={`empty_${index}`} style={styles.dayCellEmpty} />;
              }
              const dayNum = Number(day.date.split('-')[2]);
              const isToday = day.date === todayKey;
              const isFuture = day.date > todayKey;
              const hasActivity = day.punches.length > 0 || day.dayType !== 'normal';

              const showBalance =
                !isFuture && (day.isWorkday || day.punches.length > 0);

              return (
                <Pressable
                  key={day.date}
                  style={[
                    styles.dayCell,
                    day.isWeekend && styles.dayCellWeekend,
                    isToday && styles.dayCellToday,
                  ]}
                  onPress={() => setSelectedDayKey(day.date)}
                >
                  {/* ePonto-style top strip (orange if needs adjustment!) */}
                  <View
                    style={[
                      styles.dayTopBar,
                      day.needsAdjustment && styles.dayTopBarOrange,
                      day.dayType !== 'normal' && styles.dayTopBarLeave,
                    ]}
                  >
                    <View style={styles.dayTopIcons}>
                      {day.blockedNoBreak && (
                        <Text style={styles.miniBadgeDanger}>⊘</Text>
                      )}
                      {day.hasNocturnalSession && (
                        <Ionicons
                          name="moon"
                          size={9}
                          color={
                            day.nocturnalValidated ? COLORS.text : COLORS.white
                          }
                        />
                      )}
                      {day.dayType !== 'normal' && (
                        <Ionicons
                          name="calendar-outline"
                          size={9}
                          color={COLORS.primaryDark}
                        />
                      )}
                    </View>
                    <Text
                      style={[
                        styles.dayNumText,
                        day.needsAdjustment && { color: COLORS.white },
                      ]}
                    >
                      {dayNum}
                    </Text>
                  </View>

                  <View style={styles.dayBody}>
                    {day.dayType !== 'normal' ? (
                      <Text style={styles.leaveTag} numberOfLines={1}>
                        {ABSENCE_TYPE_META[day.dayType].shortTag}
                      </Text>
                    ) : showBalance ? (
                      <Text
                        style={[
                          styles.dayBalanceText,
                          {
                            color:
                              day.balanceMinutes >= 0
                                ? COLORS.success
                                : COLORS.danger,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {formatMinutesSigned(day.balanceMinutes)}
                      </Text>
                    ) : (
                      <Text style={styles.dayMutedDash}>—</Text>
                    )}

                    {hasActivity && day.punches.length > 0 && (
                      <Text style={styles.punchCountText}>
                        {day.punches.length} reg.
                      </Text>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </View>

          {/* Legend */}
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View
                style={[styles.legendDot, { backgroundColor: COLORS.orangeHeader }]}
              />
              <Text style={styles.legendLabel}>Ajuste / fora janela</Text>
            </View>
            <View style={styles.legendItem}>
              <Text style={styles.miniBadgeDanger}>⊘</Text>
              <Text style={styles.legendLabel}>Bloqueio &gt;7h10</Text>
            </View>
            <View style={styles.legendItem}>
              <Ionicons name="moon" size={11} color={COLORS.text} />
              <Text style={styles.legendLabel}>Noturna</Text>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Day Detail Modal */}
      <Modal
        visible={selectedDay !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedDayKey(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            {selectedDay && currentOverride && (
              <ScrollView>
                <View style={styles.modalHeader}>
                  <View>
                    <Text style={styles.modalTitle}>
                      {formatDateBR(selectedDay.date)}
                    </Text>
                    <Text style={styles.modalSub}>
                      Presencial: {formatDuration(selectedDay.totalEffectiveMinutes)}
                      {settings.sobreavisoEnabled &&
                      settings.sobreavisoAlwaysCredited &&
                      selectedDay.sobreavisoDayMinutes > 0
                        ? ` (+${formatDuration(selectedDay.sobreavisoDayMinutes)} sobreav.)`
                        : ''}{' '}
                      • Meta: {formatDuration(selectedDay.expectedMinutes)} •
                      Saldo: {formatMinutesSigned(selectedDay.balanceMinutes)}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => setSelectedDayKey(null)}
                    hitSlop={10}
                  >
                    <Ionicons
                      name="close"
                      size={24}
                      color={COLORS.textSecondary}
                    />
                  </Pressable>
                </View>

                {/* Scheduled absence notice (from Config) */}
                {(() => {
                  const sched = findScheduledAbsenceForDate(
                    selectedDay.date,
                    settings,
                  );
                  if (!sched) return null;
                  return (
                    <View style={styles.schedNotice}>
                      <Ionicons
                        name="calendar"
                        size={15}
                        color={COLORS.primaryDark}
                      />
                      <Text style={styles.schedNoticeText}>
                        Configurado previamente:{' '}
                        {ABSENCE_TYPE_META[sched.type].label}
                        {sched.label ? ` — ${sched.label}` : ''}
                      </Text>
                    </View>
                  );
                })()}

                {/* Warnings */}
                {selectedDay.warnings.length > 0 && (
                  <View style={styles.warnBox}>
                    {selectedDay.warnings.map((w, i) => (
                      <Text key={i} style={styles.warnBoxText}>
                        • {w}
                      </Text>
                    ))}
                  </View>
                )}

                {/* Punches */}
                <View style={styles.modalSection}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.modalSectionTitle}>Marcações</Text>
                    <Pressable
                      style={styles.miniAddBtn}
                      onPress={() => setAddPunchVisible(true)}
                    >
                      <Ionicons name="add" size={14} color={COLORS.white} />
                      <Text style={styles.miniAddText}>Marcação</Text>
                    </Pressable>
                  </View>

                  {selectedDay.punches.length === 0 ? (
                    <Text style={styles.mutedInfo}>Sem marcações neste dia.</Text>
                  ) : (
                    selectedDay.punches.map((p, idx) => (
                      <View key={p.id} style={styles.detailPunchRow}>
                        <Text style={styles.detailPunchText}>
                          {idx % 2 === 0 ? 'Entrada' : 'Saída'}:{' '}
                          <Text style={{ fontWeight: '800' }}>{p.time}</Text>
                          {p.collector ? ` (Col. ${p.collector})` : ''}
                        </Text>
                        <Pressable
                          onPress={() => deletePunch(p.id)}
                          hitSlop={10}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={17}
                            color={COLORS.danger}
                          />
                        </Pressable>
                      </View>
                    ))
                  )}
                </View>

                {/* Day Type (Normal / Feriado / Férias / Recesso / Licença) */}
                <View style={styles.modalSection}>
                  <Text style={styles.modalSectionTitle}>Tipo do Dia</Text>
                  <View style={styles.chipWrap}>
                    {DAY_TYPES.map((dt) => {
                      const active = currentOverride.dayType === dt.value;
                      return (
                        <Pressable
                          key={dt.value}
                          style={[styles.chip, active && styles.chipActive]}
                          onPress={() =>
                            updateCurrentOverride({ dayType: dt.value })
                          }
                        >
                          <Text
                            style={[
                              styles.chipText,
                              active && styles.chipTextActive,
                            ]}
                          >
                            {dt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                {/* Toggles */}
                <View style={styles.modalSection}>
                  <View style={styles.toggleRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.toggleTitle}>
                        Autorizar período fora da janela
                      </Text>
                      <Text style={styles.toggleSub}>
                        Valida horas antes das{' '}
                        {formatClock(settings.workWindow.startMinutes)} ou após{' '}
                        {formatClock(settings.workWindow.endMinutes)}
                      </Text>
                    </View>
                    <Switch
                      value={Boolean(currentOverride.authorizeOutsideWindow)}
                      onValueChange={(v) =>
                        updateCurrentOverride({ authorizeOutsideWindow: v })
                      }
                      trackColor={{ true: COLORS.primary }}
                    />
                  </View>

                  <View style={styles.toggleRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.toggleTitle}>
                        Dia com Sessão Noturna
                      </Text>
                      <Text style={styles.toggleSub}>
                        Valida entrada 19h–19h30 e saída 21h–21h30 (Q&A 4.6)
                      </Text>
                    </View>
                    <Switch
                      value={Boolean(currentOverride.hasNocturnalSession)}
                      onValueChange={(v) =>
                        updateCurrentOverride({ hasNocturnalSession: v })
                      }
                      trackColor={{ true: COLORS.primary }}
                    />
                  </View>
                </View>

                {/* Abonos */}
                <View style={styles.modalSection}>
                  <Text style={styles.modalSectionTitle}>
                    Abonos (Saúde máx. 3h/dia • Trabalho)
                  </Text>
                  {currentOverride.abonos.map((ab) => (
                    <View key={ab.id} style={styles.detailPunchRow}>
                      <Text style={styles.detailPunchText}>
                        {ab.type === 'saude' ? 'Saúde' : 'Trabalho'}:{' '}
                        {ab.startTime}–{ab.endTime}
                      </Text>
                      <Pressable
                        onPress={() => handleDeleteAbono(ab.id)}
                        hitSlop={10}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={17}
                          color={COLORS.danger}
                        />
                      </Pressable>
                    </View>
                  ))}

                  <View style={styles.abonoForm}>
                    <View style={styles.chipWrap}>
                      {(['saude', 'trabalho'] as AbonoType[]).map((t) => (
                        <Pressable
                          key={t}
                          style={[
                            styles.chip,
                            abonoType === t && styles.chipActive,
                          ]}
                          onPress={() => setAbonoType(t)}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              abonoType === t && styles.chipTextActive,
                            ]}
                          >
                            {t === 'saude' ? 'Saúde' : 'Trabalho'}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <View style={styles.abonoInputs}>
                      <TextInput
                        style={styles.timeInput}
                        value={abonoStart}
                        onChangeText={setAbonoStart}
                        placeholder="08:00"
                        maxLength={5}
                      />
                      <Text style={{ color: COLORS.textSecondary }}>até</Text>
                      <TextInput
                        style={styles.timeInput}
                        value={abonoEnd}
                        onChangeText={setAbonoEnd}
                        placeholder="10:00"
                        maxLength={5}
                      />
                      <Pressable
                        style={styles.miniAddBtn}
                        onPress={handleAddAbono}
                      >
                        <Text style={styles.miniAddText}>+ Abono</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {selectedDayKey && (
        <AddPunchModal
          visible={addPunchVisible}
          defaultDate={selectedDayKey}
          onClose={() => setAddPunchVisible(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 14, paddingBottom: 30 },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  monthArrow: {
    padding: 8,
    backgroundColor: COLORS.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  monthTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.text,
  },
  summaryCard: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  summaryCol: { alignItems: 'center' },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  summaryValue: {
    fontSize: 17,
    fontWeight: '800',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  summaryFooter: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  summaryFootText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  calendarCard: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 10,
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekLabel: {
    width: '14.28%',
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCellEmpty: {
    width: '14.28%',
    height: 68,
    padding: 2,
  },
  dayCell: {
    width: '14.28%',
    height: 68,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
    borderRadius: 6,
    overflow: 'hidden',
  },
  dayCellWeekend: {
    backgroundColor: COLORS.cardAlt,
  },
  dayCellToday: {
    borderColor: COLORS.primary,
    borderWidth: 2,
  },
  dayTopBar: {
    backgroundColor: COLORS.border,
    paddingHorizontal: 3,
    paddingVertical: 2,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dayTopBarOrange: {
    backgroundColor: COLORS.orangeHeader,
  },
  dayTopBarLeave: {
    backgroundColor: COLORS.primaryLight,
  },
  dayTopIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  dayNumText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.text,
  },
  miniBadgeDanger: {
    fontSize: 10,
    fontWeight: '900',
    color: COLORS.danger,
  },
  dayBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 1,
  },
  dayBalanceText: {
    fontSize: 10,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  leaveTag: {
    fontSize: 9,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  dayMutedDash: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  punchCountText: {
    fontSize: 9,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 3,
  },
  legendLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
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
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: COLORS.text,
  },
  modalSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 3,
  },
  warnBox: {
    backgroundColor: COLORS.dangerBg,
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
    gap: 4,
  },
  schedNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
    borderRadius: 11,
    padding: 10,
    marginBottom: 10,
  },
  schedNoticeText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  warnBoxText: {
    fontSize: 12,
    color: COLORS.danger,
    fontWeight: '600',
  },
  modalSection: {
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: 8,
  },
  modalSectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.text,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  miniAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  miniAddText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.white,
  },
  mutedInfo: {
    fontSize: 13,
    color: COLORS.textMuted,
  },
  detailPunchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.cardAlt,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  detailPunchText: {
    fontSize: 14,
    color: COLORS.text,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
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
  chipTextActive: {
    color: COLORS.white,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  toggleTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  toggleSub: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
  },
  abonoForm: {
    gap: 8,
    marginTop: 4,
  },
  abonoInputs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timeInput: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    width: 72,
    textAlign: 'center',
    fontSize: 14,
    color: COLORS.text,
    backgroundColor: COLORS.cardAlt,
  },
});
