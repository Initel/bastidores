'use strict';

let editedRecord;
let editedKind;
let returnFocus;
let eventDraft;
let draftCoverImage = '';
let imageRequest = 0;
let imageLoading = false;

function input(label, name, value = '', type = 'text', extra = '') {
  return `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
}

function select(label, name, map, selected, extra = '') {
  return `<label>${label}<select name="${name}" ${extra}>${options(map, selected)}</select></label>`;
}

function textarea(label, name, value) {
  return `<label class="full">${label}<textarea name="${name}" maxlength="4000">${esc(value)}</textarea></label>`;
}

function moneyInput(label, name, cents, extra = '') {
  const value = cents == null ? '' : (cents / 100).toFixed(2).replace('.', ',');
  return input(label, name, value, 'text', 'inputmode="decimal" maxlength="15" placeholder="0,00" data-money ' + extra);
}

function installmentFields(eventPayments = false) {
  return `<details class="installment-generator">
    <summary>${eventPayments ? 'Dividir em parcelas' : 'Dividir um novo custo em parcelas'}</summary>
    <div class="fields">
      ${input('Nome da despesa', 'installmentName', '', 'text', 'maxlength="140"')}
      ${eventPayments ? select('Categoria', 'installmentCategory', eventCategories, 'other') : select('Parte do cosplay', 'installmentPart', {}, '')}
      ${input('Valor total a parcelar (R$)', 'installmentTotal', '', 'text', 'inputmode="decimal" maxlength="15" placeholder="0,00"')}
      ${select('Número de parcelas', 'installmentCount', Object.fromEntries(Array.from({length: 23}, (_, i) => [String(i + 2), String(i + 2)])), '2')}
      ${input('Primeiro vencimento', 'installmentDue', '', 'date')}
    </div>
    <p class="line-total" id="installment-message" role="status"></p>
    <button type="button" class="secondary" data-action="generate-payments">Gerar parcelas</button>
  </details>`;
}

function paidDateField(name, date) {
  return `<div class="paid-date" data-paid-date>
    ${input('Data do pagamento', name, date, 'date', 'min="1900-01-01" max="' + iso() + '"')}
  </div>`;
}

function syncPaidDates() {
  for (const wrapper of fields.querySelectorAll('[data-paid-date]')) {
    const row = wrapper.parentElement;
    const status = $('[name="paymentStatus"]', row);
    const actual = $('[name="actual"]', row);
    const paid = status ? status.value === 'paid' : toCents(actual.value) > 0;
    wrapper.hidden = !paid;
    $('input', wrapper).disabled = !paid;
  }
}

function costRow(item = {}) {
  return `<details class="cost-row"${item.name ? '' : ' open'}>
    <summary class="row-summary">
      <strong data-row-title></strong>
      <span class="row-meta" data-row-meta></span>
    </summary>
    <div class="cost-edit">
      ${input('Item', 'item', item.name, 'text', 'maxlength="150" required')}
      ${moneyInput('Previsto (R$)', 'planned', item.planned)}
      ${moneyInput('Pago (R$)', 'actual', item.actual)}
      ${input('Vencimento', 'costDue', item.due, 'date', 'min="1900-01-01" max="9999-12-31"')}
      <button class="icon-button" type="button" data-action="remove-row" aria-label="Remover item de custo">×</button>
      ${paidDateField('costPaidOn', item.paidOn)}
      <label class="cost-part-picker">Mover para parte<select name="costPart"></select></label>
    </div>
  </details>`;
}

function workDaysLabel(count) {
  if (count === 0) return 'Dias trabalhados';
  return count === 1 ? '1 dia trabalhado' : count + ' dias trabalhados';
}

const workCalendar = $('#work-calendar');
const workGrid = $('.work-calendar-grid', workCalendar);
let workTask;
let workSelection;
let workMonth;

function refreshWorkCount() {
  const count = workSelection.size;
  $('#work-calendar-count').textContent = count ? workDaysLabel(count) : 'Nenhum dia selecionado';
}

function renderWorkCalendar(focusDate) {
  const year = workMonth.getFullYear();
  const monthIndex = workMonth.getMonth();
  const first = new Date(year, monthIndex, 1, 12);
  const total = new Date(year, monthIndex + 1, 0, 12).getDate();
  const today = iso();
  const currentMonth = iso(first).slice(0, 7);
  const focusKey = focusDate ?? (today.startsWith(currentMonth) ? today : iso(first));
  const days = Array.from({length: total}, (_, i) => {
    const day = new Date(year, monthIndex, i + 1, 12);
    const key = iso(day);
    return `<button type="button" data-work-date="${key}" aria-label="${fullDate.format(day)}"
      aria-pressed="${workSelection.has(key)}" tabindex="${key === focusKey ? 0 : -1}"${key === today ? ' aria-current="date"' : ''}>${i + 1}</button>`;
  });
  $('#work-calendar-month').textContent = monthLabel.format(first);
  workGrid.querySelectorAll('.work-calendar-spacer, [data-work-date]').forEach(element => element.remove());
  workGrid.insertAdjacentHTML('beforeend', '<span class="work-calendar-spacer" aria-hidden="true"></span>'.repeat(first.getDay()) + days.join(''));
  refreshWorkCount();
}

function openWorkCalendar(button) {
  workTask = button.closest('.task-row');
  workSelection = new Set(JSON.parse(workTask.dataset.workDays));
  const firstSelected = [...workSelection].sort()[0];
  workMonth = firstSelected ? localDate(firstSelected) : new Date();
  renderWorkCalendar(firstSelected);
  workCalendar.showModal();
  $('[data-work-date][tabindex="0"]', workGrid).focus();
}

workCalendar.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const { workDate: key, workAction: action } = button.dataset;
  if (key) {
    if (!workSelection.delete(key)) workSelection.add(key);
    $('[data-work-date][tabindex="0"]', workGrid).tabIndex = -1;
    button.tabIndex = 0;
    button.setAttribute('aria-pressed', String(workSelection.has(key)));
    refreshWorkCount();
  } else if (action === 'apply') {
    workTask.dataset.workDays = JSON.stringify([...workSelection].sort());
    $('[data-action="work-calendar"]', workTask).textContent = workDaysLabel(workSelection.size);
    updateSummary();
    workCalendar.close();
  } else if (action === 'cancel') {
    workCalendar.close();
  } else if (action === 'previous' || action === 'next') {
    const offset = action === 'previous' ? -1 : 1;
    workMonth = new Date(workMonth.getFullYear(), workMonth.getMonth() + offset, 1, 12);
    renderWorkCalendar();
  }
});

workGrid.addEventListener('keydown', event => {
  const key = event.target.dataset.workDate;
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
  if (!key || !step || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  const date = localDate(key);
  date.setDate(date.getDate() + step);
  workMonth = date;
  const nextKey = iso(date);
  renderWorkCalendar(nextKey);
  $(`[data-work-date="${nextKey}"]`, workGrid).focus();
});

workCalendar.addEventListener('close', () => {
  if (dialog.open) $('[data-action="work-calendar"]', workTask)?.focus();
});

function taskRow(task = {}) {
  const days = task.workDays ?? [];
  return `<details class="task-row" data-work-days="${esc(JSON.stringify(days))}"${task.name ? '' : ' open'}>
    <summary class="row-summary">
      <strong data-row-title></strong>
      <span class="row-meta" data-row-meta></span>
      <span class="task-grip" data-task-grip aria-hidden="true"></span>
    </summary>
    <div class="task-edit">
      ${input('Tarefa', 'taskName', task.name, 'text', 'maxlength="150" required')}
      ${input('Prazo', 'taskDue', task.due, 'date', 'min="1900-01-01" max="9999-12-31"')}
      ${select('Status', 'taskStatus', taskStatuses, task.status)}
      <button class="secondary work-days" type="button" data-action="work-calendar" aria-haspopup="dialog">${workDaysLabel(days.length)}</button>
      <button class="icon-button" type="button" data-action="remove-row" aria-label="Remover tarefa">×</button>
    </div>
  </details>`;
}

const wearerChoices = { self: 'Eu mesmo', other: 'Outra pessoa' };
const targetChoices = { event: 'Evento', date: 'Data específica' };
const suggestedTypes = ['Roupa', 'Armadura', 'Props', 'Peruca', 'Maquiagem', 'Calçado', 'Acessórios', 'Eletrônica', 'Impressão 3D'];

function costPartSection(part, items = []) {
  return `<details class="cost-part" data-cost-part="${esc(part.id)}"${!part.id && !items.length ? ' hidden' : ''}>
    <summary class="row-summary">
      <strong data-part-title></strong>
      <span class="row-meta" data-part-total></span>
    </summary>
    <div class="cost-part-body">
      <div class="cost-part-head">
        ${part.id ? input('Nome da parte', 'costPartName', part.name, 'text', 'maxlength="120" required') : ''}
        ${part.id ? '<button class="secondary" type="button" data-action="remove-cost-part">Remover parte</button>' : ''}
      </div>
      <div class="cost-part-items">${items.map(costRow).join('')}</div>
      ${part.id ? "<button class=\"secondary\" type=\"button\" data-action=\"add-cost\">＋ Adicionar custo</button>" : ''}
    </div>
  </details>`;
}

function costPartsMarkup(record) {
  const parts = record.costParts ?? [];
  const ids = new Set(parts.map(part => part.id));
  const items = record.costs ?? [];
  return costPartSection({id: ''}, items.filter(item => !ids.has(item.partId))) +
    parts.map(part => costPartSection(part, items.filter(item => item.partId === part.id))).join('');
}

function costPartsFromFields() {
  return [...fields.querySelectorAll('[data-cost-part]')].filter(section => section.dataset.costPart).map(section => ({
    id: section.dataset.costPart, name: $('[name="costPartName"]', section).value.trim()
  }));
}

function costPartItems(id) {
  const part = [...fields.querySelectorAll('[data-cost-part]')].find(section => section.dataset.costPart === id);
  return $('.cost-part-items', part);
}

function refreshCostPartOptions() {
  const choices = Object.fromEntries([['', 'Sem parte'], ...costPartsFromFields().map(part => [part.id, part.name || 'Parte sem nome'])]);
  for (const control of fields.querySelectorAll('[name="costPart"], [name="installmentPart"]')) {
    const selected = control.closest('[data-cost-part]')?.dataset.costPart ?? control.value;
    control.innerHTML = options(choices, selected);
  }
}

function targetFields(record) {
  const wearer = record.wearer ?? '';
  const wearerMode = record.wearerMode ?? (!wearer.trim() || ['eu', 'eu mesmo', 'eu mesma'].includes(fold(wearer.trim())) ? 'self' : 'other');
  const events = records.filter(item => item.kind === 'event')
    .sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name, 'pt-BR'));
  const labels = Object.fromEntries(events.map(event => [
    event.id, event.name + ' · ' + localDate(event.start).toLocaleDateString('pt-BR')
  ]));
  const target = record.targetEvent;
  if (target && !Object.hasOwn(labels, target.id)) labels[target.id] = target.name + ' (evento removido)';
  const targetMode = target || (!record.due && events.length) ? 'event' : 'date';
  return `
    ${select('Quem vai usar?', 'wearerMode', wearerChoices, wearerMode)}
    <div id="cosplay-wearer-name">${input('Nome de quem vai usar', 'wearer', wearerMode === 'other' ? wearer : '', 'text', 'maxlength="120" required')}</div>
    <div id="cosplay-target-mode">${select('Data-alvo por', 'targetMode', targetChoices, targetMode)}</div>
    <div id="cosplay-target-event"><label>Evento da estreia
      <select name="targetEventId">
        <option value="">${events.length || target ? 'Selecione um evento' : 'Nenhum evento cadastrado'}</option>
        ${options(labels, target?.id)}
      </select>
    </label></div>
    <div id="cosplay-target-date">${input('Data-alvo', 'due', record.due, 'date', 'min="1900-01-01" max="9999-12-31"')}</div>
    <div id="cosplay-finish-date" class="production-field">
      ${input('Finalizar até', 'finishDate', record.finishDate, 'date', 'min="1899-12-31" max="9999-12-31" aria-describedby="cosplay-finish-help"')}
      <small id="cosplay-finish-help"></small>
    </div>
    <div class="production-field">
      ${input('Antecedência de produção (dias corridos)', 'productionDays', record.productionDays, 'number',
        'min="0" max="36500" step="1" aria-describedby="production-start"')}
      <small id="production-start" aria-live="polite"></small>
    </div>`;
}

function pickerOption(name, choice) {
  return `<label data-picker-option>
    <input type="checkbox" name="${name}" value="${esc(choice.value)}" data-label="${esc(choice.label)}"${choice.selected ? ' checked' : ''}>
    <span>${esc(choice.label)}${choice.note ? `<small>${esc(choice.note)}</small>` : ''}</span>
  </label>`;
}

function cosplayPicker(name, title, choices, extra = '') {
  return `<details class="cosplay-picker full" data-picker>
    <summary><strong>${title}</strong><small data-picker-summary></small></summary>
    <div class="picker-body">
      <input type="search" data-picker-search aria-label="Buscar em ${title}" placeholder="Buscar">
      <div class="picker-options">${choices.map(choice => pickerOption(name, choice)).join('')}</div>
      <p class="picker-empty" data-picker-empty></p>
      ${extra}
    </div>
  </details>`;
}

function typePicker(record) {
  const saved = record.typeTags ?? (record.types ?? '').split(/[,;\n]/).map(type => type.trim()).filter(Boolean);
  const selected = new Map(saved.map(type => [fold(type), type]));
  const choices = new Map(suggestedTypes.map(type => [fold(type), type]));
  for (const [key, value] of selected) choices.set(key, value);
  return cosplayPicker('typeTag', 'Tipos', [...choices].map(([key, label]) => ({
    value: label, label, selected: selected.has(key)
  })), `<div class="picker-add">
    <input id="custom-cosplay-type" aria-label="Novo tipo de cosplay" placeholder="Outro tipo" maxlength="60">
    <button type="button" class="secondary" data-action="add-cosplay-type">Adicionar tipo</button>
  </div>`);
}

function toolPicker(record) {
  const selected = new Map((record.inventoryTools ?? []).map(tool => [tool.id, tool.name]));
  const live = records.filter(item => item.kind === 'tool').sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const choices = live.map(tool => ({ value: tool.id, label: tool.name, selected: selected.has(tool.id) }));
  const available = new Set(live.map(tool => tool.id));
  for (const [id, label] of selected) {
    if (!available.has(id)) choices.push({ value: id, label, selected: true, note: 'Removida do Inventário' });
  }
  return cosplayPicker('inventoryTool', 'Ferramentas do Inventário', choices);
}

function cosplayFields(record) {
  return `<section class="editor-tab-panel fields" id="cosplay-details" role="tabpanel" aria-labelledby="tab-cosplay-details">
    ${input('Personagem', 'name', record.name, 'text', 'maxlength="120" required')}
    ${input('Obra', 'work', record.work, 'text', 'maxlength="120"')}
    ${select('Status', 'status', cosplayStatuses, record.status)}
    ${targetFields(record)}
    ${typePicker(record)}
    <fieldset class="cover-fields full"><legend>Imagem de capa</legend>
      <div class="cover-editor">
        <label>Escolher foto <input id="cover-file" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="cover-help"></label>
        <small id="cover-help">JPG, PNG ou WebP de até 20 MB.</small>
        ${input('Ou colar link HTTPS', 'cover', record.cover, 'url', 'maxlength="2000"')}
        <button class="secondary" type="button" data-action="remove-image" hidden>Remover foto enviada</button>
        <small id="cover-message" role="status"></small>
      </div>
      <img id="cover-preview" alt="Prévia da capa" referrerpolicy="no-referrer" hidden>
    </fieldset>
    ${textarea('Descrição e referências', 'notes', record.notes)}
    ${toolPicker(record)}
    ${record.tools ? textarea('Ferramentas anotadas', 'tools', record.tools) : ''}
  </section>
  <section class="editor-tab-panel" id="cosplay-budget" role="tabpanel" aria-labelledby="tab-cosplay-budget" hidden>
  <fieldset><legend>Custos por item</legend>
    <dl class="cost-summary" id="cost-summary">
      <div><dt>Orçamento</dt><dd data-budget-total></dd></div>
      <div><dt>Já pago</dt><dd data-budget-paid></dd></div>
      <div><dt data-balance-label>Saldo</dt><dd data-budget-balance></dd></div>
    </dl>
    <div class="actions">
      <button class="secondary" type="button" data-action="add-cost-part">＋ Adicionar parte</button>
      <button class="secondary" type="button" data-action="add-cost">＋ Adicionar custo sem parte</button>
    </div>
    <div id="costs">${costPartsMarkup(record)}</div>
    ${installmentFields()}
  </fieldset></section>
  <section class="editor-tab-panel" id="cosplay-activities" role="tabpanel" aria-labelledby="tab-cosplay-activities" hidden>
  <fieldset><legend>Quadro de tarefas</legend>
    <div class="task-toolbar">
      <div class="task-progress">
        <p id="task-summary" aria-live="polite"></p>
        <progress id="task-progress" aria-label="Tarefas concluídas"></progress>
      </div>
      <button class="secondary" type="button" data-action="add-task">＋ Adicionar tarefa</button>
    </div>
    <p class="task-drag-help" id="task-drag-help">Arraste pela alça para mudar o status.</p>
    <p class="task-drag-status" id="task-drag-status" role="status"></p>
    <div class="task-board" aria-describedby="task-drag-help">${Object.entries(taskStatuses).map(([status, label]) => `<section class="task-column" data-task-column="${status}">
      <h3><span class="badge ${status}">${label}</span><span class="task-count" data-task-count></span></h3>
      <p class="task-empty">Nenhuma tarefa</p>
      ${(record.tasks ?? []).filter(task => task.status === status).map(taskRow).join('')}
    </section>`).join('')}</div>
  </fieldset></section>`;
}

function eventPaymentRow(payment = {}) {
  return `<div class="event-payment">
    ${input('Despesa ou parcela', 'paymentName', payment.name, 'text', 'maxlength="150" required')}
    ${select('Categoria', 'paymentCategory', eventCategories, payment.category)}
    ${moneyInput('Valor (R$)', 'paymentAmount', payment.amount, 'required')}
    ${input('Vencimento', 'paymentDue', payment.due, 'date', 'min="1900-01-01" max="9999-12-31"')}
    ${select('Situação', 'paymentStatus', eventPaymentStatuses, payment.status)}
    <button class="icon-button" type="button" data-action="remove-payment" aria-label="Remover pagamento">×</button>
    ${paidDateField('paymentPaidOn', payment.paidOn)}
  </div>`;
}

function eventPremieres(eventId) {
  const premieres = records.filter(record => record.kind === 'cosplay' && record.targetEvent?.id === eventId)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  if (!premieres.length) return '<p class="line-total">Nenhum cosplay vinculado a este evento.</p>';
  return `<ul class="event-premiere-list">${premieres.map(cosplay => `<li>
    <button type="button" class="event-premiere" data-action="open-premiere" data-id="${esc(cosplay.id)}">
      <span>${esc(cosplay.name)}</span>${badge(cosplayStatuses, cosplay.status)}<span aria-hidden="true">›</span>
    </button>
  </li>`).join('')}</ul>`;
}

function eventFields(record) {
  const dateAttrs = 'min="1900-01-01" max="9999-12-31"';
  return `<div class="fields">
    ${input('Evento', 'name', record.name, 'text', 'maxlength="120" required')}
    ${input('Cidade / local', 'city', record.city, 'text', 'maxlength="160"')}
    ${input('Data inicial', 'start', record.start, 'date', dateAttrs + ' required')}
    ${input('Data final · se durar mais de um dia', 'end', record.end, 'date', dateAttrs)}
    <div class="credential-field">
      ${select('Credencial', 'credential', credentials, record.credential, 'aria-describedby="credential-help"')}
      <small id="credential-help" aria-live="polite">${credentialDescriptions[record.credential] ?? credentialDescriptions.pending}</small>
    </div>
    ${moneyInput('Limite para gastos no evento (R$)', 'limit', record.limit)}
  </div>
  ${record.id ? `<section class="event-premieres" aria-labelledby="event-premieres-title">
    <h3 id="event-premieres-title" tabindex="-1">Estreias de cosplay</h3>
    <div id="event-premieres">${eventPremieres(record.id)}</div>
  </section>` : ''}
  <section class="event-finance" aria-label="Resumo financeiro">
    <dl id="event-finance" aria-live="polite"></dl>
    <small id="event-shopping"></small>
    <div id="event-reserve" hidden>
      <table class="event-reserve-table">
        <caption>Reserva por categoria</caption>
        <thead><tr><th scope="col">Categoria</th><th scope="col">Já pago</th><th scope="col">A reservar</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
  </section>
  <fieldset>
    <legend>Orçamento do evento</legend>
    <p class="line-total">Estime quanto pretende gastar em cada categoria.</p>
    <div class="fields">
      ${moneyInput('Ingresso ou credencial (R$)', 'ticket', record.ticket)}
      ${moneyInput('Hospedagem (R$)', 'hotel', record.hotel)}
      ${moneyInput('Transporte (R$)', 'transport', record.transport)}
      ${moneyInput('Gastos no evento (R$)', 'onSite', record.onSite)}
    </div>
    <details class="event-reserve-dates"${Object.values(record.reserveDates ?? {}).some(Boolean) ? ' open' : ''}>
      <summary>Datas para reservar por categoria</summary>
      <p class="line-total">Sem uma data escolhida, a reserva fica no mês do evento. As parcelas com vencimento seguem suas próprias datas.</p>
      <div class="fields">
        ${Object.entries(eventCategories).map(([key, label]) =>
          input(label + ' · reservar até', 'reserve-' + key, record.reserveDates?.[key], 'date', dateAttrs)).join('')}
      </div>
    </details>
  </fieldset>
  <fieldset>
    <legend>Pagamentos e parcelas</legend>
    <p class="line-total">Use a categoria do orçamento para abater a previsão. Só os lançamentos com situação Pago entram em Já pago.</p>
    <div id="event-payments">${(record.payments ?? []).map(eventPaymentRow).join('')}</div>
    <button type="button" class="secondary" data-action="add-payment">＋ Adicionar pagamento</button>
    ${installmentFields(true)}
  </fieldset>
  <div class="fields">${textarea('Observações', 'notes', record.notes)}</div>`;
}

function eventPaymentsFromFields() {
  return [...fields.querySelectorAll('.event-payment')].map(row => {
    const value = name => $(`[name="${name}"]`, row).value.trim();
    return {
      name: value('paymentName'), category: value('paymentCategory'), amount: toCents(value('paymentAmount')) || 0,
      due: value('paymentDue'), status: value('paymentStatus'),
      paidOn: value('paymentStatus') === 'paid' ? value('paymentPaidOn') : ''
    };
  });
}

function renderEventReserve(categories) {
  const section = $('#event-reserve');
  const ordered = ['ticket', 'hotel', 'transport', 'onSite', 'other'];
  const visible = ordered.filter(key => {
    const { estimate, paid, pending, reserve } = categories[key];
    return estimate > 0 || paid > 0 || pending > 0 || reserve > 0;
  });
  section.hidden = !visible.length;
  $('tbody', section).innerHTML = visible.map(key => {
    const { paid, reserve } = categories[key];
    return `<tr>
      <th scope="row">${eventCategories[key]}</th>
      <td class="${paid > 0 ? 'good' : ''}">${money(paid)}</td>
      <td class="${reserve > 0 ? 'finance-reserve' : ''}">${money(reserve)}</td>
    </tr>`;
  }).join('');
}

function updateEventFinance() {
  const amount = name => toCents(form.elements[name].value);
  const record = Object.fromEntries(eventKeys.map(key => [key, amount(key) || 0]));
  const limit = amount('limit');
  record.limit = Number.isFinite(limit) ? limit : null;
  record.payments = eventPaymentsFromFields();
  const { budget, paid, pending, balance, reserve, categories } = eventFinance(record);
  $('#event-finance').innerHTML = [
    ['Orçamento', budget, ''],
    ['Já pago', paid, 'good'],
    ['Pagamentos pendentes', pending, 'finance-pending'],
    ['A reservar', reserve, 'finance-reserve']
  ].map(([label, value, tone]) => `<div><dt>${label}</dt><dd class="${value > 0 ? tone : ''}">${money(value)}</dd></div>`).join('');
  renderEventReserve(categories);
  const shopping = $('#event-shopping');
  shopping.textContent = balance == null ? '' : balance < 0
    ? 'A previsão ou os pagamentos de gastos no evento ultrapassam o limite em ' + money(-balance) + '.'
    : balance > 0 ? 'A reserva inclui ' + money(balance) + ' livres do limite de gastos no evento.' : '';
  shopping.classList.toggle('bad', balance < 0);
}

function generateInstallments() {
  const name = form.elements.installmentName.value.trim();
  const total = toCents(form.elements.installmentTotal.value);
  const count = Number(form.elements.installmentCount.value);
  const first = localDate(form.elements.installmentDue.value);
  const category = form.elements.installmentCategory?.value;
  const message = $('#installment-message');
  if (!name || !Number.isFinite(total) || total < count || Number.isNaN(first.getTime())
      || first.getFullYear() < 1900 || first.getFullYear() > 9999
      || (first.getFullYear() === 9999 && first.getMonth() + count > 12)) {
    message.textContent = 'Preencha o nome, um valor total suficiente para as parcelas e o primeiro vencimento.';
    return;
  }
  const installments = Array.from({length: count}, (_, index) => {
    const start = new Date(first.getFullYear(), first.getMonth() + index, 1, 12);
    const lastDay = new Date(start.getFullYear(), start.getMonth() + 1, 0, 12).getDate();
    start.setDate(Math.min(first.getDate(), lastDay));
    return {
      name: name + ' · ' + (index + 1) + '/' + count,
      category, amount: Math.floor(total / count) + (index < total % count ? 1 : 0),
      due: iso(start), status: 'pending'
    };
  });
  const forEvent = editedKind === 'event';
  const list = forEvent ? $('#event-payments') : costPartItems(form.elements.installmentPart.value);
  const firstNewIndex = list.children.length;
  const rows = forEvent ? installments.map(eventPaymentRow) : installments.map(({name, amount, due}) =>
    costRow({ name, planned: amount, due }));
  list.insertAdjacentHTML('beforeend', rows.join(''));
  if (!forEvent) {
    list.closest('details').open = true;
    refreshCostPartOptions();
  }
  form.elements.installmentName.value = '';
  form.elements.installmentTotal.value = '';
  form.elements.installmentDue.value = '';
  message.textContent = '';
  message.closest('details').open = false;
  updateSummary();
  const firstRow = list.children[firstNewIndex];
  if (!forEvent) firstRow.open = true;
  $('input', firstRow).focus();
}

const editorKinds = {
  cosplay: {label: 'Cosplay', create: 'Novo cosplay', remove: 'Excluir cosplay', fields: cosplayFields},
  event: {label: 'Evento', create: 'Novo evento', remove: 'Excluir evento', fields: eventFields},
  tool: {label: 'Inventário', create: 'Nova ferramenta', remove: 'Excluir ferramenta', fields: toolFields}
};

function toolFields(record) {
  return `<div class="fields">
    ${input('Ferramenta', 'name', record.name, 'text', 'maxlength="120" required')}
    ${input('Quantidade', 'quantity', record.quantity ?? 1, 'number', 'min="1" max="100000" step="1" required')}
    ${input('Categoria', 'category', record.category, 'text', 'maxlength="120"')}
    ${input('Onde está guardada', 'location', record.location, 'text', 'maxlength="160"')}
    ${textarea('Observações', 'notes', record.notes)}
  </div>`;
}

const cosplayTabs = $('#cosplay-tabs');
let revealingInvalidTab = false;

function activateCosplayTab(tab, focus = false) {
  finishTaskDrag();
  const current = $('[aria-selected="true"]', cosplayTabs);
  if (current && current !== tab) {
    const oldPanel = document.getElementById(current.getAttribute('aria-controls'));
    if (oldPanel) oldPanel.dataset.scrollTop = fields.scrollTop;
  }
  for (const button of cosplayTabs.querySelectorAll('[role="tab"]')) {
    const selected = button === tab;
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
    const panel = document.getElementById(button.getAttribute('aria-controls'));
    if (panel) panel.hidden = !selected;
  }
  if (current !== tab) {
    const panel = document.getElementById(tab.getAttribute('aria-controls'));
    fields.scrollTop = Number(panel?.dataset.scrollTop ?? 0);
  }
  if (focus) tab.focus();
}

cosplayTabs.addEventListener('click', event => {
  const tab = event.target.closest('[role="tab"]');
  if (tab) activateCosplayTab(tab);
});

cosplayTabs.addEventListener('keydown', event => {
  const tabs = [...cosplayTabs.querySelectorAll('[role="tab"]')];
  const index = tabs.indexOf(event.target);
  if (index < 0) return;
  const next = {
    ArrowLeft: (index + tabs.length - 1) % tabs.length,
    ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1
  }[event.key];
  if (!Number.isInteger(next)) return;
  event.preventDefault();
  activateCosplayTab(tabs[next], true);
});

form.addEventListener('invalid', event => {
  const panel = event.target.closest('[role="tabpanel"]');
  if (!panel || revealingInvalidTab) return;
  revealingInvalidTab = true;
  queueMicrotask(() => { revealingInvalidTab = false; });
  const tab = document.getElementById(panel.getAttribute('aria-labelledby'));
  activateCosplayTab(tab);
  for (let section = event.target.closest('details'); section; section = section.parentElement.closest('details')) {
    section.open = true;
  }
}, true);

function confirmDeletion(open) {
  const confirmation = $('#delete-confirmation');
  const deleteButton = $('[data-action="delete"]', form);
  confirmation.hidden = !open;
  $('.dialog-foot', form).hidden = open;
  fields.inert = open;
  cosplayTabs.inert = open;
  $('#form-message').textContent = '';

  if (open) {
    $('#delete-title').textContent = 'Excluir “' + editedRecord.name + '”?';
    $('[data-action="cancel-delete"]', confirmation).focus();
  } else if (dialog.open) {
    deleteButton.focus();
  }
}

function syncCosplayTarget() {
  const other = form.elements.wearerMode.value === 'other';
  const mode = form.elements.targetMode;
  const usesEvent = !other && mode.value === 'event';
  const toggles = [
    [form.elements.wearer, 'cosplay-wearer-name', other],
    [mode, 'cosplay-target-mode', !other],
    [form.elements.targetEventId, 'cosplay-target-event', usesEvent],
    [form.elements.finishDate, 'cosplay-finish-date', usesEvent],
    [form.elements.due, 'cosplay-target-date', !usesEvent]
  ];
  for (const [control, id, visible] of toggles) {
    $('#' + id, fields).hidden = !visible;
    control.disabled = !visible;
  }
  updateProductionStart();
}

function updateProductionStart() {
  const days = form.elements.productionDays.valueAsNumber;
  const selected = form.elements.targetEventId;
  const event = !selected.disabled && selected.value
    ? (linkedEvent(selected.value) ?? (editedRecord?.targetEvent?.id === selected.value ? editedRecord.targetEvent : null))
    : null;
  const target = event?.start || (form.elements.due.disabled ? '' : form.elements.due.value);
  const finishField = form.elements.finishDate;
  const latest = event ? cosplayFinishDate(target, '', true) : '';
  finishField.max = latest || '9999-12-31';
  $('#cosplay-finish-help', fields).textContent = latest
    ? 'Em branco, vale a véspera da estreia: ' + fullDate.format(localDate(latest)) + '.'
    : 'Selecione um evento para definir o último dia de produção.';
  const finish = cosplayFinishDate(target, finishField.value, Boolean(event));
  const start = productionStartDate(finish, days);
  $('#production-start', fields).textContent = start
    ? 'Início estimado: ' + fullDate.format(localDate(start)) + ' · finalizar até ' + fullDate.format(localDate(finish)) + '.'
    : 'Inclua as pausas entre os dias de trabalho.';
}

function syncCosplayPicker(picker) {
  const search = fold($('[data-picker-search]', picker).value.trim());
  const choices = [...picker.querySelectorAll('[data-picker-option]')];
  const selected = [];
  let matches = 0;
  for (const option of choices) {
    const checkbox = $('input', option);
    option.hidden = !fold(checkbox.dataset.label).includes(search);
    if (!option.hidden) matches++;
    if (checkbox.checked) selected.push(checkbox.dataset.label);
  }
  $('[data-picker-summary]', picker).textContent = selected.join(', ') || 'Selecionar';
  const empty = $('[data-picker-empty]', picker);
  empty.hidden = matches > 0;
  empty.textContent = choices.length ? 'Nenhum resultado.' : 'Cadastre ferramentas no Inventário para selecioná-las aqui.';
}

function addCosplayType() {
  const input = $('#custom-cosplay-type', fields);
  const type = input.value.trim();
  if (!type) {
    input.focus();
    return;
  }
  const picker = input.closest('[data-picker]');
  const existing = [...picker.querySelectorAll('[name="typeTag"]')].find(choice => fold(choice.value) === fold(type));
  if (existing) existing.checked = true;
  else $('.picker-options', picker).insertAdjacentHTML('beforeend', pickerOption('typeTag', {
    value: type, label: type, selected: true
  }));
  $('[data-picker-search]', picker).value = '';
  input.value = '';
  syncCosplayPicker(picker);
  input.focus();
}

form.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.isComposing || event.target.id !== 'custom-cosplay-type') return;
  event.preventDefault();
  addCosplayType();
});

function setEditorHeading(kind, record) {
  const editor = editorKinds[kind];
  $('#editor-kind').textContent = editor.label;
  cosplayTabs.hidden = kind !== 'cosplay';
  $('#editor-title').textContent = record?.name ?? editor.create;
  $('#back-to-event').hidden = !eventDraft;
  confirmDeletion(false);
  const deleteButton = $('[data-action="delete"]', form);
  deleteButton.hidden = !record;
  deleteButton.textContent = editor.remove;
  return editor;
}

function openPremiere(button) {
  const cosplay = records.find(record => record.kind === 'cosplay' && record.id === button.dataset.id);
  if (!cosplay || editedKind !== 'event' || !editedRecord) return;
  eventDraft = {
    record: editedRecord, origin: returnFocus, linkId: cosplay.id, children: [...fields.childNodes],
    scrollTop: fields.scrollTop
  };
  openEditor('cosplay', cosplay, undefined, button);
}

function closeEditor() {
  finishTaskDrag();
  if (!eventDraft) {
    dialog.close();
    return;
  }
  const previous = eventDraft;
  eventDraft = null;
  imageRequest++;
  imageLoading = false;
  if (!dialog.hasAttribute('aria-busy')) $('button[type="submit"]', form).disabled = false;
  editedKind = 'event';
  editedRecord = previous.record;
  returnFocus = previous.origin;
  fields.replaceChildren(...previous.children);
  setEditorHeading('event', previous.record);
  const list = $('#event-premieres', fields);
  list.innerHTML = eventPremieres(previous.record.id);
  const trigger = [...list.querySelectorAll('[data-id]')].find(button => button.dataset.id === previous.linkId);
  (trigger ?? $('#event-premieres-title', fields)).focus({ preventScroll: true });
  fields.scrollTop = previous.scrollTop;
}

function openEditor(kind, record, date, trigger) {
  imageRequest++;
  imageLoading = false;
  $("button[type=submit]", form).disabled = false;
  draftCoverImage = record?.coverImage ?? '';
  editedRecord = record;
  editedKind = kind;
  returnFocus = trigger;
  const draft = record ?? (kind === 'event' ? { start: date ?? iso() } : {});
  const editor = setEditorHeading(kind, record);
  fields.innerHTML = editor.fields(draft);
  if (kind === 'cosplay') {
    activateCosplayTab($('#tab-cosplay-details'));
    syncCosplayTarget();
    refreshCostPartOptions();
    fields.querySelectorAll('[data-picker]').forEach(syncCosplayPicker);
  }
  updateSummary();
  updateCoverPreview();
  if (!dialog.open) dialog.showModal();
  fields.scrollTop = 0;
  form.elements.name.focus();
}

function toCents(text) {
  const value = String(text ?? '').trim();
  if (!value) return null;
  const brazilian = /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(value);
  const decimal = /^\d+\.\d{1,2}$/.test(value);
  if (!brazilian && !decimal) return NaN;
  const normalized = brazilian ? value.replaceAll('.', '').replace(',', '.') : value;
  const [reais, centavos = ''] = normalized.split('.');
  const cents = Number(reais) * 100 + Number(centavos.padEnd(2, '0'));
  return cents <= 99999999999 ? cents : NaN;
}

function cosplayCostsFromFields() {
  const amount = (row, name) => {
    const value = toCents($(`[name="${name}"]`, row).value);
    return Number.isFinite(value) ? value : null;
  };
  return [...fields.querySelectorAll('.cost-row')].map(row => ({
    name: $('[name="item"]', row).value.trim(), partId: row.closest('[data-cost-part]').dataset.costPart,
    planned: amount(row, 'planned'), actual: amount(row, 'actual'),
    due: $('[name="costDue"]', row).value,
    paidOn: amount(row, 'actual') > 0 ? $('[name="costPaidOn"]', row).value : ''
  }));
}

function updateSummary() {
  syncPaidDates();
  if (editedKind === 'event') {
    updateEventFinance();
    return;
  }
  const summary = $('#cost-summary');
  if (!summary) return;
  const costs = cosplayCostsFromFields();
  const budget = cosplayBudget({ costs });
  const actual = itemTotal(costs, 'actual');
  const balance = budget === null ? null : budget - actual;
  $('[data-budget-total]', summary).textContent = budget === null ? '—' : money(budget);
  const paidTotal = $('[data-budget-paid]', summary);
  paidTotal.textContent = money(actual);
  paidTotal.classList.toggle('good', actual > 0);
  $('[data-balance-label]', summary).textContent = balance < 0 ? 'Acima do orçamento' : 'Saldo';
  const balanceTotal = $('[data-budget-balance]', summary);
  balanceTotal.textContent = balance === null ? '—' : money(Math.abs(balance));
  balanceTotal.classList.toggle('bad', balance < 0);

  const dateLabel = date => date.slice(8, 10) + '/' + date.slice(5, 7);
  const groups = new Map();
  fields.querySelectorAll('.cost-row').forEach((row, index) => {
    const item = costs[index];
    $('[data-row-title]', row).textContent = item.name || 'Novo custo';
    const meta = [
      item.planned == null ? 'Sem previsão' : money(item.planned) + ' previsto',
      item.actual > 0 ? money(item.actual) + ' pago' : '',
      item.due ? 'Vence ' + dateLabel(item.due) : ''
    ];
    $('[data-row-meta]', row).textContent = meta.filter(Boolean).join(' · ');
    if (!groups.has(item.partId)) groups.set(item.partId, []);
    groups.get(item.partId).push(item);
  });
  for (const section of fields.querySelectorAll('[data-cost-part]')) {
    const id = section.dataset.costPart;
    const items = groups.get(id) ?? [];
    section.hidden = !id && !items.length;
    $('[data-part-title]', section).textContent = id
      ? ($('[name="costPartName"]', section).value.trim() || 'Nova parte') : 'Sem parte';
    const count = items.length + (items.length === 1 ? ' item' : ' itens');
    $('[data-part-total]', section).textContent = items.length
      ? count + ' · ' + money(itemTotal(items, 'planned')) + ' previsto · ' + money(itemTotal(items, 'actual')) + ' pago'
      : count;
  }

  let total = 0;
  let done = 0;
  for (const column of fields.querySelectorAll('[data-task-column]')) {
    const tasks = column.querySelectorAll('.task-row');
    total += tasks.length;
    if (column.dataset.taskColumn === 'done') done = tasks.length;
    $('[data-task-count]', column).textContent = tasks.length;
    $('.task-empty', column).hidden = tasks.length > 0;
    for (const row of tasks) {
      $('[data-row-title]', row).textContent = $('[name="taskName"]', row).value.trim() || 'Nova tarefa';
      const due = $('[name="taskDue"]', row).value;
      const count = JSON.parse(row.dataset.workDays).length;
      $('[data-row-meta]', row).textContent = [
        due ? 'Prazo ' + dateLabel(due) : 'Sem prazo',
        count ? workDaysLabel(count) : ''
      ].filter(Boolean).join(' · ');
    }
  }
  $('#task-summary').textContent = total ? done + ' de ' + total + ' concluídas' : 'Nenhuma tarefa cadastrada.';
  const progress = $('#task-progress');
  progress.hidden = total === 0;
  progress.max = total || 1;
  progress.value = done;
}

function validate(control) {
  if (control.matches('[data-money]')) {
    const cents = toCents(control.value);
    const message = Number.isNaN(cents) ? 'Informe um valor em reais, como 1.250,50.' : '';
    control.setCustomValidity(message || (control.name === 'paymentAmount' && cents === 0 ? 'Informe um valor maior que zero.' : ''));
  } else if (control.name === 'cover') {
    control.setCustomValidity(control.value.trim() && !safeCover(control.value.trim()) ? 'Informe um link HTTPS válido.' : '');
  } else if (control.required && control.type === 'text') {
    control.setCustomValidity(control.value.trim() ? '' : 'Preencha este campo.');
  }
}

form.addEventListener('input', event => {
  const control = event.target;
  validate(control);
  if (control.name === 'costPartName') refreshCostPartOptions();
  if (control.name === 'credential') $('#credential-help', fields).textContent = credentialDescriptions[control.value];
  if (editedKind === 'event' && ['start', 'end'].includes(control.name)) {
    form.elements.end.setCustomValidity('');
  }
  if (control.matches('[data-money]') || ['paymentStatus', 'paymentCategory', 'costPartName', 'item', 'costDue',
    'taskName', 'taskDue'].includes(control.name)) updateSummary();
  if (control.name === 'wearerMode' || control.name === 'targetMode') syncCosplayTarget();
  if (['due', 'targetEventId', 'productionDays', 'finishDate'].includes(control.name)) updateProductionStart();
  const picker = control.closest('[data-picker]');
  if (picker) syncCosplayPicker(picker);
  if (control.name === 'cover') updateCoverPreview();
});

function updateCoverPreview() {
  const preview = $('#cover-preview', fields);
  if (!preview) return;
  const source = cosplayCover({ coverImage: draftCoverImage, cover: form.elements.cover.value.trim() });
  if (source && preview.getAttribute('src') !== source) {
    preview.hidden = false;
    preview.src = source;
  } else if (!source) {
    preview.hidden = true;
    preview.removeAttribute('src');
  }
  $('[data-action="remove-image"]', fields).hidden = !draftCoverImage;
}

fields.addEventListener('error', event => {
  if (event.target.id !== 'cover-preview') return;
  event.target.hidden = true;
  $('#cover-message', fields).textContent = 'Não foi possível mostrar a imagem desse link.';
}, true);

function resizeCover(image) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { alpha: false });
  for (const maxSide of [1200, 900, 600, 360]) {
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    context.fillStyle = '#f0ebe1';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const webp = canvas.toDataURL('image/webp', 0.8);
    const result = webp.startsWith('data:image/webp;') ? webp : canvas.toDataURL('image/jpeg', 0.78);
    if (result.length <= 180000) return result;
  }
  throw new Error('Imagem grande demais');
}

async function loadCover(control) {
  const file = control.files[0];
  if (!file) return;
  const request = ++imageRequest;
  const message = $('#cover-message', fields);
  const saveButton = $('button[type="submit"]', form);
  control.value = '';
  imageLoading = true;
  saveButton.disabled = true;
  message.textContent = 'Preparando a imagem…';
  let image;
  try {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) {
      message.textContent = 'Escolha uma foto JPG, PNG ou WebP de até 20 MB.';
      return;
    }
    image = await createImageBitmap(file);
    if (request !== imageRequest || !dialog.open) return;
    draftCoverImage = resizeCover(image);
    updateCoverPreview();
    message.textContent = 'Foto pronta. Salve a ficha para aplicar.';
  } catch {
    if (request === imageRequest) message.textContent = 'Não foi possível abrir esta foto. Escolha outro arquivo.';
  } finally {
    image?.close();
    if (request === imageRequest) {
      imageLoading = false;
      saveButton.disabled = false;
    }
  }
}

function moveTask(row, column) {
  if (row.parentElement === column) return;
  $('[name="taskStatus"]', row).value = column.dataset.taskColumn;
  column.append(row);
  updateSummary();
}

let taskDrag;

function updateTaskDrop() {
  const { x, y, row, preview } = taskDrag;
  const column = document.elementFromPoint(x, y)?.closest('[data-task-column]');
  const target = column && column.parentElement === row.parentElement.parentElement && column !== row.parentElement
    ? column : null;
  if (target !== taskDrag.target) {
    taskDrag.target?.classList.remove('task-drop-target');
    taskDrag.target = target;
    target?.classList.add('task-drop-target');
  }
  preview.style.transform = 'translate(' + (x + 12) + 'px,' + (y + 12) + 'px)';
}

function scrollTaskBoard() {
  const { top, bottom, left, right } = fields.getBoundingClientRect();
  const { x, y } = taskDrag;
  if (x >= left && x <= right) {
    const edge = Math.min(48, (bottom - top) / 4);
    const distance = y < top + edge ? y - top - edge : Math.max(0, y - bottom + edge);
    fields.scrollTop += Math.max(-18, Math.min(18, distance / 3));
  }
  updateTaskDrop();
  taskDrag.frame = requestAnimationFrame(scrollTaskBoard);
}

function finishTaskDrag(drop = false) {
  if (!taskDrag) return;
  const { grip, id, row, target, frame, preview } = taskDrag;
  taskDrag = null;
  if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id);
  cancelAnimationFrame(frame);
  preview?.remove();
  row.classList.remove('task-drag-source');
  target?.classList.remove('task-drop-target');
  if (drop && target) {
    moveTask(row, target);
    $('summary', row).focus({ preventScroll: true });
    $('#task-drag-status', fields).textContent = preview.textContent + ' movida para ' + taskStatuses[target.dataset.taskColumn] + '.';
  }
}

fields.addEventListener('pointerdown', event => {
  const grip = event.target.closest('[data-task-grip]');
  if (!grip || event.button !== 0 || taskDrag || dialog.hasAttribute('aria-busy')) return;
  const row = grip.closest('.task-row');
  taskDrag = { grip, row, id: event.pointerId, startX: event.clientX, startY: event.clientY };
  grip.setPointerCapture(event.pointerId);
  $('#task-drag-status', fields).textContent = '';
  event.preventDefault();
});

fields.addEventListener('pointermove', event => {
  if (taskDrag?.id !== event.pointerId) return;
  const { row, startX, startY } = taskDrag;
  taskDrag.x = event.clientX;
  taskDrag.y = event.clientY;
  if (!taskDrag.preview) {
    if (Math.hypot(event.clientX - startX, event.clientY - startY) < 6) return;
    const preview = document.createElement('div');
    preview.className = 'task-drag-preview';
    preview.setAttribute('aria-hidden', 'true');
    preview.textContent = $('[data-row-title]', row).textContent;
    dialog.append(preview);
    taskDrag.preview = preview;
    row.classList.add('task-drag-source');
    scrollTaskBoard();
  }
  updateTaskDrop();
});

fields.addEventListener('pointerup', event => {
  if (taskDrag?.id !== event.pointerId) return;
  if (taskDrag.preview) {
    taskDrag.x = event.clientX;
    taskDrag.y = event.clientY;
    updateTaskDrop();
  }
  finishTaskDrag(true);
});

for (const type of ['pointercancel', 'lostpointercapture']) {
  fields.addEventListener(type, event => {
    if (taskDrag?.id === event.pointerId) finishTaskDrag();
  });
}

fields.addEventListener('click', event => {
  if (event.target.closest('[data-task-grip]')) event.preventDefault();
});

form.addEventListener('change', event => {
  const control = event.target;
  if (control.name === 'costPart') {
    const destination = costPartItems(control.value);
    destination.closest('details').open = true;
    destination.append(control.closest('.cost-row'));
    updateSummary();
    control.focus();
    return;
  }
  if (event.target.id === 'cover-file') loadCover(event.target);
  if (event.target.name !== 'taskStatus') return;
  const column = $('[data-task-column="' + event.target.value + '"]', fields);
  moveTask(event.target.closest('.task-row'), column);
  event.target.focus();
});

function getRecord() {
  const data = new FormData(form);
  const value = key => String(data.get(key) ?? '').trim();
  const num = key => toCents(value(key));
  const base = {
    id: editedRecord?.id ?? newId(), kind: editedKind, name: value('name'), notes: value('notes'),
    updatedAt: Date.now()
  };
  if (editedKind === 'event') {
    return {
      ...base, city: value('city'), start: value('start'), end: value('end') || value('start'),
      credential: value('credential'), limit: num('limit'),
      reserveDates: Object.fromEntries(Object.keys(eventCategories).map(key => [key, value('reserve-' + key)]).filter(([, date]) => date)),
      ...Object.fromEntries(eventKeys.map(key => [key, num(key)])), payments: eventPaymentsFromFields()
    };
  }
  if (editedKind === 'tool') {
    return {
      ...base, quantity: Number(value('quantity')), category: value('category'), location: value('location')
    };
  }
  const tasks = [...fields.querySelectorAll('.task-row')].map(row => ({
    name: $('[name="taskName"]', row).value.trim(), due: $('[name="taskDue"]', row).value,
    status: $('[name="taskStatus"]', row).value,
    workDays: JSON.parse(row.dataset.workDays)
  }));
  const wearerMode = value('wearerMode');
  const targetId = value('targetEventId');
  const event = targetId && linkedEvent(targetId);
  const targetEvent = event ? { id: event.id, name: event.name, start: event.start }
    : (targetId && editedRecord?.targetEvent?.id === targetId ? editedRecord.targetEvent : null);
  const inventoryTools = [...fields.querySelectorAll('[name="inventoryTool"]:checked')].map(choice => ({
    id: choice.value, name: choice.dataset.label
  }));
  return {
    ...base, work: value('work'), status: value('status'), due: value('due'), targetEvent,
    finishDate: value('finishDate'), productionDays: value('productionDays') === '' ? null : Number(value('productionDays')),
    typeTags: data.getAll('typeTag'), wearerMode, wearer: wearerMode === 'other' ? value('wearer') : 'Eu mesmo',
    cover: value('cover'), coverImage: draftCoverImage, tools: value('tools'), inventoryTools,
    ...(editedRecord?.budget != null ? { budget: editedRecord.budget } : {}),
    costs: cosplayCostsFromFields(), costParts: costPartsFromFields(), tasks
  };
}

function setBusy(busy) {
  dialog.toggleAttribute('aria-busy', busy);
  form.querySelectorAll('button, input, select, textarea').forEach(control => { control.disabled = busy; });
  if (!busy) {
    syncPaidDates();
    if (editedKind === 'cosplay') syncCosplayTarget();
  }
}

async function commit(operation, record) {
  $('#form-message').textContent = '';
  setBusy(true);
  try {
    const expected = editedRecord?.revision ?? null;
    const saved = await backend[operation](record, expected);
    if ($('#shell').hidden) return;
    records = records.filter(item => item.id !== record.id);
    if (saved) records.push(saved);
    if (saved?.kind === 'event' && page === 'events') month = localDate(saved.start);
    render();
    closeEditor();
  } catch (error) {
    $('#form-message').textContent = error.code === 'record-changed'
      ? 'Este registro mudou em outra aba ou dispositivo. Feche e abra a ficha novamente.'
      : 'Não foi possível concluir. Verifique a conexão ou o espaço disponível e tente novamente.';
  } finally {
    setBusy(false);
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  form.querySelectorAll('input').forEach(validate);
  if (editedKind === 'cosplay') updateProductionStart();
  if (imageLoading || !$('#delete-confirmation').hidden || !form.reportValidity()) return;
  const record = getRecord();
  if (record.kind === 'event' && record.end < record.start) {
    form.elements.end.setCustomValidity('A data final deve ser igual ou posterior à inicial.');
    form.elements.end.reportValidity();
    return;
  }
  commit('save', record);
});

form.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action } = button.dataset;
  if (action === 'remove-image') {
    imageRequest++;
    imageLoading = false;
    $('button[type="submit"]', form).disabled = false;
    draftCoverImage = '';
    $('#cover-message', fields).textContent = 'Salve a ficha para aplicar a remoção.';
    updateCoverPreview();
    $('#cover-file', fields).focus();
  }
  if (action === 'close' || action === 'back-to-event') {
    closeEditor();
    return;
  }
  if (action === 'open-premiere') {
    openPremiere(button);
    return;
  }
  if (action === 'delete' && editedRecord) confirmDeletion(true);
  if (action === 'cancel-delete') confirmDeletion(false);
  if (action === 'confirm-delete' && editedRecord) commit('remove', editedRecord);
  if (action === 'add-cost-part') {
    const groups = $('#costs', fields);
    groups.insertAdjacentHTML('beforeend', costPartSection({id: newId(), name: ''}));
    groups.lastElementChild.open = true;
    refreshCostPartOptions();
    updateSummary();
    $('[name="costPartName"]', groups.lastElementChild).focus();
  }
  if (action === 'remove-cost-part') {
    const group = button.closest('[data-cost-part]');
    const ungrouped = costPartItems('');
    if ($('.cost-row', group)) ungrouped.closest('details').open = true;
    ungrouped.append(...$('.cost-part-items', group).children);
    group.remove();
    refreshCostPartOptions();
    $('[data-action="add-cost-part"]', form).focus();
  }
  if (action === 'add-cost' || action === 'add-task') {
    const addingCost = action === 'add-cost';
    const area = addingCost ? costPartItems(button.closest('[data-cost-part]')?.dataset.costPart ?? '')
      : $('[data-task-column="planned"]', fields);
    area.insertAdjacentHTML('beforeend', addingCost ? costRow() : taskRow());
    if (addingCost) {
      area.closest('details').open = true;
      refreshCostPartOptions();
    }
    updateSummary();
    $('input', area.lastElementChild).focus();
    return;
  }
  if (action === 'add-payment') {
    const list = $('#event-payments');
    list.insertAdjacentHTML('beforeend', eventPaymentRow());
    $('input', list.lastElementChild).focus();
  }
  if (action === 'remove-payment') {
    button.closest('.event-payment').remove();
    $('[data-action="add-payment"]', form).focus();
  }
  if (action === 'generate-payments') {
    generateInstallments();
    return;
  }
  if (action === 'add-cosplay-type') addCosplayType();
  if (action === 'work-calendar') openWorkCalendar(button);
  if (action === 'remove-row') {
    const row = button.closest('.cost-row, .task-row');
    const group = row.closest('.cost-part');
    const sibling = row.nextElementSibling ?? row.previousElementSibling;
    const add = row.matches('.cost-row') ? 'add-cost' : 'add-task';
    row.remove();
    updateSummary();
    const target = sibling?.querySelector('summary') || (group && !group.hidden && $('[data-action="add-cost"]', group))
      || $('[data-action="' + add + '"]', form);
    target.focus();
    return;
  }
  updateSummary();
});

dialog.addEventListener('cancel', event => {
  if (taskDrag) {
    event.preventDefault();
    finishTaskDrag();
  } else if (dialog.hasAttribute('aria-busy')) {
    event.preventDefault();
  } else if (!$('#delete-confirmation').hidden) {
    event.preventDefault();
    confirmDeletion(false);
  } else if (eventDraft) {
    event.preventDefault();
    closeEditor();
  }
});

dialog.addEventListener('close', () => {
  finishTaskDrag();
  eventDraft = null;
  if (workCalendar.open) workCalendar.close();
  if (!$('#shell').hidden) {
    const sameCard = editedRecord && [...main.querySelectorAll('[data-id]')]
      .find(button => button.dataset.id === editedRecord.id);
    (returnFocus?.isConnected ? returnFocus : sameCard || main).focus();
  }
});
