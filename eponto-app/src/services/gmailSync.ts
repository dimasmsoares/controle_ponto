import { ParsedEmailPunch, parseEpontoEmail, RawEmailInput } from '../domain/emailParser';
import { GmailSyncConfig } from '../domain/types';

export interface GmailSyncResult {
  ok: boolean;
  punches: ParsedEmailPunch[];
  rawEmailCount: number;
  message: string;
}

interface AppsScriptResponse {
  ok: boolean;
  error?: string;
  count?: number;
  emails?: RawEmailInput[];
}

/**
 * Fetches e-Ponto emails via user's Google Apps Script Web App.
 */
async function syncViaAppsScript(
  config: GmailSyncConfig,
): Promise<GmailSyncResult> {
  let baseUrl = config.appsScriptUrl.trim();
  const token = config.appsScriptToken.trim();

  if (!baseUrl) {
    return {
      ok: false,
      punches: [],
      rawEmailCount: 0,
      message: 'Configure a URL do Google Apps Script na aba Config.',
    };
  }

  // Common mistake 1: pasted the editor URL instead of the deployed Web App URL
  if (baseUrl.includes('/projects/') || baseUrl.endsWith('/edit')) {
    return {
      ok: false,
      punches: [],
      rawEmailCount: 0,
      message:
        'Você colou a URL do editor do Apps Script. Use a "URL do app da Web" gerada em Implantar -> Gerenciar implantações (termina em /exec).',
    };
  }

  // Common mistake 2: pasted /dev test URL (requires Google browser login -> returns 401/403)
  if (baseUrl.endsWith('/dev') || baseUrl.includes('/dev?')) {
    return {
      ok: false,
      punches: [],
      rawEmailCount: 0,
      message:
        'A URL termina em /dev (modo teste, exige login no navegador). Use a URL de produção terminada em /exec.',
    };
  }

  // Common mistake 3: multi-account /u/0/ or /u/1/ segment in URL
  baseUrl = baseUrl.replace(/\/macros\/u\/\d+\/s\//i, '/macros/s/');

  if (!token) {
    return {
      ok: false,
      punches: [],
      rawEmailCount: 0,
      message: 'Informe o token secreto configurado no seu Apps Script.',
    };
  }

  const sep = baseUrl.includes('?') ? '&' : '?';
  const url = `${baseUrl}${sep}token=${encodeURIComponent(token)}&days=${encodeURIComponent(String(config.syncDaysBack || 45))}`;

  const response = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    if (response.status === 403 || response.status === 401) {
      return {
        ok: false,
        punches: [],
        rawEmailCount: 0,
        message:
          `Erro HTTP ${response.status} no Apps Script. Verifique em Implantar -> Gerenciar implantações se:\n` +
          '1) "Executar como" está como "Eu"\n' +
          '2) "Quem pode acessar" está como "Qualquer pessoa" (não "Somente eu")\n' +
          '3) A URL termina em /exec (e não /dev)\n' +
          '4) Ao alterar, criou uma "Nova versão" da implantação.',
      };
    }
    return {
      ok: false,
      punches: [],
      rawEmailCount: 0,
      message: `Erro HTTP ${response.status} ao consultar o Apps Script.`,
    };
  }

  const text = await response.text();
  let payload: AppsScriptResponse;
  try {
    payload = JSON.parse(text) as AppsScriptResponse;
  } catch {
    return {
      ok: false,
      punches: [],
      rawEmailCount: 0,
      message:
        'Resposta não é JSON. Verifique se a implantação está como "Qualquer pessoa" e se a URL termina em /exec.',
    };
  }

  if (!payload.ok) {
    return {
      ok: false,
      punches: [],
      rawEmailCount: 0,
      message: payload.error || 'O Apps Script retornou erro.',
    };
  }

  const emails = payload.emails ?? [];
  const punches: ParsedEmailPunch[] = [];
  for (const email of emails) {
    const parsed = parseEpontoEmail(email);
    if (parsed) punches.push(parsed);
  }

  return {
    ok: true,
    punches,
    rawEmailCount: emails.length,
    message: `${emails.length} e-mail(s) lido(s), ${punches.length} marcação(ões) reconhecida(s).`,
  };
}

/**
 * Fetches e-Ponto emails directly from Gmail REST API using an OAuth2 access token.
 */
async function syncViaGmailApi(
  config: GmailSyncConfig,
): Promise<GmailSyncResult> {
  const token = config.gmailAccessToken.trim();
  if (!token) {
    return {
      ok: false,
      punches: [],
      rawEmailCount: 0,
      message: 'Informe o Access Token OAuth2 da Gmail API na aba Config.',
    };
  }

  const days = config.syncDaysBack || 45;
  const q = encodeURIComponent(`subject:"[ePonto] Marcação" newer_than:${days}d`);
  const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${q}&maxResults=100`;

  const listRes = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (listRes.status === 401) {
    return {
      ok: false,
      punches: [],
      rawEmailCount: 0,
      message: 'Token OAuth2 expirado ou inválido (401). Gere um novo token ou use o modo Apps Script.',
    };
  }
  if (!listRes.ok) {
    return {
      ok: false,
      punches: [],
      rawEmailCount: 0,
      message: `Erro HTTP ${listRes.status} na Gmail API.`,
    };
  }

  const listJson = (await listRes.json()) as {
    messages?: Array<{ id: string }>;
  };
  const messageRefs = listJson.messages ?? [];
  const punches: ParsedEmailPunch[] = [];

  for (const ref of messageRefs.slice(0, 60)) {
    const detailUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${ref.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=Date`;
    const msgRes = await fetch(detailUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!msgRes.ok) continue;
    const msgJson = (await msgRes.json()) as {
      id: string;
      snippet?: string;
      internalDate?: string;
      payload?: { headers?: Array<{ name: string; value: string }> };
    };
    const headers = msgJson.payload?.headers ?? [];
    const subject =
      headers.find((h) => h.name.toLowerCase() === 'subject')?.value ?? '';
    const receivedAt = msgJson.internalDate
      ? new Date(Number(msgJson.internalDate)).toISOString()
      : undefined;

    const parsed = parseEpontoEmail({
      id: msgJson.id,
      subject,
      body: msgJson.snippet ?? '',
      receivedAt,
    });
    if (parsed) punches.push(parsed);
  }

  return {
    ok: true,
    punches,
    rawEmailCount: messageRefs.length,
    message: `${messageRefs.length} e-mail(s) encontrado(s) via Gmail API.`,
  };
}

export async function syncEpontoFromGmail(
  config: GmailSyncConfig,
): Promise<GmailSyncResult> {
  try {
    if (config.mode === 'gmail_api') {
      return await syncViaGmailApi(config);
    }
    return await syncViaAppsScript(config);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      punches: [],
      rawEmailCount: 0,
      message: `Falha de rede ao sincronizar: ${msg}`,
    };
  }
}
