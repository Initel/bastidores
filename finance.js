'use strict';

const financeId = 'finance-plan';
let financeSaving = false;
let financeMessage = '';

function financeSettings() {
  return records.find(record => record.kind === 'finance' && record.id === financeId);
}

function cosplayCostRemaining(cost) {
  return Math.max(0, (cost.planned ?? 0) - (cost.actual ?? 0));
}

function plannedAmounts(source) {
  const charges = [];
  for (const record of source) {
    const add = (amount, due, label, committed = false, finish = '') => {
      if (amount > 0) charges.push({ amount, due, label, committed, finish, id: record.id, name: record.name });
    };
    if (record.kind === 'event') {
      const dated = new Map();
      for (const payment of record.payments ?? []) {
        if (payment.status !== 'pending' || !payment.due) continue;
        add(payment.amount, payment.due, payment.name, true);
        dated.set(payment.category, (dated.get(payment.category) ?? 0) + payment.amount);
      }
      const { categories } = eventFinance(record);
      for (const [key, category] of Object.entries(categories)) {
        const target = record.reserveDates?.[key] || record.start;
        add(category.reserve - (dated.get(key) ?? 0), target, 'Reserva · ' + eventCategories[key]);
      }
    }
    if (record.kind === 'cosplay') {
      const finish = cosplayFinishDate(cosplayTargetDate(record), record.finishDate, Boolean(record.targetEvent));
      const production = productionStartDate(finish, record.productionDays);
      let undatedTotal = 0;
      for (const cost of record.costs) {
        const remaining = cosplayCostRemaining(cost);
        if (cost.due) add(remaining, cost.due, cost.name, true, finish);
        else undatedTotal += remaining;
      }
      add(undatedTotal, production || finish,
        production ? 'Reserva para iniciar a produção' : 'Reserva para o cosplay', false, finish);
    }
  }
  return charges;
}

function financeMonth(date) {
  return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
}

function contributionDate(monthIndex, day) {
  const year = Math.floor(monthIndex / 12);
  const month = monthIndex % 12;
  const days = new Date(year, month + 1, 0, 12).getDate();
  return iso(new Date(year, month, Math.min(day, days), 12));
}

function financeProjection(charges, settings, today = iso()) {
  const dated = charges.filter(charge => charge.due).sort((a, b) => a.due.localeCompare(b.due));
  const undated = charges.filter(charge => !charge.due);
  const total = itemTotal(dated, 'amount');
  const saved = settings.saved ?? 0;
  const limit = settings.limit ?? null;
  const day = settings.day ?? 1;
  const current = financeMonth(today);
  const first = contributionDate(current, day) >= today ? current : current + 1;
  let billed = 0;
  let minimum = 0;
  let latest = Infinity;
  const steps = dated.map(charge => {
    const due = charge.due < today ? today : charge.due;
    const month = financeMonth(due);
    const slots = Math.max(0, month - first + (contributionDate(month, day) <= due ? 1 : 0));
    billed += charge.amount;
    const needed = Math.max(0, billed - saved);
    if (slots > 0) minimum = Math.max(minimum, Math.ceil(needed / slots));
    if (limit > 0 && needed > 0) latest = Math.min(latest, first + slots - Math.ceil(needed / limit));
    return {charge, slots, month, billed};
  });
  const regular = limit === null ? minimum : Math.min(minimum, limit);
  const months = new Map();
  for (const step of steps) {
    const added = Math.min(regular * step.slots, Math.max(0, total - saved));
    const gap = Math.max(0, step.billed - saved - added);
    if (!months.has(step.month)) months.set(step.month, { charges: [], total: 0, gap: 0 });
    const row = months.get(step.month);
    row.charges.push(step.charge);
    row.total += step.charge.amount;
    row.gap = Math.max(row.gap, gap);
  }
  return {months, undated, total, minimum, regular, first, latest: Number.isFinite(latest) && latest >= first ? latest : null};
}

function financeChargeRows(charges, paid = false, today = iso()) {
  return `<ul class="overview-list">${charges.map(charge => {
    const late = !paid && charge.due && charge.due < today;
    const day = paid ? charge.paidOn : charge.due;
    const date = day ? dateLabel.format(localDate(day)) : '';
    const finish = charge.finish ? 'Finalizar até ' + dateLabel.format(localDate(charge.finish)) : '';
    const detail = [charge.label, date, finish].filter(Boolean).join(' · ');
    return `<li><button type="button" class="overview-row finance-charge" data-action="edit" data-id="${esc(charge.id)}">
      <span class="overview-record"><strong>${esc(charge.name)}</strong><small>${esc(detail)}</small></span>
      <span class="payment-due-amount"><strong class="${paid ? 'good' : ''}">${money(charge.amount)}</strong>${late
        ? `<small class="bad">${charge.committed ? 'Vencido' : 'Prazo passou'}</small>` : ''}</span>
    </button></li>`;
  }).join('')}</ul>`;
}

