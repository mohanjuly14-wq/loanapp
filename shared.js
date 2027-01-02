// GENERATED from backend/Code.gs by tools/sync_shared.py. Do not edit here.
function sum_(arr, f) { return arr.reduce(function (t, x) { return t + f(x); }, 0); }
function round2_(x) { return Math.round(x * 100) / 100; }
function addDays_(s, n) { const t = new Date(Date.parse(s) + n * 864e5); return t.toISOString().slice(0, 10); }
function isDate_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)); }
function weeksElapsed_(week, start) {
  if (!start) return null;
  return Math.floor((Date.parse(week) - Date.parse(start)) / 604800000);
}

/* ---- districts: every route, week and route order belongs to a district. Old rows without one are District 1 (D1). ---- */
function isOn_(v) { return String(v == null ? '' : v).toLowerCase() !== 'false' && String(v == null ? '' : v) !== '0'; }
function isInactive_(l) { return String(l && l.inactive == null ? '' : l.inactive).toLowerCase() === 'true'; }
/** WhatsApp service switches on a loan row: blank = off (every existing customer starts off). */
function waOn_(l) { return waBotOn_(l) || waRemOn_(l); }
function waBotOn_(l) {
  const v = String(l && l.wa_on == null ? '' : l.wa_on).toLowerCase();
  return v === 'true' || v === 'bot' || v === 'both' || v === '1';
}
function waRemOn_(l) {
  const v = String(l && l.wa_on == null ? '' : l.wa_on).toLowerCase();
  return v === 'true' || v === 'remind' || v === 'both' || v === '1';
}
function isAcc_(x) { return String(x && x.accounted == null ? '' : x.accounted).toLowerCase() === 'true'; }   // loan amount and charge already in the books: left out of the cash book
function canStaff_(db, user, permKey) {
  if (user && user.role === 'admin') return true;
  const s = (db && db.settings) || {};
  return isOn_(s[permKey]);
}

function distOf_(x) { return (x && x.district_id) ? x.district_id : 'D1'; }
function routeOf_(db, rid) { return db.routes.filter(function (r) { return r.route_id === rid; })[0]; }
function routeDist_(db, rid) { const r = routeOf_(db, rid); return r ? distOf_(r) : ''; }
function firstDistrict_(db) {
  const on = (db.districts || []).filter(function (d) { return isOn_(d.active); });
  return on.length ? on[0].district_id : 'D1';
}
function districtOk_(db, did) { return !(db.districts || []).length ? did === 'D1' : (db.districts || []).some(function (d) { return d.district_id === did; }); }
function weeksOf_(db, did) { return db.weeks.filter(function (w) { return distOf_(w) === did; }); }

/** The route order saved for a district on or before a week (a list of route ids), or null if none was saved. */
function savedOrder_(db, week, did) {
  const rows = (db.routeorder || []).filter(function (o) { return o.week_date <= week && distOf_(o) === did; })
    .sort(function (a, b) { return a.week_date < b.week_date ? -1 : 1; });
  return rows.length ? String(rows[rows.length - 1].route_ids).split(',').map(function (s) { return s.trim(); }) : null;
}
/** Routes of one district in visiting order for a week (active and inactive). */
function routesFor_(db, week, did) {
  const mine = db.routes.filter(function (r) { return distOf_(r) === did; });
  const ids = savedOrder_(db, week, did);
  if (!ids) return mine;
  const byId = {};
  mine.forEach(function (r) { byId[r.route_id] = r; });
  const out = [];
  ids.forEach(function (id) { if (byId[id]) { out.push(byId[id]); delete byId[id]; } });
  mine.forEach(function (r) { if (byId[r.route_id]) out.push(r); });
  return out;
}

/** Phone numbers: normalize digits, ignore +91/91 country code prefix; one primary plus optional others (comma separated in 'phone2'). */
function cleanPhone_(v) {
  let s = String(v == null ? '' : v).replace(/[^0-9+]/g, '');
  if (s.indexOf('+91') === 0) s = s.slice(3);
  else if (s.indexOf('91') === 0 && s.length === 12) s = s.slice(2);
  return s.slice(0, 15);
}
function normPhone_(p) {
  let d = String(p == null ? '' : p).replace(/\D/g, '');
  if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
  return d;
}
function phonesOf_(l) {
  const out = [];
  const p = cleanPhone_(l.phone);
  if (p) out.push(p);
  String(l.phone2 || '').split(',').forEach(function (x) { x = cleanPhone_(x); if (x && out.indexOf(x) < 0) out.push(x); });
  return out;
}
function chargeOf_(d, pct) { return (d.charge === null || d.charge === undefined) ? d.adapu * pct : d.charge; }

function cashBook_(db, week, did, memo) {
  memo = memo || {};
  const mkey = did + '|' + week;
  if (memo[mkey]) return memo[mkey];
  const wk = weekRow_(db, week, did);
  if (!wk) return null;
  const pct = db.settings.charge_pct;
  const loanRoute = {};
  db.loans.forEach(function (l) { loanRoute[l.loan_id] = l.route_id; });

  const isU = function (m) { return m === 'upi'; };
  // Routes do not chain: each route shows only its own movement (opening 0, closing = its net), so the route order never changes a figure.
  // The week's starting balance and closing are worked out for the whole week further down.
  const first = wk.first_route_opening;
  // A route is shown if it is active, or if it has entries this week. Inactive routes with no entries are left out
  // (their figures would be zero), and routes added after a closed week do not appear in that week.
  const act = {};
  db.payments.forEach(function (p) { if (p.week_date === week && loanRoute[p.loan_id]) act[loanRoute[p.loan_id]] = 1; });
  db.dis.forEach(function (x) { if (x.week_date === week && !isAcc_(x) && loanRoute[x.loan_id]) act[loanRoute[x.loan_id]] = 1; });
  db.exp.forEach(function (x) { if (x.week_date === week) act[x.route_id] = 1; });
  (db.routecash || []).forEach(function (x) { if (x.week_date === week) act[x.route_id] = 1; });
  const saved = savedOrder_(db, week, did);
  const shown = routesFor_(db, week, did).filter(function (r) {
    if (act[r.route_id]) return true;
    if (!isOn_(r.active)) return false;
    if (wk.status === 'closed' && saved && saved.indexOf(r.route_id) < 0) return false;
    return true;
  });
  const lines = shown.map(function (r) {
    const pay = db.payments.filter(function (p) { return p.week_date === week && loanRoute[p.loan_id] === r.route_id; });
    const collU = sum_(pay.filter(function (p) { return p.mode === 'upi'; }), function (p) { return p.amount; });
    const coll = sum_(pay, function (p) { return p.amount; });
    const dis = db.dis.filter(function (x) { return x.week_date === week && !isAcc_(x) && loanRoute[x.loan_id] === r.route_id; });
    const adapu = sum_(dis, function (x) { return x.adapu; });
    const adapuU = sum_(dis.filter(function (x) { return isU(x.adapu_mode); }), function (x) { return x.adapu; });
    const waived = sum_(dis, function (x) { return x.waived; });
    const waivedU = sum_(dis.filter(function (x) { return isU(x.charge_mode); }), function (x) { return x.waived; });
    const charge = round2_(sum_(dis, function (x) { return chargeOf_(x, pct); }));
    const chargeU = round2_(sum_(dis.filter(function (x) { return isU(x.charge_mode); }), function (x) { return chargeOf_(x, pct); }));
    const ex = db.exp.filter(function (x) { return x.week_date === week && x.route_id === r.route_id; });
    const exp = sum_(ex, function (x) { return x.amount; });
    const expU = sum_(ex.filter(function (x) { return isU(x.mode); }), function (x) { return x.amount; });
    const rc = (db.routecash || []).filter(function (x) { return x.week_date === week && x.route_id === r.route_id; })[0];
    const closing = round2_(coll + charge - adapu - waived - exp);
    const view = function (o, unused, c_, ch, a_, w_, e_) {
      return { opening: o, collection: c_, charge: ch, adapu: a_, waived: w_, expense: e_, closing: round2_(o + c_ + ch - a_ - w_ - e_) };
    };
    const cash = view(0, 0, coll - collU, round2_(charge - chargeU), adapu - adapuU, waived - waivedU, exp - expU);
    const upiV = view(0, 0, collU, chargeU, adapuU, waivedU, expU);
    const line = { route_id: r.route_id, name: r.name, opening: 0, collection: coll, upi: collU, charge: charge, adapu: adapu, waived: waived, expense: exp, closing: closing,
                   cash: cash, upi_view: upiV, cash_in_hand: rc ? rc.cash_in_hand : null };
    return line;
  });
  const tot = {
    collection: sum_(lines, function (x) { return x.collection; }), upi: sum_(lines, function (x) { return x.upi; }), charge: sum_(lines, function (x) { return x.charge; }),
    adapu: sum_(lines, function (x) { return x.adapu; }), waived: sum_(lines, function (x) { return x.waived; }),
    expense: sum_(lines, function (x) { return x.expense; })
  };
  const sumView = function (key, k) { return round2_(sum_(lines, function (x) { return x[key][k]; })); };
  const allView = function (key, opening, closing) {
    return { opening: opening, collection: sumView(key, 'collection'), charge: sumView(key, 'charge'), adapu: sumView(key, 'adapu'), waived: sumView(key, 'waived'), expense: sumView(key, 'expense'), closing: closing };
  };
  const totalClosing = round2_(first + sum_(lines, function (x) { return x.closing; }));
  const cashClosing = round2_(first + sumView('cash', 'closing'));
  // Cash counted is the week's "Cash in hand": typed on the Cash book (open week) or the figure stored when the week was closed.
  const lastLine = lines.length ? lines[lines.length - 1] : null;
  const counted = wk.counted_cash === null || wk.counted_cash === undefined || wk.counted_cash === '' || isNaN(Number(wk.counted_cash)) ? null : Number(wk.counted_cash);
  const cb = {
    week_date: week, status: wk.status, total_opening: first, first_route_opening: first,
    lines: lines, totals: tot,
    all: { cash: allView('cash', first, cashClosing), upi_view: allView('upi_view', 0, sumView('upi_view', 'closing')) },
    total_closing: totalClosing, upi_total: tot.upi, cash_closing: cashClosing, counted_cash: counted,
    last_route: lastLine ? { route_id: lastLine.route_id, name: lastLine.name } : null,
    expected_cash: counted === null ? null : counted,
    diff: counted === null ? null : round2_(counted - cashClosing),
    note: wk.note, closed_by: wk.closed_by, closed_at: wk.closed_at
  };
  memo[mkey] = cb;
  return cb;
}

