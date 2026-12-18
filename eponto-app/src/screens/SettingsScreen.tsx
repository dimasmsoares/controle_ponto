import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ABSENCE_TYPE_META,
  applyRegimePreset,
  countDaysInclusive,
  formatClock,
  formatDateBR,
  formatMinutesSigned,
  getNationalHolidaysPreset,
  parseClockToMinutes,
  parseDateBRToKey,
  REGIME_PRESETS,
} from '../domain/defaults';
import {
  calculateProSaudeMonthly,
  createAdjustedProSaudeTable,
  PRO_SAUDE_AGE_BRACKETS,
  PRO_SAUDE_DEPENDENT_LABELS,
  ProSaudeDependent,
  ProSaudeDependentCategory,
} from '../domain/proSaude';
import { formatBRL, parseBRNumber } from '../domain/remunerationEngine';
import {
  AbsenceType,
  AlarmStyle,
  RegimeType,
  ScheduledAbsence,
} from '../domain/types';
import {
  APPS_SCRIPT_CODE,
  APPS_SCRIPT_STEPS,
  OUTLOOK_RULE_STEPS,
} from '../services/appsScriptTemplate';
import {
  openGalaxyWearableSettings,
  sendTestNotification,
} from '../services/notifications';
import { useApp } from '../state/AppContext';
import { COLORS, SHADOW } from '../theme';

function parseSignedHHMM(input: string): number | null {
  const trimmed = input.trim().replace('h', ':');
  const m = trimmed.match(/^([+-]?)(\d{1,3}):(\d{2})$/);
  if (!m) return null;
  const sign = m[1] === '-' ? -1 : 1;
  const hours = Number(m[2]);
  const mins = Number(m[3]);
  if (mins > 59) return null;
  return sign * (hours * 60 + mins);
}

