/* ==========================================================================
   PennyWise — data layer
   Categories, colour slots, demo seed data and localStorage helpers.
   Everything is client-side. Nothing leaves the browser.
   ========================================================================== */

const PW = (function () {
  'use strict';

  /* ---------- Storage ---------- */

  const KEY = 'pennywise.v1';
  const VERSION = 2;   // 2: navy + pink theme, rewards layer

  /* ---------- Chart colour slots ----------
     Fixed order, validated for colour-blind separation on both surfaces.
     A colour always belongs to the same category — never to its rank.      */

  const SLOTS = {
    light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
    dark:  ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263']
  };
  const OTHER_COLOR = { light: '#94a3b8', dark: '#7c8aa5' };

  /* ---------- Categories ----------
     slot: 1-based index into SLOTS. Categories without a slot (the long tail)
     fold into "Other" on the donut.                                        */

  const CATEGORIES = [
    { name: 'Rent',           type: 'expense', emoji: '🏠', slot: 1 },
    { name: 'Groceries',      type: 'expense', emoji: '🛒', slot: 2 },
    { name: 'Food',           type: 'expense', emoji: '🍽️', slot: 3 },
    { name: 'Bills',          type: 'expense', emoji: '🧾', slot: 4 },
    { name: 'Transportation', type: 'expense', emoji: '🚌', slot: 5 },
    { name: 'Shopping',       type: 'expense', emoji: '🛍️', slot: 6 },
    { name: 'Entertainment',  type: 'expense', emoji: '🎬', slot: 7 },
    { name: 'Education',      type: 'expense', emoji: '📚', slot: 8 },
    { name: 'Healthcare',     type: 'expense', emoji: '💊', slot: 0 },
    { name: 'Salary',         type: 'income',  emoji: '💼', slot: 0 },
    { name: 'Freelance',      type: 'income',  emoji: '💻', slot: 0 },
    { name: 'Other income',   type: 'income',  emoji: '🎁', slot: 0 }
  ];

  const METHODS = ['UPI', 'Card', 'Cash', 'Net Banking', 'Wallet', 'Auto-debit'];

  /* ---------- Accent themes ----------
     Each accent gives a bright fill, a button tone, a readable text ink and a
     soft tint. Light and dark get their own steps, the same way the chart
     palette does. Contrast checked: buttons clear 4.5:1 in both modes.      */

  const ACCENTS = [
    { id: 'bubblegum', name: 'Bubblegum', emoji: '🩷', bright: '#ec4899', btn: '#be185d', ink: '#be185d', soft: '#fdeaf4',
      darkBtn: '#f472b6', darkInk: '#f472b6', darkSoft: 'rgba(236,72,153,.20)' },
    { id: 'emerald',   name: 'Emerald',   emoji: '💚', bright: '#10b981', btn: '#047857', ink: '#047857', soft: '#e7f7f1',
      darkBtn: '#34d399', darkInk: '#34d399', darkSoft: 'rgba(16,185,129,.16)' },
    { id: 'grape',     name: 'Grape',     emoji: '🍇', bright: '#8b5cf6', btn: '#6d28d9', ink: '#6d28d9', soft: '#f1ecfe',
      darkBtn: '#a78bfa', darkInk: '#a78bfa', darkSoft: 'rgba(139,92,246,.18)' },
    { id: 'ocean',     name: 'Ocean',     emoji: '🌊', bright: '#0ea5e9', btn: '#0369a1', ink: '#0369a1', soft: '#e3f4fd',
      darkBtn: '#38bdf8', darkInk: '#38bdf8', darkSoft: 'rgba(14,165,233,.18)' },
    { id: 'sunset',    name: 'Sunset',    emoji: '🧡', bright: '#f97316', btn: '#c2410c', ink: '#c2410c', soft: '#fdeee3',
      darkBtn: '#fb923c', darkInk: '#fb923c', darkSoft: 'rgba(249,115,22,.18)' }
  ];

  function accent(id) {
    return ACCENTS.find((a) => a.id === id) || ACCENTS[0];
  }

  const AVATARS = ['🙂', '😎', '🦊', '🐼', '🐯', '🦄', '🐙', '🐧', '🚀', '⚡', '🌈', '🍕'];

  function category(name) {
    return CATEGORIES.find((c) => c.name === name) || null;
  }

  function emojiOf(name) {
    const c = category(name);
    return c ? c.emoji : '📦';
  }

  function colorOf(name, theme) {
    const c = category(name);
    const mode = theme === 'dark' ? 'dark' : 'light';
    if (!c || !c.slot) return OTHER_COLOR[mode];
    return SLOTS[mode][c.slot - 1];
  }

  function expenseCategories() { return CATEGORIES.filter((c) => c.type === 'expense'); }
  function incomeCategories() { return CATEGORIES.filter((c) => c.type === 'income'); }

  /* ---------- Demo seed data ----------
     A realistic Indian student / young-professional month.
     December 2026: opening ₹12,000 · income ₹35,000 · expenses ₹22,000 · saved ₹13,000.
     September to November 2026 are kept as history for the trend charts.     */

  function tx(id, date, type, name, amount, cat, method, notes) {
    return { id: id, date: date, type: type, name: name, amount: amount, category: cat, method: method, notes: notes || '' };
  }

  function seedTransactions() {
    return [
      /* ---- September 2026 ---- */
      tx('t101', '2026-09-01', 'income',  'Monthly Salary',        32000, 'Salary',        'Net Banking', 'Credited by employer'),
      tx('t102', '2026-09-02', 'expense', 'House Rent',             8000, 'Rent',          'UPI',         'Paid to landlord'),
      tx('t103', '2026-09-04', 'expense', 'BigBasket Groceries',    2950, 'Groceries',     'UPI',         'Monthly stock-up'),
      tx('t104', '2026-09-05', 'expense', 'Electricity Bill',       1320, 'Bills',         'Net Banking', 'September meter reading'),
      tx('t105', '2026-09-06', 'expense', 'Broadband Internet',      799, 'Bills',         'Auto-debit',  'Fibre 100 Mbps'),
      tx('t106', '2026-09-07', 'expense', 'Zomato Order',            780, 'Food',          'UPI',         'Dinner with friends'),
      tx('t107', '2026-09-08', 'expense', 'Metro Card Recharge',     500, 'Transportation','UPI',         'Monthly pass'),
      tx('t108', '2026-09-10', 'expense', 'Mobile Recharge',         299, 'Bills',         'UPI',         '28-day pack'),
      tx('t109', '2026-09-11', 'expense', 'Local Kirana Store',     1280, 'Groceries',     'Cash',        'Vegetables and dairy'),
      tx('t110', '2026-09-12', 'expense', 'Swiggy Dinner',          1120, 'Food',          'UPI',         'Weekend order'),
      tx('t111', '2026-09-14', 'expense', 'Netflix Subscription',    199, 'Entertainment', 'Auto-debit',  'Mobile plan'),
      tx('t112', '2026-09-15', 'expense', 'Uber Ride',               480, 'Transportation','UPI',         'Airport drop'),
      tx('t113', '2026-09-16', 'expense', 'Myntra T-shirts',        1450, 'Shopping',      'Card',        'Two tees and a hoodie'),
      tx('t114', '2026-09-18', 'expense', 'Campus Canteen',          590, 'Food',          'Cash',        'Lunch for the week'),
      tx('t115', '2026-09-20', 'expense', 'Petrol',                  640, 'Transportation','Card',        'Scooter tank fill'),
      tx('t116', '2026-09-22', 'expense', 'Apollo Pharmacy',         700, 'Healthcare',    'UPI',         'Vitamins and medicines'),
      tx('t117', '2026-09-24', 'expense', 'PVR Movie Ticket',        320, 'Entertainment', 'UPI',         'Saturday show'),
      tx('t118', '2026-09-26', 'expense', 'Cafe Coffee Day',         420, 'Food',          'Card',        'Study session'),
      tx('t119', '2026-09-28', 'expense', 'DMart Monthly Stock',    1880, 'Groceries',     'Card',        'Household supplies'),
      tx('t120', '2026-09-30', 'income',  'Freelance Poster Design', 1000, 'Freelance',    'UPI',         'College fest work'),

      /* ---- October 2026 ---- */
      tx('t201', '2026-10-01', 'income',  'Monthly Salary',        32000, 'Salary',        'Net Banking', 'Credited by employer'),
      tx('t202', '2026-10-02', 'expense', 'House Rent',             8000, 'Rent',          'UPI',         'Paid to landlord'),
      tx('t203', '2026-10-03', 'expense', 'BigBasket Groceries',    3100, 'Groceries',     'UPI',         'Monthly stock-up'),
      tx('t204', '2026-10-05', 'expense', 'Electricity Bill',       1180, 'Bills',         'Net Banking', 'October meter reading'),
      tx('t205', '2026-10-06', 'expense', 'Broadband Internet',      799, 'Bills',         'Auto-debit',  'Fibre 100 Mbps'),
      tx('t206', '2026-10-07', 'expense', 'Zomato Order',            860, 'Food',          'UPI',         'Late night order'),
      tx('t207', '2026-10-08', 'expense', 'Metro Card Recharge',     500, 'Transportation','UPI',         'Monthly pass'),
      tx('t208', '2026-10-09', 'expense', 'Local Kirana Store',     1350, 'Groceries',     'Cash',        'Vegetables and dairy'),
      tx('t209', '2026-10-10', 'expense', 'Mobile Recharge',         299, 'Bills',         'UPI',         '28-day pack'),
      tx('t210', '2026-10-11', 'expense', 'Swiggy Dinner',           940, 'Food',          'UPI',         'Weekend order'),
      tx('t211', '2026-10-12', 'expense', 'Netflix Subscription',    199, 'Entertainment', 'Auto-debit',  'Mobile plan'),
      tx('t212', '2026-10-14', 'expense', 'Uber Ride',               560, 'Transportation','UPI',         'Late night cab'),
      tx('t213', '2026-10-15', 'expense', 'Flipkart Sale',          1700, 'Shopping',      'Card',        'Headphones'),
      tx('t214', '2026-10-16', 'expense', 'Apollo Pharmacy',         520, 'Healthcare',    'UPI',         'Cold and cough medicine'),
      tx('t215', '2026-10-18', 'expense', 'Campus Canteen',          620, 'Food',          'Cash',        'Lunch for the week'),
      tx('t216', '2026-10-20', 'expense', 'Petrol',                  700, 'Transportation','Card',        'Scooter tank fill'),
      tx('t217', '2026-10-22', 'expense', 'Book Store',              450, 'Education',     'Cash',        'Reference book'),
      tx('t218', '2026-10-24', 'income',  'Freelance Landing Page',  2000, 'Freelance',    'UPI',         'Small business client'),
      tx('t219', '2026-10-26', 'expense', 'Cafe Coffee Day',         380, 'Food',          'Card',        'Study session'),
      tx('t220', '2026-10-28', 'expense', 'DMart Monthly Stock',    2050, 'Groceries',     'Card',        'Household supplies'),

      /* ---- November 2026 ---- */
      tx('t301', '2026-11-01', 'income',  'Monthly Salary',        32000, 'Salary',        'Net Banking', 'Credited by employer'),
      tx('t302', '2026-11-02', 'expense', 'House Rent',             8000, 'Rent',          'UPI',         'Paid to landlord'),
      tx('t303', '2026-11-03', 'expense', 'BigBasket Groceries',    3450, 'Groceries',     'UPI',         'Monthly stock-up'),
      tx('t304', '2026-11-04', 'expense', 'Zomato Order',            720, 'Food',          'UPI',         'Dinner order'),
      tx('t305', '2026-11-05', 'expense', 'Electricity Bill',       1240, 'Bills',         'Net Banking', 'November meter reading'),
      tx('t306', '2026-11-06', 'expense', 'Broadband Internet',      799, 'Bills',         'Auto-debit',  'Fibre 100 Mbps'),
      tx('t307', '2026-11-07', 'expense', 'Myntra Winter Wear',     2100, 'Shopping',      'Card',        'Jacket for winter'),
      tx('t308', '2026-11-08', 'expense', 'Uber Ride',               420, 'Transportation','UPI',         'Station drop'),
      tx('t309', '2026-11-09', 'expense', 'Local Kirana Store',     1600, 'Groceries',     'Cash',        'Vegetables and dairy'),
      tx('t310', '2026-11-10', 'expense', 'Mobile Recharge',         299, 'Bills',         'UPI',         '28-day pack'),
      tx('t311', '2026-11-11', 'expense', 'Swiggy Dinner',          1050, 'Food',          'UPI',         'Weekend order'),
      tx('t312', '2026-11-12', 'expense', 'Metro Card Recharge',     500, 'Transportation','UPI',         'Monthly pass'),
      tx('t313', '2026-11-13', 'expense', 'Netflix Subscription',    199, 'Entertainment', 'Auto-debit',  'Mobile plan'),
      tx('t314', '2026-11-14', 'expense', 'Apollo Pharmacy',         640, 'Healthcare',    'UPI',         'Medicines'),
      tx('t315', '2026-11-15', 'expense', 'Udemy Course',           1200, 'Education',     'Card',        'Data analytics course'),
      tx('t316', '2026-11-16', 'expense', 'Campus Canteen',          580, 'Food',          'Cash',        'Lunch for the week'),
      tx('t317', '2026-11-18', 'expense', 'Petrol',                  620, 'Transportation','Card',        'Scooter tank fill'),
      tx('t318', '2026-11-20', 'expense', 'PVR Movie Ticket',        340, 'Entertainment', 'UPI',         'Sunday show'),
      tx('t319', '2026-11-22', 'expense', 'Cafe Coffee Day',         460, 'Food',          'Card',        'Study session'),
      tx('t320', '2026-11-25', 'income',  'Freelance Poster Design',3000, 'Freelance',    'UPI',         'Event branding'),
      tx('t321', '2026-11-27', 'expense', 'DMart Monthly Stock',    2150, 'Groceries',     'Card',        'Household supplies'),
      tx('t322', '2026-11-28', 'expense', 'Decathlon Shoes',         890, 'Shopping',      'Card',        'Running shoes'),

      /* ---- December 2026 ---- */
      tx('t401', '2026-12-01', 'income',  'Monthly Salary',        32000, 'Salary',        'Net Banking', 'Credited by employer'),
      tx('t402', '2026-12-01', 'expense', 'House Rent',             8000, 'Rent',          'UPI',         'Paid to landlord'),
      tx('t403', '2026-12-02', 'expense', 'Metro Card Recharge',     500, 'Transportation','UPI',         'Monthly pass'),
      tx('t404', '2026-12-03', 'expense', 'BigBasket Groceries',    3200, 'Groceries',     'UPI',         'Monthly stock-up'),
      tx('t405', '2026-12-04', 'expense', 'Zomato Order',            640, 'Food',          'UPI',         'Dinner order'),
      tx('t406', '2026-12-05', 'expense', 'Electricity Bill',       1100, 'Bills',         'Net Banking', 'December meter reading'),
      tx('t407', '2026-12-05', 'expense', 'Netflix Subscription',    199, 'Entertainment', 'Auto-debit',  'Mobile plan'),
      tx('t408', '2026-12-06', 'expense', 'Broadband Internet',      799, 'Bills',         'Auto-debit',  'Fibre 100 Mbps'),
      tx('t409', '2026-12-06', 'expense', 'Udemy Course',            800, 'Education',     'Card',        'Advanced Excel course'),
      tx('t410', '2026-12-07', 'expense', 'Starbucks Coffee',        410, 'Food',          'Card',        'Study session'),
      tx('t411', '2026-12-07', 'expense', 'Myntra T-shirts',        1100, 'Shopping',      'Card',        'Two tees'),
      tx('t412', '2026-12-08', 'expense', 'Uber Ride',               380, 'Transportation','UPI',         'Late night cab'),
      tx('t413', '2026-12-09', 'expense', 'Local Kirana Store',     1400, 'Groceries',     'Cash',        'Vegetables and dairy'),
      tx('t414', '2026-12-09', 'expense', 'PVR Movie Ticket',        303, 'Entertainment', 'UPI',         'Weekend show'),
      tx('t415', '2026-12-10', 'expense', 'Mobile Recharge',         299, 'Bills',         'UPI',         '28-day pack'),
      tx('t416', '2026-12-10', 'expense', 'Apollo Pharmacy',         800, 'Healthcare',    'UPI',         'Medicines and check-up'),
      tx('t417', '2026-12-11', 'expense', 'Swiggy Dinner',           890, 'Food',          'UPI',         'Weekend order'),
      tx('t418', '2026-12-11', 'expense', 'Petrol',                  520, 'Transportation','Card',        'Scooter tank fill'),
      tx('t419', '2026-12-12', 'expense', 'Campus Canteen',          660, 'Food',          'Cash',        'Lunch for the week'),
      tx('t420', '2026-12-12', 'income',  'Freelance Design Work',  3000, 'Freelance',    'UPI',         'Brand identity project')
    ];
  }

  function seedCategoryBudgets() {
    return {
      Rent: 8000,
      Groceries: 5000,
      Food: 3200,
      Bills: 2500,
      Transportation: 1800,
      Shopping: 1500,
      Entertainment: 800,
      Education: 1000,
      Healthcare: 1200
    };
  }

  function seedGoals() {
    return [
      { id: 'g1', name: 'Emergency Fund', target: 50000, saved: 18500, deadline: '2027-06-30', emoji: '🛡️', note: 'Six months of expenses kept aside.' },
      { id: 'g2', name: 'New Laptop',     target: 65000, saved: 24000, deadline: '2027-03-31', emoji: '💻', note: 'For freelance design work.' },
      { id: 'g3', name: 'Goa Trip',       target: 20000, saved: 12500, deadline: '2027-01-15', emoji: '🏖️', note: 'New year trip with friends.' },
      { id: 'g4', name: 'Certification',  target: 15000, saved: 6000,  deadline: '2027-04-30', emoji: '🎓', note: 'Data analytics certificate.' }
    ];
  }

  function seedBills() {
    return [
      { id: 'b1', name: 'House Rent',           amount: 8000, due: '2026-12-01', category: 'Rent',          status: 'paid',    cycle: 'Monthly' },
      { id: 'b2', name: 'Electricity Bill',     amount: 1100, due: '2026-12-05', category: 'Bills',         status: 'paid',    cycle: 'Monthly' },
      { id: 'b3', name: 'Netflix Subscription', amount: 199,  due: '2026-12-05', category: 'Entertainment', status: 'paid',    cycle: 'Monthly' },
      { id: 'b4', name: 'Broadband Internet',   amount: 799,  due: '2026-12-06', category: 'Bills',         status: 'paid',    cycle: 'Monthly' },
      { id: 'b5', name: 'Mobile Recharge',      amount: 299,  due: '2026-12-10', category: 'Bills',         status: 'paid',    cycle: 'Monthly' },
      { id: 'b6', name: 'Gym Membership',       amount: 1200, due: '2026-12-20', category: 'Healthcare',    status: 'pending', cycle: 'Monthly' },
      { id: 'b7', name: 'Credit Card Bill',     amount: 3400, due: '2026-12-25', category: 'Bills',         status: 'pending', cycle: 'Monthly' },
      { id: 'b8', name: 'Spotify Premium',      amount: 119,  due: '2026-12-28', category: 'Entertainment', status: 'pending', cycle: 'Monthly' },
      { id: 'b9', name: 'Amazon Prime',         amount: 299,  due: '2026-12-30', category: 'Entertainment', status: 'pending', cycle: 'Yearly' }
    ];
  }

  // XP the demo data has already earned, so the rewards page is not empty on
  // the very first visit. 10 per transaction, 25 per goal, 10 per paid bill,
  // 15 per category budget.
  function seedXp() {
    return seedTransactions().length * 10 + seedGoals().length * 25 +
      seedBills().filter((b) => b.status === 'paid').length * 10 +
      Object.keys(seedCategoryBudgets()).length * 15;
  }

  function seed() {
    return {
      version: VERSION,
      profile: { name: 'Suhani Jain', email: 'suhani@example.com', monthlyIncome: 35000, avatar: '🙂' },
      prefs: { currency: 'INR', monthlyBudget: 25000, theme: 'light', accent: 'bubblegum', funMode: true },
      openingBalance: 12000,
      openingNote: 'Balance on 1 September 2026',
      transactions: seedTransactions(),
      categoryBudgets: seedCategoryBudgets(),
      goals: seedGoals(),
      bills: seedBills(),
      rewards: {
        xp: seedXp(),
        badges: {},
        contributions: [],
        counts: { tx: 0, goals: 0, billsPaid: 0, budgets: 0, exports: 0 }
      },
      savedAt: new Date().toISOString()
    };
  }

  /* ---------- Load / save ---------- */

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return seed();
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== VERSION || !Array.isArray(parsed.transactions)) return seed();
      return migrate(parsed);
    } catch (err) {
      return seed();
    }
  }

  // Fill in anything a hand-edited or older save is missing.
  function migrate(state) {
    const base = seed();
    state.profile = Object.assign({}, base.profile, state.profile || {});
    state.prefs = Object.assign({}, base.prefs, state.prefs || {});
    if (typeof state.openingBalance !== 'number') state.openingBalance = base.openingBalance;
    if (!state.categoryBudgets) state.categoryBudgets = base.categoryBudgets;
    if (!Array.isArray(state.goals)) state.goals = base.goals;
    if (!Array.isArray(state.bills)) state.bills = base.bills;
    state.rewards = Object.assign({}, base.rewards, state.rewards || {});
    state.rewards.counts = Object.assign({}, base.rewards.counts, state.rewards.counts || {});
    if (!state.rewards.badges) state.rewards.badges = {};
    if (!Array.isArray(state.rewards.contributions)) state.rewards.contributions = [];
    if (typeof state.rewards.xp !== 'number') state.rewards.xp = base.rewards.xp;
    if (!state.profile.avatar) state.profile.avatar = base.profile.avatar;
    if (!accent(state.prefs.accent)) state.prefs.accent = base.prefs.accent;
    state.version = VERSION;
    return state;
  }

  let lastError = null;

  function save(state) {
    state.savedAt = new Date().toISOString();
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      lastError = null;
      return true;
    } catch (err) {
      lastError = err;
      return false;
    }
  }

  function reset() {
    const fresh = seed();
    save(fresh);
    return fresh;
  }

  function clear() {
    try { localStorage.removeItem(KEY); } catch (err) { /* ignore */ }
  }

  function storageError() { return lastError; }

  /* ---------- Ids ---------- */

  let idCounter = 0;
  function newId(prefix) {
    idCounter += 1;
    return (prefix || 'x') + Date.now().toString(36) + idCounter.toString(36);
  }

  return {
    KEY: KEY,
    VERSION: VERSION,
    SLOTS: SLOTS,
    OTHER_COLOR: OTHER_COLOR,
    CATEGORIES: CATEGORIES,
    METHODS: METHODS,
    ACCENTS: ACCENTS,
    AVATARS: AVATARS,
    accent: accent,
    category: category,
    emojiOf: emojiOf,
    colorOf: colorOf,
    expenseCategories: expenseCategories,
    incomeCategories: incomeCategories,
    seed: seed,
    load: load,
    save: save,
    reset: reset,
    clear: clear,
    storageError: storageError,
    newId: newId
  };
})();
