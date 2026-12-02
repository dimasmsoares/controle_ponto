import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import {
  formatClock,
  formatDuration,
  formatMinutesSigned,
  getMonthNameBR,
} from '../domain/defaults';
import { simulateExitAt } from '../domain/epontoEngine';
import { useApp } from '../state/AppContext';
import { COLORS, SHADOW } from '../theme';

export function BankScreen() {
  const {
    todayKey,
    settings,
    overrides,
    todayConsolidation,
    currentMonthConsolidation,
  } = useApp();

  const [simExitMinutes, setSimExitMinutes] = useState(17 * 60); // 17:00 default
  const [simIncludeBreak, setSimIncludeBreak] = useState(true);

  const simDay = useMemo(
    () =>
      simulateExitAt(
        todayKey,
        todayConsolidation.punches,
        overrides[todayKey],
        settings,
        simExitMinutes,
        simIncludeBreak && !todayConsolidation.hasValidMealBreak ? 30 : 0,
      ),
    [
      todayKey,
      todayConsolidation,
      overrides,
      settings,
      simExitMinutes,
      simIncludeBreak,
    ],
  );

  const monthlyCap = Math.max(1, settings.bancoMonthlyLimitMinutes);
  const totalCap = Math.max(1, settings.bancoTotalLimitMinutes);

  const monthlyUsedPct = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        (currentMonthConsolidation.bancoMonthlyRawCreditMinutes / monthlyCap) *
          100,
      ),
    ),
  );

  const totalUsedPct = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        (Math.max(0, currentMonthConsolidation.bancoPreviewTotalMinutes) /
          totalCap) *
          100,
      ),
    ),
  );

  const hasGlosa =
    currentMonthConsolidation.glosaMonthlyMinutes > 0 ||
    currentMonthConsolidation.glosaTotalMinutes > 0;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <Text style={styles.pageTitle}>Banco de Horas & Sobreaviso</Text>
      <Text style={styles.pageSub}>
        {getMonthNameBR(currentMonthConsolidation.monthKey)} • Regras Ato da
        Mesa 24/2015 e 192/2017
      </Text>

      {/* Banco de Horas Preview Card */}
      <View style={[styles.card, SHADOW]}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Prévia do Banco de Horas</Text>
          {hasGlosa && (
            <View style={styles.alertPill}>
              <Ionicons name="warning" size={13} color={COLORS.warning} />
              <Text style={styles.alertPillText}>Glosa prevista</Text>
            </View>
          )}
        </View>

        <Text
          style={[
            styles.bigBalance,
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

        <View style={styles.breakdownBox}>
          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownLabel}>
              Saldo consolidado mês anterior ({settings.previousBancoMonth})
            </Text>
            <Text style={styles.breakdownVal}>
              {formatMinutesSigned(settings.previousBancoMinutes)}
            </Text>
          </View>
          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownLabel}>
              Jornada Ordinária (J.O.) do mês
            </Text>
            <Text style={styles.breakdownVal}>
              {formatMinutesSigned(
                currentMonthConsolidation.joBalanceIncludingTodayMinutes,
              )}
            </Text>
          </View>
          {settings.sobreavisoEnabled && (
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>
                Sobreaviso utilizado na compensação
              </Text>
              <Text style={[styles.breakdownVal, { color: COLORS.primary }]}>
                +{formatDuration(currentMonthConsolidation.sobreavisoUsedMinutes)}
              </Text>
            </View>
          )}
          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownLabel}>
              Reflexo líquido no Banco este mês
            </Text>
            <Text style={[styles.breakdownVal, { fontWeight: '800' }]}>
              {formatMinutesSigned(
                currentMonthConsolidation.bancoMonthlyEffectiveDeltaMinutes,
              )}
            </Text>
          </View>
        </View>

        {/* Limit Gauges: 24h monthly & 48h total */}
        <View style={styles.gaugeBlock}>
          <View style={styles.rowBetween}>
            <Text style={styles.gaugeLabel}>Limite mensal (+24h00)</Text>
            <Text style={styles.gaugeValue}>
              {formatDuration(
                currentMonthConsolidation.bancoMonthlyRawCreditMinutes,
              )}{' '}
              / {formatDuration(monthlyCap)}
            </Text>
          </View>
          <View style={styles.gaugeTrack}>
            <View
              style={[
                styles.gaugeFill,
                {
                  width: `${monthlyUsedPct}%`,
                  backgroundColor:
                    currentMonthConsolidation.glosaMonthlyMinutes > 0
                      ? COLORS.danger
                      : COLORS.primary,
                },
              ]}
            />
          </View>
          {currentMonthConsolidation.glosaMonthlyMinutes > 0 && (
            <Text style={styles.glosaWarn}>
              Excedente mensal de{' '}
              {formatDuration(currentMonthConsolidation.glosaMonthlyMinutes)} será
              glosado (Q&A 3.8).
            </Text>
          )}
        </View>

        <View style={styles.gaugeBlock}>
          <View style={styles.rowBetween}>
            <Text style={styles.gaugeLabel}>Limite total acumulado (+48h00)</Text>
            <Text style={styles.gaugeValue}>
              {formatDuration(
                Math.max(0, currentMonthConsolidation.bancoPreviewTotalMinutes),
              )}{' '}
              / {formatDuration(totalCap)}
            </Text>
          </View>
          <View style={styles.gaugeTrack}>
            <View
              style={[
                styles.gaugeFill,
                {
                  width: `${totalUsedPct}%`,
                  backgroundColor:
                    currentMonthConsolidation.glosaTotalMinutes > 0
                      ? COLORS.danger
                      : COLORS.success,
                },
              ]}
            />
          </View>
          {currentMonthConsolidation.glosaTotalMinutes > 0 && (
            <Text style={styles.glosaWarn}>
              Excedente total de{' '}
              {formatDuration(currentMonthConsolidation.glosaTotalMinutes)} acima
              de 48h será glosado.
            </Text>
          )}
        </View>

        {currentMonthConsolidation.discountForecastMinutes > 0 && (
          <View style={styles.dangerBanner}>
            <Ionicons name="alert-circle" size={18} color={COLORS.danger} />
            <Text style={styles.dangerBannerText}>
              Previsão de desconto em folha:{' '}
              {formatDuration(currentMonthConsolidation.discountForecastMinutes)}{' '}
              (débito do mês anterior ainda não compensado).
            </Text>
          </View>
        )}
      </View>

      {/* Sobreaviso Panel */}
      {settings.sobreavisoEnabled && (
        <View style={[styles.card, SHADOW, { marginTop: 14 }]}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Regime de Sobreaviso</Text>
            <Text style={styles.badgeTeal}>
              {formatDuration(settings.sobreavisoDailyMinutes)}/dia útil
            </Text>
          </View>

          <View style={styles.sobGrid}>
            <View style={styles.sobBox}>
              <Text style={styles.sobLabel}>Disponível (até hoje)</Text>
              <Text style={[styles.sobVal, { color: COLORS.primary }]}>
                +
                {formatDuration(
                  currentMonthConsolidation.sobreavisoAvailableIncludingTodayMinutes,
                )}
              </Text>
            </View>
            <View style={styles.sobBox}>
              <Text style={styles.sobLabel}>Orçamento do mês</Text>
              <Text style={styles.sobVal}>
                +
                {formatDuration(
                  currentMonthConsolidation.sobreavisoFullMonthBudgetMinutes,
                )}
              </Text>
            </View>
            <View style={styles.sobBox}>
              <Text style={styles.sobLabel}>Usado p/ compensar</Text>
              <Text style={[styles.sobVal, { color: COLORS.info }]}>
                {formatDuration(currentMonthConsolidation.sobreavisoUsedMinutes)}
              </Text>
            </View>
            <View style={styles.sobBox}>
              <Text style={styles.sobLabel}>Expira no fim do mês</Text>
              <Text style={[styles.sobVal, { color: COLORS.textSecondary }]}>
                {formatDuration(
                  currentMonthConsolidation.sobreavisoExpiringMinutes,
                )}
              </Text>
            </View>
          </View>

          <Text style={styles.noteText}>
            {settings.sobreavisoAlwaysCredited
              ? `Regime ativo: meta presencial de ${formatDuration(settings.dailyExpectedMinutes - settings.sobreavisoDailyMinutes)}/dia útil + ${formatDuration(settings.sobreavisoDailyMinutes)} de sobreaviso sempre creditada (excedente acima de ${formatDuration(settings.dailyExpectedMinutes - settings.sobreavisoDailyMinutes)} vai para o banco de horas).`
              : 'Modo clássico (Q&A 6.5 e 6.7): horas de sobreaviso não utilizadas expiram no fim do mês e só entra no banco o que exceder 40h semanais (8h/dia útil).'}
          </Text>
        </View>
      )}

      {/* Nocturnal Session Summary (if any) */}
      {currentMonthConsolidation.nocturnalTotalMinutes > 0 && (
        <View style={[styles.card, SHADOW, { marginTop: 14 }]}>
          <Text style={styles.cardTitle}>Sessões Noturnas no Mês</Text>
          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownLabel}>Total validado</Text>
            <Text style={styles.breakdownVal}>
              {formatDuration(currentMonthConsolidation.nocturnalTotalMinutes)}
            </Text>
          </View>
          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownLabel}>
              Previsão de pagamento em pecúnia
            </Text>
            <Text
              style={[
                styles.breakdownVal,
                {
                  color:
                    currentMonthConsolidation.nocturnalPayableMinutes <
                    currentMonthConsolidation.nocturnalTotalMinutes
                      ? COLORS.warning
                      : COLORS.success,
                },
              ]}
            >
              {formatDuration(currentMonthConsolidation.nocturnalPayableMinutes)}
            </Text>
          </View>
          {currentMonthConsolidation.nocturnalPayableMinutes <
            currentMonthConsolidation.nocturnalTotalMinutes && (
            <Text style={styles.glosaWarn}>
              Atenção (Q&A 4.11 e 6.6): para receber noturna em pecúnia é
              preciso cumprir as 40h integrais (inclusive horas de sobreaviso).
            </Text>
          )}
        </View>
      )}

      {/* Interactive Exit Simulator */}
      <View style={[styles.card, SHADOW, { marginTop: 14 }]}>
        <Text style={styles.cardTitle}>Simulador: "E se eu sair às...?"</Text>
        {todayConsolidation.punches.length === 0 ? (
          <Text style={styles.noteText}>
            Registre ou sincronize uma entrada hoje para simular o horário de
            saída.
          </Text>
        ) : (
          <>
            <View style={styles.simControls}>
              <Pressable
                style={styles.stepBtn}
                onPress={() => setSimExitMinutes((m) => Math.max(9 * 60, m - 15))}
              >
                <Text style={styles.stepBtnText}>-15m</Text>
              </Pressable>
              <Text style={styles.simClock}>{formatClock(simExitMinutes)}</Text>
              <Pressable
                style={styles.stepBtn}
                onPress={() =>
                  setSimExitMinutes((m) => Math.min(22 * 60, m + 15))
                }
              >
                <Text style={styles.stepBtnText}>+15m</Text>
              </Pressable>
            </View>

            {!todayConsolidation.hasValidMealBreak && (
              <View style={styles.simSwitchRow}>
                <Text style={styles.breakdownLabel}>
                  Simular intervalo de 30 min (após 10h)
                </Text>
                <Switch
                  value={simIncludeBreak}
                  onValueChange={setSimIncludeBreak}
                  trackColor={{ true: COLORS.primary }}
                />
              </View>
            )}

            <View style={styles.simResultBox}>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Contabilizado hoje</Text>
                <Text style={styles.breakdownVal}>
                  {formatDuration(simDay.totalEffectiveMinutes)}
                </Text>
              </View>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>
                  Saldo do dia (
                  {settings.sobreavisoEnabled &&
                  settings.sobreavisoAlwaysCredited
                    ? `vs ${formatDuration(settings.dailyExpectedMinutes - settings.sobreavisoDailyMinutes)} pres.`
                    : `vs ${formatDuration(settings.dailyExpectedMinutes)}`}
                  )
                </Text>
                <Text
                  style={[
                    styles.breakdownVal,
                    {
                      color: simDay.blockedNoBreak
                        ? COLORS.danger
                        : simDay.balanceMinutes >= 0
                          ? COLORS.success
                          : COLORS.warning,
                    },
                  ]}
                >
                  {simDay.blockedNoBreak
                    ? `BLOQUEADO (${formatMinutesSigned(simDay.balanceMinutes)})`
                    : formatMinutesSigned(simDay.balanceMinutes)}
                </Text>
              </View>
              {simDay.workedOutsideWindowMinutes > 0 && (
                <Text style={styles.glosaWarn}>
                  {formatDuration(simDay.workedOutsideWindowMinutes)} fora da
                  janela autorizada ({formatClock(settings.workWindow.endMinutes)}
                  ).
                </Text>
              )}
              {simDay.blockedNoBreak && (
                <Text style={styles.glosaWarn}>
                  Ultrapassa 7h10 sem intervalo válido de 30 min!
                </Text>
              )}
            </View>
          </>
        )}
      </View>

      {/* Quick e-Ponto Reference */}
      <View style={[styles.card, SHADOW, { marginTop: 14 }]}>
        <Text style={styles.cardTitle}>Resumo Rápido das Normas e-Ponto</Text>
        <Text style={styles.ruleBullet}>
          • <Text style={{ fontWeight: '700' }}>Intervalo obrigatório:</Text>{' '}
          acima de 7h10 trabalhadas no dia, mínimo 30 min a partir das 10h00.
        </Text>
        <Text style={styles.ruleBullet}>
          • <Text style={{ fontWeight: '700' }}>Banco de horas:</Text> teto de
          +24h/mês e +48h acumulado; débito compensa até o fim do mês seguinte.
        </Text>
        <Text style={styles.ruleBullet}>
          • <Text style={{ fontWeight: '700' }}>Sobreaviso:</Text> 1h/dia útil
          (5h/sem) para efetivos sem FC; cobre J.O. e débito do mês anterior,
          mas não vira banco de horas.
        </Text>
        <Text style={styles.ruleBullet}>
          • <Text style={{ fontWeight: '700' }}>Abono saúde:</Text> máx. 3h/dia
          e 6h/sem (deslocamento máx. 20 min); nunca gera banco de horas.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 16, paddingBottom: 32 },
  pageTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.text,
  },
  pageSub: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    marginTop: 2,
    marginBottom: 14,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 16,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: 8,
  },
  alertPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.warningBg,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  alertPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.warning,
  },
  bigBalance: {
    fontSize: 38,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginVertical: 4,
  },
  breakdownBox: {
    backgroundColor: COLORS.cardAlt,
    borderRadius: 12,
    padding: 12,
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 6,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  breakdownLabel: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    flex: 1,
    paddingRight: 8,
  },
  breakdownVal: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.text,
    fontVariant: ['tabular-nums'],
  },
  gaugeBlock: {
    marginTop: 14,
  },
  gaugeLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  gaugeValue: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.text,
    fontVariant: ['tabular-nums'],
  },
  gaugeTrack: {
    height: 10,
    backgroundColor: COLORS.bg,
    borderRadius: 6,
    overflow: 'hidden',
    marginTop: 6,
  },
  gaugeFill: {
    height: '100%',
    borderRadius: 6,
  },
  glosaWarn: {
    fontSize: 11.5,
    color: COLORS.danger,
    fontWeight: '600',
    marginTop: 5,
  },
  dangerBanner: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    backgroundColor: COLORS.dangerBg,
    borderRadius: 12,
    padding: 10,
    marginTop: 12,
  },
  dangerBannerText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.danger,
    fontWeight: '700',
  },
  badgeTeal: {
    backgroundColor: COLORS.primarySoft,
    color: COLORS.primaryDark,
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
  },
  sobGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  sobBox: {
    width: '48.5%',
    backgroundColor: COLORS.cardAlt,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sobLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  sobVal: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.text,
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  noteText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 17,
    marginTop: 10,
  },
  simControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
    marginVertical: 10,
  },
  stepBtn: {
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  stepBtnText: {
    color: COLORS.primaryDark,
    fontWeight: '800',
    fontSize: 14,
  },
  simClock: {
    fontSize: 30,
    fontWeight: '800',
    color: COLORS.text,
    fontVariant: ['tabular-nums'],
  },
  simSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  simResultBox: {
    backgroundColor: COLORS.cardAlt,
    borderRadius: 12,
    padding: 12,
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  ruleBullet: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    lineHeight: 19,
    marginBottom: 6,
  },
});
