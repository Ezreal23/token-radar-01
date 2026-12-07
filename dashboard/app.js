// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, a filterable table, a per-protocol detail view with the model's own
// inputs and the protocol's farm plan, the live-token view and a model sandbox. No network: every
// byte it shows is in data.js. The page recomputes each row's implied value and farm plan from the
// snapshot figures the row carries, so the code and the board are visibly the same arithmetic.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('board');
  if (!DATA || !app) return;

  var params = new URLSearchParams(window.location.search);
  var state = {
    tab: params.get('tab') || 'board',
    q: params.get('q') || '',
    category: params.get('category') || 'all',
    chain: params.get('chain') || 'all',
    watchlist: params.get('watchlist') === '1',
    sort: params.get('sort') || 'implied',
    dir: -1,
    selected: params.get('detail') || null,
    sandbox: null
  };
  var watchlistSet = {};
  DATA.rows.forEach(function (r) { watchlistSet[r.slug] = false; });
  (DATA.watchlist_slugs || []).forEach(function (s) { watchlistSet[s] = true; });

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // The model in one function: the same arithmetic lib/model.ts runs, from the row's own figures.
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var extra = Math.min(Math.max((row.chains || []).length - 1, 0), model.breadth_max_chains);
    var breadth = 1 + extra * model.breadth_weight;
    return Math.max(1, Math.round(row.tvl_usd * row.comparable_multiple * growthMult * maturity * breadth));
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains, TVL and
  // age decide the action, the capital, the hold and every cost and time. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ', then borrow $20 of USDC against it and repay it a week later, so the position shows both sides of the market.';
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s largest pool on " + chain + ', then swap $10 through it twice a week to build trading volume.';
    if (c.indexOf('yield aggregator') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' of USDC into a ' + name + ' vault on ' + chain + ' and keep the vault shares for the whole season.';
    if (c.indexOf('bridge') >= 0 || c.indexOf('cross chain') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ', then use the bridged funds inside its app instead of bridging straight back.';
    if (c.indexOf('restak') >= 0 || c.indexOf('staking') >= 0) return 'Stake $' + capital + " of the chain's staking asset through " + name + ' on ' + chain + ' and keep the receipt token for the whole season.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis trading') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged position, closing it after a week.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' on ' + name + ' and place one small market position, then settle it and place one more the next week.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + " and hold it in the protocol's own savings position.";
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + " of the protocol's yield-bearing asset on " + chain + ' and hold it while its yield accrues.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy open for the whole season.';
    if (c.indexOf('privacy') >= 0 || c.indexOf('mixer') >= 0) return 'Deposit $' + capital + ' through ' + name + ' on ' + chain + ' in two separate transactions a week apart, then withdraw once.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open for the whole season.';
  }
  function weeklyActionFor(p, chain) {
    var c = (p.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Repay $10 of the borrow and borrow it again, so the position shows fresh activity each week.';
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Swap $10 through the pool twice a week, in separate transactions a few days apart.';
    if (c.indexOf('yield aggregator') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return "Claim the vault's yield, or top the position up by $10, once a week.";
    if (c.indexOf('bridge') >= 0 || c.indexOf('cross chain') >= 0) return 'Use the bridged funds in one app on ' + chain + ' each week, instead of bridging straight back.';
    if (c.indexOf('restak') >= 0 || c.indexOf('staking') >= 0) return 'Check the staking rewards once a week and restake them while the position is open.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis trading') >= 0) return 'Open and close one small hedged position each week, and never leave a large position open.';
    if (c.indexOf('prediction') >= 0) return 'Settle one market position each week and place one more the next week.';
    if (c.indexOf('stable') >= 0) return 'Move $10 in and out of the savings position once a week, so the balance is never still.';
    if (c.indexOf('rwa') >= 0) return 'Claim the yield that accrued on the asset once a week, and hold the rest.';
    if (c.indexOf('insurance') >= 0) return "Open the protocol's app once a week and confirm the policy is still active.";
    if (c.indexOf('privacy') >= 0 || c.indexOf('mixer') >= 0) return 'Make one small deposit each week rather than a single large one.';
    return 'Do one qualifying action each week on ' + chain + ', such as a deposit, a borrow, a swap or a vote, and never let two weeks pass with no activity.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = capital >= 150 ? 8 : 4;
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline on paper.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + gas + ' of gas', time: '15 minutes to set up' },
      { text: weeklyActionFor(p, chain), cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Each week, open the protocol's own points or rewards page from its official site and note your points; only ever claim from a link the protocol itself publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes a week' },
      { text: 'Before adding more, withdraw a small amount first to confirm the exit works, and farm only with money you can afford to lose to a contract bug.', cost: 'one withdrawal fee of about $2', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction hash in a farm log, and set a reminder to revisit the position before any announced snapshot.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  var model = DATA.model;
  function activeModel() { return state.sandbox || model; }

  function visibleRows() {
    var rows = DATA.rows.slice();
    if (state.sandbox) {
      rows.forEach(function (r) { r._implied = impliedOf(r, state.sandbox); });
      rows.sort(function (a, b) { return b._implied - a._implied || (a.slug < b.slug ? -1 : 1); });
      rows.forEach(function (r, i) { r._rank = i + 1; });
    }
    var q = state.q.trim().toLowerCase();
    return rows.filter(function (r) {
      if (state.watchlist && !watchlistSet[r.slug]) return false;
      if (state.category !== 'all' && (r.category || 'Uncategorised') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }

  function sortRows(rows) {
    var key = state.sort;
    var dir = state.dir;
    var val = function (r) {
      if (key === 'implied') return state.sandbox ? r._implied : r.implied_value_usd;
      if (key === 'tvl') return r.tvl_usd;
      if (key === 'growth') return r.change_7d === null ? -9999 : r.change_7d;
      if (key === 'age') return r.age_days === null ? -1 : r.age_days;
      if (key === 'name') return r.name.toLowerCase();
      return r.rank;
    };
    return rows.slice().sort(function (a, b) {
      var va = val(a), vb = val(b);
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      return a.slug < b.slug ? -1 : 1;
    });
  }

  function renderBoard() {
    var rows = sortRows(visibleRows());
    var tbody = document.getElementById('rows');
    tbody.innerHTML = '';
    document.getElementById('count').textContent =
      rows.length + ' of ' + DATA.rows.length + ' protocols shown' +
      (state.sandbox ? ' · sandbox weights active — ranks recomputed, the submitted board is unchanged' : '') +
      ' · click a row for its detail and farm plan.';
    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty">Nothing matches these filters.</td></tr>';
      return;
    }
    rows.forEach(function (r) {
      var rank = state.sandbox ? r._rank : r.rank;
      var implied = state.sandbox ? r._implied : r.implied_value_usd;
      var tr = el('tr', { class: state.selected === r.slug ? 'selected' : '', onclick: function () { select(r.slug); } });
      tr.appendChild(el('td', { text: String(rank) }));
      var nameCell = el('td');
      nameCell.appendChild(el('span', { class: 'name', text: r.name }));
      if (watchlistSet[r.slug]) nameCell.appendChild(el('div', { class: 'wl-row' }, el('span', { class: 'wl', text: 'WATCHLIST' })));
      nameCell.appendChild(el('div', { class: 'slug', text: r.slug }));
      tr.appendChild(nameCell);
      tr.appendChild(el('td', { text: r.category || '—' }));
      var chainsCell = el('td');
      (r.chains || []).slice(0, 2).forEach(function (c) { chainsCell.appendChild(el('span', { class: 'tag', text: c })); });
      if ((r.chains || []).length > 2) chainsCell.appendChild(el('span', { class: 'tag', text: '+' + (r.chains.length - 2) }));
      if ((r.chains || []).length === 0) chainsCell.appendChild(document.createTextNode('—'));
      tr.appendChild(chainsCell);
      tr.appendChild(el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }));
      var g = r.change_7d;
      var gCell = el('td', { class: 'num ' + (g === null ? 'na' : g >= 0 ? 'up' : 'down'), text: fmtPct(g) });
      tr.appendChild(gCell);
      tr.appendChild(el('td', { class: 'num', text: fmtAge(r.age_days) }));
      tr.appendChild(el('td', { class: 'num', text: fmtUsd(implied) }));
      tbody.appendChild(tr);
    });
  }

  function barRow(label, value, max) {
    var pct = Math.max(0, Math.min(100, (value / max) * 100));
    var row = el('div', { class: 'bar-row' });
    row.appendChild(el('span', { text: label }));
    var bar = el('div', { class: 'bar' });
    bar.appendChild(el('i', { style: 'width:' + pct.toFixed(1) + '%' }));
    row.appendChild(bar);
    row.appendChild(el('span', { text: value.toFixed(2) + '×' }));
    return row;
  }

  function renderDetail() {
    var box = document.getElementById('detail');
    box.innerHTML = '';
    var visible = visibleRows();
    var r = DATA.rows.filter(function (x) { return x.slug === state.selected; })[0];
    // The detail follows the board: when the selected row is filtered out, show the first
    // visible row instead of a protocol the board no longer shows.
    if (!r || visible.indexOf(r) < 0) r = visible[0];
    if (!r) {
      box.appendChild(el('h2', { text: 'Pick a protocol' }));
      box.appendChild(el('p', { text: 'Click any row on the board to see how its implied value is built and how to farm it.' }));
      return;
    }
    box.appendChild(el('h2', { text: r.name }));
    box.appendChild(el('p', { class: 'slugline', text: r.slug + ' · ' + (r.category || 'Uncategorised') + ' · rank #' + r.rank + (watchlistSet[r.slug] ? ' · on the watchlist' : '') }));
    var dl = el('dl');
    var facts = [
      ['Implied value', fmtUsd(r.implied_value_usd)],
      ['TVL', fmtUsd(r.tvl_usd)],
      ['7-day change', fmtPct(r.change_7d)],
      ['Age', fmtAge(r.age_days)],
      ['Chains', (r.chains || []).join(', ') || '—'],
      ['Comparable', r.comparable_multiple.toFixed(2) + '× (' + r.category_peers + ' peers)']
    ];
    facts.forEach(function (f) {
      dl.appendChild(el('dt', { text: f[0] }));
      dl.appendChild(el('dd', { text: f[1] }));
    });
    box.appendChild(dl);
    var bd = el('div', { class: 'breakdown' });
    bd.appendChild(barRow('Comparable', r.comparable_multiple, 1.5));
    bd.appendChild(barRow('Growth', r.growth_multiplier, 1.6));
    bd.appendChild(barRow('Maturity', r.maturity_multiplier, 1.0));
    bd.appendChild(barRow('Breadth', r.breadth_multiplier, 1.1));
    box.appendChild(bd);
    box.appendChild(el('h2', { text: 'How to farm it' }));
    var ol = el('ol', { class: 'steps' });
    farmSteps(r).forEach(function (s) { ol.appendChild(el('li', { text: s })); });
    box.appendChild(ol);
    box.appendChild(el('p', { class: 'slugline', text: 'The plan is derived from this protocol\u2019s own record — category, chains, TVL and age — never from a list of names.' }));
  }

  function select(slug) {
    state.selected = slug;
    renderBoard();
    renderDetail();
  }

  function renderLive() {
    var tbody = document.getElementById('liverows');
    tbody.innerHTML = '';
    DATA.live.forEach(function (p) {
      var tr = el('tr');
      tr.appendChild(el('td', { html: '<span class="name">' + esc(p.name) + '</span><div class="slug">' + esc(p.slug) + '</div>' }));
      tr.appendChild(el('td', { text: p.category || '—' }));
      var cc = el('td');
      (p.chains || []).slice(0, 3).forEach(function (c) { cc.appendChild(el('span', { class: 'tag', text: c })); });
      tr.appendChild(cc);
      tr.appendChild(el('td', { class: 'num', text: fmtUsd(p.tvl_usd) }));
      tr.appendChild(el('td', { class: 'num', text: p.mcap_usd === null ? 'n/a' : fmtUsd(p.mcap_usd) }));
      tr.appendChild(el('td', { class: 'num', text: p.mcap_tvl === null ? 'n/a' : p.mcap_tvl.toFixed(2) + '×' }));
      var g = p.change_7d;
      tr.appendChild(el('td', { class: 'num ' + (g === null ? 'na' : g >= 0 ? 'up' : 'down'), text: fmtPct(g) }));
      tbody.appendChild(tr);
    });
  }

  function renderComparables() {
    var tbody = document.getElementById('comprows');
    tbody.innerHTML = '';
    DATA.comparables.by_category.forEach(function (c) {
      var tr = el('tr');
      tr.appendChild(el('td', { text: c.category }));
      tr.appendChild(el('td', { class: 'num', text: c.median.toFixed(3) + '×' }));
      tr.appendChild(el('td', { class: 'num', text: String(c.peers) }));
      tbody.appendChild(tr);
    });
    var tr = el('tr');
    tr.appendChild(el('td', { text: 'Global fallback (thin categories)' }));
    tr.appendChild(el('td', { class: 'num', text: DATA.comparables.global_median.toFixed(3) + '×' }));
    tr.appendChild(el('td', { class: 'num', text: String(DATA.comparables.global_peers) }));
    tbody.appendChild(tr);
  }

  function renderSandbox() {
    var box = document.getElementById('sandbox');
    box.innerHTML = '';
    var m = model;
    var mk = function (key, label, min, max, step, fmt) {
      var lab = el('label');
      lab.appendChild(document.createTextNode(label + ' '));
      var out = el('output', { text: fmt(m[key]) });
      lab.appendChild(out);
      var input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(m[key]) });
      input.addEventListener('input', function () {
        var next = Object.assign({}, model);
        next[key] = parseFloat(input.value);
        out.textContent = fmt(next[key]);
        state.sandbox = next;
        renderBoard();
      });
      lab.appendChild(input);
      return lab;
    };
    box.appendChild(mk('growth_weight', 'Growth weight', 0, 1, 0.05, function (v) { return v.toFixed(2); }));
    box.appendChild(mk('maturity_range', 'Maturity range', 0, 0.6, 0.05, function (v) { return v.toFixed(2); }));
    box.appendChild(mk('breadth_weight', 'Breadth weight', 0, 0.05, 0.005, function (v) { return v.toFixed(3); }));
    var reset = el('button', { text: 'Reset to the submitted weights', onclick: function () { state.sandbox = null; renderSandbox(); renderBoard(); } });
    reset.style.cssText = 'background:var(--panel2);color:var(--text);border:1px solid var(--line);border-radius:6px;padding:7px 12px;font:inherit;cursor:pointer';
    box.appendChild(reset);
    box.appendChild(el('p', { class: 'note', text: 'Submitted weights: growth ' + m.growth_weight + ', maturity range ' + m.maturity_range + ', breadth ' + m.breadth_weight + '.' }));
  }

  function renderTabs() {
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === state.tab);
    });
    document.getElementById('view-board').hidden = state.tab !== 'board';
    document.getElementById('view-live').hidden = state.tab !== 'live';
    document.getElementById('view-model').hidden = state.tab !== 'model';
  }

  function init() {
    document.getElementById('meta').textContent =
      'Snapshot ' + DATA.as_of + ' · ' + DATA.rows.length + ' ranked protocols (' + DATA.watchlist_size +
      ' on the watchlist, ' + DATA.early_size + ' early finds below the floor) · ' + DATA.source;
    var stats = document.getElementById('topstats');
    var top = DATA.rows[0];
    var sum = DATA.rows.reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
    [
      [fmtUsd(top ? top.implied_value_usd : 0), 'Top implied value'],
      [fmtUsd(sum), 'Board total'],
      [String(DATA.watchlist_size), 'Watchlist covered'],
      [String(DATA.rows.length), 'Rows ranked']
    ].forEach(function (s) {
      var d = el('div', { class: 'stat' });
      d.appendChild(el('b', { text: s[0] }));
      d.appendChild(el('span', { text: s[1] }));
      stats.appendChild(d);
    });
    var cats = [];
    DATA.rows.forEach(function (r) { if (cats.indexOf(r.category || 'Uncategorised') < 0) cats.push(r.category || 'Uncategorised'); });
    cats.sort().forEach(function (c) {
      var o = el('option', { value: c, text: c });
      document.getElementById('category').appendChild(o);
    });
    var chains = [];
    DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); }); });
    chains.sort().forEach(function (c) {
      document.getElementById('chain').appendChild(el('option', { value: c, text: c }));
    });
    document.getElementById('q').value = state.q;
    document.getElementById('category').value = state.category;
    document.getElementById('chain').value = state.chain;
    document.getElementById('watchlist').checked = state.watchlist;
    document.getElementById('sort').value = state.sort;
    document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value; renderBoard(); });
    document.getElementById('category').addEventListener('change', function (e) { state.category = e.target.value; renderBoard(); });
    document.getElementById('chain').addEventListener('change', function (e) { state.chain = e.target.value; renderBoard(); });
    document.getElementById('watchlist').addEventListener('change', function (e) { state.watchlist = e.target.checked; renderBoard(); });
    document.getElementById('sort').addEventListener('change', function (e) { state.sort = e.target.value; renderBoard(); });
    document.querySelectorAll('#board thead th[data-sort]').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = th.getAttribute('data-sort');
        if (state.sort === k) state.dir = -state.dir; else { state.sort = k; state.dir = k === 'name' ? 1 : -1; }
        document.getElementById('sort').value = state.sort;
        renderBoard();
      });
    });
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.addEventListener('click', function () { state.tab = b.getAttribute('data-tab'); renderTabs(); });
    });
    if (!state.selected && DATA.rows.length > 0) state.selected = DATA.rows[0].slug;
    renderTabs();
    renderBoard();
    renderDetail();
    renderLive();
    renderComparables();
    renderSandbox();
    app.setAttribute('aria-busy', 'false');
  }

  init();
})();
