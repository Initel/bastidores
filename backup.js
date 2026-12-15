'use strict';

const backupDialog = $('#backup');
const backupMessage = $('#backup-message');
const backupExport = $('#backup-export');
const backupFile = $('#backup-file');
const backupImport = $('#backup-import');
const backupButton = $('#backup-button');
const backupFormat = 'bastidores-backup';
let backupBusy = false;

function syncBackupButtons() {
  backupExport.disabled = backupBusy;
  backupFile.disabled = backupBusy;
  backupImport.disabled = backupBusy || !backupFile.files.length;
}

function backupDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(localDate(value).getTime()) && iso(localDate(value)) === value;
}

function validateBackup(file) {
  if (file?.format !== backupFormat || file.version !== 1 || !Array.isArray(file.records)) {
    throw new Error('Selecione um arquivo de backup do Bastidores.');
  }
  const seen = new Set();
  const encoder = new TextEncoder();
  for (const item of file.records) {
    const id = item?.id;
    if (typeof id !== 'string' || !/^[a-z0-9-]{1,100}$/i.test(id) || seen.has(id)
        || typeof item.name !== 'string' || !item.name.trim()
        || !['cosplay', 'event', 'tool', 'finance'].includes(item.kind)
        || encoder.encode(JSON.stringify(item)).length > 800000) {
      throw new Error('O arquivo contém um registro inválido ou grande demais.');
    }
    if (item.kind === 'event' && (!backupDate(item.start) || !backupDate(item.end) || item.start > item.end)) {
      throw new Error('O arquivo contém um evento com datas inválidas.');
    }
    if (item.kind === 'event' && item.payments != null && (!Array.isArray(item.payments)
        || item.payments.some(payment => !payment || typeof payment.name !== 'string' || !payment.name.trim()
          || !Object.hasOwn(eventCategories, payment.category) || !Object.hasOwn(eventPaymentStatuses, payment.status)
          || !Number.isSafeInteger(payment.amount) || payment.amount <= 0
          || (payment.due !== '' && !backupDate(payment.due)) || (payment.paidOn && !backupDate(payment.paidOn))))) {
      throw new Error('O arquivo contém pagamentos de eventos inválidos.');
    }
    if (item.kind === 'event' && item.reserveDates != null &&
        (typeof item.reserveDates !== 'object' || Array.isArray(item.reserveDates) || Object.entries(item.reserveDates)
          .some(([category, date]) => !Object.hasOwn(eventCategories, category) || !backupDate(date)))) {
      throw new Error('O arquivo contém datas de reserva de eventos inválidas.');
    }
    if (item.kind === 'cosplay' && (!Array.isArray(item.tasks) || !Array.isArray(item.costs)
        || (item.due && !backupDate(item.due)) || (item.finishDate && !backupDate(item.finishDate))
        || (item.productionDays != null && (!Number.isInteger(item.productionDays) || item.productionDays < 0 || item.productionDays > 36500))
        || item.tasks.some(task => !task || !Object.hasOwn(taskStatuses, task.status)
          || (task.workDays != null && (!Array.isArray(task.workDays) || !task.workDays.every(backupDate))))
        || (item.costParts != null && (!Array.isArray(item.costParts) || item.costParts.some(part =>
          !part || typeof part.id !== 'string' || !part.id || typeof part.name !== 'string')
          || new Set(item.costParts.map(part => part.id)).size !== item.costParts.length))
        || item.costs.some(cost => !cost || typeof cost.name !== 'string' || (cost.partId != null && typeof cost.partId !== 'string')
          || (cost.due && !backupDate(cost.due)) || (cost.paidOn && !backupDate(cost.paidOn))))) {
      throw new Error('O arquivo contém tarefas ou custos inválidos.');
    }
    if (item.kind === 'cosplay' && ((item.typeTags != null && (!Array.isArray(item.typeTags)
        || item.typeTags.some(type => typeof type !== 'string' || !type.trim())))
        || (item.inventoryTools != null && (!Array.isArray(item.inventoryTools)
          || item.inventoryTools.some(tool => !tool || typeof tool.id !== 'string' || typeof tool.name !== 'string')))
        || (item.targetEvent != null && (typeof item.targetEvent.id !== 'string' || typeof item.targetEvent.name !== 'string'
          || !backupDate(item.targetEvent.start))))) {
      throw new Error('O arquivo contém vínculos de cosplay inválidos.');
    }
    if (item.kind === 'tool' && (!Number.isSafeInteger(item.quantity) || item.quantity < 1)) {
      throw new Error('O arquivo contém uma ferramenta com quantidade inválida.');
    }
    if (item.kind === 'finance' && (item.id !== financeId
        || !Number.isInteger(item.day) || item.day < 1 || item.day > 31
        || [item.limit, item.saved].some(amount => amount != null
          && (!Number.isSafeInteger(amount) || amount < 0 || amount > 99999999999)))) {
      throw new Error('O arquivo contém um planejamento financeiro inválido.');
    }
    seen.add(id);
  }
  return file.records;
}

backupButton.addEventListener('click', () => {
  backupMessage.textContent = '';
  backupFile.value = '';
  syncBackupButtons();
  backupDialog.showModal();
});

backupFile.addEventListener('change', syncBackupButtons);
$('#backup-close').addEventListener('click', () => backupDialog.close());

backupExport.addEventListener('click', async () => {
  backupBusy = true;
  syncBackupButtons();
  backupMessage.textContent = 'Gerando o arquivo…';
  try {
    const current = await backend.exportRecords();
    const blob = new Blob([JSON.stringify({ format: backupFormat, version: 1, records: current })], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bastidores-backup-' + iso() + '.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    backupMessage.textContent = 'Arquivo gerado com ' + current.length + ' registro(s). Confira seus downloads.';
  } catch {
    backupMessage.textContent = 'Falha ao gerar o backup. Tente novamente.';
  } finally {
    backupBusy = false;
    syncBackupButtons();
  }
});

backupImport.addEventListener('click', async () => {
  if (!backupFile.files.length) return;
  const file = backupFile.files[0];
  backupBusy = true;
  syncBackupButtons();
  backupMessage.textContent = 'Verificando o arquivo…';
  try {
    let items;
    try {
      items = validateBackup(JSON.parse(await file.text()));
    } catch (error) {
      backupMessage.textContent = error instanceof SyntaxError ? 'O arquivo não contém um backup válido.' : error.message;
      return;
    }
    backupMessage.textContent = 'Importando ' + items.length + ' registro(s)…';
    const report = await backend.importRecords(items);
    backupMessage.textContent = report.added + ' importado(s) · ' + report.existing + ' já existente(s) preservado(s).';
    backupFile.value = '';
  } catch {
    backupMessage.textContent = 'A importação foi interrompida. Você pode tentar novamente com o mesmo arquivo.';
  } finally {
    backupBusy = false;
    syncBackupButtons();
  }
});