/* Possible double entry: same amount, entered on the same day (cash or UPI), still not undone.
   Only a hint. Nothing is changed or removed automatically. Excel-imported entries are skipped. */
function dupGroups_(entries) {
  const g = {};
  (entries || []).forEach(function (e) {
    const day = String(e.at || '').slice(0, 10);
    if (!day || e.imported || String(e.id).indexOf('IMP-') === 0) return;
    const k = round2_(e.amount) + '|' + day;
    (g[k] = g[k] || []).push(e);
  });
  return Object.keys(g).map(function (k) { return g[k]; }).filter(function (a) { return a.length > 1; });
}

function snapshot_(db, week, user, did) {
  did = did || firstDistrict_(db);
  const dweeks = weeksOf_(db, did);
  const lastWeek = dweeks.length ? dweeks[dweeks.length - 1].week_date : '';
  const openWeeks = dweeks.filter(function (w) { return w.status !== 'closed'; });
  const openWeek = openWeeks.length ? openWeeks[openWeeks.length - 1] : null;
  week = week || (openWeek ? openWeek.week_date : lastWeek);
  // A week before the district's latest one is shown "as of" that week: balances count only payments up to it,
  // and only loans that had started by then are listed. The latest week behaves exactly as before.
  const past = !!(week && lastWeek && week < lastWeek);
  const paidAll = {}, paidWeek = {}, weekEntries = {}, reversed = {}, givenWeek = {};
  // A loan given this week is always listed, even if it is closed now, so the Collect totals match the cash book.
  db.dis.forEach(function (x) { if (x.week_date === week && !isAcc_(x)) givenWeek[x.loan_id] = 1; });
  db.payments.forEach(function (p) { if (p.reverses_entry_id) reversed[p.reverses_entry_id] = 1; });
  db.payments.forEach(function (p) {
    if (!past || p.week_date <= week) paidAll[p.loan_id] = (paidAll[p.loan_id] || 0) + p.amount;
    if (p.week_date === week) {
      paidWeek[p.loan_id] = (paidWeek[p.loan_id] || 0) + p.amount;
      if (p.amount > 0 && !reversed[p.entry_id]) (weekEntries[p.loan_id] = weekEntries[p.loan_id] || []).push({ id: p.entry_id, amount: p.amount, mode: p.mode, by: p.entered_by, at: p.entered_at });
    }
  });
  const after = db.settings.overdue_after_weeks;
  const routeOn = {};
  db.routes.forEach(function (r) { if (distOf_(r) === did && isOn_(r.active)) routeOn[r.route_id] = 1; });
  // Customer order inside a route: numbered ones first by `sort`, then the unnumbered ones in Loans-tab order (the Excel order from the import).
  const tabPos = {};
  db.loans.forEach(function (l, i) { tabPos[l.loan_id] = i; });
  const loans = db.loans.filter(function (l) {
    if (!routeOn[l.route_id]) return false;
    if (!past) return l.status === 'open' || (paidWeek[l.loan_id] || 0) > 0 || !!givenWeek[l.loan_id];
    if (l.start_date && l.start_date > week) return false;                 // not given yet in that week
    return l.status === 'open' || !!givenWeek[l.loan_id] || round2_(l.payable - (paidAll[l.loan_id] || 0)) > 0.009;   // closed later, but still owing then
  }).sort(function (a, b) {
    const sa = Number(a.sort) > 0 ? Number(a.sort) : Infinity, sb = Number(b.sort) > 0 ? Number(b.sort) : Infinity;
    return sa === sb ? tabPos[a.loan_id] - tabPos[b.loan_id] : (sa < sb ? -1 : 1);
  }).map(function (l) {
    const bal = round2_(l.payable - (paidAll[l.loan_id] || 0));
    const el = weeksElapsed_(week || lastWeek, l.start_date);
    return { loan_id: l.loan_id, route_id: l.route_id, customer: l.customer, agent: l.agent, phones: phonesOf_(l), weekly_amt: l.weekly_amt,
             balance: bal, elapsed: el, start_date: l.start_date || '', inactive: isInactive_(l), inactive_by: l.inactive_by || '', inactive_at: l.inactive_at || '',
             overdue: !isInactive_(l) && el !== null && el > after && el < 99 && bal !== 0,
             paid_week: paidWeek[l.loan_id] || 0, entries: weekEntries[l.loan_id] || [],
             status: l.status, link_id: l.link_id || '' };
  });
  return {
    user: user, week_date: week, district_id: did,
    district: ((db.districts || []).filter(function (d) { return d.district_id === did; })[0] || { name: 'District 1' }).name,
    weeks: dweeks.map(function (w) { return { week_date: w.week_date, status: w.status }; }),
    next_week: lastWeek ? addDays_(lastWeek, 7) : '',
    routes: routesFor_(db, week, did).filter(function (r) { return isOn_(r.active); }), loans: loans, cashbook: week ? cashBook_(db, week, did) : null,
    doubles: loans.reduce(function (n, l) { return n + dupGroups_(l.entries).length; }, 0),
    settings: db.settings
  };
}

