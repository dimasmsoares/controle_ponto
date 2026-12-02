export const APPS_SCRIPT_CODE = `// PONTE GMAIL -> APP MEU e-PONTO (Câmara dos Deputados)
// Cole em https://script.google.com e implante como App da Web

var SECRET_TOKEN = 'TROQUE-POR-SUA-SENHA-SECRETA';

function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    if (!params.token || params.token !== SECRET_TOKEN) {
      return jsonResponse({ ok: false, error: 'Token inválido ou ausente.' });
    }

    var days = parseInt(params.days || '45', 10);
    if (isNaN(days) || days < 1) days = 45;
    if (days > 180) days = 180;

    var query = 'subject:"[ePonto] Marcação" newer_than:' + days + 'd';
    var threads = GmailApp.search(query, 0, 200);
    var emails = [];

    for (var i = 0; i < threads.length; i++) {
      var messages = threads[i].getMessages();
      for (var j = 0; j < messages.length; j++) {
        var msg = messages[j];
        emails.push({
          id: msg.getId(),
          subject: msg.getSubject() || '',
          body: (msg.getPlainBody() || '').slice(0, 1200),
          receivedAt: msg.getDate().toISOString()
        });
      }
    }

    return jsonResponse({
      ok: true,
      count: emails.length,
      fetchedAt: new Date().toISOString(),
      emails: emails
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}`;

export const OUTLOOK_RULE_STEPS = [
  '1. Abra o Outlook do trabalho (Web ou Desktop) -> Configurações -> Regras -> Adicionar nova regra.',
  '2. Condição: "O assunto inclui" -> digite exatamente: [ePonto] Marcação',
  '3. Ação: "Redirecionar para" (ou "Encaminhar para") -> informe o seu e-mail pessoal do Gmail.',
  '4. (Opcional) Adicione uma 2ª ação para mover ou marcar como lida no Outlook para não poluir sua caixa.',
  '5. Salve a regra. A cada batida no coletor, o e-Ponto envia o e-mail em ~2 minutos e o Outlook redireciona ao seu Gmail.',
];

export const APPS_SCRIPT_STEPS = [
  '1. No computador, acesse script.google.com logado no seu Gmail pessoal.',
  '2. Clique em "Novo projeto", apague o conteúdo padrão e cole o script copiado abaixo.',
  '3. Troque SECRET_TOKEN por uma senha secreta sua (ex.: ponto-2026-abc).',
  '4. Clique em "Implantar" -> "Nova implantação" -> tipo "App da Web".',
  '5. Em "Executar como" escolha "Eu"; em "Quem pode acessar" escolha "Qualquer pessoa" (o acesso só funciona com seu token).',
  '6. Autorize o script na sua conta Google, copie a URL gerada (termina em /exec) e cole abaixo junto com seu token.',
];
