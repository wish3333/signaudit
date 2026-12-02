/* SignAudit engine — pure functions, no DOM, no network.
 *
 * Every number the site shows comes from compute() or alternatives(), so the
 * tests in tests/engine.test.js pin the same arithmetic the page paints.
 */
(function (root) {
  'use strict';

  var P = root.SA.pricing;

  /* ---------- numbers ---------- */

  function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function num(v) {
    if (v === null || v === undefined || v === '') return NaN;
    var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : NaN;
  }

  function money(n, cents) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    var v = cents === false ? Math.round(n) : round2(n);
    var neg = v < 0;
    var s = Math.abs(v).toFixed(cents === false ? 0 : 2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '−$' : '$') + s;
  }

  function num0(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function pct(n) {
    if (!isFinite(n)) return '—';
    return Math.round(n * 100) + '%';
  }

  /* ---------- vendors and plans ---------- */

  function vendor(id) {
    return P.vendors[id] || null;
  }

  function plan(vendorId, planId) {
    var v = vendor(vendorId);
    if (!v) return null;
    for (var i = 0; i < v.plans.length; i++) {
      if (v.plans[i].id === planId) return v.plans[i];
    }
    return null;
  }

  function terms(vendorId) {
    var v = vendor(vendorId);
    return v ? v.terms : [];
  }

  function termLabel(vendorId, termId) {
    var list = terms(vendorId);
    for (var i = 0; i < list.length; i++) if (list[i].id === termId) return list[i].label;
    return termId;
  }

  /* The seat count that actually gets billed. */
  function billedSeats(plan, seats) {
    var s = Math.max(1, Math.round(num(seats) || 1));
    if (plan.seatsFixed) return plan.seatsFixed;
    if (plan.minSeats) return Math.max(plan.minSeats, s);
    return s;
  }

  /* Envelopes included in a year, or null when the plan has no cap. The
   * monthly-term allowance is separate: DocuSign counts 10 a user a month
   * there, not 100 a year. */
  function yearlyAllowance(plan, term, seats) {
    if (term === 'monthly') {
      if (plan.envPerUserPerMonth) return plan.envPerUserPerMonth * seats * 12;
      if (plan.envPerMonth) return plan.envPerMonth * 12;
    }
    if (plan.envPerUserPerYear) return plan.envPerUserPerYear * seats;
    if (plan.envPerUserPerMonth) return plan.envPerUserPerMonth * seats * 12;
    if (plan.envPerMonth) return plan.envPerMonth * 12;
    return null;
  }

  function overageRate(plan, term) {
    if (!plan.overage) return null;
    var r = plan.overage[term];
    return typeof r === 'number' ? r : null;
  }

  function prepayRate(plan, term) {
    if (!plan.overage) return null;
    var r = plan.overage[term + 'Prepay'];
    return typeof r === 'number' ? r : null;
  }

  /* ---------- the audit ---------- */

  function compute(input) {
    input = input || {};
    var v = vendor(input.vendor);
    if (!v) return { ok: false, errors: ['Pick a vendor.'] };

    var pl = plan(v.id, input.plan) || v.plans[0];
    var term = input.term && v.terms.some(function (t) { return t.id === input.term; })
      ? input.term : v.defaultTerm;

    var errors = [];
    var env = num(input.envelopes);
    if (!isFinite(env) || env < 0) { errors.push('Enter how many envelopes you send a month.'); env = 0; }
    if (env === 0 && isFinite(num(input.envelopes))) errors.push('Enter at least one envelope a month.');

    var seats = billedSeats(pl, input.seats);
    var unit = pl.price[term];
    if (unit === null || unit === undefined) {
      errors.push('This plan has no published ' + term + ' price.');
      unit = 0;
    }

    /* Subscription. Premium is one price for the whole account. */
    var base;
    if (pl.flat) {
      base = unit * 12;
    } else if (pl.includedSeats) {
      var extra = Math.max(0, seats - pl.includedSeats);
      var extraRate = pl.extraSeat && typeof pl.extraSeat[term] === 'number' ? pl.extraSeat[term] : 0;
      base = (unit + extra * extraRate) * 12;
    } else {
      base = unit * seats * 12;
    }

    /* Usage. */
    var allowance = yearlyAllowance(pl, term, seats);
    var sent = env * 12;
    var overQty = allowance === null ? 0 : Math.max(0, sent - allowance);
    var rate = overageRate(pl, term);
    var overage = rate === null ? 0 : round2(overQty * rate);
    var canServeVolume = allowance === null || overQty === 0 || rate !== null;

    /* Add-ons, only where the vendor publishes a rate. */
    var smsCount = Math.max(0, num(input.sms) || 0);
    var idvCount = Math.max(0, num(input.idv) || 0);
    var addons = 0;
    var addonLines = [];
    if (v.addons && pl.id !== 'personal') {
      if (smsCount > 0) {
        var smsCost = round2(smsCount * 12 * v.addons.sms.rate);
        addons += smsCost;
        addonLines.push({ label: 'SMS, ' + num0(smsCount) + ' a month', amount: smsCost });
      }
      if (idvCount > 0) {
        var idvCost = round2(idvCount * 12 * v.addons.idv.rate);
        addons += idvCost;
        addonLines.push({ label: 'ID checks, ' + num0(idvCount) + ' a month', amount: idvCost });
      }
    }

    var total = round2(base + overage + addons);
    var listTotal = round2(base + addons);
    var utilisation = allowance === null ? null : sent / allowance;
    var perEnvelope = sent > 0 ? total / sent : null;

    var badges = [];
    if (v.commitment && (term === 'annual' || term === 'annualMonthly')) {
      badges.push({ tone: 'warn', text: '12-month commitment' });
    }
    if (term === 'annualMonthly' && typeof pl.price.annual === 'number') {
      var delta = round2((pl.price.annualMonthly - pl.price.annual) * (pl.flat ? 1 : seats) * 12);
      if (delta > 0) {
        badges.push({ tone: 'bad', text: '+' + money(delta) + ' to pay the same contract monthly' });
      }
    }
    if (term === 'monthly' && v.commitment) {
      badges.push({ tone: 'warn', text: 'No contract, at the monthly seat price' });
    }
    if (overQty > 0 && rate !== null) {
      badges.push({ tone: 'bad', text: num0(overQty) + ' envelopes over the cap' });
    }
    if (overage > 0 && base > 0 && overage / base >= 0.4) {
      badges.push({ tone: 'bad', text: 'Overage is ' + pct(overage / base) + ' of the subscription' });
    }
    if (utilisation !== null && utilisation < 0.5 && seats > 1) {
      badges.push({ tone: 'warn', text: 'Paying for ' + num0(allowance) + ' envelopes, sending ' + num0(sent) });
    }
    if (pl.minSeats && Math.round(num(input.seats) || 1) < pl.minSeats) {
      badges.push({ tone: 'neutral', text: 'Billed for ' + pl.minSeats + ' users minimum' });
    }

    var notes = [];
    if (!canServeVolume) {
      notes.push({
        tone: 'bad',
        text: 'This plan cannot carry ' + num0(env) + ' envelopes a month and sells none to add: ' + num0(allowance) + ' a year is the ceiling. The next plan up is the only way to send this volume.'
      });
    }
    if (rate !== null && overQty > 0) {
      var pre = prepayRate(pl, term);
      if (pre !== null) {
        var saving = round2(overQty * (rate - pre));
        notes.push({
          tone: 'info',
          text: 'Buying those ' + num0(overQty) + ' envelopes ahead at ' + money(pre) + ' each instead of ' + money(rate) + ' saves ' + money(saving) + ' a year. You pay for the block whether you use it or not.'
        });
      }
    }
    if (pl.id === 'personal' && env > 5) {
      notes.push({
        tone: 'bad',
        text: 'Personal includes five envelopes a month and DocuSign publishes no overage rate for it, so this volume means moving to Standard.'
      });
    }
    if (env > 0 && sent < 60) {
      notes.push({
        tone: 'info',
        text: 'At ' + num0(sent) + ' envelopes a year, a free plan (DocuSign Personal, BoldSign Essential, SignWell Free, Dropbox Sign Free) may cover you outright.'
      });
    }
    if (v.addons && pl.id === 'personal' && (smsCount > 0 || idvCount > 0)) {
      notes.push({ tone: 'info', text: 'SMS and ID verification add-ons need Standard or Business Pro, so they are not priced into this Personal total.' });
    }

    var termShort = termLabel(v.id, term);
    var pricePerSeat = pl.flat ? unit : unit;

    return {
      ok: errors.length === 0,
      errors: errors,
      vendorId: v.id,
      vendorName: v.name,
      planId: pl.id,
      planName: pl.name,
      planSummary: pl.summary,
      term: term,
      termLabel: termShort,
      seats: seats,
      requestedSeats: Math.max(1, Math.round(num(input.seats) || 1)),
      pricePerSeat: pricePerSeat,
      base: round2(base),
      listTotal: listTotal,
      allowance: allowance,
      sent: sent,
      overQty: overQty,
      overageRate: rate,
      overage: overage,
      addons: round2(addons),
      addonLines: addonLines,
      total: total,
      monthly: round2(total / 12),
      perEnvelope: perEnvelope,
      utilisation: utilisation,
      canServeVolume: canServeVolume,
      badges: badges,
      notes: notes,
      commitment: !!(v.commitment && (term === 'annual' || term === 'annualMonthly')),
      hasAddons: addonLines.length > 0
    };
  }

  /* ---------- alternatives ---------- */

  /* Cheapest plan at a vendor that carries this volume, billed yearly. */
  function bestPlan(vendorId, seats, envPerMonth) {
    var v = vendor(vendorId);
    if (!v) return null;
    var best = null;
    for (var i = 0; i < v.plans.length; i++) {
      var pl = v.plans[i];
      var term = v.terms[0].id;
      if (pl.price[term] === null || pl.price[term] === undefined) continue;
      if (pl.seatsFixed && seats > pl.seatsFixed) continue;
      var r = compute({ vendor: vendorId, plan: pl.id, term: term, seats: seats, envelopes: envPerMonth });
      if (!r.canServeVolume) continue;
      if (!best || r.total <= best.total) {
        best = {
          vendorId: vendorId,
          vendorName: v.name,
          planId: pl.id,
          planName: pl.name,
          term: term,
          seats: r.seats,
          total: r.total,
          monthly: r.monthly,
          perEnvelope: r.perEnvelope,
          allowance: r.allowance,
          overage: r.overage,
          summary: pl.summary,
          commitment: false
        };
      }
    }
    return best;
  }

  function alternatives(input) {
    var current = compute(input);
    var seats = Math.max(1, Math.round(num(input.seats) || 1));
    var env = Math.max(0, num(input.envelopes) || 0);
    var out = [];
    for (var i = 0; i < P.alternativeOrder.length; i++) {
      var id = P.alternativeOrder[i];
      if (id === current.vendorId) continue; /* never compare a vendor with itself */
      var alt = bestPlan(id, seats, env);
      if (!alt) continue;
      var saving = round2(current.total - alt.total);
      out.push({
        vendorId: alt.vendorId,
        vendorName: alt.vendorName,
        planName: alt.planName,
        termLabel: termLabel(alt.vendorId, alt.term),
        seats: alt.seats,
        total: alt.total,
        monthly: alt.monthly,
        perEnvelope: alt.perEnvelope,
        allowance: alt.allowance,
        summary: alt.summary,
        saving: saving,
        savingPct: current.total > 0 ? saving / current.total : 0,
        cheaper: saving > 0,
        line: P.alternativeLine[alt.vendorId] || ''
      });
    }
    out.sort(function (a, b) { return a.total - b.total; });

    /* A cheaper plan at the vendor you are already on is worth knowing about. */
    var same = bestPlan(current.vendorId, seats, env);
    var sameVendor = null;
    if (same && same.planId !== current.planId && same.total < current.total) {
      sameVendor = {
        planName: same.planName,
        total: same.total,
        saving: round2(current.total - same.total),
        termLabel: termLabel(same.vendorId, same.term)
      };
    }

    return { current: current, list: out, sameVendor: sameVendor, addonsExcluded: current.addons > 0 };
  }

  /* ---------- dates ---------- */

  function parseISO(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
    return d;
  }

  function iso(d) {
    if (!d) return '';
    var m = String(d.getUTCMonth() + 1).padStart(2, '0');
    var day = String(d.getUTCDate()).padStart(2, '0');
    return d.getUTCFullYear() + '-' + m + '-' + day;
  }

  /* The date the user reads on their own clock, used for "today". */
  function isoLocal(d) {
    if (!d) return '';
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function addDays(d, n) {
    var c = new Date(d.getTime());
    c.setUTCDate(c.getUTCDate() + n);
    return c;
  }

  function addMonths(d, n) {
    var c = new Date(d.getTime());
    var day = c.getUTCDate();
    c.setUTCDate(1);
    c.setUTCMonth(c.getUTCMonth() + n);
    var last = new Date(Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + 1, 0)).getUTCDate();
    c.setUTCDate(Math.min(day, last));
    return c;
  }

  function addYears(d, n) {
    return addMonths(d, 12 * n);
  }

  function daysBetween(a, b) {
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function pretty(d) {
    if (!d) return '—';
    return MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear();
  }

  /* Renewal and refund clock for one contract. */
  function renew(input) {
    input = input || {};
    var start = parseISO(input.startDate);
    var today = parseISO(input.today) || parseISO(isoLocal(new Date()));
    if (!start) return { ok: false, error: 'Enter the day the contract started.' };
    var term = input.term || 'annual';
    var monthly = term === 'monthly';
    var renewal = monthly ? addMonths(start, 1) : addYears(start, 1);
    var refundEnd = addDays(start, 30);
    var notice = addDays(renewal, -30);
    var cancelBy = addDays(renewal, -7);
    var toRenewal = daysBetween(today, renewal);
    var toRefund = daysBetween(today, refundEnd);

    var steps = [
      { when: addDays(renewal, -60), title: 'Count what you actually sent', body: 'Export the last twelve months of envelopes and seats. That count, not the plan card, decides what you should be paying.' },
      { when: addDays(renewal, -30), title: 'Put the renewal number in writing', body: 'Ask for next year\'s quote with overage included. DocuSign renews at the list price in effect unless a discount is agreed.' },
      { when: cancelBy, title: 'Send the non-renewal notice', body: 'One line to the account contact: you do not intend to renew on ' + pretty(renewal) + '. Keep the reply.' },
      { when: refundEnd, title: 'Refund window closes', body: 'DocuSign refunds an annual plan in full once, within 30 days of purchase. After that the remaining months stay payable.' }
    ].filter(function (s) { return daysBetween(today, s.when) >= -1; });

    return {
      ok: true,
      start: start,
      startLabel: pretty(start),
      renewal: renewal,
      renewalLabel: pretty(renewal),
      refundEnd: refundEnd,
      refundLabel: pretty(refundEnd),
      notice: notice,
      noticeLabel: pretty(notice),
      cancelBy: cancelBy,
      cancelLabel: pretty(cancelBy),
      toRenewal: toRenewal,
      toRefund: toRefund,
      refundOpen: toRefund >= 0,
      monthly: monthly,
      steps: steps,
      ics: calendar([
        { uid: 'renewal', date: renewal, title: 'Contract renews', body: 'Auto-renewal date for the contract that started ' + pretty(start) + '.' },
        { uid: 'notice', date: cancelBy, title: 'Send non-renewal notice', body: 'Last comfortable day to tell the vendor you will not renew on ' + pretty(renewal) + '.' }
      ])
    };
  }

  /* Two-event .ics file, with the folding and escaping a calendar needs. */
  function calendar(events) {
    function esc(s) {
      return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    }
    function byteLen(ch) {
      var c = ch.charCodeAt(0);
      if (c < 0x80) return 1;
      if (c < 0x800) return 2;
      if (c >= 0xd800 && c <= 0xdbff) return 2; /* surrogate pair: counted with its low half */
      return 3;
    }
    function fold(line) {
      var out = '';
      var bytes = 0;
      var cur = '';
      for (var i = 0; i < line.length; i++) {
        var ch = line[i];
        var size = byteLen(ch);
        if (bytes + size > 75) {
          out += cur + '\r\n ';
          cur = '';
          bytes = 1;
        }
        cur += ch;
        bytes += size;
      }
      return out + cur;
    }
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SignAudit//Renewal//EN', 'CALSCALE:GREGORIAN'];
    events.forEach(function (e) {
      var day = iso(e.date).replace(/-/g, '');
      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + e.uid + '@signaudit');
      lines.push('DTSTAMP:' + day + 'T090000Z');
      lines.push('DTSTART;VALUE=DATE:' + day);
      lines.push('SUMMARY:' + esc(e.title));
      lines.push('DESCRIPTION:' + esc(e.body));
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
  }

  root.SA.calc = {
    round2: round2,
    money: money,
    num0: num0,
    pct: pct,
    vendor: vendor,
    plan: plan,
    terms: terms,
    termLabel: termLabel,
    compute: compute,
    alternatives: alternatives,
    bestPlan: bestPlan,
    renew: renew,
    calendar: calendar,
    parseISO: parseISO,
    iso: iso,
    isoLocal: isoLocal,
    addDays: addDays,
    addMonths: addMonths,
    addYears: addYears,
    daysBetween: daysBetween,
    pretty: pretty,
    todayISO: function () { return isoLocal(new Date()); }
  };
})(window);
