'use strict';

const $ = (selector, scope = document) => scope.querySelector(selector);
const main = $('#main');
const dialog = $('#editor');
const form = $('#record-form');
const fields = $('#fields');

const cosplayStatuses = {
  planned: 'Não iniciado', active: 'Em andamento', paused: 'Pausado',
  upgrades: 'Melhorias', done: 'Concluído'
};
const taskStatuses = { planned: 'Não iniciada', active: 'Em andamento', done: 'Concluída' };
const credentials = { pending: 'Pendente', confirmed: 'Consegui', denied: 'Não consegui', none: 'Não se aplica' };
const credentialDescriptions = {
  pending: 'Você ainda vai pedir a credencial ou está aguardando a resposta.',
  confirmed: 'Sua credencial foi confirmada.',
  denied: 'Você solicitou a credencial e ela não foi aprovada.',
  none: 'Você vai participar sem usar credencial, por exemplo, com ingresso comum.'
};
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dateLabel = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
const fullDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' });
const agendaDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' });
const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const eventKeys = ['hotel', 'transport', 'ticket', 'onSite'];
const eventCategories = { other: 'Outros', hotel: 'Hospedagem', transport: 'Transporte', ticket: 'Ingresso ou credencial', onSite: 'Gastos no evento' };
const eventPaymentStatuses = { pending: 'A pagar', paid: 'Pago' };
let records = [];
let page = 'home';
let month = new Date();
let filterStatus = '';
let query = '';
let inventoryQuery = '';
let backend;
let notice = '';

function esc(value) {
  const chars = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, char => chars[char]);
}

function iso(day = new Date()) {
  return [String(day.getFullYear()).padStart(4, '0'), String(day.getMonth() + 1).padStart(2, '0'),
    String(day.getDate()).padStart(2, '0')].join('-');
}

function localDate(value) {
  return new Date(value + 'T12:00:00');
}

function money(cents) {
  return currency.format((cents ?? 0) / 100);
}

function itemTotal(items, key) {
  return items.reduce((total, item) => total + (item[key] ?? 0), 0);
}

function cosplayBudget(record) {
  return record.costs.some(item => Number.isFinite(item.planned)) ? itemTotal(record.costs, 'planned') : null;
}

function eventFinance(record) {
  const categories = Object.fromEntries(Object.keys(eventCategories).map(key => [key, {
    estimate: eventKeys.includes(key) ? (record[key] ?? 0) : 0,
    paid: 0,
    pending: 0
  }]));
  for (const payment of record.payments ?? []) {
    const category = categories[payment.category] ?? categories.other;
    if (payment.status === 'paid') category.paid += payment.amount;
    else category.pending += payment.amount;
  }
  const totals = { budget: 0, paid: 0, pending: 0, reserve: 0, balance: null, categories };
  for (const [key, category] of Object.entries(categories)) {
    totals.budget += category.estimate;
    totals.paid += category.paid;
    totals.pending += category.pending;
    const target = key === 'onSite' ? Math.max(category.estimate, record.limit ?? 0) : category.estimate;
    category.reserve = Math.max(category.pending, target - category.paid);
    totals.reserve += category.reserve;
  }
  const onSite = categories.onSite;
  if (record.limit != null) {
    totals.balance = record.limit - Math.max(onSite.estimate, onSite.paid + onSite.pending);
  }
  return totals;
}

function range(record, format = dateLabel) {
  const start = format.format(localDate(record.start));
  return record.end === record.start ? start : start + ' a ' + format.format(localDate(record.end));
}

function badge(map, status) {
  const key = Object.hasOwn(map, status) ? status : Object.keys(map)[0];
  return '<span class="badge ' + key + '">' + map[key] + '</span>';
}

function empty(message) {
  return '<p class="empty">' + message + '</p>';
}

function addButton(kind) {
  return '<button class="primary" data-action="new" data-kind="' + kind + '">＋ ' +
    ({ cosplay: 'Novo cosplay', event: 'Novo evento', tool: 'Nova ferramenta' })[kind] + '</button>';
}

