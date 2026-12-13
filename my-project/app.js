/* ==========================================================================
   PennyWise — app
   State, rendering, forms, filters, budgets, goals, bills, insights, CSV.
   ========================================================================== */

(function () {
  'use strict';

  /* ==========================================================================
     1. Dates
     ========================================================================== */

  const DEMO_TODAY = '2026-12-13';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function parseISO(s) { return new Date(s + 'T00:00:00'); }
  function iso(d) {
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  // The demo data lives in late 2026. If the real clock is inside that window we
  // use it, otherwise we fall back to the demo date so the app is never empty.
  function today() {
    const real = new Date();
    const lo = new Date('2026-09-01T00:00:00');
    const hi = new Date('2027-03-31T00:00:00');
    return (real >= lo && real <= hi) ? real : parseISO(DEMO_TODAY);
  }

  function monthKey(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function keyOf(isoStr) { return isoStr.slice(0, 7); }
  function monthStart(key) { return key + '-01'; }
  function monthEnd(key) {
    const y = Number(key.slice(0, 4)), m = Number(key.slice(5, 7));
    return iso(new Date(y, m, 0));
  }
  function addMonths(key, n) {
    const y = Number(key.slice(0, 4)), m = Number(key.slice(5, 7)) - 1 + n;
    const d = new Date(y, m, 1);
    return monthKey(d);
  }
  function monthLabel(key) {
    const y = key.slice(2, 4);
    return MONTHS[Number(key.slice(5, 7)) - 1] + " '" + y;
  }
  function monthLabelLong(key) {
    return MONTHS[Number(key.slice(5, 7)) - 1] + ' ' + key.slice(0, 4);
  }
  function prettyDate(isoStr) {
    const d = parseISO(isoStr);
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }
  function shortDate(isoStr) {
    const d = parseISO(isoStr);
    return d.getDate() + ' ' + MONTHS[d.getMonth()];
  }
  function daysBetween(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000); }

  /* ==========================================================================
     2. Money
     ========================================================================== */

  const CURRENCIES = {
    INR: { symbol: '₹', locale: 'en-IN' },
    USD: { symbol: '$', locale: 'en-US' },
    EUR: { symbol: '€', locale: 'de-DE' },
    GBP: { symbol: '£', locale: 'en-GB' }
  };

  function currencyInfo() { return CURRENCIES[state.prefs.currency] || CURRENCIES.INR; }

  function money(n, compact) {
    const info = currencyInfo();
    const value = Number(n) || 0;
    if (compact) return PWCharts.shortNum(value, info.symbol);
    try {
      return new Intl.NumberFormat(info.locale, {
        style: 'currency', currency: state.prefs.currency, maximumFractionDigits: 0
      }).format(value);
    } catch (err) {
      return info.symbol + Math.round(value).toLocaleString('en-IN');
    }
  }

  function pct(n) { return (Math.round(n * 10) / 10).toFixed(1) + '%'; }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ==========================================================================
     3. State
     ========================================================================== */

  let state = PW.load();
  const ui = {
    view: 'dashboard',
    range: 'this-month',
    agg: 'month',
    tx: { search: '', type: 'all', category: 'all', sort: 'date-desc' }
  };

  let animateNext = false;

  function commit(message) {
    const events = checkRewards();
    if (!PW.save(state)) {
      toast('Could not save — your browser storage may be full or blocked.');
    } else if (message) {
      toast(message);
    }
    animateNext = true;
    renderAll();
    celebrate(events);
  }

  /* ---------- range ---------- */

  function rangeBounds() {
    const t = today();
    const thisKey = monthKey(t);
    switch (ui.range) {
      case 'last-month': {
        const k = addMonths(thisKey, -1);
        return { from: monthStart(k), to: monthEnd(k), key: k, label: monthLabelLong(k) };
      }
      case 'last-3': {
        const k = addMonths(thisKey, -2);
        return { from: monthStart(k), to: monthEnd(thisKey), key: thisKey, label: 'Last 3 months' };
      }
      case 'this-year':
        return { from: t.getFullYear() + '-01-01', to: t.getFullYear() + '-12-31', key: thisKey, label: String(t.getFullYear()) };
      case 'all':
        return { from: '1900-01-01', to: '2999-12-31', key: thisKey, label: 'All time' };
      default:
        return { from: monthStart(thisKey), to: monthEnd(thisKey), key: thisKey, label: monthLabelLong(thisKey) };
    }
  }

  function inRange(t, b) { return t.date >= b.from && t.date <= b.to; }

  function scoped() {
    const b = rangeBounds();
    return state.transactions.filter((t) => inRange(t, b));
  }

  function totals(list) {
    let income = 0, expense = 0;
    list.forEach((t) => { if (t.type === 'income') income += t.amount; else expense += t.amount; });
    return { income: income, expense: expense, net: income - expense, count: list.length };
  }

  function byCategory(list, type) {
    const map = {};
    list.forEach((t) => {
      if (type && t.type !== type) return;
      map[t.category] = (map[t.category] || 0) + t.amount;
    });
    return map;
  }

  function sortedCats(map) {
    return Object.keys(map)
      .map((k) => ({ name: k, value: map[k] }))
      .sort((a, b) => b.value - a.value);
  }

  function balanceFor(list) { return state.openingBalance + totals(list).net; }

  // Months that actually hold data, newest last.
  function dataMonths() {
    const set = {};
    state.transactions.forEach((t) => { set[keyOf(t.date)] = true; });
    return Object.keys(set).sort();
  }

  /* ==========================================================================
     4. Small DOM helpers
     ========================================================================== */

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.prototype.slice.call(document.querySelectorAll(sel));

  function setText(sel, value) { const n = $(sel); if (n) n.textContent = value; }
  function setHTML(sel, value) { const n = $(sel); if (n) n.innerHTML = value; }

  const toastNode = $('#toast');
  let toastTimer;
  function toast(message) {
    if (!toastNode) return;
    toastNode.textContent = message;
    toastNode.hidden = false;
    requestAnimationFrame(() => toastNode.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastNode.classList.remove('show');
      setTimeout(() => { toastNode.hidden = true; }, 240);
    }, 2600);
  }

  function isActive(view) { return ui.view === view; }

  function emptyBox(message) { return '<div class="empty">' + esc(message) + '</div>'; }

  /* ==========================================================================
     5. Theme
     ========================================================================== */

  function applyAccent() {
    const a = PW.accent(state.prefs.accent);
    const dark = state.prefs.theme === 'dark';
    const root = document.documentElement.style;
    root.setProperty('--accent', a.bright);
    root.setProperty('--accent-btn', dark ? a.darkBtn : a.btn);
    root.setProperty('--accent-ink', dark ? a.darkInk : a.ink);
    root.setProperty('--accent-soft', dark ? a.darkSoft : a.soft);
    root.setProperty('--accent-on', dark ? '#08131f' : '#ffffff');
  }

  function applyTheme() {
    const theme = state.prefs.theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    applyAccent();
    const btn = $('#theme-btn');
    if (btn) {
      btn.innerHTML = '<svg class="ic"><use href="#i-' + (theme === 'dark' ? 'sun' : 'moon') + '"/></svg>';
      btn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    }
    const sw = $('#set-theme');
    if (sw) sw.setAttribute('aria-checked', theme === 'dark' ? 'true' : 'false');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#050b1c' : '#0b1b3a');
  }

  function toggleTheme() {
    state.prefs.theme = state.prefs.theme === 'dark' ? 'light' : 'dark';
    PW.save(state);
    applyTheme();
    renderCharts();
  }

  /* ==========================================================================
     6. Navigation
     ========================================================================== */

  const TITLES = {
    dashboard: ['Dashboard', 'Your money at a glance'],
    transactions: ['Transactions', 'Every rupee in and out'],
    budget: ['Budget Planner', 'Set limits and stay inside them'],
    analytics: ['Analytics', 'Where your money really goes'],
    goals: ['Savings Goals', 'Track what you are saving for'],
    bills: ['Bills & Subscriptions', 'Never miss a due date'],
    insights: ['Smart Insights', 'Notes written from your own data'],
    rewards: ['Rewards', 'Level up by using your money well'],
    settings: ['Settings', 'Profile, currency and data']
  };

  function setView(name) {
    ui.view = name;
    if (name === 'rewards' && state.rewards) {
      state.rewards.seen = rewardSignature();
      PW.save(state);
    }
    $$('.view').forEach((v) => v.classList.toggle('is-active', v.id === 'view-' + name));
    $$('.nav-item').forEach((b) => b.classList.toggle('is-active', b.dataset.nav === name));
    const t = TITLES[name] || TITLES.dashboard;
    setText('#page-title', t[0]);
    setText('#page-sub', t[1]);
    closeDrawer();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    renderAll();
  }

  function openDrawer() {
    $('#sidebar').classList.add('is-open');
    const scrim = $('#scrim');
    scrim.hidden = false;
    $('#menu-btn').setAttribute('aria-expanded', 'true');
  }
  function closeDrawer() {
    $('#sidebar').classList.remove('is-open');
    $('#scrim').hidden = true;
    const btn = $('#menu-btn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  /* ==========================================================================
     7. Modal
     ========================================================================== */

  const modal = $('#modal');
  let onSubmit = null;

  function openModal(opts) {
    setText('#modal-title', opts.title);
    setHTML('#modal-body', opts.body || '');
    const foot = $('#modal-foot');
    foot.innerHTML = '';

    if (opts.cancelLabel !== null) {
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'btn btn-ghost';
      cancel.textContent = opts.cancelLabel || 'Cancel';
      cancel.addEventListener('click', closeModal);
      foot.appendChild(cancel);
    }

    if (opts.submitLabel) {
      const ok = document.createElement('button');
      ok.type = 'button';
      ok.className = 'btn ' + (opts.danger ? 'btn-danger' : 'btn-primary');
      ok.textContent = opts.submitLabel;
      ok.addEventListener('click', () => {
        if (onSubmit && onSubmit() === false) return;
        closeModal();
      });
      foot.appendChild(ok);
    }

    onSubmit = opts.onSubmit || null;
    modal.hidden = false;
    const first = modal.querySelector('input, select, textarea');
    if (first) setTimeout(() => first.focus(), 60);
  }

  function closeModal() {
    modal.hidden = true;
    setHTML('#modal-body', '');
    setHTML('#modal-foot', '');
    onSubmit = null;
  }

  function confirmModal(title, message, confirmLabel, onYes) {
    openModal({
      title: title,
      body: '<p class="muted">' + esc(message) + '</p>',
      submitLabel: confirmLabel,
      danger: true,
      onSubmit: onYes
    });
  }

  function markError(input, message) {
    if (!input) return;
    input.classList.add('is-error');
    const field = input.closest('.field');
    if (!field) return;
    let err = field.querySelector('.err');
    if (!err) {
      err = document.createElement('span');
      err.className = 'err';
      field.appendChild(err);
    }
    err.textContent = message;
  }

  function clearErrors(scope) {
    scope.querySelectorAll('.is-error').forEach((n) => n.classList.remove('is-error'));
    scope.querySelectorAll('.err').forEach((n) => n.remove());
  }

  function fieldValue(scope, id) {
    const n = scope.querySelector('#' + id);
    return n ? n.value.trim() : '';
  }

  function numberFrom(scope, id) {
    const raw = fieldValue(scope, id).replace(/[^0-9.\-]/g, '');
    const n = parseFloat(raw);
    return isFinite(n) ? n : NaN;
  }

  /* ==========================================================================
     8. Render — dashboard
     ========================================================================== */

  function renderDashboard() {
    const list = scoped();
    const t = totals(list);
    const b = rangeBounds();
    const balance = balanceFor(list);
    const budget = state.prefs.monthlyBudget || 0;
    const used = budget > 0 ? t.expense / budget : 0;

    const anim = animateNext;
    animateNext = false;
    kpi('#kpi-balance', balance, anim);
    setText('#kpi-balance-sub', 'Opening ' + money(state.openingBalance) + ' + net in range');
    kpi('#kpi-income', t.income, anim);
    setText('#kpi-income-sub', t.count ? 'From ' + list.filter((x) => x.type === 'income').length + ' income entries' : 'No income in this range');
    kpi('#kpi-expense', t.expense, anim);
    setText('#kpi-expense-sub', budget > 0 ? pct(used * 100) + ' of your ' + money(budget) + ' budget' : 'No budget set yet');
    kpi('#kpi-savings', t.net, anim);
    setText('#kpi-savings-sub', t.income > 0 ? 'Saving rate ' + pct((t.net / t.income) * 100) : 'No income in this range');

    setText('#ie-pill', b.label);
    setText('#cat-pill', b.label);

    // Budget meter
    const status = budgetStatus(used);
    setText('#budget-pill', budget > 0 ? pct(used * 100) + ' used · ' + status.label : 'No budget set');
    setText('#budget-spent', money(t.expense));
    setText('#budget-left', money(Math.max(0, budget - t.expense)));
    setText('#budget-hint', budget > 0
      ? 'You have ' + money(Math.max(0, budget - t.expense)) + ' left of your ' + money(budget) + ' monthly budget.'
      : 'Set your monthly budget in Budget Planner.');

    if (isActive('dashboard')) {
      PWCharts.ring($('#budget-ring'), {
        pct: used,
        color: status.color,
        caption: budget > 0 ? 'of ' + money(budget) : 'no budget set'
      });
    }

    renderRecent(list);
    renderDashBills();
    renderDashGoals();
    renderDashInsights();
  }

  function budgetStatus(used) {
    if (used >= 1) return { label: 'Over budget', color: 'var(--rose)', tone: 'bad' };
    if (used >= 0.9) return { label: 'Nearly full', color: 'var(--orange)', tone: 'bad' };
    if (used >= 0.8) return { label: 'Watch it', color: 'var(--amber)', tone: 'warn' };
    return { label: 'On track', color: 'var(--emerald)', tone: 'ok' };
  }

  function txRowHTML(t, opts) {
    const sign = t.type === 'income' ? '+' : '−';
    const cls = t.type === 'income' ? 'in' : 'out';
    const sub = prettyDate(t.date) + ' · ' + esc(t.method || '—');
    return '<div class="row">' +
      '<span class="row-ic">' + PW.emojiOf(t.category) + '</span>' +
      '<span class="row-main"><strong>' + esc(t.name) + '</strong><small>' + sub + '</small></span>' +
      '<span class="row-amt ' + cls + '">' + sign + money(t.amount) + '</span>' +
      (opts && opts.actions ? rowActions(t.id) : '') +
      '</div>';
  }

  function rowActions(id) {
    return '<span class="table-actions">' +
      '<button class="mini-btn" type="button" data-edit="' + id + '" aria-label="Edit"><svg class="ic"><use href="#i-edit"/></svg></button>' +
      '<button class="mini-btn danger" type="button" data-del="' + id + '" aria-label="Delete"><svg class="ic"><use href="#i-trash"/></svg></button>' +
      '</span>';
  }

  function renderRecent(list) {
    const host = $('#recent-list');
    const recent = list.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 5);
    host.innerHTML = recent.length ? recent.map((t) => txRowHTML(t)).join('') : emptyBox('No transactions in this range.');
  }

  function renderDashBills() {
    const host = $('#dash-bills');
    const t = today();
    const upcoming = state.bills
      .filter((b) => b.status !== 'paid' && b.due >= iso(t))
      .sort((a, b) => (a.due < b.due ? -1 : 1))
      .slice(0, 4);

    if (!upcoming.length) { host.innerHTML = emptyBox('Nothing due right now. All clear.'); return; }

    host.innerHTML = upcoming.map((b) => {
      const days = daysBetween(iso(t), b.due);
      const when = days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : 'Due in ' + days + ' days';
      const tone = days <= 3 ? 'bad' : days <= 7 ? 'warn' : '';
      return '<div class="row">' +
        '<span class="row-ic">' + PW.emojiOf(b.category) + '</span>' +
        '<span class="row-main"><strong>' + esc(b.name) + '</strong>' +
        '<small>' + shortDate(b.due) + ' · ' + when + '</small></span>' +
        '<span class="row-amt out">' + money(b.amount) + '</span>' +
        (tone ? '<span class="badge ' + tone + '">' + when.replace('Due ', '') + '</span>' : '') +
        '</div>';
    }).join('');
  }

  function renderDashGoals() {
    const host = $('#dash-goals');
    if (!state.goals.length) { host.innerHTML = emptyBox('No savings goals yet.'); return; }
    host.innerHTML = state.goals.slice(0, 3).map((g) => {
      const p = g.target > 0 ? Math.min(1, g.saved / g.target) : 0;
      return '<div class="row" style="flex-direction:column;align-items:stretch;gap:8px">' +
        '<div class="row-between"><strong>' + esc(g.emoji || '🎯') + ' ' + esc(g.name) + '</strong>' +
        '<span class="muted">' + money(g.saved) + ' / ' + money(g.target) + '</span></div>' +
        '<div class="progress"><span style="width:' + (p * 100).toFixed(1) + '%"></span></div>' +
        '</div>';
    }).join('');
  }

  function renderDashInsights() {
    const host = $('#dash-insights');
    const items = buildInsights().slice(0, 3);
    host.innerHTML = items.map(insightHTML).join('') || emptyBox('Add some transactions to see insights.');
  }

  function insightHTML(i) {
    return '<div class="insight-card tone-' + i.tone + '">' +
      '<span class="insight-ic">' + i.emoji + '</span>' +
      '<span class="insight-body"><strong>' + esc(i.title) + '</strong><p>' + esc(i.text) + '</p></span>' +
      '</div>';
  }

  /* ==========================================================================
     9. Render — transactions
     ========================================================================== */

  function filteredTransactions() {
    const b = rangeBounds();
    let list = state.transactions.filter((t) => inRange(t, b));

    const q = ui.tx.search.toLowerCase();
    if (q) {
      list = list.filter((t) =>
        (t.name + ' ' + t.category + ' ' + (t.method || '') + ' ' + (t.notes || '')).toLowerCase().indexOf(q) >= 0
      );
    }
    if (ui.tx.type !== 'all') list = list.filter((t) => t.type === ui.tx.type);
    if (ui.tx.category !== 'all') list = list.filter((t) => t.category === ui.tx.category);

    const sorters = {
      'date-desc': (a, b2) => (a.date < b2.date ? 1 : a.date > b2.date ? -1 : 0),
      'date-asc': (a, b2) => (a.date > b2.date ? 1 : a.date < b2.date ? -1 : 0),
      'amount-desc': (a, b2) => b2.amount - a.amount,
      'amount-asc': (a, b2) => a.amount - b2.amount,
      'name-asc': (a, b2) => a.name.localeCompare(b2.name)
    };
    return list.sort(sorters[ui.tx.sort] || sorters['date-desc']);
  }

  function renderTransactions() {
    const b = rangeBounds();
    const scopedList = scoped();
    const t = totals(scopedList);
    setText('#tx-income', money(t.income));
    setText('#tx-expense', money(t.expense));
    setText('#tx-net', money(t.net));

    // Category filter options
    const catSel = $('#tx-category');
    const names = state.transactions.map((x) => x.category)
      .filter((v, i, a) => a.indexOf(v) === i).sort();
    const keep = ui.tx.category;
    catSel.innerHTML = '<option value="all">All categories</option>' +
      names.map((n) => '<option value="' + esc(n) + '">' + PW.emojiOf(n) + ' ' + esc(n) + '</option>').join('');
    catSel.value = names.indexOf(keep) >= 0 ? keep : 'all';
    ui.tx.category = catSel.value;

    const list = filteredTransactions();
    const body = $('#tx-body');

    if (!list.length) {
      body.innerHTML = '<tr><td colspan="6"><div class="empty">No transactions match these filters.</div></td></tr>';
    } else {
      body.innerHTML = list.map((x) => {
        const sign = x.type === 'income' ? '+' : '−';
        return '<tr>' +
          '<td>' + shortDate(x.date) + '<div class="t-note">' + x.date.slice(0, 4) + '</div></td>' +
          '<td><span class="t-name">' + esc(x.name) + '</span>' +
          (x.notes ? '<div class="t-note">' + esc(x.notes) + '</div>' : '') + '</td>' +
          '<td>' + PW.emojiOf(x.category) + ' ' + esc(x.category) + '</td>' +
          '<td>' + esc(x.method || '—') + '</td>' +
          '<td class="num"><span class="t-amt ' + (x.type === 'income' ? 'in' : 'out') + '">' +
          sign + money(x.amount) + '</span></td>' +
          '<td class="right">' + rowActions(x.id) + '</td>' +
          '</tr>';
      }).join('');
    }

    setText('#tx-count', list.length + ' transaction' + (list.length === 1 ? '' : 's') +
      ' · ' + b.label + ' · in ' + money(t.income) + ', out ' + money(t.expense));
  }

  /* ---------- transaction form ---------- */

  function txFormBody(t) {
    const isEdit = !!t;
    const type = t ? t.type : 'expense';
    const cats = type === 'income' ? PW.incomeCategories() : PW.expenseCategories();
    return '<div class="form-grid">' +
      '<label class="field"><span>Type</span><select class="input" id="f-type">' +
      '<option value="expense"' + (type === 'expense' ? ' selected' : '') + '>Expense</option>' +
      '<option value="income"' + (type === 'income' ? ' selected' : '') + '>Income</option>' +
      '</select></label>' +
      '<label class="field"><span>Amount</span><input class="input" id="f-amount" type="number" min="1" step="1" inputmode="decimal" value="' +
      (t ? t.amount : '') + '" placeholder="0"></label>' +
      '<label class="field field-full"><span>Name</span><input class="input" id="f-name" type="text" value="' +
      (t ? esc(t.name) : '') + '" placeholder="e.g. Zomato order"></label>' +
      '<label class="field"><span>Date</span><input class="input" id="f-date" type="date" value="' +
      (t ? t.date : iso(today())) + '"></label>' +
      '<label class="field"><span>Category</span><select class="input" id="f-category">' +
      cats.map((c) => '<option value="' + esc(c.name) + '"' + (t && t.category === c.name ? ' selected' : '') + '>' +
        c.emoji + ' ' + esc(c.name) + '</option>').join('') +
      '</select></label>' +
      '<label class="field"><span>Payment method</span><select class="input" id="f-method">' +
      PW.METHODS.map((m) => '<option value="' + esc(m) + '"' + (t && t.method === m ? ' selected' : '') + '>' + esc(m) + '</option>').join('') +
      '</select></label>' +
      '<label class="field"><span>Notes <span class="hint">(optional)</span></span>' +
      '<input class="input" id="f-notes" type="text" value="' + (t ? esc(t.notes || '') : '') + '" placeholder="Anything to remember"></label>' +
      '</div>';
  }

  function wireTxForm(t) {
    const scope = $('#modal-body');
    const typeSel = scope.querySelector('#f-type');
    const catSel = scope.querySelector('#f-category');

    typeSel.addEventListener('change', () => {
      const cats = typeSel.value === 'income' ? PW.incomeCategories() : PW.expenseCategories();
      catSel.innerHTML = cats.map((c) => '<option value="' + esc(c.name) + '">' + c.emoji + ' ' + esc(c.name) + '</option>').join('');
    });

    return function submit() {
      clearErrors(scope);
      const name = fieldValue(scope, 'f-name');
      const amount = numberFrom(scope, 'f-amount');
      const date = fieldValue(scope, 'f-date');
      let ok = true;

      if (!name) { markError(scope.querySelector('#f-name'), 'Please give this a name.'); ok = false; }
      if (!isFinite(amount) || amount <= 0) { markError(scope.querySelector('#f-amount'), 'Enter an amount above zero.'); ok = false; }
      if (!date) { markError(scope.querySelector('#f-date'), 'Pick a date.'); ok = false; }
      if (!ok) return false;

      const payload = {
        type: typeSel.value,
        name: name,
        amount: Math.round(amount * 100) / 100,
        date: date,
        category: catSel.value,
        method: fieldValue(scope, 'f-method'),
        notes: fieldValue(scope, 'f-notes')
      };

      if (t) {
        Object.assign(t, payload);
        commit('Transaction updated.');
      } else {
        payload.id = PW.newId('t');
        state.transactions.push(payload);
        commit('Transaction added.' + xpTag(addXp(XP.tx)));
      }
      return true;
    };
  }

  function addTransaction() {
    openModal({
      title: 'Add transaction',
      body: txFormBody(null),
      submitLabel: 'Add transaction',
      onSubmit: null
    });
    onSubmit = wireTxForm(null);
  }

  function editTransaction(id) {
    const t = state.transactions.find((x) => x.id === id);
    if (!t) return;
    openModal({ title: 'Edit transaction', body: txFormBody(t), submitLabel: 'Save changes' });
    onSubmit = wireTxForm(t);
  }

  function deleteTransaction(id) {
    const t = state.transactions.find((x) => x.id === id);
    if (!t) return;
    confirmModal('Delete transaction', 'Delete "' + t.name + '" (' + money(t.amount) + ')? This cannot be undone.', 'Delete', () => {
      state.transactions = state.transactions.filter((x) => x.id !== id);
      commit('Transaction deleted.');
      return true;
    });
  }

  /* ==========================================================================
     10. Render — budget planner
     ========================================================================== */

  function renderBudget() {
    const b = rangeBounds();
    const t = totals(scoped());
    const budget = state.prefs.monthlyBudget || 0;
    const used = budget > 0 ? t.expense / budget : 0;

    const totalInput = $('#budget-total');
    if (document.activeElement !== totalInput) totalInput.value = budget || '';

    const bar = $('#budget-bar');
    bar.style.width = Math.min(100, used * 100).toFixed(1) + '%';
    bar.className = used >= 1 ? 'over' : used >= 0.9 ? 'high' : used >= 0.8 ? 'warn' : '';

    setText('#budget-spent-2', money(t.expense));
    setText('#budget-left-2', money(Math.max(0, budget - t.expense)));

    // Alerts
    const alerts = [];
    if (budget <= 0) {
      alerts.push({ tone: 'warn', text: 'You have not set a monthly budget yet. Add one above to unlock alerts.' });
    } else if (used >= 1) {
      alerts.push({ tone: 'bad', text: 'You have used ' + pct(used * 100) + ' of your budget — ' + money(t.expense - budget) + ' over the limit.' });
    } else if (used >= 0.9) {
      alerts.push({ tone: 'bad', text: 'You have used ' + pct(used * 100) + ' of your budget. Only ' + money(budget - t.expense) + ' left.' });
    } else if (used >= 0.8) {
      alerts.push({ tone: 'warn', text: 'You have used ' + pct(used * 100) + ' of your budget. Slow down to stay inside it.' });
    } else {
      alerts.push({ tone: 'ok', text: 'You are on track — ' + pct(used * 100) + ' of the budget used, ' + money(budget - t.expense) + ' still free.' });
    }

    const cats = byCategory(scoped(), 'expense');
    Object.keys(state.categoryBudgets).forEach((name) => {
      const limit = state.categoryBudgets[name];
      const spent = cats[name] || 0;
      if (limit <= 0) return;
      const r = spent / limit;
      if (r >= 1) alerts.push({ tone: 'bad', text: name + ' is over budget: ' + money(spent) + ' of ' + money(limit) + '.' });
      else if (r >= 0.9) alerts.push({ tone: 'bad', text: name + ' is at ' + pct(r * 100) + ' of its ' + money(limit) + ' limit.' });
      else if (r >= 0.8) alerts.push({ tone: 'warn', text: name + ' is at ' + pct(r * 100) + ' of its ' + money(limit) + ' limit.' });
    });

    setHTML('#budget-alerts', alerts.map((a) =>
      '<div class="alert ' + a.tone + '"><svg class="ic"><use href="#i-' +
      (a.tone === 'ok' ? 'check' : 'alert') + '"/></svg><span>' + esc(a.text) + '</span></div>'
    ).join(''));

    renderBudgetHealth();
    renderCategoryBudgets(cats);
  }

  function renderBudgetHealth() {
    const host = $('#budget-health');
    const cats = byCategory(scoped(), 'expense');
    const rows = Object.keys(state.categoryBudgets).map((name) => {
      const limit = state.categoryBudgets[name];
      const spent = cats[name] || 0;
      const r = limit > 0 ? spent / limit : 0;
      const st = budgetStatus(r);
      return { name: name, r: r, st: st, spent: spent, limit: limit };
    }).sort((a, b) => b.r - a.r);

    const over = rows.filter((x) => x.r >= 1).length;
    const warn = rows.filter((x) => x.r >= 0.8 && x.r < 1).length;
    const fine = rows.length - over - warn;

    host.innerHTML =
      '<div class="health-item"><span class="health-dot" style="background:var(--rose)"></span>' +
      '<span><strong>' + over + '</strong> over budget</span></div>' +
      '<div class="health-item"><span class="health-dot" style="background:var(--amber)"></span>' +
      '<span><strong>' + warn + '</strong> close to the limit (80% or more)</span></div>' +
      '<div class="health-item"><span class="health-dot" style="background:var(--emerald)"></span>' +
      '<span><strong>' + fine + '</strong> comfortably inside budget</span></div>' +
      '<div class="health-item" style="margin-top:6px"><span class="health-dot" style="background:var(--border-strong)"></span>' +
      '<span>Biggest pressure: <strong>' + esc(rows.length ? rows[0].name : '—') + '</strong>' +
      (rows.length ? ' at ' + pct(rows[0].r * 100) : '') + '</span></div>';
  }

  function renderCategoryBudgets(cats) {
    const host = $('#category-budgets');
    const names = Object.keys(state.categoryBudgets);
    if (!names.length) { host.innerHTML = emptyBox('No category budgets yet. Add one to track a single category.'); return; }

    host.innerHTML = names.map((name) => {
      const limit = state.categoryBudgets[name] || 0;
      const spent = cats[name] || 0;
      const r = limit > 0 ? spent / limit : 0;
      const st = budgetStatus(r);
      const cls = r >= 1 ? 'over' : r >= 0.9 ? 'high' : r >= 0.8 ? 'warn' : '';
      return '<div class="row" style="flex-direction:column;align-items:stretch;gap:9px">' +
        '<div class="row-between">' +
        '<strong>' + PW.emojiOf(name) + ' ' + esc(name) + '</strong>' +
        '<span class="muted">' + money(spent) + ' of ' + money(limit) + ' · <strong style="color:var(--text)">' + pct(r * 100) + '</strong></span>' +
        '</div>' +
        '<div class="progress"><span class="' + cls + '" style="width:' + Math.min(100, r * 100).toFixed(1) + '%"></span></div>' +
        '<div class="row-between">' +
        '<span class="badge ' + (st.tone === 'ok' ? 'ok' : st.tone) + '">' + st.label + '</span>' +
        '<span class="table-actions">' +
        '<button class="mini-btn" type="button" data-editbudget="' + esc(name) + '" aria-label="Edit budget"><svg class="ic"><use href="#i-edit"/></svg></button>' +
        '<button class="mini-btn danger" type="button" data-delbudget="' + esc(name) + '" aria-label="Remove budget"><svg class="ic"><use href="#i-trash"/></svg></button>' +
        '</span></div></div>';
    }).join('');
  }

  function budgetFormBody(name, amount) {
    const used = Object.keys(state.categoryBudgets);
    const options = PW.expenseCategories()
      .filter((c) => !used.length || used.indexOf(c.name) < 0 || c.name === name)
      .map((c) => '<option value="' + esc(c.name) + '"' + (c.name === name ? ' selected' : '') + '>' + c.emoji + ' ' + esc(c.name) + '</option>')
      .join('');
    return '<div class="form-grid">' +
      '<label class="field"><span>Category</span><select class="input" id="f-cat"' + (name ? ' disabled' : '') + '>' + options + '</select></label>' +
      '<label class="field"><span>Monthly limit</span><input class="input" id="f-limit" type="number" min="1" step="100" value="' +
      (amount || '') + '" placeholder="0"></label>' +
      '</div>';
  }

  function openBudgetForm(name, amount) {
    openModal({
      title: name ? 'Edit budget — ' + name : 'Add category budget',
      body: budgetFormBody(name, amount),
      submitLabel: name ? 'Save budget' : 'Add budget'
    });
    onSubmit = function () {
      const scope = $('#modal-body');
      clearErrors(scope);
      const cat = fieldValue(scope, 'f-cat');
      const limit = numberFrom(scope, 'f-limit');
      if (!isFinite(limit) || limit <= 0) {
        markError(scope.querySelector('#f-limit'), 'Enter a limit above zero.');
        return false;
      }
      const isNewBudget = !(cat in state.categoryBudgets);
      state.categoryBudgets[cat] = Math.round(limit);
      commit('Budget saved for ' + cat + '.' + xpTag(isNewBudget ? addXp(XP.budget) : 0));
      return true;
    };
  }

  /* ==========================================================================
     11. Render — analytics
     ========================================================================== */

  function renderAnalytics() {
    const b = rangeBounds();
    const list = scoped();
    const t = totals(list);

    const days = Math.max(1, Math.min(
      daysBetween(b.from, b.to) + 1,
      daysBetween(b.from, iso(today())) + 1
    ));
    setText('#an-avg-daily', money(t.expense / days));

    const cats = sortedCats(byCategory(list, 'expense'));
    setText('#an-top-cat', cats.length ? cats[0].name : '—');

    // This month vs last month
    const thisKey = monthKey(today());
    const lastKey = addMonths(thisKey, -1);
    const thisMonth = totals(state.transactions.filter((x) => keyOf(x.date) === thisKey));
    const lastMonth = totals(state.transactions.filter((x) => keyOf(x.date) === lastKey));
    let compareText = '—';
    if (lastMonth.expense > 0) {
      const change = ((thisMonth.expense - lastMonth.expense) / lastMonth.expense) * 100;
      compareText = (change >= 0 ? '+' : '') + pct(change);
    } else if (thisMonth.expense > 0) {
      compareText = 'No data before';
    }
    const compareEl = $('#an-compare');
    compareEl.textContent = compareText;
    compareEl.className = 'stat-value sm ' + (compareText.indexOf('-') === 0 ? 'emerald' : compareText.indexOf('+') === 0 ? 'rose' : '');

    setText('#an-bar-pill', ui.agg === 'week' ? 'Weekly' : ui.agg === 'year' ? 'Yearly' : 'Monthly');

    renderCompareList();
    if (isActive('analytics')) renderAnalyticsCharts(list, cats);
  }

  function renderCompareList() {
    const host = $('#an-compare-list');
    const months = dataMonths();
    const last = months.slice(-6);
    let prev = null;

    host.innerHTML = last.map((key) => {
      const t = totals(state.transactions.filter((x) => keyOf(x.date) === key));
      const diff = prev && prev > 0 ? ((t.expense - prev) / prev) * 100 : null;
      prev = t.expense;
      const tone = diff == null ? '' : diff > 0 ? 'bad' : 'ok';
      const arrow = diff == null ? '' : diff > 0 ? '▲' : '▼';
      return '<div class="row">' +
        '<span class="row-main"><strong>' + monthLabelLong(key) + '</strong>' +
        '<small>In ' + money(t.income) + ' · out ' + money(t.expense) + '</small></span>' +
        '<span class="row-amt ' + (t.net >= 0 ? 'in' : 'out') + '">' + (t.net >= 0 ? '+' : '−') + money(Math.abs(t.net)) + '</span>' +
        (diff == null ? '' : '<span class="badge ' + tone + '">' + arrow + ' ' + pct(Math.abs(diff)) + '</span>') +
        '</div>';
    }).join('') || emptyBox('No history yet.');
  }

  function aggregateSpend(list) {
    const groups = {};
    list.filter((x) => x.type === 'expense').forEach((x) => {
      let key;
      if (ui.agg === 'week') {
        const d = parseISO(x.date);
        const monday = new Date(d);
        monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
        key = iso(monday);
      } else if (ui.agg === 'year') {
        key = x.date.slice(0, 4);
      } else {
        key = keyOf(x.date);
      }
      groups[key] = (groups[key] || 0) + x.amount;
    });
    return Object.keys(groups).sort().map((k) => ({ label: labelFor(k), value: groups[k], key: k }));
  }

  function labelFor(key) {
    if (ui.agg === 'week') return shortDate(key);
    if (ui.agg === 'year') return key;
    return MONTHS[Number(key.slice(5, 7)) - 1];
  }

  function renderAnalyticsCharts(list, cats) {
    const theme = state.prefs.theme === 'dark' ? 'dark' : 'light';
    const fmt = (v) => money(v);

    // Spending over time
    const agg = aggregateSpend(list);
    PWCharts.bars($('#chart-analytics-bar'), {
      groups: agg.map((g) => ({ label: g.label, values: [g.value] })),
      series: [{ name: 'Spent', color: PW.SLOTS[theme][0] }],
      fmt: fmt,
      currency: currencyInfo().symbol,
      height: 240,
      ariaLabel: 'Spending over time',
      emptyText: 'No spending in this range yet.'
    });

    // Category donut — top five plus a single "Other" slice, six at most.
    const top = cats.slice(0, 5);
    const restTotal = cats.slice(5).reduce((a, c) => a + c.value, 0);
    const data = top.map((c) => ({ label: c.name, value: c.value, color: PW.colorOf(c.name, theme) }));
    if (restTotal > 0) data.push({ label: 'Other', value: restTotal, color: PW.OTHER_COLOR[theme] });

    PWCharts.donut($('#chart-analytics-pie'), {
      data: data,
      fmt: fmt,
      height: 240,
      centerLabel: 'total spent',
      centerValue: money(totals(list).expense),
      ariaLabel: 'Spending by category',
      emptyText: 'No spending in this range yet.'
    });

    // Income vs expenses, last six months
    const months = dataMonths().slice(-6);
    PWCharts.line($('#chart-analytics-line'), {
      labels: months.map((k) => MONTHS[Number(k.slice(5, 7)) - 1]),
      series: [
        { name: 'Income', color: PW.SLOTS[theme][2], values: months.map((k) => totals(state.transactions.filter((x) => keyOf(x.date) === k)).income) },
        { name: 'Expenses', color: PW.SLOTS[theme][1], values: months.map((k) => totals(state.transactions.filter((x) => keyOf(x.date) === k)).expense) }
      ],
      fmt: fmt,
      currency: currencyInfo().symbol,
      height: 240,
      ariaLabel: 'Income versus expenses over six months',
      emptyText: 'No history yet.'
    });
  }

  /* ==========================================================================
     12. Render — goals
     ========================================================================== */

  function monthlySavingRate() {
    const months = dataMonths().slice(-3);
    if (!months.length) return 0;
    const nets = months.map((k) => totals(state.transactions.filter((x) => keyOf(x.date) === k)).net);
    return nets.reduce((a, b) => a + b, 0) / nets.length;
  }

  function goalETA(g) {
    const left = Math.max(0, g.target - g.saved);
    if (left <= 0) return { text: 'Goal reached 🎉', tone: 'ok' };
    const rate = monthlySavingRate();
    if (rate <= 0) return { text: 'Add money each month to finish this', tone: 'warn' };
    const months = Math.ceil(left / rate);
    if (months > 120) return { text: 'About ' + months + ' months at this rate', tone: 'warn' };
    const d = today();
    d.setMonth(d.getMonth() + months);
    return { text: 'Around ' + monthLabelLong(monthKey(d)) + ' at ' + money(rate) + '/month', tone: months <= 6 ? 'ok' : '' };
  }

  function renderGoals() {
    const totalTarget = state.goals.reduce((a, g) => a + g.target, 0);
    const totalSaved = state.goals.reduce((a, g) => a + g.saved, 0);
    setText('#goal-target', money(totalTarget));
    setText('#goal-saved', money(totalSaved));
    setText('#goal-remaining', money(Math.max(0, totalTarget - totalSaved)));

    const host = $('#goal-grid');
    if (!state.goals.length) {
      host.innerHTML = '<div class="empty" style="grid-column:1/-1">No goals yet. Create one to start saving with a purpose.</div>';
      return;
    }

    host.innerHTML = state.goals.map((g) => {
      const p = g.target > 0 ? Math.min(1, g.saved / g.target) : 0;
      const eta = goalETA(g);
      const days = g.deadline ? daysBetween(iso(today()), g.deadline) : null;
      return '<article class="goal-card">' +
        '<div class="goal-top"><div class="goal-name">' +
        '<span class="goal-emoji">' + esc(g.emoji || '🎯') + '</span>' +
        '<span><strong>' + esc(g.name) + '</strong>' +
        '<small>' + (g.deadline ? 'Target ' + prettyDate(g.deadline) + (days != null && days >= 0 ? ' · ' + days + ' days left' : ' · passed') : 'No deadline') + '</small>' +
        '</span></div>' +
        '<span class="badge ' + (p >= 1 ? 'ok' : '') + '">' + pct(p * 100) + '</span>' +
        '</div>' +
        '<div class="progress big"><span class="' + (p >= 1 ? '' : p >= 0.5 ? '' : 'warn') + '" style="width:' + (p * 100).toFixed(1) + '%"></span></div>' +
        '<div class="goal-figures"><span>Saved <strong>' + money(g.saved) + '</strong></span>' +
        '<span>Left <strong>' + money(Math.max(0, g.target - g.saved)) + '</strong></span></div>' +
        '<p class="muted small">' + esc(g.note || '') + '</p>' +
        '<p class="small ' + (eta.tone === 'ok' ? 'emerald' : eta.tone === 'warn' ? 'rose' : 'muted') + '">' + esc(eta.text) + '</p>' +
        '<div class="goal-actions">' +
        '<button class="btn btn-primary" type="button" data-contribute="' + g.id + '">Add money</button>' +
        '<button class="btn btn-ghost" type="button" data-editgoal="' + g.id + '">Edit</button>' +
        '<button class="btn btn-danger" type="button" data-delgoal="' + g.id + '">Delete</button>' +
        '</div></article>';
    }).join('');
  }

  function goalFormBody(g) {
    return '<div class="form-grid">' +
      '<label class="field field-full"><span>Goal name</span><input class="input" id="f-gname" type="text" value="' +
      (g ? esc(g.name) : '') + '" placeholder="e.g. Emergency fund"></label>' +
      '<label class="field"><span>Emoji</span><input class="input" id="f-gemoji" type="text" maxlength="4" value="' +
      (g ? esc(g.emoji || '🎯') : '🎯') + '"></label>' +
      '<label class="field"><span>Target amount</span><input class="input" id="f-gtarget" type="number" min="1" step="500" value="' +
      (g ? g.target : '') + '"></label>' +
      '<label class="field"><span>Already saved</span><input class="input" id="f-gsaved" type="number" min="0" step="500" value="' +
      (g ? g.saved : 0) + '"></label>' +
      '<label class="field"><span>Target date</span><input class="input" id="f-gdeadline" type="date" value="' +
      (g ? g.deadline || '' : '') + '"></label>' +
      '<label class="field field-full"><span>Note <span class="hint">(optional)</span></span><input class="input" id="f-gnote" type="text" value="' +
      (g ? esc(g.note || '') : '') + '" placeholder="Why this goal matters"></label>' +
      '</div>';
  }

  function wireGoalForm(g) {
    return function () {
      const scope = $('#modal-body');
      clearErrors(scope);
      const name = fieldValue(scope, 'f-gname');
      const target = numberFrom(scope, 'f-gtarget');
      const saved = numberFrom(scope, 'f-gsaved');
      let ok = true;
      if (!name) { markError(scope.querySelector('#f-gname'), 'Give your goal a name.'); ok = false; }
      if (!isFinite(target) || target <= 0) { markError(scope.querySelector('#f-gtarget'), 'Enter a target above zero.'); ok = false; }
      if (!isFinite(saved) || saved < 0) { markError(scope.querySelector('#f-gsaved'), 'Saved amount cannot be negative.'); ok = false; }
      if (!ok) return false;

      const payload = {
        name: name,
        emoji: fieldValue(scope, 'f-gemoji') || '🎯',
        target: Math.round(target),
        saved: Math.round(saved),
        deadline: fieldValue(scope, 'f-gdeadline'),
        note: fieldValue(scope, 'f-gnote')
      };

      if (g) { Object.assign(g, payload); commit('Goal updated.'); }
      else {
        payload.id = PW.newId('g');
        state.goals.push(payload);
        commit('Goal created.' + xpTag(addXp(XP.goal)));
      }
      return true;
    };
  }

  function contributeForm(g) {
    openModal({
      title: 'Add money to ' + g.name,
      body: '<div class="form-grid"><label class="field field-full"><span>Amount to add</span>' +
        '<input class="input" id="f-amount" type="number" min="1" step="100" placeholder="0"></label></div>' +
        '<p class="muted small">Saved so far: <strong>' + money(g.saved) + '</strong> of ' + money(g.target) + '.</p>',
      submitLabel: 'Add to goal'
    });
    onSubmit = function () {
      const scope = $('#modal-body');
      clearErrors(scope);
      const amount = numberFrom(scope, 'f-amount');
      if (!isFinite(amount) || amount <= 0) {
        markError(scope.querySelector('#f-amount'), 'Enter an amount above zero.');
        return false;
      }
      g.saved += Math.round(amount);
      ensureRewards().contributions.push({ date: iso(today()), amount: Math.round(amount), goal: g.name });
      commit('Added ' + money(amount) + ' to ' + g.name + '.' + xpTag(addXp(XP.contribute)));
      return true;
    };
  }

  /* ==========================================================================
     13. Render — bills
     ========================================================================== */

  function renderBills() {
    const key = monthKey(today());
    const inMonth = state.bills.filter((b) => keyOf(b.due) === key);
    const due = inMonth.reduce((a, b) => a + b.amount, 0);
    const paid = inMonth.filter((b) => b.status === 'paid').reduce((a, b) => a + b.amount, 0);
    setText('#bill-due', money(due));
    setText('#bill-paid', money(paid));
    setText('#bill-pending', money(due - paid));

    const host = $('#bill-list');
    const list = state.bills.slice().sort((a, b) => (a.due < b.due ? -1 : 1));
    if (!list.length) { host.innerHTML = emptyBox('No bills or subscriptions yet.'); return; }

    const t = today();
    host.innerHTML = list.map((b) => {
      const isPaid = b.status === 'paid';
      const days = daysBetween(iso(t), b.due);
      let when;
      if (isPaid) when = 'Paid';
      else if (days < 0) when = Math.abs(days) + ' days overdue';
      else if (days === 0) when = 'Due today';
      else if (days === 1) when = 'Due tomorrow';
      else when = 'Due in ' + days + ' days';

      const tone = isPaid ? 'ok' : days < 0 ? 'bad' : days <= 3 ? 'bad' : days <= 7 ? 'warn' : '';
      return '<div class="bill-row">' +
        '<span class="row-ic">' + PW.emojiOf(b.category) + '</span>' +
        '<span class="row-main"><strong>' + esc(b.name) + '</strong>' +
        '<small>' + shortDate(b.due) + ' · ' + esc(b.cycle || 'Monthly') + ' · ' + esc(b.category) + '</small></span>' +
        '<span class="badge ' + tone + '">' + esc(when) + '</span>' +
        '<span class="row-amt out">' + money(b.amount) + '</span>' +
        '<span class="table-actions">' +
        '<button class="mini-btn" type="button" data-togglebill="' + b.id + '" aria-label="' +
        (isPaid ? 'Mark as pending' : 'Mark as paid') + '"><svg class="ic"><use href="#i-' + (isPaid ? 'close' : 'check') + '"/></svg></button>' +
        '<button class="mini-btn" type="button" data-editbill="' + b.id + '" aria-label="Edit bill"><svg class="ic"><use href="#i-edit"/></svg></button>' +
        '<button class="mini-btn danger" type="button" data-delbill="' + b.id + '" aria-label="Delete bill"><svg class="ic"><use href="#i-trash"/></svg></button>' +
        '</span></div>';
    }).join('');
  }

  function billFormBody(b) {
    const cats = PW.expenseCategories();
    return '<div class="form-grid">' +
      '<label class="field field-full"><span>Bill or subscription name</span><input class="input" id="f-bname" type="text" value="' +
      (b ? esc(b.name) : '') + '" placeholder="e.g. Electricity bill"></label>' +
      '<label class="field"><span>Amount</span><input class="input" id="f-bamount" type="number" min="1" step="10" value="' +
      (b ? b.amount : '') + '"></label>' +
      '<label class="field"><span>Due date</span><input class="input" id="f-bdue" type="date" value="' +
      (b ? b.due : iso(today())) + '"></label>' +
      '<label class="field"><span>Category</span><select class="input" id="f-bcat">' +
      cats.map((c) => '<option value="' + esc(c.name) + '"' + (b && b.category === c.name ? ' selected' : '') + '>' + c.emoji + ' ' + esc(c.name) + '</option>').join('') +
      '</select></label>' +
      '<label class="field"><span>Repeats</span><select class="input" id="f-bcycle">' +
      ['Monthly', 'Quarterly', 'Yearly', 'One time'].map((c) => '<option' + (b && b.cycle === c ? ' selected' : '') + '>' + c + '</option>').join('') +
      '</select></label>' +
      '<label class="field"><span>Status</span><select class="input" id="f-bstatus">' +
      '<option value="pending"' + (b && b.status === 'pending' ? ' selected' : '') + '>Pending</option>' +
      '<option value="paid"' + (b && b.status === 'paid' ? ' selected' : '') + '>Paid</option>' +
      '</select></label>' +
      '</div>';
  }

  function wireBillForm(b) {
    return function () {
      const scope = $('#modal-body');
      clearErrors(scope);
      const name = fieldValue(scope, 'f-bname');
      const amount = numberFrom(scope, 'f-bamount');
      let ok = true;
      if (!name) { markError(scope.querySelector('#f-bname'), 'Give this bill a name.'); ok = false; }
      if (!isFinite(amount) || amount <= 0) { markError(scope.querySelector('#f-bamount'), 'Enter an amount above zero.'); ok = false; }
      if (!ok) return false;

      const payload = {
        name: name,
        amount: Math.round(amount),
        due: fieldValue(scope, 'f-bdue'),
        category: fieldValue(scope, 'f-bcat'),
        cycle: fieldValue(scope, 'f-bcycle'),
        status: fieldValue(scope, 'f-bstatus')
      };

      if (b) { Object.assign(b, payload); commit('Bill updated.'); }
      else { payload.id = PW.newId('b'); state.bills.push(payload); commit('Bill added.'); }
      return true;
    };
  }

  /* ==========================================================================
     14. Insights
     ========================================================================== */

  function buildInsights() {
    const out = [];
    const t = today();
    const thisKey = monthKey(t);
    const lastKey = addMonths(thisKey, -1);

    const thisMonthTx = state.transactions.filter((x) => keyOf(x.date) === thisKey);
    const lastMonthTx = state.transactions.filter((x) => keyOf(x.date) === lastKey);
    const now = totals(thisMonthTx);
    const before = totals(lastMonthTx);

    /* 1. Spending change */
    if (before.expense > 0 && now.expense > 0) {
      const change = ((now.expense - before.expense) / before.expense) * 100;
      if (change <= -5) {
        out.push({
          emoji: '📉', tone: 'good', title: 'Spending is down ' + pct(Math.abs(change)),
          text: 'You spent ' + money(now.expense) + ' this month against ' + money(before.expense) + ' last month. That is ' +
            money(before.expense - now.expense) + ' saved.'
        });
      } else if (change >= 5) {
        out.push({
          emoji: '📈', tone: 'bad', title: 'Spending is up ' + pct(change),
          text: 'You spent ' + money(now.expense) + ' this month against ' + money(before.expense) + ' last month — ' +
            money(now.expense - before.expense) + ' more.'
        });
      } else {
        out.push({
          emoji: '➖', tone: 'info', title: 'Spending is steady',
          text: 'This month is within 5% of last month (' + money(now.expense) + ' vs ' + money(before.expense) + ').'
        });
      }
    }

    /* 2. Biggest category */
    const cats = sortedCats(byCategory(thisMonthTx, 'expense'));
    if (cats.length && now.expense > 0) {
      const top = cats[0];
      const share = (top.value / now.expense) * 100;
      out.push({
        emoji: PW.emojiOf(top.name), tone: share > 45 ? 'warn' : 'info',
        title: top.name + ' is your biggest expense',
        text: money(top.value) + ' this month — ' + pct(share) + ' of everything you spent. ' +
          (share > 45 ? 'One category this large is worth a closer look.' : 'That is a reasonable share.')
      });
    }

    /* 3. Category that grew most */
    const nowCats = byCategory(thisMonthTx, 'expense');
    const beforeCats = byCategory(lastMonthTx, 'expense');
    let worst = null;
    Object.keys(nowCats).forEach((name) => {
      const a = nowCats[name], b2 = beforeCats[name] || 0;
      if (b2 < 200) return;
      const growth = (a - b2) / b2;
      if (growth > 0.1 && (!worst || growth > worst.growth)) worst = { name: name, growth: growth, a: a, b: b2 };
    });
    if (worst) {
      out.push({
        emoji: '⚠️', tone: 'warn', title: worst.name + ' went up ' + pct(worst.growth * 100),
        text: worst.name + ' rose from ' + money(worst.b) + ' to ' + money(worst.a) + ' compared with last month.'
      });
    }

    /* 4. Budget */
    const budget = state.prefs.monthlyBudget || 0;
    if (budget > 0) {
      const used = now.expense / budget;
      const left = budget - now.expense;
      if (used >= 1) {
        out.push({
          emoji: '🚨', tone: 'bad', title: 'You are over budget',
          text: 'Spending is ' + money(-left) + ' past your ' + money(budget) + ' monthly budget. Review the Budget Planner for the categories under pressure.'
        });
      } else {
        out.push({
          emoji: '🎯', tone: used >= 0.8 ? 'warn' : 'good', title: 'Budget used: ' + pct(used * 100),
          text: 'You have ' + money(left) + ' left of your ' + money(budget) + ' budget this month.' +
            (used >= 0.8 ? ' That is tight — go easy on the flexible categories.' : '')
        });
      }
    }

    /* 5. Savings rate */
    if (now.income > 0) {
      const rate = (now.net / now.income) * 100;
      out.push({
        emoji: rate >= 20 ? '🏆' : rate > 0 ? '👍' : '🔻',
        tone: rate >= 20 ? 'good' : rate > 0 ? 'info' : 'bad',
        title: 'Savings rate ' + pct(rate),
        text: 'You kept ' + money(now.net) + ' of your ' + money(now.income) + ' income this month. ' +
          (rate >= 20 ? 'That is above the 20% mark most planners suggest.' : 'Try to push this towards 20%.')
      });
    }

    /* 6. Daily average */
    const rb = rangeBounds();
    const elapsed = Math.max(1, Math.min(
      daysBetween(rb.from, rb.to) + 1,
      daysBetween(rb.from, iso(t)) + 1
    ));
    const avg = now.expense / elapsed;
    const busiest = thisMonthTx.filter((x) => x.type === 'expense')
      .reduce((acc, x) => { acc[x.date] = (acc[x.date] || 0) + x.amount; return acc; }, {});
    const busiestDay = Object.keys(busiest).sort((a, b) => busiest[b] - busiest[a])[0];
    out.push({
      emoji: '📅', tone: 'info',
      title: 'About ' + money(avg) + ' a day',
      text: 'That is ' + money(now.expense) + ' spread across the ' + elapsed + ' day' + (elapsed === 1 ? '' : 's') +
        ' in this range.' + (busiestDay
          ? ' Your heaviest day was ' + prettyDate(busiestDay) + ' at ' + money(busiest[busiestDay]) + '.'
          : '')
    });

    /* 7. Upcoming bills */
    const upcoming = state.bills.filter((b) => b.status !== 'paid' && b.due >= iso(t));
    if (upcoming.length) {
      const sum = upcoming.reduce((a, b) => a + b.amount, 0);
      const next = upcoming.sort((a, b) => (a.due < b.due ? -1 : 1))[0];
      out.push({
        emoji: '🧾', tone: 'info', title: money(sum) + ' in upcoming bills',
        text: upcoming.length + ' bill' + (upcoming.length === 1 ? '' : 's') + ' still to pay. Next is ' + next.name +
          ' (' + money(next.amount) + ') on ' + prettyDate(next.due) + '.'
      });
    }

    /* 8. Subscriptions */
    const subs = state.bills.filter((b) => b.cycle === 'Monthly' && /netflix|spotify|prime|subscription|premium/i.test(b.name));
    if (subs.length) {
      const sum = subs.reduce((a, b) => a + b.amount, 0);
      out.push({
        emoji: '🔁', tone: 'info', title: 'Subscriptions cost ' + money(sum) + '/month',
        text: subs.map((s) => s.name + ' ' + money(s.amount)).join(', ') + '. That is ' + money(sum * 12) + ' a year.'
      });
    }

    /* 9. Largest single expense */
    const big = thisMonthTx.filter((x) => x.type === 'expense').sort((a, b) => b.amount - a.amount)[0];
    if (big) {
      out.push({
        emoji: '💸', tone: 'info', title: 'Largest single expense',
        text: big.name + ' — ' + money(big.amount) + ' on ' + prettyDate(big.date) + '.'
      });
    }

    /* 10. Goals */
    if (state.goals.length) {
      const g = state.goals.slice().sort((a, b) => (b.saved / b.target) - (a.saved / a.target))[0];
      const p = (g.saved / g.target) * 100;
      out.push({
        emoji: g.emoji || '🎯', tone: p >= 50 ? 'good' : 'info', title: g.name + ' is ' + pct(p) + ' funded',
        text: money(g.saved) + ' of ' + money(g.target) + ' saved. ' + goalETA(g).text + '.'
      });
    }

    /* 11. Top payment method */
    const methods = {};
    thisMonthTx.filter((x) => x.type === 'expense').forEach((x) => {
      methods[x.method || 'Other'] = (methods[x.method || 'Other'] || 0) + x.amount;
    });
    const mKeys = Object.keys(methods).sort((a, b) => methods[b] - methods[a]);
    if (mKeys.length) {
      out.push({
        emoji: '💳', tone: 'info', title: 'You pay mostly by ' + mKeys[0],
        text: money(methods[mKeys[0]]) + ' of this month’s spending went through ' + mKeys[0] + '.'
      });
    }

    return out;
  }

  function renderInsights() {
    const host = $('#insight-grid');
    const items = buildInsights();
    host.innerHTML = items.map(insightHTML).join('') || emptyBox('No data to analyse yet.');
  }

  /* ==========================================================================
     15. Render — settings
     ========================================================================== */

  function renderSettings() {
    setText('#side-name', state.profile.name || 'PennyWise user');
    setText('#side-email', state.profile.email || 'you@example.com');
    const glyph = state.profile.avatar || (state.profile.name || 'P').trim().charAt(0).toUpperCase();
    setText('#side-avatar', glyph);
    setText('#top-avatar', glyph);

    const n = $('#set-name'); if (document.activeElement !== n) n.value = state.profile.name || '';
    const e = $('#set-email'); if (document.activeElement !== e) e.value = state.profile.email || '';
    const i = $('#set-income'); if (document.activeElement !== i) i.value = state.profile.monthlyIncome || '';
    const c = $('#set-currency'); if (document.activeElement !== c) c.value = state.prefs.currency;
    const bg = $('#set-budget'); if (document.activeElement !== bg) bg.value = state.prefs.monthlyBudget || '';

    setText('#set-meta', state.transactions.length + ' transactions · ' + state.goals.length + ' goals · ' +
      state.bills.length + ' bills · saved in this browser only.');

    const accentRow = $('#accent-picker');
    if (accentRow) accentRow.innerHTML = PW.ACCENTS.map((a) =>
      '<button class="swatch-btn" type="button" data-accent="' + a.id + '" aria-pressed="' +
      (state.prefs.accent === a.id) + '" aria-label="' + esc(a.name) + ' accent" title="' + esc(a.name) +
      '" style="background:' + a.bright + '">' + a.emoji + '</button>').join('');

    const avatarRow = $('#avatar-picker');
    if (avatarRow) avatarRow.innerHTML = PW.AVATARS.map((e) =>
      '<button class="emoji-btn" type="button" data-avatar="' + e + '" aria-pressed="' +
      ((state.profile.avatar || '🙂') === e) + '" aria-label="Avatar ' + e + '">' + e + '</button>').join('');

    const funSwitch = $('#set-fun');
    if (funSwitch) funSwitch.setAttribute('aria-checked', state.prefs.funMode === false ? 'false' : 'true');
  }

  /* ==========================================================================
     15b. Rewards — levels, streaks, quests, badges and the mascot
     ========================================================================== */

  const XP = { tx: 10, budget: 15, goal: 25, contribute: 15, bill: 10, export: 20, badge: 30 };

  const LEVELS = [
    { n: 1, name: 'Pocket Change', xp: 0 },
    { n: 2, name: 'Coin Collector', xp: 150 },
    { n: 3, name: 'Note Hoarder', xp: 400 },
    { n: 4, name: 'Budget Rookie', xp: 750 },
    { n: 5, name: 'Money Ninja', xp: 1200 },
    { n: 6, name: 'Savings Star', xp: 1800 },
    { n: 7, name: 'Cash Wizard', xp: 2600 },
    { n: 8, name: 'Penny Tycoon', xp: 3600 },
    { n: 9, name: 'Money Legend', xp: 5000 }
  ];

  function ensureRewards() {
    const r = state.rewards || (state.rewards = {});
    if (typeof r.xp !== 'number' || !isFinite(r.xp)) r.xp = 0;
    if (!r.badges) r.badges = {};
    if (!r.quests) r.quests = {};
    if (!Array.isArray(r.contributions)) r.contributions = [];
    if (!r.counts) r.counts = {};
    if (typeof r.counts.exports !== 'number') r.counts.exports = 0;
    if (typeof r.counts.styles !== 'number') r.counts.styles = 0;
    return r;
  }

  function levelFor(xp) {
    const points = Math.max(0, Math.round(xp || 0));
    let i = 0;
    while (i + 1 < LEVELS.length && points >= LEVELS[i + 1].xp) i++;
    const here = LEVELS[i];
    const next = LEVELS[i + 1] || null;
    return {
      level: here.n,
      name: here.name,
      xp: points,
      next: next,
      toNext: next ? Math.max(0, next.xp - points) : 0,
      progress: next ? Math.min(1, (points - here.xp) / (next.xp - here.xp)) : 1
    };
  }

  function addXp(n) {
    if (!n) return 0;
    ensureRewards().xp = Math.max(0, ensureRewards().xp + n);
    return n;
  }

  // " +10 XP" on a toast, or nothing at all when the fun layer is switched off.
  function xpTag(n) { return n && state.prefs.funMode !== false ? ' +' + n + ' XP' : ''; }

  function addDays(date, n) {
    const d = new Date(date.getTime());
    d.setDate(d.getDate() + n);
    return d;
  }

  function streakDays() {
    const seen = {};
    state.transactions.forEach((x) => { seen[x.date] = true; });
    let cursor = today();
    if (!seen[iso(cursor)]) cursor = addDays(cursor, -1);
    let n = 0;
    while (seen[iso(cursor)] && n < 500) { n++; cursor = addDays(cursor, -1); }
    return n;
  }

  function monthStats() {
    const t = today();
    const key = monthKey(t);
    const rows = state.transactions.filter((x) => keyOf(x.date) === key);
    const m = totals(rows);
    const budget = state.prefs.monthlyBudget || 0;
    const names = Object.keys(state.categoryBudgets || {});
    const over = names.filter((name) => {
      const limit = state.categoryBudgets[name];
      if (!(limit > 0)) return false;
      const spent = rows.filter((x) => x.type === 'expense' && x.category === name)
        .reduce((a, x) => a + x.amount, 0);
      return spent > limit;
    });
    const contributed = ensureRewards().contributions
      .filter((c) => keyOf(c.date) === key)
      .reduce((a, c) => a + c.amount, 0);
    const bills = state.bills.filter((b) => keyOf(b.due) === key);
    return {
      t: t, key: key, rows: rows, m: m, budget: budget,
      used: budget > 0 ? m.expense / budget : 0,
      over: over, contributed: contributed, bills: bills,
      budgetCount: names.length
    };
  }

  function moneyVibe(s) {
    if (s.budget <= 0) return { emoji: '🎈', label: 'No Budget Yet', tone: 'info' };
    if (s.used > 1) return { emoji: '🔥', label: 'Over Budget', tone: 'bad' };
    if (s.used >= 0.9) return { emoji: '😬', label: 'Tight Month', tone: 'warn' };
    if (s.used >= 0.8) return { emoji: '👀', label: 'Watch It', tone: 'warn' };
    if (s.used <= 0.5) return { emoji: '😎', label: 'Chill Saver', tone: 'ok' };
    return { emoji: '🙂', label: 'Getting There', tone: 'ok' };
  }

  function mascotFor(s, streak) {
    const left = Math.max(0, s.budget - s.m.expense);
    if (s.budget <= 0) return {
      face: '🎈', mood: 'Hey there!',
      say: 'Set a monthly budget in Budget Planner and I can tell you how you are doing.'
    };
    if (s.used > 1) return {
      face: '😰', mood: 'Over budget!',
      say: 'You spent ' + money(s.m.expense) + ' but your budget is ' + money(s.budget) +
        '. That is ' + money(s.m.expense - s.budget) + ' too much. Drop one small thing this week.'
    };
    if (s.used >= 0.9) return {
      face: '😬', mood: 'Nearly at the limit',
      say: 'Only ' + money(left) + ' left of your ' + money(s.budget) + ' budget. Go slow for a few days.'
    };
    if (s.used >= 0.8) return {
      face: '👀', mood: 'Watch it',
      say: money(left) + ' left this month. Still fine, but keep half an eye on it.'
    };
    if (streak >= 7) return {
      face: '🤩', mood: streak + '-day streak!',
      say: 'You logged your money ' + streak + ' days in a row. That is the hard part done. ' +
        money(left) + ' of budget still free.'
    };
    if (s.m.net > 0) return {
      face: '😎', mood: 'Money is growing',
      say: 'You kept ' + money(s.m.net) + ' this month, and ' + money(left) + ' of budget is still free.'
    };
    return {
      face: '🙂', mood: 'Hey there!',
      say: 'Add a transaction and I will start telling you things about your money.'
    };
  }

  function quests() {
    const s = monthStats();
    const paid = s.bills.filter((b) => b.status === 'paid').length;
    const catsTotal = Math.max(1, s.budgetCount);
    const out = [
      { id: 'q-log', emoji: '✍️', name: 'Log 8 transactions this month',
        value: s.rows.length, target: 8, xp: 40, key: s.key,
        note: s.rows.length >= 8 ? 'Done and dusted' : (8 - s.rows.length) + ' to go' },
      { id: 'q-cats', emoji: '🧊', name: 'Keep every category inside its limit',
        value: Math.max(0, catsTotal - s.over.length), target: catsTotal, xp: 60, key: s.key,
        note: !s.budgetCount ? 'Set some category budgets first'
          : (s.over.length ? s.over.join(', ') + ' over the limit' : 'Every category is fine') },
      { id: 'q-bills', emoji: '🏦', name: 'Pay every bill this month',
        value: paid, target: Math.max(1, s.bills.length), xp: 50, key: s.key,
        note: !s.bills.length ? 'No bills due this month'
          : (s.bills.length - paid ? (s.bills.length - paid) + ' still pending' : 'All paid') },
      { id: 'q-save', emoji: '💰', name: 'Add ' + money(1000) + ' to a savings goal',
        value: Math.min(s.contributed, 1000), target: 1000, xp: 50, key: s.key,
        note: s.contributed >= 1000 ? 'Goal topped up' : money(1000 - s.contributed) + ' to go' }
    ];
    return out.map((q) => Object.assign(q, {
      done: q.value >= q.target,
      progress: Math.min(1, q.value / q.target)
    }));
  }

  function badgeList() {
    const s = monthStats();
    const streak = streakDays();
    const counts = ensureRewards().counts;
    const halfway = state.goals.filter((g) => g.target > 0 && g.saved >= g.target * 0.5).length;
    const paid = s.bills.filter((b) => b.status === 'paid').length;
    return [
      { id: 'b-tx', emoji: '💸', name: 'Spender Tracker', desc: 'Log 50 transactions',
        done: state.transactions.length >= 50, sub: state.transactions.length + ' / 50' },
      { id: 'b-goals', emoji: '🎯', name: 'Goal Getter', desc: 'Have 3 savings goals',
        done: state.goals.length >= 3, sub: state.goals.length + ' / 3' },
      { id: 'b-streak', emoji: '🔥', name: 'Week Warrior', desc: 'Log 7 days in a row',
        done: streak >= 7, sub: streak + ' / 7 days' },
      { id: 'b-budget', emoji: '🧊', name: 'Cool Under Budget', desc: 'Spend less than your monthly budget',
        done: s.budget > 0 && s.m.expense <= s.budget,
        sub: s.budget > 0 ? pct(s.used * 100) + ' used' : 'Set a budget first' },
      { id: 'b-bills', emoji: '🏦', name: 'Bill Boss', desc: 'Pay every bill in a month',
        done: s.bills.length > 0 && paid === s.bills.length, sub: paid + ' / ' + s.bills.length + ' paid' },
      { id: 'b-half', emoji: '💰', name: 'Halfway Hero', desc: 'Get a goal past 50%',
        done: halfway > 0, sub: halfway ? halfway + ' goal' + (halfway === 1 ? '' : 's') + ' halfway' : 'Keep saving' },
      { id: 'b-csv', emoji: '📤', name: 'Report Card', desc: 'Download a CSV report',
        done: counts.exports > 0, sub: counts.exports > 0 ? 'Downloaded' : 'Not yet' },
      { id: 'b-style', emoji: '🎨', name: 'Own Style', desc: 'Pick your own accent colour',
        done: counts.styles > 0, sub: counts.styles > 0 ? 'Nice choice' : 'Try the swatches in Settings' }
    ];
  }

  function rewardSignature() {
    return Object.keys(ensureRewards().badges).length + ':' + quests().filter((q) => q.done).length;
  }

  // Marks whatever is already true without paying XP or firing confetti — used on
  // the very first load and after a reset, so the app opens calm.
  function silentSync() {
    const r = ensureRewards();
    badgeList().forEach((b) => { if (b.done && !r.badges[b.id]) r.badges[b.id] = iso(today()); });
    quests().forEach((q) => { if (q.done && r.quests[q.id] !== q.key) r.quests[q.id] = q.key; });
    r.level = levelFor(r.xp).level;
    r.seen = rewardSignature();
    PW.save(state);
  }

  function checkRewards() {
    const r = ensureRewards();
    const events = [];
    const xpBefore = r.xp;

    badgeList().forEach((b) => {
      if (b.done && !r.badges[b.id]) {
        r.badges[b.id] = iso(today());
        r.xp += XP.badge;
        events.push({ emoji: b.emoji, title: 'Badge unlocked — ' + b.name, text: b.desc });
      }
    });

    quests().forEach((q) => {
      if (q.done && r.quests[q.id] !== q.key) {
        r.quests[q.id] = q.key;
        r.xp += q.xp;
        events.push({ emoji: q.emoji, title: 'Quest done — ' + q.name, text: '+' + q.xp + ' XP' });
      }
    });

    const after = levelFor(r.xp);
    if (typeof r.level !== 'number') {
      r.level = after.level;
    } else if (after.level > r.level) {
      r.level = after.level;
      events.push({
        emoji: '🎉', title: 'Level ' + after.level + ' — ' + after.name,
        text: 'You went up a level!', level: after.level, name: after.name
      });
    } else {
      r.level = after.level;
    }
    return events;
  }

  function burstConfetti(count) {
    if (window.__PW_NO_ANIM || typeof requestAnimationFrame !== 'function') return;
    const theme = state.prefs.theme === 'dark' ? 'dark' : 'light';
    const colors = [PW.accent(state.prefs.accent).bright].concat(PW.SLOTS[theme]);
    const box = document.createElement('div');
    box.className = 'confetti';
    box.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < count; i++) {
      const piece = document.createElement('i');
      piece.className = 'confetti-piece';
      piece.style.left = (Math.random() * 100).toFixed(2) + 'vw';
      piece.style.background = colors[i % colors.length];
      piece.style.animationDuration = (1.5 + Math.random() * 1.5).toFixed(2) + 's';
      piece.style.animationDelay = (Math.random() * 0.45).toFixed(2) + 's';
      box.appendChild(piece);
    }
    document.body.appendChild(box);
    setTimeout(() => { if (box.parentNode) box.parentNode.removeChild(box); }, 3600);
  }

  function showLevelUp(ev) {
    let node = $('#levelup');
    if (!node) {
      node = document.createElement('div');
      node.id = 'levelup';
      node.className = 'levelup';
      node.setAttribute('role', 'status');
      document.body.appendChild(node);
    }
    node.innerHTML = '<svg class="ic"><use href="#i-trophy"/></svg><span>Level ' + ev.level +
      ' — ' + esc(ev.name) + '<small>' + esc(ev.text) + '</small></span>';
    node.classList.add('show');
    clearTimeout(node._timer);
    node._timer = setTimeout(() => node.classList.remove('show'), 3800);
  }

  function celebrate(events) {
    if (!events.length) return;
    const levelUp = events.filter((e) => e.level).pop();
    const first = levelUp || events[0];
    if (levelUp) showLevelUp(levelUp);
    burstConfetti(levelUp ? 90 : 34);
    setTimeout(() => toast(first.emoji + ' ' + first.title), 900);
  }

  function questHTML(q) {
    return '<div class="quest' + (q.done ? ' done' : '') + '">' +
      '<div class="quest-top">' +
        '<span class="quest-emoji">' + q.emoji + '</span>' +
        '<span class="quest-name">' + esc(q.name) + '</span>' +
        '<span class="quest-reward">' + (q.done ? '✓ ' : '') + '+' + q.xp + ' XP</span>' +
      '</div>' +
      '<div class="progress"><span style="width:' + (q.progress * 100).toFixed(1) + '%"></span></div>' +
      (q.note ? '<p class="quest-note">' + esc(q.note) + '</p>' : '') +
    '</div>';
  }

  function badgeHTML(b) {
    const got = !!ensureRewards().badges[b.id];
    return '<div class="badge-item ' + (got ? 'unlocked' : 'locked') + '">' +
      '<span class="badge-emoji">' + b.emoji + '</span>' +
      '<span class="badge-text"><strong>' + esc(b.name) + '</strong>' +
      '<small>' + esc(got ? b.desc : b.desc + ' · ' + b.sub) + '</small></span>' +
    '</div>';
  }

  function renderRewards() {
    const r = ensureRewards();
    const s = monthStats();
    const lv = levelFor(r.xp);
    const streak = streakDays();
    const vibe = moneyVibe(s);
    const list = quests();
    const badges = badgeList();
    const gotBadges = badges.filter((b) => r.badges[b.id]).length;
    const doneQuests = list.filter((q) => q.done).length;

    document.body.classList.toggle('fun-off', state.prefs.funMode === false);

    // Sidebar level chip
    setText('#side-level', String(lv.level));
    setText('#side-level-name', lv.name);
    setText('#side-level-xp', lv.xp.toLocaleString('en-IN') + ' XP');
    const sideBar = $('#side-level-bar');
    if (sideBar) sideBar.style.width = (lv.progress * 100).toFixed(1) + '%';

    // Rewards page
    setText('#rw-level', String(lv.level));
    setText('#rw-level-name', lv.name);
    setText('#rw-level-next', lv.next
      ? lv.toNext.toLocaleString('en-IN') + ' XP to ' + lv.next.name
      : 'Top level reached. You are a legend.');
    const lvBar = $('#rw-level-bar');
    if (lvBar) lvBar.style.width = (lv.progress * 100).toFixed(1) + '%';
    setText('#rw-xp', lv.xp.toLocaleString('en-IN') + ' XP earned');

    setText('#rw-streak', streak + (streak === 1 ? ' day' : ' days'));
    setText('#rw-streak-sub', streak >= 7
      ? streak + ' days in a row — do not break it 🔥'
      : 'Log something every day to grow it 🔥');

    setText('#rw-vibe', vibe.emoji + ' ' + vibe.label);
    setText('#rw-vibe-sub', s.budget > 0
      ? pct(s.used * 100) + ' of your ' + money(s.budget) + ' budget used this month.'
      : 'Set a monthly budget in Budget Planner to unlock this.');

    setText('#rw-quest-count', doneQuests + ' / ' + list.length);
    setText('#rw-badge-count', gotBadges + ' / ' + badges.length);
    setHTML('#quest-list', list.map(questHTML).join(''));
    setHTML('#badge-grid', badges.map(badgeHTML).join(''));

    // Dashboard fun row
    const m = mascotFor(s, streak);
    setText('#mascot-face', m.face);
    setText('#mascot-mood', m.mood);
    setText('#mascot-say', m.say);
    setText('#chip-level span', 'Level ' + lv.level + ' · ' + lv.name);
    setText('#chip-streak span', streak + '-day streak');
    setText('#chip-vibe', vibe.emoji + ' ' + vibe.label);
    const streakChip = $('#chip-streak');
    if (streakChip) streakChip.classList.toggle('is-hot', streak >= 7);
    setHTML('#dash-quests', list.map(questHTML).join(''));

    // Little dot on the Rewards tab when something new is waiting.
    const dot = $('#nav-rewards-dot');
    if (dot) dot.hidden = state.prefs.funMode === false || r.seen === rewardSignature();
  }

  // Count a KPI up to its new value. Only runs for changes the user just made.
  const lastKpi = {};
  function kpi(sel, value, animate) {
    const node = $(sel);
    if (!node) return;
    const prev = lastKpi[sel];
    lastKpi[sel] = value;
    const show = (v) => money(Math.round(v));
    if (node._raf) { cancelAnimationFrame(node._raf); node._raf = 0; }
    if (!animate || prev === undefined || prev === value || window.__PW_NO_ANIM ||
        typeof requestAnimationFrame !== 'function' || !isActive('dashboard')) {
      node.textContent = show(value);
      return;
    }
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / 620);
      node.textContent = show(prev + (value - prev) * (1 - Math.pow(1 - p, 3)));
      node._raf = p < 1 ? requestAnimationFrame(step) : 0;
    };
    node._raf = requestAnimationFrame(step);
  }

  /* ==========================================================================
     16. Charts for the active view
     ========================================================================== */

  function renderCharts() {
    const theme = state.prefs.theme === 'dark' ? 'dark' : 'light';
    const b = rangeBounds();
    const list = scoped();
    const fmt = (v) => money(v);
    const cur = currencyInfo().symbol;

    if (isActive('dashboard')) {
      const months = dataMonths().slice(-6);

      // Income vs expenses, grouped bars, one axis.
      PWCharts.bars($('#chart-income-expense'), {
        groups: months.map((k) => {
          const t = totals(state.transactions.filter((x) => keyOf(x.date) === k));
          return { label: MONTHS[Number(k.slice(5, 7)) - 1], values: [t.income, t.expense] };
        }),
        series: [
          { name: 'Income', color: PW.SLOTS[theme][2] },
          { name: 'Expenses', color: PW.SLOTS[theme][1] }
        ],
        fmt: fmt, currency: cur, height: 250,
        ariaLabel: 'Income versus expenses by month',
        emptyText: 'No history yet.'
      });

      // Monthly expense trend — single series, so the title names it.
      PWCharts.line($('#chart-trend'), {
        labels: months.map((k) => MONTHS[Number(k.slice(5, 7)) - 1]),
        series: [{
          name: 'Expenses',
          color: PW.SLOTS[theme][0],
          values: months.map((k) => totals(state.transactions.filter((x) => keyOf(x.date) === k)).expense)
        }],
        fmt: fmt, currency: cur, height: 250,
        ariaLabel: 'Monthly expense trend',
        emptyText: 'No history yet.'
      });

      // Category donut, six slices at most.
      const cats = sortedCats(byCategory(list, 'expense'));
      const top = cats.slice(0, 5);
      const rest = cats.slice(5).reduce((a, c) => a + c.value, 0);
      const data = top.map((c) => ({ label: c.name, value: c.value, color: PW.colorOf(c.name, theme) }));
      if (rest > 0) data.push({ label: 'Other', value: rest, color: PW.OTHER_COLOR[theme] });

      PWCharts.donut($('#chart-category'), {
        data: data, fmt: fmt, height: 250,
        centerLabel: 'total spent', centerValue: money(totals(list).expense),
        ariaLabel: 'Spending by category',
        emptyText: 'No spending in this range yet.'
      });
    }

    if (isActive('analytics')) {
      renderAnalyticsCharts(list, sortedCats(byCategory(list, 'expense')));
    }
  }

  /* ==========================================================================
     17. CSV export
     ========================================================================== */

  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function exportCSV() {
    const b = rangeBounds();
    const list = filteredTransactions();
    if (!list.length) { toast('Nothing to export in this range.'); return; }

    const t = totals(list);
    const lines = [];
    lines.push(['PennyWise expense report'].map(csvCell).join(','));
    lines.push(['Period', b.label].map(csvCell).join(','));
    lines.push(['From', b.from, 'To', b.to].map(csvCell).join(','));
    lines.push(['Generated on', iso(today())].map(csvCell).join(','));
    lines.push('');
    lines.push(['Date', 'Name', 'Type', 'Category', 'Payment method', 'Amount', 'Notes'].map(csvCell).join(','));
    list.forEach((x) => {
      lines.push([x.date, x.name, x.type, x.category, x.method, x.amount, x.notes].map(csvCell).join(','));
    });
    lines.push('');
    lines.push(['Total income', t.income].map(csvCell).join(','));
    lines.push(['Total expenses', t.expense].map(csvCell).join(','));
    lines.push(['Net saved', t.net].map(csvCell).join(','));

    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pennywise-' + b.from.slice(0, 7) + (b.to.slice(0, 7) !== b.from.slice(0, 7) ? '-to-' + b.to.slice(0, 7) : '') + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    ensureRewards().counts.exports += 1;
    commit('CSV downloaded (' + list.length + ' rows).' + xpTag(addXp(XP.export)));
  }

  /* ==========================================================================
     18. Render everything
     ========================================================================== */

  function renderAll() {
    applyAccent();
    renderDashboard();
    renderTransactions();
    renderBudget();
    renderAnalytics();
    renderGoals();
    renderBills();
    renderInsights();
    renderSettings();
    renderRewards();
    renderCharts();
  }

  /* ==========================================================================
     19. Events
     ========================================================================== */

  function bind() {
    // Navigation
    $$('.nav-item').forEach((btn) => btn.addEventListener('click', () => setView(btn.dataset.nav)));
    $$('[data-goto]').forEach((btn) => btn.addEventListener('click', () => setView(btn.dataset.goto)));

    $('#menu-btn').addEventListener('click', () => {
      const open = $('#sidebar').classList.contains('is-open');
      open ? closeDrawer() : openDrawer();
    });
    $('#scrim').addEventListener('click', closeDrawer);

    // Theme
    $('#theme-btn').addEventListener('click', toggleTheme);

    // Global date range
    $('#range-select').addEventListener('change', (e) => {
      ui.range = e.target.value;
      renderAll();
    });

    // Export
    $('#export-top').addEventListener('click', exportCSV);
    $('#tx-export').addEventListener('click', exportCSV);
    $('#set-export').addEventListener('click', exportCSV);

    // Transactions
    $('#tx-add').addEventListener('click', addTransaction);
    $('#tx-search').addEventListener('input', (e) => { ui.tx.search = e.target.value; renderTransactions(); });
    $('#tx-type').addEventListener('change', (e) => { ui.tx.type = e.target.value; renderTransactions(); });
    $('#tx-category').addEventListener('change', (e) => { ui.tx.category = e.target.value; renderTransactions(); });
    $('#tx-sort').addEventListener('change', (e) => { ui.tx.sort = e.target.value; renderTransactions(); });
    $('#tx-clear').addEventListener('click', () => {
      ui.tx = { search: '', type: 'all', category: 'all', sort: 'date-desc' };
      $('#tx-search').value = '';
      $('#tx-type').value = 'all';
      $('#tx-sort').value = 'date-desc';
      renderTransactions();
      toast('Filters cleared.');
    });

    // Edit / delete (event delegation)
    document.addEventListener('click', (e) => {
      const edit = e.target.closest('[data-edit]');
      if (edit) { editTransaction(edit.dataset.edit); return; }
      const del = e.target.closest('[data-del]');
      if (del) { deleteTransaction(del.dataset.del); return; }

      const cb = e.target.closest('[data-editbudget]');
      if (cb) { openBudgetForm(cb.dataset.editbudget, state.categoryBudgets[cb.dataset.editbudget]); return; }
      const db = e.target.closest('[data-delbudget]');
      if (db) {
        const name = db.dataset.delbudget;
        confirmModal('Remove budget', 'Remove the budget for ' + name + '?', 'Remove', () => {
          delete state.categoryBudgets[name];
          commit('Budget removed.');
          return true;
        });
        return;
      }

      const eg = e.target.closest('[data-editgoal]');
      if (eg) {
        const g = state.goals.find((x) => x.id === eg.dataset.editgoal);
        if (g) { openModal({ title: 'Edit goal', body: goalFormBody(g), submitLabel: 'Save goal' }); onSubmit = wireGoalForm(g); }
        return;
      }
      const dg = e.target.closest('[data-delgoal]');
      if (dg) {
        const g = state.goals.find((x) => x.id === dg.dataset.delgoal);
        if (!g) return;
        confirmModal('Delete goal', 'Delete "' + g.name + '"? This cannot be undone.', 'Delete', () => {
          state.goals = state.goals.filter((x) => x.id !== g.id);
          commit('Goal deleted.');
          return true;
        });
        return;
      }
      const cg = e.target.closest('[data-contribute]');
      if (cg) {
        const g = state.goals.find((x) => x.id === cg.dataset.contribute);
        if (g) contributeForm(g);
        return;
      }

      const tb = e.target.closest('[data-togglebill]');
      if (tb) {
        const b = state.bills.find((x) => x.id === tb.dataset.togglebill);
        if (!b) return;
        const wasPending = b.status === 'pending';
        b.status = wasPending ? 'paid' : 'pending';
        commit(b.name + ' marked ' + b.status + '.' + xpTag(wasPending ? addXp(XP.bill) : 0));
        return;
      }
      const eb = e.target.closest('[data-editbill]');
      if (eb) {
        const b = state.bills.find((x) => x.id === eb.dataset.editbill);
        if (b) { openModal({ title: 'Edit bill', body: billFormBody(b), submitLabel: 'Save bill' }); onSubmit = wireBillForm(b); }
        return;
      }
      const dbill = e.target.closest('[data-delbill]');
      if (dbill) {
        const b = state.bills.find((x) => x.id === dbill.dataset.delbill);
        if (!b) return;
        confirmModal('Delete bill', 'Delete "' + b.name + '"?', 'Delete', () => {
          state.bills = state.bills.filter((x) => x.id !== b.id);
          commit('Bill deleted.');
          return true;
        });
        return;
      }

      const close = e.target.closest('[data-close]');
      if (close) { closeModal(); }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.hidden) closeModal();
    });

    // Budget planner
    $('#budget-save').addEventListener('click', () => {
      const input = $('#budget-total');
      const value = parseFloat(input.value);
      if (!isFinite(value) || value < 0) {
        input.classList.add('is-error');
        toast('Enter a monthly budget of zero or more.');
        return;
      }
      input.classList.remove('is-error');
      state.prefs.monthlyBudget = Math.round(value);
      commit('Monthly budget saved.');
    });
    $('#cat-budget-add').addEventListener('click', () => openBudgetForm(null, null));

    // Analytics granularity
    $$('#analytics-range .seg').forEach((btn) => btn.addEventListener('click', () => {
      ui.agg = btn.dataset.agg;
      $$('#analytics-range .seg').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderAnalytics();
    }));

    // Goals
    $('#goal-add').addEventListener('click', () => {
      openModal({ title: 'New savings goal', body: goalFormBody(null), submitLabel: 'Create goal' });
      onSubmit = wireGoalForm(null);
    });

    // Bills
    $('#bill-add').addEventListener('click', () => {
      openModal({ title: 'Add bill or subscription', body: billFormBody(null), submitLabel: 'Add bill' });
      onSubmit = wireBillForm(null);
    });

    // Insights
    $('#insights-refresh').addEventListener('click', () => {
      renderInsights();
      renderDashInsights();
      toast('Insights refreshed from your latest data.');
    });

    // Settings
    $('#set-save').addEventListener('click', () => {
      const scope = $('#view-settings');
      clearErrors(scope);
      const name = $('#set-name').value.trim();
      const email = $('#set-email').value.trim();
      const income = parseFloat($('#set-income').value);
      let ok = true;
      if (!name) { markError($('#set-name'), 'Please add your name.'); ok = false; }
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { markError($('#set-email'), 'That email does not look right.'); ok = false; }
      if (!ok) return;
      state.profile.name = name;
      state.profile.email = email;
      state.profile.monthlyIncome = isFinite(income) ? Math.round(income) : 0;
      commit('Profile saved.');
    });

    $('#set-save-prefs').addEventListener('click', () => {
      const budget = parseFloat($('#set-budget').value);
      state.prefs.currency = $('#set-currency').value;
      state.prefs.monthlyBudget = isFinite(budget) && budget >= 0 ? Math.round(budget) : state.prefs.monthlyBudget;
      commit('Preferences saved.');
    });

    $('#set-theme').addEventListener('click', toggleTheme);

    const accentRow = $('#accent-picker');
    if (accentRow) accentRow.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-accent]');
      if (!btn || btn.dataset.accent === state.prefs.accent) return;
      state.prefs.accent = btn.dataset.accent;
      ensureRewards().counts.styles += 1;
      commit('Accent changed.');
    });

    const avatarRow = $('#avatar-picker');
    if (avatarRow) avatarRow.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-avatar]');
      if (!btn || btn.dataset.avatar === state.profile.avatar) return;
      state.profile.avatar = btn.dataset.avatar;
      commit('Avatar updated.');
    });

    const funSwitch = $('#set-fun');
    if (funSwitch) funSwitch.addEventListener('click', () => {
      state.prefs.funMode = state.prefs.funMode === false;
      commit(state.prefs.funMode ? 'Fun mode on — welcome back!' : 'Fun mode off.');
    });
    $('#set-currency').addEventListener('change', () => {
      state.prefs.currency = $('#set-currency').value;
      PW.save(state);
      renderAll();
    });

    $('#set-reset').addEventListener('click', () => {
      confirmModal('Reset demo data', 'This deletes everything you added and puts the original December 2026 demo data back. Continue?', 'Reset everything', () => {
        state = PW.reset();
        silentSync();
        ui.range = 'this-month';
        $('#range-select').value = 'this-month';
        ui.tx = { search: '', type: 'all', category: 'all', sort: 'date-desc' };
        $('#tx-search').value = '';
        $('#tx-type').value = 'all';
        $('#tx-sort').value = 'date-desc';
        applyTheme();
        renderAll();
        toast('Demo data restored.');
        return true;
      });
    });

    // Re-draw charts when the window changes size.
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { PWCharts.hideTip(); renderCharts(); }, 160);
    });
  }

  /* ==========================================================================
     20. Start
     ========================================================================== */

  function start() {
    ensureRewards();
    silentSync();
    applyTheme();
    $('#range-select').value = ui.range;
    $('#tx-type').value = ui.tx.type;
    $('#tx-sort').value = ui.tx.sort;
    bind();
    renderAll();
    if (PW.storageError()) {
      toast('Your browser is blocking local storage — changes will not be saved.');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