function actualPayments(source) {
  const paid = [];
  for (const record of source) {
    if (record.kind === 'event') {
      for (const payment of record.payments ?? []) {
        if (payment.status === 'paid' && payment.amount > 0) paid.push({
          id: record.id, name: record.name, label: payment.name, amount: payment.amount, paidOn: payment.paidOn ?? ''
        });
      }
    }
    if (record.kind === 'cosplay') {
      for (const item of record.costs) {
        if (item.actual > 0) paid.push({
          id: record.id, name: record.name, label: item.name, amount: item.actual, paidOn: item.paidOn ?? ''
        });
      }
    }
  }
  return paid;
}

function paidByMonth() {
  const recent = actualPayments(records).sort((a, b) => b.paidOn.localeCompare(a.paidOn));
  if (!recent.length) return empty('Nenhum pagamento registrado.');
  const months = new Map();
  for (const payment of recent) {
    const key = payment.paidOn.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(payment);
  }
  return [...months].map(([key, entries]) => {
    const title = key ? monthLabel.format(localDate(key + '-01')) : 'Pagos sem data';
    return `<details class="finance-month">
      <summary><span class="${key ? 'month-label' : ''}">${title}</span><strong class="good">${money(itemTotal(entries, 'amount'))}</strong></summary>
      ${key ? '' : '<p class="line-total finance-missing-date">Preencha a data na ficha para colocar o pagamento no mês em que ele saiu do bolso.</p>'}
      ${financeChargeRows(entries, true)}
    </details>`;
  }).join('');
}

function plannedByEvent() {
  const events = records.filter(record => record.kind === 'event').sort((a, b) => a.start.localeCompare(b.start));
  const months = new Map();
  for (const event of events) {
    const { paid, reserve } = eventFinance(event);
    const linked = records.filter(record => record.kind === 'cosplay' && record.targetEvent?.id === event.id)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    const entries = [{ id: event.id, name: event.name, label: 'Evento', amount: paid + reserve }];
    for (const cosplay of linked) {
      const remaining = cosplay.costs.reduce((total, cost) => total + cosplayCostRemaining(cost), 0);
      entries.push({ id: cosplay.id, name: cosplay.name, label: 'Cosplay vinculado', amount: remaining + itemTotal(cosplay.costs, 'actual') });
    }
    const key = event.start.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push({ event, entries });
  }
  return [...months].map(([key, list]) => `<section class="finance-event-month">
    <h3 class="month-label">${monthLabel.format(localDate(key + '-01'))}</h3>
    ${list.map(({event, entries}) => `<details class="finance-month">
      <summary><span>${esc(event.name)}</span><strong>${money(itemTotal(entries, 'amount'))}</strong></summary>
      ${financeChargeRows(entries)}
    </details>`).join('')}
  </section>`).join('') || empty('Nenhum evento cadastrado.');
}

function financeResults(settings) {
  const today = iso();
  const plan = financeProjection(plannedAmounts(records), settings, today);
  const firstDate = fullDate.format(localDate(contributionDate(plan.first, settings.day ?? 1)));
  const latestDate = plan.latest == null ? '' : fullDate.format(localDate(contributionDate(plan.latest, settings.day ?? 1)));
  const gaps = [...plan.months.values()].some(row => row.gap > 0);
  const rows = [...plan.months].map(([index, row]) => `<details class="finance-month">
    <summary><span class="month-label">${monthLabel.format(localDate(contributionDate(index, 1)))}</span>
      <strong>${money(row.total)}</strong>${row.gap ? `<small class="bad">Falta até ${money(row.gap)} no prazo</small>` : ''}
    </summary>${financeChargeRows(row.charges, false, today)}
  </details>`).join('');
  const first = plan.regular > 0 ? `<p>Primeira reserva prevista para <strong>${firstDate}</strong>.</p>` : '';
  const latest = latestDate ? `<p>No seu limite mensal, você pode começar até <strong>${latestDate}</strong>.</p>` : '';
  const warning = gaps ? '<p class="bad">Alguns prazos ficam descobertos com os valores e o dia de reserva informados. Abra o mês para ver os compromissos.</p>' : '';
  const minimum = settings.limit != null && plan.minimum > settings.limit
    ? `<p>Para os prazos que admitem aportes, o valor mensal calculado é de ${money(plan.minimum)}.</p>` : '';
  return `${plan.total ? `<section class="sheet finance-plan-summary">
    <div class="section-head"><h2>Plano de reserva</h2><strong>${money(plan.total)} em compromissos com prazo</strong></div>
    ${plan.regular > 0 ? `<p><strong>${money(plan.regular)} por mês</strong>${settings.limit == null ? ' · estimativa' : ''}</p>` : ''}
    ${first}${latest}${minimum}${warning}
    ${!gaps && plan.regular === 0 ? '<p>O valor que você já guardou cobre os compromissos com prazo.</p>' : ''}
  </section><section class="finance-months" aria-label="Compromissos por mês">${rows}</section>`
    : empty('Nenhum valor a reservar com prazo definido.')}
    ${plan.undated.length ? `<section class="event-section">
      <div class="section-head"><h2>Sem prazo definido</h2><strong>${money(itemTotal(plan.undated, 'amount'))}</strong></div>
      <p class="line-total">Adicione um vencimento ou uma data-alvo para esses valores entrarem no plano mensal.</p>
      ${financeChargeRows(plan.undated, false, today)}
    </section>` : ''}`;
}

