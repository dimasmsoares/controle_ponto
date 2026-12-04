import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AddPunchModal } from '../components/AddPunchModal';
import {
  ABSENCE_TYPE_META,
  formatClock,
  formatDateBR,
  formatDuration,
  formatMinutesSigned,
  getWeekdayShortBR,
  REGIME_PRESETS,
} from '../domain/defaults';
import { findScheduledAbsenceForDate } from '../domain/epontoEngine';
import { createNativeClockAlarm } from '../services/notifications';
import { useApp } from '../state/AppContext';
import { COLORS, SHADOW } from '../theme';

interface TodayScreenProps {
  onOpenSettings: () => void;
}

export function TodayScreen({ onOpenSettings }: TodayScreenProps) {
  const {
    todayKey,
    nowMinutes,
    settings,
    isSampleSeeded,
    syncing,
    scheduledNotificationCount,
    todayConsolidation,
    currentMonthConsolidation,
    livePredictions,
    syncNow,
    addManualPunch,
    deletePunch,
  } = useApp();

  const [addModalVisible, setAddModalVisible] = useState(false);

  const handleSync = async () => {
    const res = await syncNow();
    if (!res.ok) {
      Alert.alert('Sincronização Gmail', res.message, [
        { text: 'Configurar Gmail', onPress: onOpenSettings },
        { text: 'OK' },
      ]);
    }
  };

  const handleQuickPunchNow = () => {
    const nextLabel =
      todayConsolidation.punches.length % 2 === 0 ? 'Entrada' : 'Saída';
    Alert.alert(
      `Registrar ${nextLabel} agora?`,
      `Horário: ${formatClock(nowMinutes)} (${formatDateBR(todayKey)})`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Registrar',
          onPress: () =>
            addManualPunch(todayKey, formatClock(nowMinutes), '110', 'Manual rápido'),
        },
      ],
    );
  };

  const handleDeletePunch = (id: string, time: string) => {
    Alert.alert('Remover marcação?', `Excluir o registro de ${time}?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => deletePunch(id) },
    ]);
  };

  const handleSetWatchClockAlarm = async (minutes: number, label: string) => {
    const ok = await createNativeClockAlarm(minutes, label);
    if (!ok) {
      Alert.alert(
        'Despertador nativo',
        'Disponível no Android (abre o Relógio Samsung já preenchido para tocar também no Galaxy Watch).',
      );
    }
  };

  const stateBadge = (() => {
    switch (livePredictions.state) {
      case 'working':
        return {
          label: 'TRABALHANDO AGORA',
          bg: COLORS.successBg,
          color: COLORS.success,
          icon: 'radio-button-on' as const,
        };
      case 'on_break':
        return {
          label: 'EM INTERVALO',
          bg: COLORS.warningBg,
          color: COLORS.warning,
          icon: 'cafe-outline' as const,
        };
      case 'finished_day':
        return {
          label: 'EXPEDIENTE CONCLUÍDO',
          bg: COLORS.infoBg,
          color: COLORS.info,
          icon: 'checkmark-circle' as const,
        };
      default:
        return {
          label: 'AGUARDANDO ENTRADA',
          bg: COLORS.bg,
          color: COLORS.textSecondary,
          icon: 'time-outline' as const,
        };
    }
  })();

  const sobreavisoAlways = settings.sobreavisoAlwaysCredited !== false;
  const inPersonTarget =
    settings.sobreavisoEnabled && sobreavisoAlways
      ? Math.max(
          1,
          settings.dailyExpectedMinutes - settings.sobreavisoDailyMinutes,
        )
      : Math.max(1, settings.dailyExpectedMinutes);
  const progressScaleMax = Math.max(
    inPersonTarget,
    settings.breakThresholdMinutes,
  );
  const progressPct = Math.min(
    100,
    Math.round((livePredictions.workedSoFarMinutes / progressScaleMax) * 100),
  );
  const sobreavisoMarkerPct = settings.sobreavisoEnabled
    ? Math.round(
        ((settings.dailyExpectedMinutes - settings.sobreavisoDailyMinutes) /
          progressScaleMax) *
          100,
      )
    : null;
  const breakLimitMarkerPct = Math.min(
    100,
    Math.round((settings.breakThresholdMinutes / progressScaleMax) * 100),
  );

  const preset = REGIME_PRESETS[settings.regime];
  const gmailConfigured =
    (settings.gmail.mode === 'apps_script' &&
      Boolean(settings.gmail.appsScriptUrl.trim())) ||
    (settings.gmail.mode === 'gmail_api' &&
      Boolean(settings.gmail.gmailAccessToken.trim()));

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={syncing}
            onRefresh={handleSync}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* Header */}
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.greeting}>
              {getWeekdayShortBR(todayKey)}, {formatDateBR(todayKey)}
            </Text>
            <Text style={styles.subtitle}>{preset.shortLabel}</Text>
          </View>
          <Pressable
            style={[styles.syncBtn, syncing && styles.syncBtnDisabled]}
            onPress={handleSync}
            disabled={syncing}
          >
            {syncing ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <Ionicons name="sync" size={18} color={COLORS.white} />
            )}
            <Text style={styles.syncBtnText}>
              {syncing ? 'Lendo...' : 'Gmail'}
            </Text>
          </Pressable>
        </View>

        {/* Today absence / holiday banner */}
        {todayConsolidation.dayType !== 'normal' && (() => {
          const sched = findScheduledAbsenceForDate(todayKey, settings);
          const meta = ABSENCE_TYPE_META[todayConsolidation.dayType];
          return (
            <View style={styles.holidayBanner}>
              <Ionicons name="calendar" size={19} color={COLORS.primaryDark} />
              <View style={{ flex: 1 }}>
                <Text style={styles.holidayBannerTitle}>
                  Hoje: {meta.label}
                  {sched?.label && sched.label !== meta.label
                    ? ` — ${sched.label}`
                    : ''}
                </Text>
                <Text style={styles.holidayBannerSub}>
                  Sem expediente esperado (00h00). Qualquer batida extra será
                  contabilizada integralmente.
                </Text>
              </View>
            </View>
          );
        })()}

        {/* Banner when using sample data / Gmail not configured */}
        {(!gmailConfigured || isSampleSeeded) && (
          <Pressable style={styles.setupBanner} onPress={onOpenSettings}>
            <Ionicons name="mail-unread-outline" size={20} color={COLORS.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.setupBannerTitle}>
                {isSampleSeeded
                  ? 'Modo Demonstração (08:30 • Coletor 110)'
                  : 'Conectar redirecionamento do Gmail'}
              </Text>
              <Text style={styles.setupBannerSub}>
                Toque para configurar o Outlook → Gmail em 2 min e ler seus pontos
                automaticamente.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.primary} />
          </Pressable>
        )}

        {/* Hero Status Card */}
        <View style={[styles.card, SHADOW]}>
          <View style={styles.heroTopRow}>
            <View style={[styles.statusPill, { backgroundColor: stateBadge.bg }]}>
              <Ionicons
                name={stateBadge.icon}
                size={14}
                color={stateBadge.color}
              />
              <Text style={[styles.statusPillText, { color: stateBadge.color }]}>
                {stateBadge.label}
              </Text>
            </View>
            <Text style={styles.clockNow}>Agora: {formatClock(nowMinutes)}</Text>
          </View>

          <View style={styles.bigTimeRow}>
            <Text style={styles.bigTime}>
              {formatDuration(livePredictions.workedSoFarMinutes)}
            </Text>
            <Text style={styles.bigTimeSub}>
              / {formatDuration(inPersonTarget)}
              {settings.sobreavisoEnabled && settings.sobreavisoAlwaysCredited
                ? ` (+${formatDuration(settings.sobreavisoDailyMinutes)} sobreav.)`
                : ''}
            </Text>
          </View>

          {/* Progress Bar with 7h00 & 7h10 markers */}
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${progressPct}%`,
                  backgroundColor: todayConsolidation.blockedNoBreak
                    ? COLORS.danger
                    : livePredictions.workedSoFarMinutes >= inPersonTarget
                      ? COLORS.success
                      : COLORS.primary,
                },
              ]}
            />
            {sobreavisoMarkerPct !== null && (
              <View
                style={[styles.marker, { left: `${sobreavisoMarkerPct}%` }]}
              />
            )}
            <View
              style={[
                styles.marker,
                styles.markerDanger,
                { left: `${breakLimitMarkerPct}%` },
              ]}
            />
          </View>

          <View style={styles.progressLegendRow}>
            <Text style={styles.legendText}>0h</Text>
            {settings.sobreavisoEnabled && (
              <Text style={styles.legendText}>
                {formatDuration(
                  settings.dailyExpectedMinutes -
                    settings.sobreavisoDailyMinutes,
                )}{' '}
                meta pres.
              </Text>
            )}
            <Text style={[styles.legendText, { color: COLORS.warning }]}>
              {formatDuration(settings.breakThresholdMinutes)} pausa obrig.
            </Text>
            {!settings.sobreavisoAlwaysCredited && (
              <Text style={styles.legendText}>
                {formatDuration(settings.dailyExpectedMinutes)}
              </Text>
            )}
          </View>

          {/* Break status strip */}
          <View style={styles.metaStrip}>
            <View style={styles.metaChip}>
              <Ionicons
                name={
                  livePredictions.hasValidMealBreak
                    ? 'checkmark-circle'
                    : 'restaurant-outline'
                }
                size={15}
                color={
                  livePredictions.hasValidMealBreak
                    ? COLORS.success
                    : COLORS.textSecondary
                }
              />
              <Text
                style={[
                  styles.metaChipText,
                  livePredictions.hasValidMealBreak && { color: COLORS.success },
                ]}
              >
                {livePredictions.hasValidMealBreak
                  ? `Pausa válida (${todayConsolidation.longestValidBreakMinutes} min)`
                  : 'Sem pausa ≥30m após 10h'}
              </Text>
            </View>
            <Pressable style={styles.metaChip} onPress={onOpenSettings}>
              <Ionicons
                name="notifications-outline"
                size={15}
                color={
                  scheduledNotificationCount > 0
                    ? COLORS.primary
                    : COLORS.textSecondary
                }
              />
              <Text
                style={[
                  styles.metaChipText,
                  scheduledNotificationCount > 0 && { color: COLORS.primary },
                ]}
              >
                {scheduledNotificationCount > 0
                  ? `${scheduledNotificationCount} alerta(s) hoje`
                  : 'Ativar alertas'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Active Break Timer Card */}
        {livePredictions.state === 'on_break' &&
          livePredictions.breakReadyAtMinutes !== undefined && (
            <View style={[styles.breakCard, SHADOW]}>
              <View style={styles.breakHeader}>
                <Ionicons name="restaurant" size={20} color={COLORS.warning} />
                <Text style={styles.breakTitle}>
                  Cronômetro de Intervalo (mín. {settings.breakMinMinutes} min)
                </Text>
              </View>
              {livePredictions.hasValidMealBreak ||
              nowMinutes >= livePredictions.breakReadyAtMinutes ? (
                <Text style={styles.breakReadyText}>
                  Intervalo válido concluído! Você já pode registrar o retorno no
                  coletor.
                </Text>
              ) : (
                <>
                  <Text style={styles.breakCountdown}>
                    Pode voltar às{' '}
                    <Text style={styles.breakClockHighlight}>
                      {formatClock(livePredictions.breakReadyAtMinutes)}
                    </Text>{' '}
                    (faltam{' '}
                    {livePredictions.breakReadyAtMinutes - nowMinutes} min)
                  </Text>
                  <Text style={styles.breakHint}>
                    Saída às{' '}
                    {formatClock(livePredictions.currentBreakStartMinutes ?? 0)} •
                    Válido apenas a partir das{' '}
                    {formatClock(settings.breakEarliestMinutes)} (Q&A 1.3a).
                  </Text>
                  {Platform.OS === 'android' && (
                    <Pressable
                      style={styles.watchAlarmBtn}
                      onPress={() =>
                        handleSetWatchClockAlarm(
                          livePredictions.breakReadyAtMinutes!,
                          'Meu e-Ponto: 30 min de intervalo concluídos!',
                        )
                      }
                    >
                      <Ionicons
                        name="alarm-outline"
                        size={14}
                        color={COLORS.warning}
                      />
                      <Text
                        style={[
                          styles.watchAlarmBtnText,
                          { color: COLORS.warning },
                        ]}
                      >
                        Criar despertador p/ {formatClock(livePredictions.breakReadyAtMinutes)} (Celular + Watch)
                      </Text>
                    </Pressable>
                  )}
                </>
              )}
            </View>
          )}

        {/* Warnings */}
        {livePredictions.liveWarnings.length > 0 && (
          <View style={styles.warningCard}>
            {livePredictions.liveWarnings.map((w, idx) => (
              <View key={idx} style={styles.warningRow}>
                <Ionicons
                  name="warning"
                  size={18}
                  color={COLORS.danger}
                  style={{ marginTop: 1 }}
                />
                <Text style={styles.warningText}>{w}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Departure Predictions: "Quando posso sair?" */}
        {livePredictions.state !== 'not_started' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Quando posso sair hoje?</Text>
            <View style={styles.predGrid}>
              {settings.sobreavisoEnabled &&
                livePredictions.exitFor7h00AtMinutes !== undefined && (
                  <View style={[styles.predCard, SHADOW]}>
                    <View style={styles.predTopRow}>
                      <Text style={[styles.predLabel, { flex: 1 }]}>
                        Meta{' '}
                        {formatDuration(
                          settings.dailyExpectedMinutes -
                            settings.sobreavisoDailyMinutes,
                        )}{' '}
                        (Presencial)
                      </Text>
                      {Platform.OS === 'android' && (
                        <Pressable
                          style={styles.miniAlarmIcon}
                          hitSlop={8}
                          onPress={() =>
                            handleSetWatchClockAlarm(
                              livePredictions.exitFor7h00AtMinutes!,
                              'Meu e-Ponto: Hora de sair (Meta 7h00)!',
                            )
                          }
                        >
                          <Ionicons
                            name="alarm-outline"
                            size={16}
                            color={COLORS.primary}
                          />
                        </Pressable>
                      )}
                    </View>
                    <Text style={[styles.predClock, { color: COLORS.primary }]}>
                      {formatClock(livePredictions.exitFor7h00AtMinutes)}
                    </Text>
                    <Text style={styles.predSub}>
                      +{formatDuration(settings.sobreavisoDailyMinutes)}{' '}
                      sobreaviso = saldo 00h00
                    </Text>
                  </View>
                )}

              {!livePredictions.hasValidMealBreak &&
                livePredictions.limit7h10AtMinutes !== undefined && (
                  <View
                    style={[
                      styles.predCard,
                      styles.predCardAmber,
                      SHADOW,
                    ]}
                  >
                    <View style={styles.predTopRow}>
                      <Text
                        style={[
                          styles.predLabel,
                          { color: COLORS.warning, flex: 1 },
                        ]}
                      >
                        Limite sem pausa (7h10)
                      </Text>
                      {Platform.OS === 'android' && (
                        <Pressable
                          style={styles.miniAlarmIconAmber}
                          hitSlop={8}
                          onPress={() =>
                            handleSetWatchClockAlarm(
                              Math.max(
                                0,
                                livePredictions.limit7h10AtMinutes! - 10,
                              ),
                              `Meu e-Ponto: Limite 7h10 sem pausa às ${formatClock(livePredictions.limit7h10AtMinutes!)}!`,
                            )
                          }
                        >
                          <Ionicons
                            name="alarm-outline"
                            size={16}
                            color={COLORS.warning}
                          />
                        </Pressable>
                      )}
                    </View>
                    <Text style={[styles.predClock, { color: COLORS.warning }]}>
                      {formatClock(livePredictions.limit7h10AtMinutes)}
                    </Text>
                    <Text style={styles.predSub}>
                      {settings.sobreavisoEnabled &&
                      settings.sobreavisoAlwaysCredited !== false
                        ? '+10m no banco • após exige pausa ≥30m'
                        : 'Após isso exige pausa ≥30m!'}
                    </Text>
                  </View>
                )}

              {livePredictions.exitForFullDayAtMinutes !== undefined && (
                <View style={[styles.predCard, SHADOW]}>
                  <View style={styles.predTopRow}>
                    <Text style={[styles.predLabel, { flex: 1 }]}>
                      {settings.sobreavisoEnabled &&
                      settings.sobreavisoAlwaysCredited !== false
                        ? `+${formatDuration(settings.sobreavisoDailyMinutes)} Banco (${formatDuration(settings.dailyExpectedMinutes)} pres.)`
                        : `Jornada ${formatDuration(settings.dailyExpectedMinutes)} (Integral)`}
                    </Text>
                    {Platform.OS === 'android' && (
                      <Pressable
                        style={styles.miniAlarmIcon}
                        hitSlop={8}
                        onPress={() =>
                          handleSetWatchClockAlarm(
                            livePredictions.exitForFullDayAtMinutes!,
                            `Meu e-Ponto: Jornada ${formatDuration(settings.dailyExpectedMinutes)} concluída!`,
                          )
                        }
                      >
                        <Ionicons
                          name="alarm-outline"
                          size={16}
                          color={COLORS.success}
                        />
                      </Pressable>
                    )}
                  </View>
                  <Text style={[styles.predClock, { color: COLORS.success }]}>
                    {formatClock(livePredictions.exitForFullDayAtMinutes)}
                  </Text>
                  <Text style={styles.predSub}>
                    {livePredictions.exitForFullDayAssumesFutureBreak
                      ? 'Inclui +30 min de pausa futura'
                      : settings.sobreavisoEnabled &&
                          settings.sobreavisoAlwaysCredited !== false
                        ? 'Gera +1h00 no banco de horas'
                        : 'Sem usar sobreaviso'}
                  </Text>
                </View>
              )}

              {livePredictions.exitToZeroMonthDeficitAtMinutes !== undefined ? (
                <View style={[styles.predCard, SHADOW]}>
                  <Text style={[styles.predLabel, { color: COLORS.info }]}>
                    Zerar débito do mês
                  </Text>
                  <Text style={[styles.predClock, { color: COLORS.info }]}>
                    {formatClock(
                      livePredictions.exitToZeroMonthDeficitAtMinutes,
                    )}
                  </Text>
                  <Text style={styles.predSub}>
                    Compensa saldo acumulado anterior
                  </Text>
                </View>
              ) : (
                <View style={[styles.predCard, SHADOW]}>
                  <Text style={styles.predLabel}>Fim da Janela</Text>
                  <Text
                    style={[
                      styles.predClock,
                      { color: COLORS.textSecondary },
                    ]}
                  >
                    {formatClock(settings.workWindow.endMinutes)}
                  </Text>
                  <Text style={styles.predSub}>
                    Janela {formatClock(settings.workWindow.startMinutes)}–
                    {formatClock(settings.workWindow.endMinutes)} autorizada
                  </Text>
                </View>
              )}
            </View>
          </View>
        )}

        {/* Month Quick Strip */}
        <View style={[styles.card, SHADOW, { marginTop: 12 }]}>
          <Text style={styles.cardMiniTitle}>Resumo Rápido do Mês</Text>
          <View style={styles.kpiRow}>
            <View style={styles.kpiBox}>
              <Text style={styles.kpiLabel}>Jornada Ord.</Text>
              <Text
                style={[
                  styles.kpiValue,
                  {
                    color:
                      currentMonthConsolidation.joBalanceIncludingTodayMinutes >=
                      0
                        ? COLORS.success
                        : COLORS.danger,
                  },
                ]}
              >
                {formatMinutesSigned(
                  currentMonthConsolidation.joBalanceIncludingTodayMinutes,
                )}
              </Text>
            </View>

            {settings.sobreavisoEnabled && (
              <View style={styles.kpiBox}>
                <Text style={styles.kpiLabel}>Sobreaviso</Text>
                <Text style={[styles.kpiValue, { color: COLORS.primary }]}>
                  +
                  {formatDuration(
                    currentMonthConsolidation.sobreavisoAvailableIncludingTodayMinutes,
                  )}
                </Text>
              </View>
            )}

            <View style={styles.kpiBox}>
              <Text style={styles.kpiLabel}>Prévia Banco</Text>
              <Text
                style={[
                  styles.kpiValue,
                  {
                    color:
                      currentMonthConsolidation.bancoPreviewTotalMinutes >= 0
                        ? COLORS.success
                        : COLORS.danger,
                  },
                ]}
              >
                {formatMinutesSigned(
                  currentMonthConsolidation.bancoPreviewTotalMinutes,
                )}
              </Text>
            </View>
          </View>
        </View>

        {/* Today's Punches */}
        <View style={[styles.card, SHADOW, { marginTop: 12 }]}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardMiniTitle}>Marcações de Hoje</Text>
            <View style={styles.actionRow}>
              <Pressable
                style={styles.smallGhostBtn}
                onPress={handleQuickPunchNow}
              >
                <Ionicons name="flash-outline" size={14} color={COLORS.primary} />
                <Text style={styles.smallGhostText}>Agora</Text>
              </Pressable>
              <Pressable
                style={styles.smallPrimaryBtn}
                onPress={() => setAddModalVisible(true)}
              >
                <Ionicons name="add" size={16} color={COLORS.white} />
                <Text style={styles.smallPrimaryText}>Adicionar</Text>
              </Pressable>
            </View>
          </View>

          {todayConsolidation.punches.length === 0 ? (
            <Text style={styles.emptyText}>
              Nenhuma marcação hoje ainda. Puxe para sincronizar o Gmail ou
              adicione manualmente.
            </Text>
          ) : (
            <View style={{ gap: 8 }}>
              {todayConsolidation.punches.map((p, idx) => {
                const isEntry = idx % 2 === 0;
                const breakAfter =
                  !isEntry && idx < todayConsolidation.punches.length - 1
                    ? todayConsolidation.breaks[Math.floor(idx / 2)]
                    : undefined;
                return (
                  <View key={p.id}>
                    <View style={styles.punchRow}>
                      <View
                        style={[
                          styles.punchBadge,
                          {
                            backgroundColor: isEntry
                              ? COLORS.successBg
                              : COLORS.infoBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.punchBadgeText,
                            { color: isEntry ? COLORS.success : COLORS.info },
                          ]}
                        >
                          {isEntry ? 'ENT' : 'SAÍ'}
                        </Text>
                      </View>
                      <Text style={styles.punchTime}>{p.time}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.punchMeta}>
                          {p.collector ? `Coletor ${p.collector}` : 'Sem coletor'}{' '}
                          • {p.source === 'email' ? 'E-mail' : 'Manual'}
                        </Text>
                        {p.note ? (
                          <Text style={styles.punchNote}>{p.note}</Text>
                        ) : null}
                      </View>
                      <Pressable
                        onPress={() => handleDeletePunch(p.id, p.time)}
                        hitSlop={10}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={18}
                          color={COLORS.textMuted}
                        />
                      </Pressable>
                    </View>
                    {breakAfter && (
                      <View style={styles.breakInlinePill}>
                        <Ionicons
                          name={
                            breakAfter.isValidMealBreak
                              ? 'checkmark-circle-outline'
                              : 'alert-circle-outline'
                          }
                          size={14}
                          color={
                            breakAfter.isValidMealBreak
                              ? COLORS.success
                              : COLORS.warning
                          }
                        />
                        <Text
                          style={[
                            styles.breakInlineText,
                            {
                              color: breakAfter.isValidMealBreak
                                ? COLORS.success
                                : COLORS.warning,
                            },
                          ]}
                        >
                          Intervalo de {breakAfter.totalMinutes} min{' '}
                          {breakAfter.isValidMealBreak
                            ? '(válido p/ alimentação)'
                            : `— ${breakAfter.invalidReason}`}
                        </Text>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      <AddPunchModal
        visible={addModalVisible}
        defaultDate={todayKey}
        onClose={() => setAddModalVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 16, paddingBottom: 32 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  greeting: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.text,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
  },
  syncBtnDisabled: { opacity: 0.7 },
  syncBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 13,
  },
  setupBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  setupBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  setupBannerSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  holidayBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.infoBg,
    borderWidth: 1,
    borderColor: COLORS.infoBorder,
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  holidayBannerTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.info,
  },
  holidayBannerSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 16,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  clockNow: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  bigTimeRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 12,
    marginBottom: 12,
  },
  bigTime: {
    fontSize: 42,
    fontWeight: '800',
    color: COLORS.text,
    fontVariant: ['tabular-nums'],
  },
  bigTimeSub: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textMuted,
    marginLeft: 6,
  },
  progressTrack: {
    height: 12,
    backgroundColor: COLORS.bg,
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
  },
  progressFill: {
    height: '100%',
    borderRadius: 8,
  },
  marker: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: COLORS.textSecondary,
  },
  markerDanger: {
    backgroundColor: COLORS.warning,
  },
  progressLegendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  legendText: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  metaStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  breakCard: {
    backgroundColor: COLORS.warningBg,
    borderWidth: 1,
    borderColor: COLORS.warningBorder,
    borderRadius: 16,
    padding: 14,
    marginTop: 12,
  },
  breakHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  breakTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.warning,
  },
  breakCountdown: {
    fontSize: 15,
    color: COLORS.text,
  },
  breakClockHighlight: {
    fontWeight: '800',
    fontSize: 18,
    color: COLORS.warning,
  },
  breakReadyText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.success,
  },
  breakHint: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  warningCard: {
    backgroundColor: COLORS.dangerBg,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    borderRadius: 14,
    padding: 12,
    marginTop: 12,
    gap: 8,
  },
  warningRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
  },
  warningText: {
    flex: 1,
    fontSize: 12.5,
    color: COLORS.danger,
    fontWeight: '600',
    lineHeight: 18,
  },
  section: { marginTop: 16 },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: 10,
  },
  predGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  predCard: {
    width: '48.3%',
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 14,
  },
  predCardAmber: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: COLORS.warningBorder,
  },
  predTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 4,
  },
  miniAlarmIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniAlarmIconAmber: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  watchAlarmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.warningBorder,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    alignSelf: 'flex-start',
  },
  watchAlarmBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  predLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  predClock: {
    fontSize: 28,
    fontWeight: '800',
    marginVertical: 4,
    fontVariant: ['tabular-nums'],
  },
  predSub: {
    fontSize: 11,
    color: COLORS.textMuted,
    lineHeight: 15,
  },
  cardMiniTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: 10,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
  },
  kpiBox: {
    flex: 1,
    backgroundColor: COLORS.cardAlt,
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  kpiValue: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  smallGhostBtn: {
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
  smallGhostText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  smallPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
  },
  smallPrimaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.white,
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
    paddingVertical: 14,
  },
  punchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: COLORS.cardAlt,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  punchBadge: {
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 7,
  },
  punchBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  punchTime: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.text,
    fontVariant: ['tabular-nums'],
  },
  punchMeta: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  punchNote: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  breakInlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 18,
    paddingTop: 5,
    paddingBottom: 2,
  },
  breakInlineText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
});