function formatSignedHHMM(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(Math.round(minutes));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sign}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function maskDateBR(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

const ABSENCE_TYPES: AbsenceType[] = [
  'ferias',
  'licenca',
  'recesso',
  'feriado',
  'ponto_facultativo',
];

const PRO_SAUDE_DEP_CATEGORIES: ProSaudeDependentCategory[] = [
  'dependente_legal',
  'filho_21_33',
  'pai_mae_dep_econ',
  'irmao_invalido',
  'ex_conjuge',
  'pai_mae_nao_dep',
];

export function SettingsScreen() {
  const {
    todayKey,
    settings,
    syncing,
    syncNow,
    updateSettings,
    loadSampleDataset,
    clearAllPunches,
  } = useApp();

  const [showGuide, setShowGuide] = useState(false);
  const [winStart, setWinStart] = useState(
    formatClock(settings.workWindow.startMinutes),
  );
  const [winEnd, setWinEnd] = useState(
    formatClock(settings.workWindow.endMinutes),
  );
  const [prevBancoText, setPrevBancoText] = useState(
    formatSignedHHMM(settings.previousBancoMinutes),
  );
  const [prevDeficitText, setPrevDeficitText] = useState(
    formatSignedHHMM(settings.previousMonthDeficitMinutes),
  );

  // Scheduled absences / holidays form state
  const [absType, setAbsType] = useState<AbsenceType>('ferias');
  const [absStartBR, setAbsStartBR] = useState('');
  const [absEndBR, setAbsEndBR] = useState('');
  const [absLabel, setAbsLabel] = useState('');

  // Pró-Saúde profile, dependents & table history form state
  const [birthDateBR, setBirthDateBR] = useState(
    settings.proSaude?.titularBirthDate
      ? formatDateBR(settings.proSaude.titularBirthDate)
      : '',
  );
  const [extraProSaudeText, setExtraProSaudeText] = useState(
    (settings.proSaude?.extraFixedMonthly ?? 0).toFixed(2).replace('.', ','),
  );
  const [depName, setDepName] = useState('');
  const [depBirthBR, setDepBirthBR] = useState('');
  const [depCategory, setDepCategory] =
    useState<ProSaudeDependentCategory>('dependente_legal');
  const [showProSaudeTables, setShowProSaudeTables] = useState(false);
  const [newTableName, setNewTableName] = useState('Tabela Pró-Saúde 2027');
  const [newTableDateBR, setNewTableDateBR] = useState('01/01/2027');
  const [newTablePctText, setNewTablePctText] = useState('8,0');

  useEffect(() => {
    setBirthDateBR(
      settings.proSaude?.titularBirthDate
        ? formatDateBR(settings.proSaude.titularBirthDate)
        : '',
    );
    setExtraProSaudeText(
      (settings.proSaude?.extraFixedMonthly ?? 0).toFixed(2).replace('.', ','),
    );
  }, [
    settings.proSaude?.titularBirthDate,
    settings.proSaude?.extraFixedMonthly,
  ]);

  const proSaudePreview = calculateProSaudeMonthly(settings.proSaude, todayKey);

  const handleSaveProSaudeProfile = () => {
    let birthKey = '';
    if (birthDateBR.trim().length > 0) {
      const parsed = parseDateBRToKey(birthDateBR);
      if (!parsed) {
        Alert.alert(
          'Data de nascimento inválida',
          'Informe no formato DD/MM/AAAA (ex.: 15/04/1992).',
        );
        return;
      }
      birthKey = parsed;
    }
    const extraVal = Math.max(0, parseBRNumber(extraProSaudeText));
    updateSettings((prev) => ({
      ...prev,
      proSaude: {
        ...prev.proSaude,
        titularBirthDate: birthKey,
        extraFixedMonthly: extraVal,
      },
    }));
    Alert.alert('Pró-Saúde salvo!', 'Data de nascimento e valores atualizados.');
  };

  const handleAddProSaudeDependent = () => {
    const birthKey = parseDateBRToKey(depBirthBR);
    if (!birthKey) {
      Alert.alert(
        'Data inválida',
        'Informe a data de nascimento do dependente em DD/MM/AAAA.',
      );
      return;
    }
    const newDep: ProSaudeDependent = {
      id: `ps_dep_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: depName.trim() || PRO_SAUDE_DEPENDENT_LABELS[depCategory],
      category: depCategory,
      birthDate: birthKey,
    };
    updateSettings((prev) => ({
      ...prev,
      proSaude: {
        ...prev.proSaude,
        dependents: [...(prev.proSaude?.dependents ?? []), newDep],
      },
    }));
    setDepName('');
    setDepBirthBR('');
  };

  const handleDeleteProSaudeDependent = (id: string) => {
    updateSettings((prev) => ({
      ...prev,
      proSaude: {
        ...prev.proSaude,
        dependents: (prev.proSaude?.dependents ?? []).filter(
          (d) => d.id !== id,
        ),
      },
    }));
  };

  const handleAddProSaudeTableVersion = () => {
    const effKey = parseDateBRToKey(newTableDateBR);
    if (!effKey) {
      Alert.alert(
        'Data de vigência inválida',
        'Informe no formato DD/MM/AAAA (ex.: 01/01/2027).',
      );
      return;
    }
    const pct = parseBRNumber(newTablePctText);
    const history = settings.proSaude?.tableHistory ?? [];
    const latest = [...history].sort((a, b) =>
      a.effectiveFrom.localeCompare(b.effectiveFrom),
    )[history.length - 1];
    if (!latest) return;

    const created = createAdjustedProSaudeTable(
      latest,
      newTableName,
      effKey,
      pct,
    );
    updateSettings((prev) => ({
      ...prev,
      proSaude: {
        ...prev.proSaude,
        tableHistory: [...(prev.proSaude?.tableHistory ?? []), created].sort(
          (a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom),
        ),
      },
    }));
    Alert.alert(
      'Tabela salva no histórico!',
      `${created.name} (vigência ${formatDateBR(effKey)}) adicionada mantendo as tabelas anteriores.`,
    );
  };

  const handleDeleteProSaudeTable = (id: string) => {
    if (id === 'prosaude_2026') return;
    updateSettings((prev) => ({
      ...prev,
      proSaude: {
        ...prev.proSaude,
        tableHistory: (prev.proSaude?.tableHistory ?? []).filter(
          (t) => t.id !== id,
        ),
      },
    }));
  };

  const handleAddAbsence = () => {
    const startKey = parseDateBRToKey(absStartBR);
    if (!startKey) {
      Alert.alert(
        'Data inicial inválida',
        'Informe a data no formato DD/MM/AAAA (ex.: 25/12/2026).',
      );
      return;
    }

    const isRange = ABSENCE_TYPE_META[absType].isRangeDefault;
    let endKey = startKey;
    if (absEndBR.trim().length > 0) {
      const parsedEnd = parseDateBRToKey(absEndBR);
      if (!parsedEnd) {
        Alert.alert(
          'Data final inválida',
          'Informe a data final no formato DD/MM/AAAA ou deixe em branco para dia único.',
        );
        return;
      }
      endKey = parsedEnd;
    } else if (isRange) {
      endKey = startKey;
    }

    if (endKey < startKey) {
      Alert.alert(
        'Intervalo inválido',
        'A data final não pode ser anterior à data inicial.',
      );
      return;
    }

    const newEntry: ScheduledAbsence = {
      id: `abs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: absType,
      startDate: startKey,
      endDate: endKey,
      label: absLabel.trim() || ABSENCE_TYPE_META[absType].label,
    };

    updateSettings((prev) => ({
      ...prev,
      scheduledAbsences: [...(prev.scheduledAbsences ?? []), newEntry].sort(
        (a, b) => a.startDate.localeCompare(b.startDate),
      ),
    }));

    setAbsStartBR('');
    setAbsEndBR('');
    setAbsLabel('');
  };

  const handleDeleteAbsence = (id: string) => {
    updateSettings((prev) => ({
      ...prev,
      scheduledAbsences: (prev.scheduledAbsences ?? []).filter(
        (item) => item.id !== id,
      ),
    }));
  };

  const handleLoadNationalHolidays = (year: number) => {
    const preset = getNationalHolidaysPreset(year);
    const existing = settings.scheduledAbsences ?? [];
    const toAdd = preset.filter(
      (item) =>
        !existing.some(
          (e) =>
            e.startDate === item.startDate &&
            e.endDate === item.endDate &&
            e.type === item.type,
        ),
    );
    if (toAdd.length === 0) {
      Alert.alert(
        `Feriados ${year}`,
        `Todos os feriados nacionais de ${year} já estão cadastrados.`,
      );
      return;
    }
    updateSettings((prev) => ({
      ...prev,
      scheduledAbsences: [...(prev.scheduledAbsences ?? []), ...toAdd].sort(
        (a, b) => a.startDate.localeCompare(b.startDate),
      ),
    }));
    Alert.alert(
      `Feriados ${year} importados`,
      `${toAdd.length} feriado(s) / ponto(s) facultativo(s) adicionados.`,
    );
  };

  useEffect(() => {
    setWinStart(formatClock(settings.workWindow.startMinutes));
    setWinEnd(formatClock(settings.workWindow.endMinutes));
    setPrevBancoText(formatSignedHHMM(settings.previousBancoMinutes));
    setPrevDeficitText(formatSignedHHMM(settings.previousMonthDeficitMinutes));
  }, [
    settings.workWindow.startMinutes,
    settings.workWindow.endMinutes,
    settings.previousBancoMinutes,
    settings.previousMonthDeficitMinutes,
  ]);

  const handleCopyScript = async () => {
    await Clipboard.setStringAsync(APPS_SCRIPT_CODE);
    Alert.alert(
      'Script copiado!',
      'Cole em https://script.google.com (Novo projeto), troque o SECRET_TOKEN e implante como App da Web.',
    );
  };

  const handleTestSync = async () => {
    const res = await syncNow();
    Alert.alert(res.ok ? 'Gmail sincronizado!' : 'Erro na sincronização', res.message);
  };

  const handleSaveWindowAndBanco = () => {
    const ws = parseClockToMinutes(winStart);
    const we = parseClockToMinutes(winEnd);
    const pb = parseSignedHHMM(prevBancoText);
    const pd = parseSignedHHMM(prevDeficitText);

    if (ws === null || we === null || we <= ws) {
      Alert.alert(
        'Janela inválida',
        'Informe início e fim no formato HH:MM (ex.: 07:00 e 19:00).',
      );
      return;
    }
    if (pb === null || pd === null) {
      Alert.alert(
        'Saldo inválido',
        'Use o formato +HH:MM ou -HH:MM (ex.: +12:30 ou -02:00).',
      );
      return;
    }

    updateSettings((prev) => ({
      ...prev,
      workWindow: { startMinutes: ws, endMinutes: we },
      previousBancoMinutes: pb,
      previousMonthDeficitMinutes: Math.min(0, pd),
    }));
    Alert.alert(
      'Salvo!',
      `Janela ${formatClock(ws)}–${formatClock(we)} e saldo anterior ${formatMinutesSigned(pb)} atualizados.`,
    );
  };

  const handleTestNotification = async () => {
    const ok = await sendTestNotification(settings);
    if (!ok) {
      Alert.alert(
        'Permissão necessária',
        'Permita notificações para o app nas configurações do celular.',
      );
    } else {
      Alert.alert(
        'Alarme agendado (3s)!',
        'Bloqueie a tela ou aguarde 3 segundos para testar o toque de alarme + vibração forte no celular e no Galaxy Watch.',
      );
    }
  };

  const handleOpenGalaxyWatch = async () => {
    const opened = await openGalaxyWearableSettings();
    if (opened === 'wearable') {
      return;
    }
    Alert.alert(
      'Configurações abertas',
      'Ative as notificações do Meu e-Ponto (e no app Galaxy Wearable, ative "Meu e-Ponto" em Notificações de aplicativos).',
    );
  };

  const handleClear = () => {
    Alert.alert(
      'Limpar todas as marcações?',
      'Isso apagará os registros salvos localmente (não apaga nada no seu Gmail).',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Limpar tudo', style: 'destructive', onPress: clearAllPunches },
      ],
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <Text style={styles.pageTitle}>Configurações</Text>

      {/* Gmail Integration */}
      <View style={[styles.card, SHADOW]}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Conexão Outlook → Gmail</Text>
          <Ionicons name="mail-outline" size={20} color={COLORS.primary} />
        </View>

        <View style={styles.segmentRow}>
          <Pressable
            style={[
              styles.segBtn,
              settings.gmail.mode === 'apps_script' && styles.segBtnActive,
            ]}
            onPress={() =>
              updateSettings((p) => ({
                ...p,
                gmail: { ...p.gmail, mode: 'apps_script' },
              }))
            }
          >
            <Text
              style={[
                styles.segText,
                settings.gmail.mode === 'apps_script' && styles.segTextActive,
              ]}
            >
              Apps Script (Recomendado)
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.segBtn,
              settings.gmail.mode === 'gmail_api' && styles.segBtnActive,
            ]}
            onPress={() =>
              updateSettings((p) => ({
                ...p,
                gmail: { ...p.gmail, mode: 'gmail_api' },
              }))
            }
          >
            <Text
              style={[
                styles.segText,
                settings.gmail.mode === 'gmail_api' && styles.segTextActive,
              ]}
            >
              Gmail API Token
            </Text>
          </Pressable>
        </View>

        {settings.gmail.mode === 'apps_script' ? (
          <View style={styles.form}>
            <Text style={styles.label}>URL do Google Apps Script (/exec)</Text>
            <TextInput
              style={styles.input}
              value={settings.gmail.appsScriptUrl}
              onChangeText={(v) =>
                updateSettings((p) => ({
                  ...p,
                  gmail: { ...p.gmail, appsScriptUrl: v },
                }))
              }
              placeholder="https://script.google.com/macros/s/.../exec"
              autoCapitalize="none"
              autoCorrect={false}
            />

            <Text style={styles.label}>Token Secreto (SECRET_TOKEN)</Text>
            <TextInput
              style={styles.input}
              value={settings.gmail.appsScriptToken}
              onChangeText={(v) =>
                updateSettings((p) => ({
                  ...p,
                  gmail: { ...p.gmail, appsScriptToken: v },
                }))
              }
              placeholder="Sua senha definida no Apps Script"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
            />
          </View>
        ) : (
          <View style={styles.form}>
            <Text style={styles.label}>OAuth2 Access Token (gmail.readonly)</Text>
            <TextInput
              style={styles.input}
              value={settings.gmail.gmailAccessToken}
              onChangeText={(v) =>
                updateSettings((p) => ({
                  ...p,
                  gmail: { ...p.gmail, gmailAccessToken: v },
                }))
              }
              placeholder="ya29.a0..."
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
            />
          </View>
        )}

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            Sincronizar automaticamente ao abrir o app
          </Text>
          <Switch
            value={settings.gmail.autoSyncOnForeground}
            onValueChange={(v) =>
              updateSettings((p) => ({
                ...p,
                gmail: { ...p.gmail, autoSyncOnForeground: v },
              }))
            }
            trackColor={{ true: COLORS.primary }}
          />
        </View>

        <View style={styles.btnRow}>
          <Pressable
            style={[styles.primaryBtn, { flex: 1 }]}
            onPress={handleTestSync}
            disabled={syncing}
          >
            {syncing ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <Ionicons name="sync" size={16} color={COLORS.white} />
            )}
            <Text style={styles.primaryBtnText}>
              {syncing ? 'Sincronizando...' : 'Testar e Sincronizar'}
            </Text>
          </Pressable>
        </View>

        {settings.gmail.lastSyncMessage ? (
          <Text
            style={[
              styles.syncStatus,
              {
                color:
                  settings.gmail.lastSyncStatus === 'ok'
                    ? COLORS.success
                    : COLORS.danger,
              },
            ]}
          >
            {settings.gmail.lastSyncMessage}
          </Text>
        ) : null}

        {/* Expandable Setup Guide */}
        <Pressable
          style={styles.guideToggle}
          onPress={() => setShowGuide((s) => !s)}
        >
          <Ionicons
            name="help-circle-outline"
            size={18}
            color={COLORS.primary}
          />
          <Text style={styles.guideToggleText}>
            {showGuide
              ? 'Ocultar guia de configuração (Outlook + Gmail)'
              : 'Ver passo a passo: Regra Outlook + Apps Script'}
          </Text>
          <Ionicons
            name={showGuide ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={COLORS.primary}
          />
        </Pressable>

        {showGuide && (
          <View style={styles.guideBox}>
            <Text style={styles.guideHeading}>
              Parte 1 — Regra no Outlook do trabalho
            </Text>
            {OUTLOOK_RULE_STEPS.map((s, i) => (
              <Text key={i} style={styles.guideStep}>
                {s}
              </Text>
            ))}

            <Text style={[styles.guideHeading, { marginTop: 10 }]}>
              Parte 2 — Ponte gratuita no seu Gmail (2 min)
            </Text>
            {APPS_SCRIPT_STEPS.map((s, i) => (
              <Text key={i} style={styles.guideStep}>
                {s}
              </Text>
            ))}

            <Pressable style={styles.copyBtn} onPress={handleCopyScript}>
              <Ionicons name="copy-outline" size={16} color={COLORS.primary} />
              <Text style={styles.copyBtnText}>
                Copiar Código do Google Apps Script
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* Regime & Jornada */}
      <View style={[styles.card, SHADOW, { marginTop: 14 }]}>
        <Text style={styles.cardTitle}>Perfil de Jornada no e-Ponto</Text>
        <View style={{ gap: 8 }}>
          {(Object.keys(REGIME_PRESETS) as RegimeType[]).map((key) => {
            const preset = REGIME_PRESETS[key];
            const active = settings.regime === key;
            return (
              <Pressable
                key={key}
                style={[styles.regimeCard, active && styles.regimeCardActive]}
                onPress={() =>
                  updateSettings((prev) => applyRegimePreset(prev, key))
                }
              >
                <View style={styles.rowBetween}>
                  <Text
                    style={[
                      styles.regimeTitle,
                      active && { color: COLORS.primaryDark },
                    ]}
                  >
                    {preset.label}
                  </Text>
                  <Ionicons
                    name={active ? 'radio-button-on' : 'radio-button-off'}
                    size={19}
                    color={active ? COLORS.primary : COLORS.textMuted}
                  />
                </View>
                <Text style={styles.regimeDesc}>{preset.description}</Text>
              </Pressable>
            );
          })}
        </View>

        {settings.sobreavisoEnabled && (
          <View style={[styles.switchRow, { marginTop: 10 }]}>
            <Text style={styles.switchLabel}>
              Sobreaviso sempre creditado (meta 7h presencial; excedente vai ao
              banco)
            </Text>
            <Switch
              value={settings.sobreavisoAlwaysCredited !== false}
              onValueChange={(v) =>
                updateSettings((p) => ({ ...p, sobreavisoAlwaysCredited: v }))
              }
              trackColor={{ true: COLORS.primary }}
            />
          </View>
        )}
      </View>

      {/* Work Window & Previous Banco */}
      <View style={[styles.card, SHADOW, { marginTop: 14 }]}>
        <Text style={styles.cardTitle}>Janela de Trabalho & Saldo Anterior</Text>
        <Text style={styles.helperText}>
          Informe sua janela definida no e-Ponto e o saldo consolidado do mês
          anterior para a prévia bater 100%.
        </Text>

        <View style={styles.twoCol}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Início da janela</Text>
            <TextInput
              style={styles.input}
              value={winStart}
              onChangeText={setWinStart}
              placeholder="07:00"
              maxLength={5}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Fim da janela</Text>
            <TextInput
              style={styles.input}
              value={winEnd}
              onChangeText={setWinEnd}
              placeholder="19:00"
              maxLength={5}
            />
          </View>
        </View>

        <View style={[styles.twoCol, { marginTop: 10 }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Banco mês anterior</Text>
            <TextInput
              style={styles.input}
              value={prevBancoText}
              onChangeText={setPrevBancoText}
              placeholder="+00:00"
              maxLength={7}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Débito mês anterior</Text>
            <TextInput
              style={styles.input}
              value={prevDeficitText}
              onChangeText={setPrevDeficitText}
              placeholder="-00:00"
              maxLength={7}
            />
          </View>
        </View>

        <Pressable
          style={[styles.primaryBtn, { marginTop: 12 }]}
          onPress={handleSaveWindowAndBanco}
        >
          <Text style={styles.primaryBtnText}>Salvar Janela e Saldos</Text>
        </Pressable>
      </View>

      {/* Pró-Saúde Profile, Birth Date, Dependents & Versioned Tables */}
      <View style={[styles.card, SHADOW, { marginTop: 14 }]}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Pró-Saúde & Data de Nascimento</Text>
          <Ionicons name="medkit-outline" size={20} color={COLORS.primary} />
        </View>
        <Text style={styles.helperText}>
          Informe sua data de nascimento para calcular automaticamente sua idade
          e a contribuição fixa pela tabela oficial do Pró-Saúde (com histórico
          por vigência).
        </Text>

        <View style={styles.switchRow}>
          <Text style={[styles.switchLabel, { fontWeight: '700' }]}>
            Considerar Pró-Saúde fixo na remuneração
          </Text>
          <Switch
            value={settings.proSaude?.enabled !== false}
            onValueChange={(v) =>
              updateSettings((p) => ({
                ...p,
                proSaude: { ...p.proSaude, enabled: v },
              }))
            }
            trackColor={{ true: COLORS.primary }}
          />
        </View>

        <View style={[styles.twoCol, { marginTop: 6 }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Data de Nascimento (Titular)</Text>
            <TextInput
              style={styles.input}
              value={birthDateBR}
              onChangeText={(v) => setBirthDateBR(maskDateBR(v))}
              placeholder="DD/MM/AAAA"
              keyboardType="number-pad"
              maxLength={10}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Mensal. Especial / Extra (R$)</Text>
            <TextInput
              style={styles.input}
              value={extraProSaudeText}
              onChangeText={setExtraProSaudeText}
              placeholder="0,00"
              keyboardType="decimal-pad"
            />
          </View>
        </View>

        <Pressable
          style={[styles.primaryBtn, { marginTop: 10 }]}
          onPress={handleSaveProSaudeProfile}
        >
          <Text style={styles.primaryBtnText}>Salvar Dados do Pró-Saúde</Text>
        </Pressable>

        {/* Live calculated summary */}
        <View style={styles.proSaudeSummary}>
          <View style={styles.rowBetween}>
            <Text style={styles.proSaudeSummaryTitle}>
              {proSaudePreview.titularAge !== null
                ? `Titular: ${proSaudePreview.titularAge} anos (Faixa ${proSaudePreview.titularBracket})`
                : 'Informe sua data de nascimento acima'}
            </Text>
            <Text style={styles.proSaudeVal}>
              {formatBRL(proSaudePreview.titularValue)}
            </Text>
          </View>
          {proSaudePreview.dependentsTotal > 0 && (
            <View style={styles.rowBetween}>
              <Text style={styles.proSaudeSummarySub}>
                Dependentes ({proSaudePreview.dependentItems.length})
              </Text>
              <Text style={styles.proSaudeSummarySub}>
                {formatBRL(proSaudePreview.dependentsTotal)}
              </Text>
            </View>
          )}
          {proSaudePreview.extraFixedMonthly > 0 && (
            <View style={styles.rowBetween}>
              <Text style={styles.proSaudeSummarySub}>
                Mensalidade Especial / Extra
              </Text>
              <Text style={styles.proSaudeSummarySub}>
                {formatBRL(proSaudePreview.extraFixedMonthly)}
              </Text>
            </View>
          )}
          <View style={styles.proSaudeTotalRow}>
            <Text style={styles.proSaudeTotalLabel}>
              Total fixo ({proSaudePreview.tableUsed.name})
            </Text>
            <Text style={styles.proSaudeTotalVal}>
              {formatBRL(proSaudePreview.totalMonthly)}/mês
            </Text>
          </View>
        </View>

        {/* Dependents list + add form */}
        <Text style={[styles.label, { marginTop: 12 }]}>
          Dependentes no Pró-Saúde (opcional)
        </Text>
        <View style={styles.chipWrap}>
          {PRO_SAUDE_DEP_CATEGORIES.map((cat) => {
            const active = depCategory === cat;
            return (
              <Pressable
                key={cat}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setDepCategory(cat)}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {PRO_SAUDE_DEPENDENT_LABELS[cat].split(' (')[0]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.twoCol, { marginTop: 8 }]}>
          <View style={{ flex: 1 }}>
            <TextInput
              style={styles.input}
              value={depName}
              onChangeText={setDepName}
              placeholder="Nome (ex.: Cônjuge / Filho)"
            />
          </View>
          <View style={{ width: 124 }}>
            <TextInput
              style={styles.input}
              value={depBirthBR}
              onChangeText={(v) => setDepBirthBR(maskDateBR(v))}
              placeholder="Nasc. DD/MM/AA"
              keyboardType="number-pad"
              maxLength={10}
            />
          </View>
        </View>

        <Pressable
          style={[styles.copyBtn, { marginTop: 8 }]}
          onPress={handleAddProSaudeDependent}
        >
          <Ionicons name="person-add-outline" size={15} color={COLORS.primary} />
          <Text style={styles.copyBtnText}>Adicionar Dependente Pró-Saúde</Text>
        </Pressable>

        {proSaudePreview.dependentItems.length > 0 && (
          <View style={styles.absList}>
            {proSaudePreview.dependentItems.map((dep) => (
              <View key={dep.id} style={styles.absRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.absTitle}>{dep.name}</Text>
                  <Text style={styles.absDates}>
                    {dep.age !== null
                      ? `${dep.age} anos (${dep.bracket})`
                      : 'Data inválida'}{' '}
                    • {PRO_SAUDE_DEPENDENT_LABELS[dep.category]}
                  </Text>
                </View>
                <Text style={styles.proSaudeVal}>{formatBRL(dep.value)}</Text>
                <Pressable
                  onPress={() => handleDeleteProSaudeDependent(dep.id)}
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
          </View>
        )}

        {/* Expandable Historical Tables */}
        <Pressable
          style={styles.guideToggle}
          onPress={() => setShowProSaudeTables((s) => !s)}
        >
          <Ionicons name="albums-outline" size={18} color={COLORS.primary} />
          <Text style={styles.guideToggleText}>
            {showProSaudeTables
              ? 'Ocultar histórico de tabelas Pró-Saúde'
              : `Ver tabela 2026 e histórico (${(settings.proSaude?.tableHistory ?? []).length} versão)`}
          </Text>
          <Ionicons
            name={showProSaudeTables ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={COLORS.primary}
          />
        </Pressable>

        {showProSaudeTables && (
          <View style={styles.guideBox}>
            {(settings.proSaude?.tableHistory ?? []).map((tbl) => (
              <View key={tbl.id} style={styles.tableCard}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.guideHeading}>{tbl.name}</Text>
                    <Text style={styles.absDates}>
                      Vigência: {formatDateBR(tbl.effectiveFrom)}
                      {tbl.source ? ` • ${tbl.source}` : ''}
                    </Text>
                  </View>
                  {tbl.id !== 'prosaude_2026' && (
                    <Pressable
                      onPress={() => handleDeleteProSaudeTable(tbl.id)}
                      hitSlop={10}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={17}
                        color={COLORS.danger}
                      />
                    </Pressable>
                  )}
                </View>

                <View style={styles.tableHeaderRow}>
                  <Text style={[styles.tableCell, { fontWeight: '800' }]}>
                    Faixa
                  </Text>
                  <Text
                    style={[
                      styles.tableCell,
                      { fontWeight: '800', textAlign: 'right' },
                    ]}
                  >
                    Titular
                  </Text>
                  <Text
                    style={[
                      styles.tableCell,
                      { fontWeight: '800', textAlign: 'right' },
                    ]}
                  >
                    Dep. Legal
                  </Text>
                </View>
                {PRO_SAUDE_AGE_BRACKETS.map((b, idx) => (
                  <View key={b.label} style={styles.tableDataRow}>
                    <Text style={styles.tableCell}>{b.label}</Text>
                    <Text style={[styles.tableCell, { textAlign: 'right' }]}>
                      {formatBRL(tbl.titular[idx])}
                    </Text>
                    <Text style={[styles.tableCell, { textAlign: 'right' }]}>
                      {formatBRL(tbl.dependente_legal[idx])}
                    </Text>
                  </View>
                ))}
              </View>
            ))}

            {/* Save new future/historical table */}
            <Text style={[styles.guideHeading, { marginTop: 10 }]}>
              Salvar nova tabela no histórico (reajuste anual)
            </Text>
            <TextInput
              style={styles.input}
              value={newTableName}
              onChangeText={setNewTableName}
              placeholder="Nome (ex.: Tabela Pró-Saúde 2027)"
            />
            <View style={[styles.twoCol, { marginTop: 8 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Vigência (DD/MM/AAAA)</Text>
                <TextInput
                  style={styles.input}
                  value={newTableDateBR}
                  onChangeText={(v) => setNewTableDateBR(maskDateBR(v))}
                  placeholder="01/01/2027"
                  keyboardType="number-pad"
                  maxLength={10}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Reajuste (%) s/ última</Text>
                <TextInput
                  style={styles.input}
                  value={newTablePctText}
                  onChangeText={setNewTablePctText}
                  placeholder="8,0"
                  keyboardType="decimal-pad"
                />
              </View>
            </View>
            <Pressable
              style={[styles.primaryBtn, { marginTop: 10 }]}
              onPress={handleAddProSaudeTableVersion}
            >
              <Text style={styles.primaryBtnText}>
                Salvar Nova Versão no Histórico
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* Vacations, Leaves, Holidays & Optional Days */}
      <View style={[styles.card, SHADOW, { marginTop: 14 }]}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>
            Férias, Afastamentos e Feriados
          </Text>
          <Ionicons name="calendar-outline" size={20} color={COLORS.primary} />
        </View>
        <Text style={styles.helperText}>
          Cadastre previamente férias, licenças, recesso, feriados ou pontos
          facultativos. Esses dias não cobram jornada nem consomem sobreaviso.
        </Text>

        {/* Type chips */}
        <View style={styles.chipWrap}>
          {ABSENCE_TYPES.map((typeKey) => {
            const active = absType === typeKey;
            return (
              <Pressable
                key={typeKey}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setAbsType(typeKey)}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {ABSENCE_TYPE_META[typeKey].label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.twoCol, { marginTop: 10 }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>
              {ABSENCE_TYPE_META[absType].isRangeDefault
                ? 'Data início'
                : 'Data'}
            </Text>
            <TextInput
              style={styles.input}
              value={absStartBR}
              onChangeText={(v) => setAbsStartBR(maskDateBR(v))}
              placeholder="DD/MM/AAAA"
              keyboardType="number-pad"
              maxLength={10}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>
              {ABSENCE_TYPE_META[absType].isRangeDefault
                ? 'Data fim'
                : 'Fim (opcional)'}
            </Text>
            <TextInput
              style={styles.input}
              value={absEndBR}
              onChangeText={(v) => setAbsEndBR(maskDateBR(v))}
              placeholder="DD/MM/AAAA"
              keyboardType="number-pad"
              maxLength={10}
            />
          </View>
        </View>

        <View style={{ marginTop: 8 }}>
          <Text style={styles.label}>Descrição (opcional)</Text>
          <TextInput
            style={styles.input}
            value={absLabel}
            onChangeText={setAbsLabel}
            placeholder={
              absType === 'ferias'
                ? 'Ex.: Férias 1ª parcela'
                : absType === 'ponto_facultativo'
                  ? 'Ex.: Véspera de Natal / Carnaval'
                  : absType === 'feriado'
                    ? 'Ex.: Natal / Tiradentes'
                    : 'Ex.: Licença / Recesso'
            }
          />
        </View>

        <Pressable
          style={[styles.primaryBtn, { marginTop: 10 }]}
          onPress={handleAddAbsence}
        >
          <Ionicons name="add-circle-outline" size={17} color={COLORS.white} />
          <Text style={styles.primaryBtnText}>
            Cadastrar {ABSENCE_TYPE_META[absType].label}
          </Text>
        </Pressable>

        {/* Quick national holiday presets */}
        <View style={styles.btnRow}>
          <Pressable
            style={[styles.copyBtn, { flex: 1 }]}
            onPress={() => handleLoadNationalHolidays(2026)}
          >
            <Ionicons name="sparkles-outline" size={14} color={COLORS.primary} />
            <Text style={styles.copyBtnText}>Feriados 2026</Text>
          </Pressable>
          <Pressable
            style={[styles.copyBtn, { flex: 1 }]}
            onPress={() => handleLoadNationalHolidays(2027)}
          >
            <Ionicons name="sparkles-outline" size={14} color={COLORS.primary} />
            <Text style={styles.copyBtnText}>Feriados 2027</Text>
          </Pressable>
        </View>

        {/* Registered list */}
        <View style={styles.absList}>
          {(settings.scheduledAbsences ?? []).length === 0 ? (
            <Text style={styles.emptyAbsText}>
              Nenhuma férias, afastamento ou feriado cadastrado ainda.
            </Text>
          ) : (
            (settings.scheduledAbsences ?? []).map((item) => {
              const meta = ABSENCE_TYPE_META[item.type];
              const isSingle = item.startDate === item.endDate;
              const daysCount = countDaysInclusive(item.startDate, item.endDate);
              return (
                <View key={item.id} style={styles.absRow}>
                  <View
                    style={[
                      styles.absBadge,
                      item.type === 'feriado' ||
                      item.type === 'ponto_facultativo'
                        ? styles.absBadgeHoliday
                        : styles.absBadgeLeave,
                    ]}
                  >
                    <Text
                      style={[
                        styles.absBadgeText,
                        item.type === 'feriado' ||
                        item.type === 'ponto_facultativo'
                          ? { color: COLORS.warning }
                          : { color: COLORS.primaryDark },
                      ]}
                    >
                      {meta.shortTag}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.absTitle} numberOfLines={1}>
                      {item.label || meta.label}
                    </Text>
                    <Text style={styles.absDates}>
                      {isSingle
                        ? formatDateBR(item.startDate)
                        : `${formatDateBR(item.startDate)} a ${formatDateBR(item.endDate)} (${daysCount} dias)`}{' '}
                      • {meta.label}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => handleDeleteAbsence(item.id)}
                    hitSlop={10}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={18}
                      color={COLORS.danger}
                    />
                  </Pressable>
                </View>
              );
            })
          )}
        </View>
      </View>

      {/* Notifications & Galaxy Watch Alarms */}
      <View style={[styles.card, SHADOW, { marginTop: 14 }]}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Alarmes & Galaxy Watch</Text>
          <Ionicons name="watch-outline" size={20} color={COLORS.primary} />
        </View>

        <View style={styles.switchRow}>
          <Text style={[styles.switchLabel, { fontWeight: '700' }]}>
            Ativar alarmes do app
          </Text>
          <Switch
            value={settings.notifications.enabled}
            onValueChange={(v) =>
              updateSettings((p) => ({
                ...p,
                notifications: { ...p.notifications, enabled: v },
              }))
            }
            trackColor={{ true: COLORS.primary }}
          />
        </View>

        <Text style={[styles.label, { marginTop: 8, marginBottom: 6 }]}>
          Estilo do alarme (Celular + Watch)
        </Text>
        <View style={styles.chipWrap}>
          {(
            [
              { key: 'alarm_loud', label: 'Som Alarme + Vibrar Forte' },
              { key: 'vibrate_strong', label: 'Só Vibrar Forte' },
              { key: 'gentle', label: 'Suave' },
            ] as Array<{ key: AlarmStyle; label: string }>
          ).map((opt) => {
            const active =
              (settings.notifications.alarmStyle ?? 'alarm_loud') === opt.key;
            return (
              <Pressable
                key={opt.key}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() =>
                  updateSettings((p) => ({
                    ...p,
                    notifications: { ...p.notifications, alarmStyle: opt.key },
                  }))
                }
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.switchRow, { marginTop: 8 }]}>
          <Text style={styles.switchLabel}>
            Alarme insistente (repete 3× a cada 20s até dispensar no celular ou
            no Watch)
          </Text>
          <Switch
            value={settings.notifications.insistentRepeat !== false}
            onValueChange={(v) =>
              updateSettings((p) => ({
                ...p,
                notifications: { ...p.notifications, insistentRepeat: v },
              }))
            }
            trackColor={{ true: COLORS.primary }}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            Aviso quando completar 30 min de intervalo
          </Text>
          <Switch
            value={settings.notifications.breakComplete30m}
            onValueChange={(v) =>
              updateSettings((p) => ({
                ...p,
                notifications: { ...p.notifications, breakComplete30m: v },
              }))
            }
            trackColor={{ true: COLORS.primary }}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            Alerta 15 min antes de atingir 7h10 sem pausa
          </Text>
          <Switch
            value={settings.notifications.before7h10Warning}
            onValueChange={(v) =>
              updateSettings((p) => ({
                ...p,
                notifications: { ...p.notifications, before7h10Warning: v },
              }))
            }
            trackColor={{ true: COLORS.primary }}
          />
        </View>

        {settings.sobreavisoEnabled && (
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>
              Aviso ao atingir meta de 7h00 (presencial)
            </Text>
            <Switch
              value={settings.notifications.target7h00}
              onValueChange={(v) =>
                updateSettings((p) => ({
                  ...p,
                  notifications: { ...p.notifications, target7h00: v },
                }))
              }
              trackColor={{ true: COLORS.primary }}
            />
          </View>
        )}

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            Aviso ao completar 8h00 presenciais
          </Text>
          <Switch
            value={settings.notifications.targetFullDay}
            onValueChange={(v) =>
              updateSettings((p) => ({
                ...p,
                notifications: { ...p.notifications, targetFullDay: v },
              }))
            }
            trackColor={{ true: COLORS.primary }}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            Aviso 15 min antes do fim da janela
          </Text>
          <Switch
            value={settings.notifications.beforeWindowEnd}
            onValueChange={(v) =>
              updateSettings((p) => ({
                ...p,
                notifications: { ...p.notifications, beforeWindowEnd: v },
              }))
            }
            trackColor={{ true: COLORS.primary }}
          />
        </View>

        <Pressable
          style={[styles.primaryBtn, { marginTop: 10 }]}
          onPress={handleTestNotification}
        >
          <Ionicons name="alarm-outline" size={17} color={COLORS.white} />
          <Text style={styles.primaryBtnText}>
            Testar Alarme (Celular + Watch em 3s)
          </Text>
        </Pressable>

        {/* Galaxy Watch Guide Box */}
        <View style={styles.watchGuideBox}>
          <Text style={styles.guideHeading}>
            ⌚ Como receber o alarme no Galaxy Watch
          </Text>
          <Text style={styles.guideStep}>
            1. Abra o app <Text style={{ fontWeight: '700' }}>Galaxy Wearable</Text>{' '}
            → Configurações do relógio → Notificações → Notificações de
            aplicativos → ative <Text style={{ fontWeight: '700' }}>Meu e-Ponto</Text>.
          </Text>
          <Text style={styles.guideStep}>
            2. Em "Mostrar notificações do telefone no relógio", escolha{' '}
            <Text style={{ fontWeight: '700' }}>
              Mostrar alertas mesmo quando o telefone estiver em uso
            </Text>
            . Os botões "OK, entendi" e "Adiar 5 min" aparecem direto no pulso!
          </Text>
          <Text style={styles.guideStep}>
            3. Dica extra: na aba <Text style={{ fontWeight: '700' }}>Hoje</Text>,
            toque no ícone ⏰ em qualquer horário de saída para enviar direto ao{' '}
            <Text style={{ fontWeight: '700' }}>Relógio Samsung</Text> (toca em
            tela cheia no Galaxy Watch!).
          </Text>

          <Pressable style={styles.copyBtn} onPress={handleOpenGalaxyWatch}>
            <Ionicons name="watch-outline" size={16} color={COLORS.primary} />
            <Text style={styles.copyBtnText}>Abrir Galaxy Wearable</Text>
          </Pressable>
        </View>
      </View>

      {/* Data / Demo Controls */}
      <View style={[styles.card, SHADOW, { marginTop: 14 }]}>
        <Text style={styles.cardTitle}>Dados Locais & Teste</Text>
        <View style={styles.btnRow}>
          <Pressable
            style={[styles.copyBtn, { flex: 1 }]}
            onPress={() => {
              loadSampleDataset();
              Alert.alert(
                'Exemplo carregado',
                'Marcação de 08:30 (Coletor 110) carregada para hoje.',
              );
            }}
          >
            <Text style={styles.copyBtnText}>Carregar Exemplo</Text>
          </Pressable>
          <Pressable style={styles.dangerBtn} onPress={handleClear}>
            <Text style={styles.dangerBtnText}>Limpar Tudo</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 16, paddingBottom: 36 },
  pageTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.text,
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
    marginBottom: 10,
  },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    padding: 4,
    marginBottom: 12,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  segBtnActive: {
    backgroundColor: COLORS.card,
  },
  segText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  segTextActive: {
    color: COLORS.primary,
  },
  form: { gap: 8 },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  helperText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 17,
    marginBottom: 10,
  },
  input: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.text,
    backgroundColor: COLORS.cardAlt,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    gap: 10,
  },
  switchLabel: {
    flex: 1,
    fontSize: 13,
    color: COLORS.text,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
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
    fontSize: 14,
  },
  syncStatus: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
  },
  guideToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  guideToggleText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  guideBox: {
    marginTop: 10,
    backgroundColor: COLORS.cardAlt,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  guideHeading: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: 6,
  },
  guideStep: {
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 18,
    marginBottom: 4,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 12,
    marginTop: 8,
  },
  copyBtnText: {
    color: COLORS.primaryDark,
    fontWeight: '700',
    fontSize: 13,
  },
  regimeCard: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 11,
    backgroundColor: COLORS.cardAlt,
  },
  regimeCardActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  regimeTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  regimeDesc: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 3,
    lineHeight: 16,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  dangerBtn: {
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: COLORS.dangerBg,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
  },
  dangerBtnText: {
    color: COLORS.danger,
    fontWeight: '700',
    fontSize: 13,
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
  chipTextActive: {
    color: COLORS.white,
  },
  absList: {
    marginTop: 12,
    gap: 8,
  },
  emptyAbsText: {
    fontSize: 12.5,
    color: COLORS.textMuted,
    textAlign: 'center',
    paddingVertical: 8,
  },
  absRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.cardAlt,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  absBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    minWidth: 44,
    alignItems: 'center',
  },
  absBadgeLeave: {
    backgroundColor: COLORS.primaryLight,
  },
  absBadgeHoliday: {
    backgroundColor: COLORS.warningBg,
  },
  absBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  absTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  absDates: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  watchGuideBox: {
    marginTop: 14,
    backgroundColor: COLORS.primarySoft,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
  },
  proSaudeSummary: {
    marginTop: 10,
    backgroundColor: COLORS.cardAlt,
    borderRadius: 12,
    padding: 11,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  proSaudeSummaryTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.text,
    flex: 1,
  },
  proSaudeSummarySub: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  proSaudeVal: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primaryDark,
    fontVariant: ['tabular-nums'],
  },
  proSaudeTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  proSaudeTotalLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.text,
  },
  proSaudeTotalVal: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.danger,
    fontVariant: ['tabular-nums'],
  },
  tableCard: {
    backgroundColor: COLORS.card,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 10,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderStrong,
    marginTop: 6,
  },
  tableDataRow: {
    flexDirection: 'row',
    paddingVertical: 3,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.bg,
  },
  tableCell: {
    flex: 1,
    fontSize: 11.5,
    color: COLORS.text,
    fontVariant: ['tabular-nums'],
  },
});