function financePage() {
  const settings = financeSettings() ?? {};
  return `<header class="page-head"><div><h1>Planejamento financeiro</h1><p>Concilie os prazos de cosplays e eventos.</p></div></header>
    <form id="finance-settings" class="sheet">
      <div class="fields">
        ${moneyInput('Posso separar até (R$) por mês', 'limit', settings.limit)}
        ${moneyInput('Já tenho reservado (R$)', 'saved', settings.saved)}
        ${input('Dia do mês em que consigo guardar', 'day', settings.day ?? 1, 'number', 'min="1" max="31" step="1" required')}
      </div>
      <p class="line-total">Informe o saldo disponível para esses projetos. A projeção usa os vencimentos registrados. O orçamento usa o mês do evento quando a categoria está sem data de reserva. Para o cosplay, o saldo sem vencimento usa o início da produção ou a data de finalização.</p>
      <button type="submit" class="secondary"${financeSaving ? ' disabled' : ''}>Salvar planejamento</button>
      <p class="line-total" id="finance-message" role="status">${esc(financeMessage)}</p>
    </form>
    <section id="finance-paid" class="event-section" aria-labelledby="finance-paid-title">
      <div class="section-head"><h2 id="finance-paid-title">Pagamentos realizados por mês</h2></div>
      <div class="finance-months">${paidByMonth()}</div>
    </section>
    <div id="finance-results">${financeResults(settings)}</div>
    <section id="finance-by-event" class="event-section" aria-labelledby="finance-events-title">
      <div class="section-head"><h2 id="finance-events-title">Total previsto por evento</h2></div>
      <p class="line-total">Reúne o evento e os cosplays vinculados no mês da estreia, incluindo o que já foi pago e o que falta reservar.</p>
      ${plannedByEvent()}
    </section>`;
}

function readFinanceSettings(form) {
  return {
    limit: toCents(form.elements.limit.value), saved: toCents(form.elements.saved.value),
    day: Number(form.elements.day.value)
  };
}

main.addEventListener('input', event => {
  const controls = event.target.closest('#finance-settings');
  if (!controls) return;
  if (event.target.matches('[data-money]')) validate(event.target);
  if (controls.checkValidity()) $('#finance-results').innerHTML = financeResults(readFinanceSettings(controls));
});

main.addEventListener('submit', async event => {
  const controls = event.target;
  if (controls.id !== 'finance-settings') return;
  event.preventDefault();
  if (financeSaving) return;
  controls.querySelectorAll('[data-money]').forEach(validate);
  if (!controls.reportValidity()) return;
  const previous = financeSettings();
  const record = { id: financeId, kind: 'finance', name: 'Planejamento financeiro', updatedAt: Date.now(), ...readFinanceSettings(controls) };
  financeSaving = true;
  $('button[type="submit"]', controls).disabled = true;
  try {
    const saved = await backend.save(record, previous?.revision ?? null);
    if ($('#shell').hidden) return;
    records = records.filter(item => item.id !== financeId);
    records.push(saved);
    financeMessage = 'Planejamento salvo.';
  } catch (error) {
    financeMessage = error.code === 'record-changed' ? 'O planejamento mudou em outra aba. Confira os valores antes de tentar novamente.' :
      'Não foi possível salvar o planejamento. Tente novamente.';
    if (controls.isConnected) $('#finance-message', controls).textContent = financeMessage;
  } finally {
    financeSaving = false;
    if (page === 'finance' && !$('#shell').hidden) {
      if (financeMessage === 'Planejamento salvo.' || !controls.isConnected) render();
      else $('button[type="submit"]', controls).disabled = false;
    }
  }
});