/** One line per active district for the dashboard. */
function dashboard_(db, user) {
  const ds = (db.districts && db.districts.length) ? db.districts : [{ district_id: 'D1', name: 'District 1', active: 'TRUE' }];
  return ds.filter(function (d) { return isOn_(d.active); }).map(function (d) {
    const sn = snapshot_(db, null, user, d.district_id);
    const cb = sn.cashbook, wk = sn.weeks.filter(function (w) { return w.week_date === sn.week_date; })[0];
    const act = sn.loans.filter(function (l) { return !l.inactive; });
    const dRoutes = {};
    sn.routes.forEach(function (r) { dRoutes[r.route_id] = 1; });
    // Last entry: the newest payment, loan given or expense on this district's routes.
    const loanRt = {};
    db.loans.forEach(function (l) { loanRt[l.loan_id] = l.route_id; });
    let last = '';
    const seen = function (rid, at) { if (dRoutes[rid] && at && String(at) > last) last = String(at); };
    db.payments.forEach(function (p) { seen(loanRt[p.loan_id], p.entered_at); });
    db.dis.forEach(function (x) { seen(loanRt[x.loan_id], x.entered_at); });
    db.exp.forEach(function (x) { seen(x.route_id, x.entered_at); });
    return { district_id: d.district_id, name: d.name, category: d.category || '', routes: sn.routes.length, week_date: sn.week_date, status: wk ? wk.status : '',
             collected: cb ? cb.totals.collection : 0, upi: cb ? cb.totals.upi : 0, closing: cb ? cb.total_closing : 0,
             customers: sn.loans.length, active: act.length, inactive: sn.loans.length - act.length,
             paid: act.filter(function (l) { return l.paid_week > 0; }).length,
             outstanding: round2_(sum_(sn.loans, function (l) { return l.balance > 0 ? l.balance : 0; })), last_entry: last,
             overdue: act.filter(function (l) { return l.overdue; }).length, doubles: sn.doubles };
  });
}

function linkedLoans_(db, loanId) {
  const cur = (db.loans || []).filter(function (x) { return x.loan_id === loanId; })[0];
  if (!cur) return [];
  const name = String(cur.customer || '').trim().toLowerCase();
  const rid = cur.route_id;
  const lid = String(cur.link_id || '').trim();
  const curPhones = phonesOf_(cur);
  // a link_id starting with NONE means "explicitly unlinked": never linked to anything
  if (/^NONE/i.test(lid)) return [];
  return (db.loans || []).filter(function (l) {
    if (l.loan_id === loanId) return false;
    const ol = String(l.link_id || '').trim();
    if (/^NONE/i.test(ol)) return false;
    // manual link: same non-empty link_id
    if (lid && ol === lid) return true;
    // automatic links only when neither loan has a different manual link_id
    if (lid && ol) return false;
    // same phone number (primary or extra)
    const lPhones = phonesOf_(l);
    if (curPhones.length && curPhones.some(function (p) {
      const np = normPhone_(p);
      return np && lPhones.some(function (lp) { return normPhone_(lp) === np; });
    })) return true;
    // same customer name in same route
    if (name && rid && String(l.customer || '').trim().toLowerCase() === name && l.route_id === rid) return true;
    return false;
  }).map(function (l) {
    const pays = (db.payments || []).filter(function (p) { return p.loan_id === l.loan_id; });
    const paid = sum_(pays, function (p) { return p.amount; });
    const bal = round2_(l.payable - paid);
    const rt = (db.routes || []).filter(function (r) { return r.route_id === l.route_id; })[0];
    return {
      loan_id: l.loan_id,
      customer: l.customer,
      agent: l.agent,
      route: rt ? rt.name : '',
      route_id: l.route_id,
      start_date: l.start_date,
      weekly_amt: l.weekly_amt,
      payable: l.payable,
      paid: paid,
      balance: bal,
      status: l.status,
      inactive: isInactive_(l),
      link_id: l.link_id || ''
    };
  });
}

function loanHistory_(db, loanId) {
  const l = db.loans.filter(function (x) { return x.loan_id === loanId; })[0];
  if (!l) throw new Error('Loan not found');
  const route = db.routes.filter(function (r) { return r.route_id === l.route_id; })[0];
  const pays = db.payments.filter(function (p) { return p.loan_id === loanId; });
  const reversed = {};
  pays.forEach(function (p) { if (p.reverses_entry_id) reversed[p.reverses_entry_id] = 1; });
  const dis = db.dis.filter(function (x) { return x.loan_id === loanId; });
  const own = dis.filter(function (x) { return String(x.entry_id).indexOf('IMP-') !== 0; })[0]; // the row saved when the loan was entered in the app (Excel-imported loans have none)
  const dweeks = weeksOf_(db, routeDist_(db, l.route_id) || 'D1');
  const lastWeek = dweeks.length ? dweeks[dweeks.length - 1].week_date : '';
  const weekStatus = {};
  dweeks.forEach(function (w) { weekStatus[w.week_date] = w.status; });
  const known = {};
  pays.forEach(function (p) { known[p.week_date] = 1; });
  dweeks.forEach(function (w) { if (!l.start_date || w.week_date >= l.start_date) known[w.week_date] = 1; });
  const weekList = Object.keys(known).sort();
  let bal = l.payable;
  const lines = weekList.map(function (wk) {
    const inWeek = pays.filter(function (p) { return p.week_date === wk; });
    const amt = sum_(inWeek, function (p) { return p.amount; });
    bal = round2_(bal - amt);
    return {
      week_date: wk, amount: amt, balance: bal,
      entries: inWeek.filter(function (p) { return p.amount > 0 && !reversed[p.entry_id]; }).map(function (p) {
        return { id: p.entry_id, amount: p.amount, mode: p.mode, by: p.entered_by, at: p.entered_at, imported: String(p.entry_id).indexOf('IMP-') === 0 };
      }),
      reversals: inWeek.filter(function (p) { return p.amount < 0; }).length,
      week_status: weekStatus[wk] || ''
    };
  }).reverse();
  const paid = sum_(pays, function (p) { return p.amount; });
  return {
    loan_id: l.loan_id, customer: l.customer, agent: l.agent, phones: phonesOf_(l), route: route ? route.name : '', route_id: l.route_id,
    suggest_principal: dis.length ? dis[0].adapu : Math.round(l.payable / (1 + db.settings.loan_interest)),
    start_date: l.start_date, weekly_amt: l.weekly_amt, payable: l.payable,
    paid: round2_(paid), balance: round2_(l.payable - paid), status: l.status,
    inactive: isInactive_(l), inactive_by: l.inactive_by || '', inactive_at: l.inactive_at || '',
    elapsed: weeksElapsed_(lastWeek, l.start_date),
    link_id: l.link_id || '',
    linked: linkedLoans_(db, loanId),
    given: dis.map(function (x) { return { week_date: x.week_date, adapu: x.adapu, waived: x.waived, charge: round2_(chargeOf_(x, db.settings.charge_pct)) }; }),
    stored: own ? { week_date: own.week_date, adapu: own.adapu, waived: own.waived || 0, charge: round2_(chargeOf_(own, db.settings.charge_pct)), adapu_mode: own.adapu_mode === 'upi' ? 'upi' : 'cash', charge_mode: own.charge_mode === 'upi' ? 'upi' : 'cash', accounted: isAcc_(own) } : null,
    lines: lines
  };
}

function weekRow_(db, week, did) { return db.weeks.filter(function (w) { return w.week_date === week && distOf_(w) === did; })[0]; }
function needOpenWeek_(db, week, did) {
  const w = weekRow_(db, week, did);
  if (!w) throw new Error('Week ' + week + ' has not been started');
  if (w.status === 'closed') throw new Error('Week ' + week + ' is closed');
  return w;
}
function loanBalance_(db, loanId) {
  const l = db.loans.filter(function (x) { return x.loan_id === loanId; })[0];
  if (!l) throw new Error('Loan not found');
  return round2_(l.payable - sum_(db.payments.filter(function (p) { return p.loan_id === loanId; }), function (p) { return p.amount; }));
}
function closeCheck_(db, loanId, user) {
  const bal = loanBalance_(db, loanId);
  if (bal > 0.009 && user.role !== 'admin') throw new Error('Only admin can close a loan with a balance of ' + bal);
}
function weekFigures_(op) {
  const o = {};
  ['first_route_opening', 'head_collection', 'head_adapu', 'head_patru', 'head_expense'].forEach(function (k) {
    if (op[k] !== undefined && op[k] !== null) { const n = Number(op[k]); if (!(n >= 0)) throw new Error('Bad ' + k); o[k] = n; }
  });
  if (op.counted_cash !== undefined && op.counted_cash !== null && op.counted_cash !== '') {
    const n = Number(op.counted_cash); if (!(n >= 0)) throw new Error('Bad counted cash'); o.counted_cash = n;
  }
  return o;
}