function safeCover(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function cosplayCover(record) {
  const image = record.coverImage ?? '';
  if (/^data:image\/(?:jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(image)) return image;
  return safeCover(record.cover);
}

function cosplayCoverArt(record) {
  const initials = record.name.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase();
  const cover = cosplayCover(record);
  return `<span class="cover" aria-hidden="true">
      <span>${esc(initials)}</span>
      ${cover ? `<img src="${esc(cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
    </span>`;
}

function linkedEvent(id) {
  return records.find(record => record.kind === 'event' && record.id === id);
}

function cosplayTargetDate(record) {
  const event = record.targetEvent && (linkedEvent(record.targetEvent.id) ?? record.targetEvent);
  return event?.start || record.due || '';
}

function productionStartDate(target, days) {
  if (!target || !Number.isInteger(days) || days < 1) return '';
  const start = localDate(target);
  start.setDate(start.getDate() - days);
  return iso(start);
}

function cosplayFinishDate(target, explicit = '', linked = false) {
  if (!target) return '';
  if (!linked) return target;
  const latest = productionStartDate(target, 1);
  return explicit && explicit < latest ? explicit : latest;
}

function cosplayTargetLabel(record) {
  if (record.targetEvent) {
    const event = linkedEvent(record.targetEvent.id) ?? record.targetEvent;
    return event.name + (event.start ? ' · ' + dateLabel.format(localDate(event.start)) : '');
  }
  return record.due ? dateLabel.format(localDate(record.due)) : '';
}

function cosplayCard(record) {
  const name = record.name;
  const budget = cosplayBudget(record);
  const actual = itemTotal(record.costs, 'actual');
  const done = record.tasks.filter(task => task.status === 'done').length;
  const progress = Math.round(done * 100 / record.tasks.length);
  return `<button class="card" data-action="edit" data-id="${esc(record.id)}">
    ${cosplayCoverArt(record)}
    <span class="card-body">
      <span class="card-title"><strong>${esc(name)}</strong>${badge(cosplayStatuses, record.status)}</span>
      <small>${esc([record.work, cosplayTargetLabel(record)].filter(Boolean).join(' · '))}</small>
      <span class="cost-pair">
        <span><small>Orçamento</small><strong>${budget === null ? '—' : money(budget)}</strong></span>
        <span><small>Gasto real</small><strong class="${budget !== null && actual > budget ? 'bad' : ''}">${money(actual)}</strong></span>
      </span>
      ${record.tasks.length ? `<span class="progress"><progress max="100" value="${progress}" aria-label="Tarefas concluídas"></progress><span>${progress}%</span></span>` : ''}
    </span>
  </button>`;
}

main.addEventListener('error', event => {
  if (event.target.tagName === 'IMG') event.target.hidden = true;
}, true);

function eventDateTile(record) {
  const start = localDate(record.start);
  const monthShort = start.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  return `<span class="day-tile" aria-hidden="true"><strong>${start.getDate()}</strong><small>${monthShort}</small></span>`;
}

function credentialStatus(status) {
  return `<span class="credential-status"><small>Credencial</small>${badge(credentials, status)}</span>`;
}

function credentialLegend() {
  return `<details class="credential-legend">
    <summary>O que significa cada status de credencial?</summary>
    <dl>${Object.entries(credentialDescriptions).map(([key, description]) =>
      `<div><dt>${badge(credentials, key)}</dt><dd>${description}</dd></div>`).join('')}</dl>
  </details>`;
}

function eventRow(record) {
  const { budget, paid, pending, reserve } = eventFinance(record);
  return `<button class="card event-row" data-action="edit" data-id="${esc(record.id)}">
    ${eventDateTile(record)}
    <span class="card-body">
      <span class="card-title"><strong>${esc(record.name)}</strong>${credentialStatus(record.credential)}</span>
      <small>${range(record)}${record.city ? ' · ' + esc(record.city) : ''}</small>
      <small>${budget ? 'Orçamento ' + money(budget) + ' · ' : ''}
        <span class="${paid > 0 ? 'good' : ''}">Já pago ${money(paid)}</span>
        ${pending ? ` · <span class="finance-pending">A pagar ${money(pending)}</span>` : ''}
        ${reserve ? ` · <span class="finance-reserve">A reservar ${money(reserve)}</span>` : ''}
      </small>
    </span>
  </button>`;
}

function overviewCosplay(record) {
  return `<li><button class="card overview-cosplay" data-action="edit" data-id="${esc(record.id)}">
    ${cosplayCoverArt(record)}
    <span class="card-body"><strong>${esc(record.name)}</strong>${record.work ? `<small>${esc(record.work)}</small>` : ''}${record.targetEvent ? `<small>${esc(cosplayTargetLabel(record))}</small>` : ''}${badge(cosplayStatuses, record.status)}</span>
  </button></li>`;
}

function overviewEvent(record) {
  const detail = [range(record), record.city].filter(Boolean).join(' · ');
  return `<li><button class="overview-row" data-action="edit" data-id="${esc(record.id)}">
    ${eventDateTile(record)}
    <span class="overview-record"><strong>${esc(record.name)}</strong><small>${esc(detail)}</small></span>
    ${credentialStatus(record.credential)}
  </button></li>`;
}

function home(cosplays, events) {
  const upcoming = events.filter(record => record.end >= iso());
  return `<header class="page-head home-head">
      <div><time datetime="${iso()}">${fullDate.format(new Date())}</time><h1>Visão geral</h1></div>
      <div class="actions">${addButton('cosplay')}<button class="secondary" data-action="new" data-kind="event">＋ Novo evento</button></div>
    </header>
    <div class="overview">
      <section aria-labelledby="recent-title">
        <div class="section-head"><h2 id="recent-title">Cosplays recentes</h2><button class="overview-link" data-page="cosplays">Ver todos <span aria-hidden="true">↗</span></button></div>
        ${cosplays.length ? `<ul class="overview-gallery">${cosplays.slice(0, 4).map(overviewCosplay).join('')}</ul>` : empty('Nenhum cosplay cadastrado.')}
      </section>
      <section aria-labelledby="upcoming-title">
        <div class="section-head"><h2 id="upcoming-title">Próximos eventos</h2><button class="overview-link" data-page="events">Calendário <span aria-hidden="true">↗</span></button></div>
        ${upcoming.length ? `<ul class="overview-list">${upcoming.slice(0, 4).map(overviewEvent).join('')}</ul>${credentialLegend()}` : empty('Nenhum evento futuro cadastrado.')}
      </section>
    </div>`;
}

function fold(value) {
  return String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');
}

function galleryGroups(cosplays) {
  const term = fold(query.trim());
  const groups = Object.entries(cosplayStatuses).map(([status, label]) => {
    const matching = cosplays.filter(record => record.status === status && (!filterStatus || filterStatus === status)
      && fold(record.name + ' ' + (record.work ?? '')).includes(term));
    return matching.length ? `<section class="group"><h2>${badge(cosplayStatuses, status)} <small>${matching.length}</small></h2>
    <div class="cards">${matching.map(cosplayCard).join('')}</div></section>` : '';
  }).join('');
  return groups || empty(cosplays.length ? 'Nenhum cosplay com esses filtros.' : 'Cadastre seu primeiro cosplay.');
}

function options(map, selected) {
  return Object.entries(map).map(([key, label]) =>
    `<option value="${esc(key)}"${key === selected ? ' selected' : ''}>${esc(label)}</option>`).join('');
}

function gallery(cosplays) {
  return `<header class="page-head"><div><h1>Cosplays</h1><p>Personagens, tarefas e custos de produção.</p></div>${addButton('cosplay')}</header>
    <div class="filters">
      <input type="search" id="cosplay-search" aria-label="Buscar personagem ou obra" placeholder="Buscar personagem ou obra" value="${esc(query)}">
      <select id="status-filter" aria-label="Filtrar por status"><option value="">Todos os status</option>${options(cosplayStatuses, filterStatus)}</select>
    </div><div id="gallery-groups">${galleryGroups(cosplays)}</div>`;
}

function inventoryItems() {
  const tools = records.filter(record => record.kind === 'tool');
  if (!tools.length) return empty('Nenhuma ferramenta cadastrada.');
  const term = fold(inventoryQuery.trim());
  const matches = tools.filter(tool => fold([tool.name, tool.category, tool.location].join(' ')).includes(term));
  if (!matches.length) return empty('Nenhuma ferramenta encontrada.');
  matches.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  return `<ul class="overview-list">${matches.map(tool => {
    const context = [tool.category, tool.location].filter(Boolean).join(' · ');
    return `<li><button class="overview-row inventory-row" data-action="edit" data-id="${esc(tool.id)}">
      <span class="overview-record"><strong>${esc(tool.name)}</strong>${context ? `<small>${esc(context)}</small>` : ''}</span>
      <small>${tool.quantity} ${tool.quantity === 1 ? 'unidade' : 'unidades'}</small>
    </button></li>`;
  }).join('')}</ul>`;
}

function inventory() {
  return `<header class="page-head"><h1>Inventário</h1>${addButton('tool')}</header>
    <input class="inventory-search" type="search" id="inventory-search" aria-label="Buscar no inventário" placeholder="Buscar por ferramenta, categoria ou local" value="${esc(inventoryQuery)}">
    <div id="inventory-items">${inventoryItems()}</div>`;
}

function paymentsDue(events, first, last) {
  const start = iso(first);
  const end = iso(last);
  const today = iso();
  const entries = events.flatMap(event => (event.payments ?? [])
    .filter(payment => payment.status === 'pending' && payment.due >= start && payment.due <= end)
    .map(payment => ({ ...payment, event })))
    .sort((a, b) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name, 'pt-BR'));
  const total = entries.reduce((sum, payment) => sum + payment.amount, 0);
  return `<section class="event-section" aria-labelledby="payments-title">
    <div class="section-head"><h2 id="payments-title">A pagar no mês</h2>${entries.length ? `<strong>${money(total)}</strong>` : ''}</div>
    ${entries.length ? `<ul class="overview-list">${entries.map(payment => `<li>
      <button class="overview-row payment-due-row" data-action="edit" data-id="${esc(payment.event.id)}">
        ${eventDateTile({start: payment.due})}
        <span class="overview-record"><strong>${esc(payment.name)}</strong><small>${esc(payment.event.name)}</small></span>
        <span class="payment-due-amount"><strong class="finance-pending">${money(payment.amount)}</strong>${payment.due < today ? '<small class="bad">Em atraso</small>' : ''}</span>
      </button>
    </li>`).join('')}</ul>` : empty('Nenhum pagamento pendente com vencimento neste mês.')}
  </section>`;
}

function allEventsList(events) {
  return `<section class="sheet all-events" aria-labelledby="all-events-title">
    <div class="section-head"><h2 id="all-events-title">Todos os eventos</h2></div>
    ${events.length ? `<ol class="overview-list">${events.map(record => `<li>
      <button class="overview-row" data-action="edit" data-id="${esc(record.id)}">
        ${eventDateTile(record)}
        <span class="overview-record">
          <strong>${esc(record.name)}</strong>
          <small>${range(record, agendaDate)}</small>
          ${record.city ? `<small>${esc(record.city)}</small>` : ''}
        </span>
      </button>
    </li>`).join('')}</ol>` : '<p class="all-events-empty">Nenhum evento cadastrado.</p>'}
  </section>`;
}

function calendar(events) {
  const year = month.getFullYear();
  const index = month.getMonth();
  const first = new Date(year, index, 1, 12);
  const last = new Date(year, index + 1, 0, 12);
  const slots = Math.ceil((first.getDay() + last.getDate()) / 7) * 7;
  const today = iso();
  const days = Array.from({ length: slots }, (_, i) => {
    const day = new Date(year, index, i + 1 - first.getDay(), 12);
    const key = iso(day);
    const dayEvents = events.filter(record => record.start <= key && record.end >= key);
    return `<div class="day ${day.getMonth() === index ? '' : 'outside'}">
      <button class="day-number ${key === today ? 'today' : ''}" data-action="new" data-kind="event" data-date="${key}" aria-label="Novo evento em ${fullDate.format(day)}"${key === today ? ' aria-current="date"' : ''}>${day.getDate()}</button>
      ${dayEvents.map(record => `<button class="calendar-event" data-action="edit" data-id="${esc(record.id)}" title="${esc(record.name)}">${esc(record.name)}</button>`).join('')}
    </div>`;
  }).join('');
  const monthlyEvents = events.filter(record => record.start <= iso(last) && record.end >= iso(first));
  return `<header class="page-head"><div><h1>Eventos</h1><p>Datas, credenciais e planejamento de gastos.</p></div>${addButton('event')}</header>
    <div class="events-layout">
      <section class="sheet calendar-sheet" aria-labelledby="month-title">
        <div class="section-head calendar-heading"><h2 class="month-label" id="month-title">${monthLabel.format(month)}</h2>
          <div class="actions">
            <button class="icon-button" data-action="prev" aria-label="Mês anterior">‹</button>
            <button class="secondary" data-action="today">Hoje</button>
            <button class="icon-button" data-action="next" aria-label="Próximo mês">›</button>
          </div>
        </div>
        <div class="calendar">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(label => '<div class="weekday">' + label + '</div>').join('')}${days}</div>
      </section>
      ${allEventsList(events)}
      <div class="events-month">
        <section class="event-section"><div class="section-head"><h2>Eventos do mês</h2></div>
          ${monthlyEvents.length ? `<div class="event-list">${monthlyEvents.map(eventRow).join('')}</div>${credentialLegend()}` : empty('Nenhum evento neste mês. Selecione um dia para adicionar.')}
        </section>
        ${paymentsDue(events, first, last)}
      </div>
    </div>`;
}

function allCosplays() {
  return records.filter(record => record.kind === 'cosplay')
    .sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name, 'pt-BR'));
}

function render() {
  const cosplays = allCosplays();
  const events = records.filter(record => record.kind === 'event')
    .sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name, 'pt-BR'));
  document.querySelectorAll('nav [data-page]').forEach(button => {
    if (button.dataset.page === page) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  const content = {
    cosplays: () => gallery(cosplays),
    events: () => calendar(events),
    finance: financePage,
    inventory,
    home: () => home(cosplays, events)
  }[page]();
  main.innerHTML = (notice ? `<p class="notice" role="alert">${esc(notice)}</p>` : '') + content;
}

$('#shell').addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const { page: target, action, kind, id, date } = button.dataset;
  if (target) {
    page = target;
    render();
    window.scrollTo({ top: 0 });
    const heading = $('h1', main);
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  } else if (action === 'new') {
    openEditor(kind, null, date, button);
  } else if (action === 'edit') {
    const record = records.find(item => item.id === id);
    if (record) openEditor(record.kind, record, undefined, button);
  } else if (['prev', 'today', 'next'].includes(action)) {
    month = action === 'today' ? new Date() : new Date(month.getFullYear(), month.getMonth() + (action === 'prev' ? -1 : 1), 1);
    render();
    main.querySelector('[data-action="' + action + '"]').focus({ preventScroll: true });
  }
});

main.addEventListener('input', event => {
  if (event.target.id === 'inventory-search') {
    inventoryQuery = event.target.value;
    $('#inventory-items').innerHTML = inventoryItems();
    return;
  }
  if (event.target.id !== 'cosplay-search' && event.target.id !== 'status-filter') return;
  query = $('#cosplay-search').value;
  filterStatus = $('#status-filter').value;
  $('#gallery-groups').innerHTML = galleryGroups(allCosplays());
});