/**
 * Applies one op to an in-memory db and returns the effects to write to the Sheet.
 * Throws (leaving db unchanged) when the op breaks a rule. The phone and the server both run this.
 */
function applyOp_(db, op, user, at) {
  const id = String(op.entry_id || '');
  if (!/^[\w-]{8,64}$/.test(id)) throw new Error('Bad entry id');
  const fx = [];
  const money = function (v, what) { const n = Number(v); if (!(n > 0) || n > 10000000) throw new Error('Bad ' + what); return n; };
  const loanOf = function (lid) { return db.loans.filter(function (l) { return l.loan_id === lid; })[0]; };
  // The district an entry belongs to: from its route or loan, or sent directly for week actions.
  const distFor = function () {
    if (op.route_id) { const r = routeOf_(db, op.route_id); if (!r) throw new Error('Unknown route'); return distOf_(r); }
    if (op.loan_id) { const l = loanOf(op.loan_id); if (!l) throw new Error('Unknown loan'); return routeDist_(db, l.route_id) || 'D1'; }
    const d = String(op.district_id || 'D1');
    if (!districtOk_(db, d)) throw new Error('Unknown district');
    return d;
  };
  const rowWeek = function () { if (!isDate_(op.week_date)) throw new Error('Bad week date'); return needOpenWeek_(db, op.week_date, distFor()); };
  const type = op.type;

  if (type === 'payment') {
    rowWeek();
    const l = loanOf(op.loan_id);
    if (!l) throw new Error('Unknown loan');
    if (l.status !== 'open') throw new Error('Loan is closed');
    const amt = money(op.amount, 'amount');
    const row = { entry_id: id, loan_id: l.loan_id, week_date: op.week_date, amount: amt, mode: op.mode === 'upi' ? 'upi' : 'cash', entered_by: user.user_id, entered_at: at, reverses_entry_id: '' };
    db.payments.push(row);
    fx.push({ t: 'append', tab: 'Payments', row: row });

  } else if (type === 'expense') {
    if (!canStaff_(db, user, 'staff_add_expense')) throw new Error('Adding expenses is disabled for staff');
    rowWeek();
    if (!db.routes.some(function (r) { return r.route_id === op.route_id; })) throw new Error('Unknown route');
    if (!isOn_(routeOf_(db, op.route_id).active)) throw new Error('This route is inactive');
    const amt = money(op.amount, 'amount');
    const row = { entry_id: id, route_id: op.route_id, week_date: op.week_date, amount: amt, note: String(op.note || '').slice(0, 200), entered_by: user.user_id, entered_at: at, mode: op.mode === 'upi' ? 'upi' : 'cash', category: String(op.category || '').slice(0, 40), replaces_entry_id: '' };
    db.exp.push(row);
    fx.push({ t: 'append', tab: 'Expenses', row: row });

  } else if (type === 'expenseEdit') {
    // Admin or staff. The old row is cancelled by a minus row (like an undone payment) and a new row is added, so nothing is lost.
    if (!canStaff_(db, user, 'staff_edit_expense')) throw new Error('Editing expenses is disabled for staff');
    const old = db.exp.filter(function (x) { return x.entry_id === op.target_entry_id; })[0];
    if (!old) throw new Error('Expense not found');
    if (old.amount <= 0) throw new Error('That entry is already cancelled');
    if (db.exp.some(function (x) { return x.amount < 0 && x.replaces_entry_id === old.entry_id; })) throw new Error('Already edited, open the latest line');
    needOpenWeek_(db, old.week_date, routeDist_(db, old.route_id) || 'D1');
    if (!isOn_(routeOf_(db, old.route_id).active)) throw new Error('This route is inactive');
    const amt = money(op.amount, 'amount');
    const cancel = { entry_id: id + '-r', route_id: old.route_id, week_date: old.week_date, amount: -old.amount, note: old.note, entered_by: user.user_id, entered_at: at, mode: old.mode, category: old.category, replaces_entry_id: old.entry_id };
    const row = { entry_id: id, route_id: old.route_id, week_date: old.week_date, amount: amt, note: String(op.note || '').slice(0, 200), entered_by: user.user_id, entered_at: at, mode: old.mode, category: String(op.category || '').slice(0, 40), replaces_entry_id: old.entry_id };
    db.exp.push(cancel);
    db.exp.push(row);
    fx.push({ t: 'append', tab: 'Expenses', row: cancel });
    fx.push({ t: 'append', tab: 'Expenses', row: row });

  } else if (type === 'expenseDelete') {
    // Admin or staff. Only a minus row is added: the old row stays in the Sheet and stops counting.
    if (!canStaff_(db, user, 'staff_edit_expense')) throw new Error('Deleting expenses is disabled for staff');
    const old = db.exp.filter(function (x) { return x.entry_id === op.target_entry_id; })[0];
    if (!old) throw new Error('Expense not found');
    if (old.amount <= 0) throw new Error('That entry is already cancelled');
    if (db.exp.some(function (x) { return x.amount < 0 && x.replaces_entry_id === old.entry_id; })) throw new Error('Already edited or deleted, open the latest line');
    needOpenWeek_(db, old.week_date, routeDist_(db, old.route_id) || 'D1');
    const cancel = { entry_id: id, route_id: old.route_id, week_date: old.week_date, amount: -old.amount, note: old.note, entered_by: user.user_id, entered_at: at, mode: old.mode, category: old.category, replaces_entry_id: old.entry_id };
    db.exp.push(cancel);
    fx.push({ t: 'append', tab: 'Expenses', row: cancel });


  } else if (type === 'loan') {
    rowWeek();
    if (!db.routes.some(function (r) { return r.route_id === op.route_id; })) throw new Error('Unknown route');
    if (!isOn_(routeOf_(db, op.route_id).active)) throw new Error('This route is inactive');
    const principal = money(op.principal, 'loan amount');
    const customer = String(op.customer || '').trim();
    if (!customer) throw new Error('Customer name needed');
    const s = db.settings;
    const amountOr = function (v, dflt, what) {
      if (v === undefined || v === null || v === '') return round2_(dflt);
      const n = Number(v);
      if (!(n >= 0) || n > 10000000) throw new Error('Bad ' + what);
      return round2_(n);
    };
    const interest = amountOr(op.interest, principal * s.loan_interest, 'interest');
    const charge = amountOr(op.charge, principal * s.charge_pct, 'writing charge');
    const payable = round2_(principal + interest);
    const weekly = Number(op.weekly_amt) > 0 ? Number(op.weekly_amt) : round2_(payable / s.loan_weeks);
    const waived = Math.min(Math.max(Number(op.waived) || 0, 0), charge);
    const closeId = String(op.close_loan_id || '');
    // Already accounted in an earlier week (admin only): saved like an Excel loan, with its own start date and NO disbursement row, so no week's cash book changes.
    const acc = op.accounted === true;
    if (acc) {
      if (user.role !== 'admin') throw new Error('Only admin can enter an already accounted loan');
      if (!isDate_(op.start_date)) throw new Error('Enter the date the loan was given');
      if (op.start_date > op.week_date) throw new Error('The loan date cannot be after this week');
    }
    if (!acc && !canStaff_(db, user, 'staff_new_loan')) throw new Error('Creating new loans is disabled for staff');
    if (closeId) closeCheck_(db, closeId, user);
    const lid = 'N' + id.replace(/[^\w]/g, '').slice(0, 14);
    if (loanOf(lid)) throw new Error('Duplicate loan');
    const loan = { loan_id: lid, route_id: op.route_id, customer: customer, agent: String(op.agent || '').trim(), start_date: acc ? op.start_date : op.week_date, weekly_amt: weekly, payable: payable, status: 'open', note: '', phone: cleanPhone_(Array.isArray(op.phones) ? op.phones[0] : op.phone), phone2: (Array.isArray(op.phones) ? op.phones.slice(1) : []).map(cleanPhone_).filter(Boolean).join(',') };
    const dis = { entry_id: id, loan_id: lid, week_date: op.week_date, adapu: principal, waived: waived, charge: charge, entered_by: user.user_id, entered_at: at, adapu_mode: op.adapu_mode === 'upi' ? 'upi' : 'cash', charge_mode: op.charge_mode === 'upi' ? 'upi' : 'cash' };
    // Position in the route: right after another customer's loan (a clone: the old loan) or at the top. No position = the end of the route.
    const afterId = String(op.after_loan_id || ''), atTop = op.place === 'first';
    let nums = null;
    if (afterId || atTop) {
      const ord = db.loans.map(function (l, i) { return { l: l, i: i }; }).filter(function (o) { return o.l.route_id === op.route_id; })
        .sort(function (a, b) {
          const sa = Number(a.l.sort) > 0 ? Number(a.l.sort) : Infinity, sb = Number(b.l.sort) > 0 ? Number(b.l.sort) : Infinity;
          return sa === sb ? a.i - b.i : (sa < sb ? -1 : 1);
        }).map(function (o) { return o.l.loan_id; });
      let at0 = 0;
      if (!atTop) { at0 = ord.indexOf(afterId) + 1; if (!at0) throw new Error('Customer not on this route'); }
      ord.splice(at0, 0, lid);
      nums = {};
      ord.forEach(function (x, i) { nums[x] = i + 1; });
    }
    db.loans.push(loan);
    if (!acc) db.dis.push(dis);
    fx.push({ t: 'append', tab: 'Loans', row: loan }); if (!acc) fx.push({ t: 'append', tab: 'LoanDisbursements', row: dis });
    if (closeId) {
      loanOf(closeId).status = 'closed';
      fx.push({ t: 'loanStatus', loan_id: closeId, status: 'closed' });
    }
    if (nums) {
      Object.keys(nums).forEach(function (x) { loanOf(x).sort = nums[x]; });
      fx.push({ t: 'loanSorts', nums: nums });
    }

  } else if (type === 'reverse') {
    if (!canStaff_(db, user, 'staff_undo_payment')) throw new Error('Only admin can undo a payment');
    const p = db.payments.filter(function (x) { return x.entry_id === op.target_entry_id; })[0];
    if (!p) throw new Error('Payment not found');
    if (p.amount <= 0) throw new Error('That entry is already an undo');
    const pl = loanOf(p.loan_id);
    needOpenWeek_(db, p.week_date, pl ? (routeDist_(db, pl.route_id) || 'D1') : 'D1');
    if (db.payments.some(function (x) { return x.reverses_entry_id === p.entry_id; })) throw new Error('Already undone');
    const row = { entry_id: id, loan_id: p.loan_id, week_date: p.week_date, amount: -p.amount, mode: p.mode, entered_by: user.user_id, entered_at: at, reverses_entry_id: p.entry_id };
    db.payments.push(row);
    fx.push({ t: 'append', tab: 'Payments', row: row });

  } else if (type === 'loanStatus') {
    const l = loanOf(op.loan_id);
    if (!l) throw new Error('Loan not found');
    const st = op.status === 'closed' ? 'closed' : 'open';
    if (st === 'closed') closeCheck_(db, op.loan_id, user);
    else if (user.role !== 'admin') throw new Error('Only admin can reopen a loan');
    l.status = st;
    fx.push({ t: 'loanStatus', loan_id: l.loan_id, status: st });

  } else if (type === 'loanEdit') {
    const l = loanOf(op.loan_id);
    if (!l) throw new Error('Loan not found');
    if ((op.customer !== undefined || op.phones !== undefined) && !canStaff_(db, user, 'staff_edit_customer')) throw new Error('Editing customer info is disabled for staff');
    // Only the fields that were sent are changed, so two people editing different fields do not undo each other.
    const vals = {};
    if (op.customer !== undefined) {
      const customer = String(op.customer || '').trim();
      if (!customer) throw new Error('Customer name needed');
      vals.customer = customer.slice(0, 80);
    }
    if (op.agent !== undefined) vals.agent = String(op.agent || '').trim().slice(0, 60);
    if (op.weekly_amt !== undefined) {
      const weekly = Number(op.weekly_amt);
      if (!(weekly > 0) || weekly > 10000000) throw new Error('Bad weekly amount');
      vals.weekly_amt = round2_(weekly);
    }
    if (op.route_id !== undefined) {
      if (!db.routes.some(function (r) { return r.route_id === op.route_id; })) throw new Error('Unknown route');
      vals.route_id = op.route_id;
    }
    if (op.phones !== undefined) {
      const ph = (Array.isArray(op.phones) ? op.phones : []).map(cleanPhone_).filter(Boolean);
      vals.phone = ph[0] || '';
      vals.phone2 = ph.slice(1).join(',');
    }
    if (op.link_id !== undefined) {
      if (!canStaff_(db, user, 'staff_link_accounts')) throw new Error('Linking accounts is disabled for staff');
      vals.link_id = String(op.link_id || '').trim();
    }
    // Money values as entered at the start (admin only). A loan entered in the app has its own disbursement row; an Excel-imported loan has only the payable.
    let own = null, dvals = null;
    if (['principal', 'interest', 'charge', 'waived', 'adapu_mode', 'charge_mode', 'accounted', 'start_date'].some(function (k) { return op[k] !== undefined; })) {
      if (user.role !== 'admin') throw new Error('Only admin can change the loan amounts');
      own = db.dis.filter(function (x) { return x.loan_id === l.loan_id && String(x.entry_id).indexOf('IMP-') !== 0; })[0] || null;
      const nonNeg = function (v, what) { const n = Number(v); if (!(n >= 0) || n > 10000000) throw new Error('Bad ' + what); return round2_(n); };
      if (op.principal !== undefined || op.interest !== undefined) {
        if (!own && (op.principal === undefined || op.interest === undefined)) throw new Error('Send the loan amount and the interest together');
        const P = op.principal !== undefined ? money(op.principal, 'loan amount') : own.adapu;
        const I = op.interest !== undefined ? nonNeg(op.interest, 'interest') : round2_(l.payable - own.adapu);
        const payable = round2_(P + I);
        const paid = sum_(db.payments.filter(function (p) { return p.loan_id === l.loan_id; }), function (p) { return p.amount; });
        if (payable < paid - 0.009) throw new Error('Loan plus interest cannot be less than the ' + paid + ' already paid');
        vals.payable = payable;
        if (own && op.principal !== undefined) (dvals = dvals || {}).adapu = round2_(P);
      }
      if (['charge', 'waived', 'adapu_mode', 'charge_mode'].some(function (k) { return op[k] !== undefined; })) {
        if (!own) throw new Error('This loan came from Excel, so its writing charge is not stored');
        const ch = op.charge !== undefined ? nonNeg(op.charge, 'writing charge') : round2_(chargeOf_(own, db.settings.charge_pct));
        const wv = op.waived !== undefined ? nonNeg(op.waived, 'waive off') : Number(own.waived) || 0;
        if (wv > ch) throw new Error('Waive off is more than the writing charge');
        dvals = dvals || {};
        if (op.charge !== undefined) dvals.charge = ch;
        if (op.waived !== undefined) dvals.waived = wv;
        if (op.adapu_mode !== undefined) dvals.adapu_mode = op.adapu_mode === 'upi' ? 'upi' : 'cash';
        if (op.charge_mode !== undefined) dvals.charge_mode = op.charge_mode === 'upi' ? 'upi' : 'cash';
      }
      // Date the loan was given (an earlier week), and "already accounted earlier": the stored loan amount and charge stop counting in the cash book of the week the loan was entered.
      if (op.start_date !== undefined) {
        if (!isDate_(op.start_date)) throw new Error('Enter the date the loan was given');
        const wks = weeksOf_(db, routeDist_(db, l.route_id) || 'D1');
        if (wks.length && op.start_date > wks[wks.length - 1].week_date) throw new Error('The loan date cannot be after the latest week');
        vals.start_date = op.start_date;
      }
      if (op.accounted !== undefined) {
        if (!own) throw new Error('This loan has no stored loan amount, so it is already outside the cash book');
        (dvals = dvals || {}).accounted = op.accounted === true ? 'TRUE' : '';
      }

      // These numbers sit in the cash book of the week the loan was given, so that week must still be open.
      if (dvals && own) needOpenWeek_(db, own.week_date, routeDist_(db, l.route_id) || 'D1');
    }
    if (!Object.keys(vals).length && !dvals) throw new Error('Nothing to change');
    if (Object.keys(vals).length) {
      Object.assign(l, vals);
      fx.push({ t: 'loanEdit', loan_id: l.loan_id, vals: vals });
    }
    if (dvals) {
      Object.assign(own, dvals);
      fx.push({ t: 'disEdit', entry_id: own.entry_id, vals: dvals });
    }

  } else if (type === 'loanDelete') {
    // Admin only. The loan and its disbursement row(s) are removed, so it no longer counts in the cash book or any list. A loan with payments must have them undone first.
    if (user.role !== 'admin') throw new Error('Only admin can delete a loan');
    const l = loanOf(op.loan_id);
    if (!l) throw new Error('Loan not found');
    const paid = sum_(db.payments.filter(function (p) { return p.loan_id === l.loan_id; }), function (p) { return p.amount; });
    if (paid > 0.009) throw new Error('This loan has ' + paid + ' paid. Undo its payments first');
    const rows = db.dis.filter(function (x) { return x.loan_id === l.loan_id; });
    rows.forEach(function (x) { if (!isAcc_(x)) needOpenWeek_(db, x.week_date, routeDist_(db, l.route_id) || 'D1'); });
    db.loans.splice(db.loans.indexOf(l), 1);
    rows.forEach(function (x) { db.dis.splice(db.dis.indexOf(x), 1); });
    fx.push({ t: 'loanDelete', loan_id: l.loan_id });

  } else if (type === 'loanOrder') {
    // Admin or staff. Saves the customer order of one route: the listed loans become 1..n, the others of that route follow after them.
    const rid = String(op.route_id || '');
    if (!db.routes.some(function (r) { return r.route_id === rid; })) throw new Error('Unknown route');
    const ids = (Array.isArray(op.order) ? op.order : String(op.order || '').split(',')).map(function (s) { return String(s).trim(); }).filter(Boolean);
    const seenId = {};
    ids.forEach(function (x) {
      const l = loanOf(x);
      if (!l || l.route_id !== rid) throw new Error('Customer not on this route');
      if (seenId[x]) throw new Error('A customer is listed twice');
      seenId[x] = 1;
    });
    if (!ids.length) throw new Error('Nothing to order');
    const rest = db.loans.map(function (l, i) { return { l: l, i: i }; }).filter(function (o) { return o.l.route_id === rid && !seenId[o.l.loan_id]; })
      .sort(function (a, b) {
        const sa = Number(a.l.sort) > 0 ? Number(a.l.sort) : Infinity, sb = Number(b.l.sort) > 0 ? Number(b.l.sort) : Infinity;
        return sa === sb ? a.i - b.i : (sa < sb ? -1 : 1);
      }).map(function (o) { return o.l.loan_id; });
    const nums = {};
    ids.concat(rest).forEach(function (x, i) { nums[x] = i + 1; loanOf(x).sort = i + 1; });
    fx.push({ t: 'loanSorts', nums: nums });

  } else if (type === 'loanInactive') {
    // Marked by hand, by admin or staff (if permitted). Only the flag changes: loan, balance, payments and the cash book stay as they are.
    if (!canStaff_(db, user, 'staff_set_inactive')) throw new Error('Marking inactive is disabled for staff');
    const l = loanOf(op.loan_id);
    if (!l) throw new Error('Loan not found');
    const on = op.inactive === true || op.inactive === 'true';
    const vals = on ? { inactive: 'TRUE', inactive_by: user.user_id, inactive_at: at } : { inactive: '', inactive_by: '', inactive_at: '' };
    Object.assign(l, vals);
    fx.push({ t: 'loanEdit', loan_id: l.loan_id, vals: vals });

  } else if (type === 'routeCash') {
    rowWeek();
    if (!db.routes.some(function (r) { return r.route_id === op.route_id; })) throw new Error('Unknown route');
    const n = Number(op.amount);
    if (op.amount === '' || op.amount === null || op.amount === undefined || !(n >= 0) || n > 100000000) throw new Error('Bad cash in hand');
    db.routecash = db.routecash || [];
    const row = { week_date: op.week_date, route_id: op.route_id, cash_in_hand: n, entered_by: user.user_id, entered_at: at };
    const ex = db.routecash.filter(function (x) { return x.week_date === op.week_date && x.route_id === op.route_id; })[0];
    if (ex) Object.assign(ex, row); else db.routecash.push(row);
    fx.push({ t: 'routeCashSet', row: row });

  } else if (type === 'routeOrder') {
    if (user.role !== 'admin') throw new Error('Only admin can change the route order');
    if (!isDate_(op.week_date)) throw new Error('Bad week date');
    const did = distFor();
    /* the open week, or a FUTURE week (after the district's last week) that has not been started yet */
    if (weekRow_(db, op.week_date, did)) needOpenWeek_(db, op.week_date, did);
    else {
      let lastWk = '';
      weeksOf_(db, did).forEach(function (w) { if (w.week_date > lastWk) lastWk = w.week_date; });
      if (!lastWk || op.week_date <= lastWk) throw new Error('Pick the open week or a later week');
    }
    db.routeorder = db.routeorder || [];
    if (op.remove) {
      if (weekRow_(db, op.week_date, did)) throw new Error('Only a change scheduled for a future week can be removed');
      const had = db.routeorder.filter(function (x) { return x.week_date === op.week_date && distOf_(x) === did; })[0];
      if (!had) throw new Error('Nothing is scheduled for ' + op.week_date);
      db.routeorder = db.routeorder.filter(function (x) { return x !== had; });
      fx.push({ t: 'routeOrderDel', row: { week_date: op.week_date, district_id: did } });
      return fx;
    }
    const ids = (Array.isArray(op.order) ? op.order : String(op.order || '').split(',')).map(function (s) { return String(s).trim(); }).filter(Boolean);
    const all = db.routes.filter(function (r) { return distOf_(r) === did && isOn_(r.active); }).map(function (r) { return r.route_id; });
    const seen = {};
    ids.forEach(function (x) { seen[x] = (seen[x] || 0) + 1; });
    if (ids.length !== all.length || all.some(function (x) { return seen[x] !== 1; })) throw new Error('The order must list every route once');
    const row = { week_date: op.week_date, route_ids: ids.join(','), entered_by: user.user_id, entered_at: at, district_id: did };
    db.routeorder = db.routeorder || [];
    const ex = db.routeorder.filter(function (x) { return x.week_date === op.week_date && distOf_(x) === did; })[0];
    if (ex) Object.assign(ex, row); else db.routeorder.push(row);
    fx.push({ t: 'routeOrderSet', row: row });

  } else if (type === 'weekStart') {
    const week = op.week_date;
    if (!isDate_(week)) throw new Error('Bad week date');
    const did = distFor();
    if (weekRow_(db, week, did)) throw new Error('Week already exists');
    const dw = weeksOf_(db, did);
    const last = dw.length ? dw[dw.length - 1] : null;
    if (last && week <= last.week_date) throw new Error('New week must be after ' + last.week_date);
    if (last && week !== addDays_(last.week_date, 7)) throw new Error('You can only start the next week (' + addDays_(last.week_date, 7) + ')');
    const openWeeks = dw.filter(function (w) { return w.status !== 'closed'; });
    if (openWeeks.length >= 1 && user.role !== 'admin') throw new Error('Close ' + openWeeks[0].week_date + ' first');
    if (openWeeks.length >= 2) throw new Error('You already have 2 open weeks (' + openWeeks[0].week_date + ' and ' + openWeeks[1].week_date + '). Close earlier weeks first.');
    const first = Number(op.first_route_opening);
    if (!(first >= 0)) throw new Error('Enter the opening cash held by the first route');
    const override = last ? null : Number(op.total_opening || 0);
    const w = { week_date: week, total_opening_override: override, first_route_opening: first, head_collection: 0, head_adapu: 0, head_patru: 0, head_expense: 0, counted_cash: null, diff: null, status: 'open', closed_by: '', closed_at: '', note: '', district_id: did };
    db.weeks.push(w);
    fx.push({ t: 'append', tab: 'Weeks', row: Object.assign({}, w, { total_opening_override: override === null ? '' : override, counted_cash: '', diff: '' }) });

  } else if (type === 'weekDelete') {
    if (user.role !== 'admin') throw new Error('Only admin can delete a week');
    const week = op.week_date;
    if (!isDate_(week)) throw new Error('Bad week date');
    const did = distFor();
    const w = weekRow_(db, week, did);
    if (!w) throw new Error('Week not found');
    if (w.status === 'closed') throw new Error('Cannot delete a closed week');
    const dw = weeksOf_(db, did);
    const last = dw.length ? dw[dw.length - 1] : null;
    if (last && last.week_date !== week) throw new Error('Only the latest week can be deleted');
    const loanRoute = {};
    (db.loans || []).forEach(function (l) { loanRoute[l.loan_id] = l.route_id; });
    const hasPay = (db.payments || []).some(function (p) { return p.week_date === week && routeDist_(db, loanRoute[p.loan_id]) === did; });
    if (hasPay) throw new Error('Cannot delete week: payments have been entered in this week');
    const hasDis = (db.dis || []).some(function (d) { return d.week_date === week && !isAcc_(d) && routeDist_(db, loanRoute[d.loan_id]) === did; });
    if (hasDis) throw new Error('Cannot delete week: loans have been given in this week');
    const hasExp = (db.exp || []).some(function (x) { return x.week_date === week && routeDist_(db, x.route_id) === did; });
    if (hasExp) throw new Error('Cannot delete week: expenses have been entered in this week');
    const idx = db.weeks.findIndex(function (x) { return x.week_date === week && distOf_(x) === did; });
    if (idx >= 0) db.weeks.splice(idx, 1);
    fx.push({ t: 'weekDelete', week: week, did: did });

  } else if (type === 'weekSave') {
    if (!canStaff_(db, user, 'staff_save_cashbook')) throw new Error('Saving cash book figures is disabled for staff');
    const w = rowWeek();
    const figs = weekFigures_(op);
    Object.assign(w, figs);
    if (Object.keys(figs).length) fx.push({ t: 'weekSet', week: op.week_date, did: distOf_(w), vals: figs });

  } else if (type === 'weekClose') {
    if (!canStaff_(db, user, 'staff_close_week')) throw new Error('Closing the week is disabled for staff');
    const w = rowWeek();
    const figs = weekFigures_(op);
    const old = Object.assign({}, w);
    Object.assign(w, figs);
    try {
      const cb = cashBook_(db, op.week_date, distOf_(w));
      if (cb.counted_cash === null) throw new Error('Enter the Cash in hand for the week first');
      if (op.expected_diff === undefined || op.expected_diff === null) op.expected_diff = cb.diff;
      else if (Math.abs(cb.diff - Number(op.expected_diff)) > 0.009) {
        throw new Error('Totals changed since you counted (difference is now ' + cb.diff + ', you saw ' + op.expected_diff + '). Check the cash book and close again.');
      }
      const note = String(op.note || '').slice(0, 300);
      const vals = Object.assign({}, figs, { counted_cash: cb.counted_cash, diff: cb.diff, status: 'closed', closed_by: user.user_id, closed_at: at, note: note });
      Object.assign(w, vals);
      fx.push({ t: 'weekSet', week: op.week_date, did: distOf_(w), vals: vals });
    } catch (e) { Object.assign(w, old); throw e; }

  } else if (type === 'weekReopen') {
    if (user.role !== 'admin') throw new Error('Only admin can reopen a week');
    if (!isDate_(op.week_date)) throw new Error('Bad week date');
    const did = distFor();
    const w = weekRow_(db, op.week_date, did);
    if (!w) throw new Error('Week not found');
    if (weeksOf_(db, did).some(function (x) { return x.week_date > op.week_date; })) throw new Error('Only the latest week can be reopened');
    w.status = 'open'; w.closed_by = ''; w.closed_at = '';
    fx.push({ t: 'weekSet', week: op.week_date, did: did, vals: { status: 'open', closed_by: '', closed_at: '' } });

  } else if (type === 'districtAdd') {
    if (user.role !== 'admin') throw new Error('Only admin can add a district');
    const name = String(op.name || '').trim().slice(0, 40);
    if (!name) throw new Error('District name needed');
    if ((db.districts || []).some(function (d) { return d.name.toLowerCase() === name.toLowerCase(); })) throw new Error('That district already exists');
    const did = 'D' + id.replace(/[^\w]/g, '').slice(0, 10);
    const category = String(op.category || '').trim().slice(0, 40);
    const row = { district_id: did, name: name, sort: (db.districts || []).length + 1, active: 'TRUE', category: category };
    db.districts = db.districts || [];
    db.districts.push(row);
    fx.push({ t: 'append', tab: 'Districts', row: row });

  } else if (type === 'districtEdit') {
    if (user.role !== 'admin') throw new Error('Only admin can change a district');
    const d = (db.districts || []).filter(function (x) { return x.district_id === op.district_id; })[0];
    if (!d) throw new Error('Unknown district');
    const vals = {};
    if (op.name !== undefined) {
      const name = String(op.name || '').trim().slice(0, 40);
      if (!name) throw new Error('District name needed');
      if (db.districts.some(function (x) { return x !== d && x.name.toLowerCase() === name.toLowerCase(); })) throw new Error('That district already exists');
      vals.name = name;
    }
    if (op.active !== undefined) {
      vals.active = op.active ? 'TRUE' : 'FALSE';
      if (!op.active && db.districts.filter(function (x) { return x !== d && isOn_(x.active); }).length === 0) throw new Error('At least one district must stay active');
    }
    if (op.category !== undefined) {
      vals.category = String(op.category || '').trim().slice(0, 40);
    }
    if (!Object.keys(vals).length) throw new Error('Nothing to change');
    Object.assign(d, vals);
    fx.push({ t: 'rowEdit', tab: 'Districts', key: 'district_id', id: d.district_id, vals: vals });

  } else if (type === 'routeAdd') {
    if (user.role !== 'admin') throw new Error('Only admin can add a route');
    const did = String(op.district_id || '');
    if (!districtOk_(db, did)) throw new Error('Unknown district');
    const name = String(op.name || '').trim().slice(0, 40);
    if (!name) throw new Error('Route name needed');
    if (db.routes.some(function (r) { return distOf_(r) === did && r.name.toLowerCase() === name.toLowerCase(); })) throw new Error('That route already exists in this district');
    const rid = 'R' + id.replace(/[^\w]/g, '').slice(0, 10);
    const row = { route_id: rid, name: name, sort: db.routes.length + 1, district_id: did, active: 'TRUE' };
    db.routes.push(row);
    fx.push({ t: 'append', tab: 'Routes', row: row });

  } else if (type === 'routeEdit') {
    if (user.role !== 'admin') throw new Error('Only admin can change a route');
    const r = routeOf_(db, op.route_id);
    if (!r) throw new Error('Unknown route');
    const vals = {};
    if (op.name !== undefined) {
      const name = String(op.name || '').trim().slice(0, 40);
      if (!name) throw new Error('Route name needed');
      if (db.routes.some(function (x) { return x !== r && distOf_(x) === distOf_(r) && x.name.toLowerCase() === name.toLowerCase(); })) throw new Error('That route already exists in this district');
      vals.name = name;
    }
    if (op.active !== undefined) {
      if (!op.active) {
        const unpaid = db.loans.filter(function (l) { return l.route_id === r.route_id && l.status === 'open' && loanBalance_(db, l.loan_id) > 0.009; }).length;
        if (unpaid && !op.confirm_unpaid) throw new Error(unpaid + ' open loans with a balance are on this route. Confirm to make it inactive.');
      }
      vals.active = op.active ? 'TRUE' : 'FALSE';
    }
    if (!Object.keys(vals).length) throw new Error('Nothing to change');
    Object.assign(r, vals);
    fx.push({ t: 'rowEdit', tab: 'Routes', key: 'route_id', id: r.route_id, vals: vals });

  } else if (type === 'categoryAdd') {
    if (user.role !== 'admin') throw new Error('Only admin can add an expense category');
    const name = String(op.name || '').trim().slice(0, 40);
    if (!name) throw new Error('Category name needed');
    db.categories = db.categories || [];
    const same = db.categories.filter(function (c) { return c.name.toLowerCase() === name.toLowerCase(); })[0];
    if (same && isOn_(same.active)) throw new Error('That category already exists');
    if (same) { same.active = 'TRUE'; fx.push({ t: 'rowEdit', tab: 'Categories', key: 'cat_id', id: same.cat_id, vals: { active: 'TRUE' } }); }
    else {
      const row = { cat_id: 'C' + id.replace(/[^\w]/g, '').slice(0, 10), name: name, sort: db.categories.length + 1, active: 'TRUE' };
      db.categories.push(row);
      fx.push({ t: 'append', tab: 'Categories', row: row });
    }

  } else if (type === 'categoryRemove') {
    if (user.role !== 'admin') throw new Error('Only admin can remove an expense category');
    const c = (db.categories || []).filter(function (x) { return x.cat_id === op.cat_id; })[0];
    if (!c) throw new Error('Unknown category');
    c.active = 'FALSE';
    fx.push({ t: 'rowEdit', tab: 'Categories', key: 'cat_id', id: c.cat_id, vals: { active: 'FALSE' } });
  } else if (type === 'categoryEdit') {
    /* Admin edits a category: its name and its min / max amount (blank = no limit). The amount rule itself is checked on the phone only. */
    if (user.role !== 'admin') throw new Error('Only admin can edit an expense category');
    const c = (db.categories || []).filter(function (x) { return x.cat_id === op.cat_id; })[0];
    if (!c) throw new Error('Unknown category');
    const name = String(op.name == null ? c.name : op.name).trim().slice(0, 40);
    if (!name) throw new Error('Category name needed');
    if (db.categories.some(function (x) { return x !== c && x.name.toLowerCase() === name.toLowerCase(); })) throw new Error('That category already exists');
    const lim = function (v, label) {
      if (v === undefined || v === null || String(v).trim() === '') return null;
      const n = Number(v);
      if (!isFinite(n) || n < 0) throw new Error(label + ' must be a number, 0 or more');
      return n;
    };
    const mn = lim(op.min, 'Minimum'), mx = lim(op.max, 'Maximum');
    if (mn !== null && mx !== null && mx < mn) throw new Error('Maximum cannot be lower than minimum');
    c.name = name; c.min_amount = mn; c.max_amount = mx;
    fx.push({ t: 'rowEdit', tab: 'Categories', key: 'cat_id', id: c.cat_id, vals: { name: name, min_amount: mn === null ? '' : mn, max_amount: mx === null ? '' : mx } });



  } else if (type === 'waSet' || type === 'waBulk') {
    /* WhatsApp service on or off. Admin only. The flag is stored on each loan row; one customer = the loan and all its linked loans together. */
    if (user.role !== 'admin') throw new Error('Only admin can change the WhatsApp service');
    let targetVal = '';
    if (op.bot !== undefined || op.remind !== undefined) {
      const b = !!op.bot, r = !!op.remind;
      targetVal = (b && r) ? 'TRUE' : (b ? 'bot' : (r ? 'remind' : ''));
    } else {
      const on = op.on === true || op.on === 'true' || op.on === 1;
      targetVal = on ? 'TRUE' : '';
    }
    const nums = {};
    const mark = function (l) { if (String(l.wa_on == null ? '' : l.wa_on) !== targetVal) { l.wa_on = targetVal; nums[l.loan_id] = targetVal; } };
    if (type === 'waSet') {
      const l0 = loanOf(op.loan_id);
      if (!l0) throw new Error('Loan not found');
      const grp = [l0].concat(linkedLoans_(db, l0.loan_id).map(function (x) { return loanOf(x.loan_id); }).filter(Boolean));
      if (targetVal && !grp.some(function (l) { return phonesOf_(l).length; })) throw new Error('Add a phone number first');
      grp.forEach(mark);
    } else {
      // off: every loan. on: every customer that has a phone (a loan without its own phone goes with its linked loans, so the customer is switched as one)
      (db.loans || []).slice().forEach(function (l) {
        if (!targetVal) { mark(l); return; }
        if (!phonesOf_(l).length) return;
        mark(l);
        linkedLoans_(db, l.loan_id).forEach(function (x) { const y = loanOf(x.loan_id); if (y) mark(y); });
      });
    }
    if (Object.keys(nums).length) fx.push({ t: 'loanWa', nums: nums });

  } else if (type === 'loanLink') {
    if (!canStaff_(db, user, 'staff_link_accounts')) throw new Error('Linking accounts is disabled for staff');
    const l1 = loanOf(op.loan_id);
    if (!l1) throw new Error('Loan not found');
    if (op.unlink) {
      l1.link_id = 'NONE_' + l1.loan_id;
      fx.push({ t: 'loanEdit', loan_id: l1.loan_id, vals: { link_id: l1.link_id } });
      if (op.target_loan_id) {
        const l2 = loanOf(op.target_loan_id);
        if (!l2) throw new Error('Target loan not found');
        l2.link_id = 'NONE_' + l2.loan_id;
        fx.push({ t: 'loanEdit', loan_id: l2.loan_id, vals: { link_id: l2.link_id } });
      }
    } else {
      const l2 = loanOf(op.target_loan_id);
      if (!l2) throw new Error('Target loan not found');
      const real = function (v) { v = String(v || '').trim(); return v && !/^NONE/i.test(v) ? v : ''; };
      const grp = real(l1.link_id) || real(l2.link_id) || ('G-' + l1.loan_id);
      l1.link_id = grp;
      l2.link_id = grp;
      fx.push({ t: 'loanEdit', loan_id: l1.loan_id, vals: { link_id: grp } });
      fx.push({ t: 'loanEdit', loan_id: l2.loan_id, vals: { link_id: grp } });
    }

  } else if (type === 'settingsSet') {
    if (user.role !== 'admin') throw new Error('Only admin can change settings');
    const pairs = op.settings ? Object.assign({}, op.settings) : {};
    if (op.key !== undefined) pairs[op.key] = op.val !== undefined ? op.val : op.value;
    const keys = Object.keys(pairs);
    if (!keys.length) throw new Error('No setting provided');
    keys.forEach(function (k) {
      const v = pairs[k];
      db.settings[k] = v;
      fx.push({ t: 'settingSet', key: k, value: v });
    });

  } else throw new Error('Unknown entry type');
  return fx;
}
