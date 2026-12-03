/* SignAudit page wiring.
 *
 * AFFILIATE_LINKS is the only place a link is defined. Replace a url with your
 * approved affiliate link and set isAffiliate: true — app.js then adds the
 * commission sentence to the disclosure. Nothing else needs editing.
 *
 * Every card is a commercial recommendation and is marked
 * rel="sponsored noopener noreferrer" either way; the HTML carries the same
 * href, so a crawler or a script-less browser still sees a working link.
 */
var AFFILIATE_LINKS = {
  boldsign: {
    url: 'https://boldsign.com/electronic-signature-pricing/',
    label: 'BoldSign',
    isAffiliate: false
  },
  signwell: {
    url: 'https://www.signwell.com/pricing/',
    label: 'SignWell',
    isAffiliate: false
  },
  docusign: {
    url: 'https://ecom.docusign.com/plans-and-pricing/esignature',
    label: 'DocuSign',
    isAffiliate: false
  },
  dropboxsign: {
    url: 'https://sign.dropbox.com/products/dropbox-sign/pricing',
    label: 'Dropbox Sign',
    isAffiliate: false
  },
  disclosure: 'SignAudit is independent and not affiliated with any vendor. Prices are the vendors\' own list prices, read on the date shown on each page.'
};

(function (root) {
  'use strict';

  var C = root.SA.calc;
  var P = root.SA.pricing;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- tiny DOM helpers (no framework, no dependencies) ---------- */

  function text(id, value) {
    var el = $(id);
    if (el) el.textContent = value == null ? '' : String(value);
  }

  function html(id, value) {
    var el = $(id);
    if (el) el.innerHTML = value;
  }

  function show(id, visible) {
    var el = $(id);
    if (el) el.hidden = !visible;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function on(el, type, fn) {
    if (el) el.addEventListener(type, fn);
  }

  function readNum(id, fallback) {
    var el = $(id);
    if (!el) return fallback;
    var n = parseFloat(String(el.value).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : fallback;
  }

  function setValue(id, v) {
    var el = $(id);
    if (el) el.value = v == null ? '' : String(v);
  }

  function toggleClass(el, name, onFlag) {
    if (!el) return;
    var parts = String(el.className || '').split(/\s+/).filter(Boolean).filter(function (c) { return c !== name; });
    if (onFlag) parts.push(name);
    el.className = parts.join(' ');
  }

  /* ---------- shared: affiliate links, dates, copy ---------- */

  function initShared() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-verified]'), function (el) {
      el.textContent = P.asOf;
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-affiliate]'), applyAffiliate);
    var anyAffiliate = Object.keys(AFFILIATE_LINKS).some(function (k) {
      return AFFILIATE_LINKS[k] && AFFILIATE_LINKS[k].isAffiliate;
    });
    var sentence = anyAffiliate
      ? 'Some links on this page are affiliate links: if you sign up through one, SignAudit may earn a commission at no extra cost to you. It never changes a number in the calculator, and the recommendation is the cheapest plan for your volume whether or not a link pays.'
      : AFFILIATE_LINKS.disclosure;
    Array.prototype.forEach.call(document.querySelectorAll('[data-disclosure]'), function (el) {
      el.textContent = sentence;
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-year]'), function (el) {
      el.textContent = String(new Date().getFullYear());
    });
  }

  function applyAffiliate(el) {
    var key = el.getAttribute('data-affiliate');
    var link = AFFILIATE_LINKS[key];
    if (!link) return;
    el.setAttribute('href', link.url);
    el.setAttribute('target', '_blank');
    el.setAttribute('rel', 'sponsored noopener noreferrer');
  }

  function copyText(value, done) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(value).then(done, function () { fallbackCopy(value, done); });
        return;
      }
    } catch (e) { /* fall through */ }
    fallbackCopy(value, done);
  }

  function fallbackCopy(value, done) {
    var ok = false;
    try {
      var area = document.createElement('textarea');
      area.value = value;
      area.setAttribute('readonly', 'readonly');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      if (area.select) area.select();
      ok = document.execCommand ? document.execCommand('copy') : false;
      document.body.removeChild(area);
    } catch (e) { ok = false; }
    done(ok);
  }

  /* ---------- audit page ---------- */

  var PRESETS = {
    solo: { vendor: 'docusign', plan: 'personal', term: 'monthly', seats: 1, envelopes: 4 },
    studio: { vendor: 'docusign', plan: 'standard', term: 'annualMonthly', seats: 3, envelopes: 45 },
    agency: { vendor: 'docusign', plan: 'businessPro', term: 'annual', seats: 10, envelopes: 150 },
    volume: { vendor: 'docusign', plan: 'standard', term: 'annual', seats: 1, envelopes: 50 }
  };

  var STORE_KEY = 'signaudit.input.v1';

  function vendorOptions() {
    return Object.keys(P.vendors).map(function (id) {
      return P.vendors[id];
    });
  }

  function fillVendorSelect() {
    var sel = $('f-vendor');
    if (!sel) return;
    sel.innerHTML = vendorOptions().map(function (v) {
      return '<option value="' + v.id + '">' + esc(v.name) + '</option>';
    }).join('');
    sel.value = 'docusign';
  }

  function fillPlanSelect(vendorId, keep) {
    var sel = $('f-plan');
    var v = P.vendors[vendorId];
    if (!sel || !v) return;
    sel.innerHTML = v.plans.map(function (p) {
      var yearlyOnly = p.yearlyOnly ? ' data-yearly-only="1"' : '';
      return '<option value="' + p.id + '"' + yearlyOnly + '>' + esc(p.name) + ' — ' + esc(p.envelopes) + '</option>';
    }).join('');
    var wanted = keep || v.defaultPlan || sel.value;
    var exists = v.plans.some(function (p) { return p.id === wanted; });
    sel.value = exists ? wanted : v.plans[0].id;
  }

  function fillTermSelect(vendorId, keep) {
    var sel = $('f-term');
    var v = P.vendors[vendorId];
    if (!sel || !v) return;
    sel.innerHTML = v.terms.map(function (t) {
      return '<option value="' + t.id + '">' + esc(t.label) + '</option>';
    }).join('');
    var wanted = keep || v.defaultTerm;
    var exists = v.terms.some(function (t) { return t.id === wanted; });
    sel.value = exists ? wanted : v.defaultTerm;
  }

  function syncTermAvailability() {
    var vendorId = $('f-vendor') ? $('f-vendor').value : 'docusign';
    var planId = $('f-plan') ? $('f-plan').value : '';
    var term = $('f-term') ? $('f-term').value : '';
    var pl = C.plan(vendorId, planId);
    if (pl && pl.yearlyOnly && term === 'monthly') {
      var v = P.vendors[vendorId];
      setValue('f-term', v.terms[0].id);
    }
  }

  function readAudit() {
    return {
      vendor: $('f-vendor') ? $('f-vendor').value : 'docusign',
      plan: $('f-plan') ? $('f-plan').value : '',
      term: $('f-term') ? $('f-term').value : '',
      seats: readNum('f-seats', 1),
      envelopes: readNum('f-envelopes', 0),
      sms: readNum('f-sms', 0),
      idv: readNum('f-idv', 0)
    };
  }

  function applyInput(input) {
    if (!input) return;
    if (input.vendor) setValue('f-vendor', input.vendor);
    fillPlanSelect(input.vendor || 'docusign', input.plan);
    fillTermSelect(input.vendor || 'docusign', input.term);
    if (input.plan) setValue('f-plan', input.plan);
    if (input.term) setValue('f-term', input.term);
    setValue('f-seats', input.seats);
    setValue('f-envelopes', input.envelopes);
    setValue('f-sms', input.sms || 0);
    setValue('f-idv', input.idv || 0);
  }

  function saveInput(input) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(input)); } catch (e) { /* private mode */ }
  }

  function loadInput() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function receiptRow(label, value, cls, note) {
    return '<li class="' + (cls || '') + '"><span class="k">' + esc(label) + '</span>' +
      (note ? '<span class="note">' + esc(note) + '</span>' : '') +
      '<span class="dots" aria-hidden="true"></span><span class="v">' + esc(value) + '</span></li>';
  }

  function altCard(alt, current, index) {
    var width = current.total > 0 ? Math.max(6, Math.min(100, Math.round((alt.total / current.total) * 100))) : 100;
    var saving = alt.cheaper
      ? '<span class="save">Save ' + C.money(alt.saving, false) + '</span><span class="savepct">' + C.pct(alt.savingPct) + '</span>'
      : '<span class="costs">' + C.money(Math.abs(alt.saving), false) + ' more</span>';
    return '<a class="alt" href="#" data-affiliate="' + alt.vendorId + '" data-alt="' + index + '">' +
      '<span class="alt-top"><span class="alt-name">' + esc(alt.vendorName) + ' <span class="alt-plan">' + esc(alt.planName) + '</span></span>' +
      '<span class="alt-price">' + C.money(alt.total, false) + '<span class="per">/yr</span></span></span>' +
      '<span class="bar"><span class="bar-fill" style="width:' + width + '%"></span></span>' +
      '<span class="alt-bottom"><span class="alt-note">' + esc(alt.line) + '</span>' + saving + '</span>' +
      '</a>';
  }

  function paintAudit(force) {
    var input = readAudit();
    var v = P.vendors[input.vendor] || P.vendors.docusign;

    syncTermAvailability();
    input.term = $('f-term') ? $('f-term').value : v.defaultTerm;
    input.plan = $('f-plan') ? $('f-plan').value : v.plans[0].id;

    var pl = C.plan(input.vendor, input.plan) || v.plans[0];
    show('f-addons', !!v.addons);
    if (!v.addons) { setValue('f-sms', 0); setValue('f-idv', 0); }

    var r = C.compute(input);
    var bundle = C.alternatives(input);
    var alts = bundle.list;

    /* Badges */
    var hasErrors = r.errors && r.errors.length > 0;
    var badges = r.badges.slice(0, 3);
    html('a-badges', badges.map(function (b) {
      return '<span class="pill ' + b.tone + '">' + esc(b.text) + '</span>';
    }).join(''));

    /* The number */
    text('a-total', hasErrors ? '—' : C.money(r.total, false));
    text('a-total-sub', hasErrors ? 'Check the envelope volume' : C.money(r.monthly) + ' a month · ' + (r.perEnvelope ? C.money(r.perEnvelope) + ' an envelope' : '—'));
    text('a-context', r.vendorName + ' ' + r.planName + ' · ' + r.termLabel + ' · ' + r.seats + (r.seats === 1 ? ' user' : ' users'));
    text('a-inline-total', hasErrors ? '—' : C.money(r.total, false));

    /* Receipt */
    var rows = receiptRow('Subscription, ' + r.seats + (r.seats === 1 ? ' seat' : ' seats') + ' × 12 months', C.money(r.base));
    if (r.allowance !== null) {
      rows += receiptRow(
        r.overQty > 0 ? num0(r.overQty) + ' over the cap × ' + C.money(r.overageRate) : 'Envelopes over the cap',
        r.overQty > 0 ? C.money(r.overage) : 'none',
        r.overQty > 0 ? 'row-bad' : ''
      );
    }
    r.addonLines.forEach(function (line) {
      rows += receiptRow(line.label, C.money(line.amount));
    });
    rows += receiptRow('Total for 12 months', C.money(r.total), 'row-total');
    html('a-receipt', rows);

    text('a-capacity', r.allowance === null
      ? 'Unlimited envelopes: the bill does not move with volume.'
      : 'Included: ' + C.num0(r.allowance) + ' envelopes a year · you send ' + C.num0(r.sent) + ' (' + C.pct(r.utilisation) + ' of the cap)');

    /* Notes */
    var errorNotes = (r.errors || []).map(function (e) {
      return '<p class="note bad">' + esc(e) + '</p>';
    }).join('');
    html('a-notes', errorNotes + r.notes.map(function (n) {
      return '<p class="note ' + (n.tone === 'bad' ? 'bad' : 'info') + '">' + esc(n.text) + '</p>';
    }).join(''));

    /* Alternatives */
    if (alts.length) {
      html('a-alts', alts.map(function (a, i) { return altCard(a, r, i); }).join(''));
      Array.prototype.forEach.call(document.querySelectorAll('[data-alt]'), applyAffiliate);
      var best = alts[0];
      text('a-alt-lead', best.cheaper
        ? best.vendorName + ' ' + best.planName + ' would cost ' + C.money(best.total, false) + ' a year: ' + C.money(best.saving, false) + ' less.'
        : 'At this volume the alternatives are not cheaper — the plan you are on is already the cheap one.');
    } else {
      html('a-alts', '');
      text('a-alt-lead', '');
    }
    show('a-alt-note', bundle.addonsExcluded);
    text('a-alt-note', bundle.addonsExcluded
      ? 'Your SMS and ID verification add-ons are in your total. The alternatives price those differently, so their totals leave them out.'
      : '');

    /* A cheaper plan at the vendor you are already on. */
    if (bundle.sameVendor) {
      text('a-same', 'Cheaper on ' + r.vendorName + ': ' + bundle.sameVendor.planName + ' carries the same volume for ' +
        C.money(bundle.sameVendor.total, false) + ' a year — ' + C.money(bundle.sameVendor.saving, false) + ' less, on yearly billing.');
      show('a-same', true);
    } else {
      show('a-same', false);
    }

    /* Three-year view */
    text('a-three', 'Three years on this plan: ' + C.money(r.total * 3, false) + (r.commitment ? ', if the list price holds and you renew twice.' : '.'));

    saveInput(input);
    return { r: r, alts: alts };
  }

  function initAudit() {
    fillVendorSelect();
    var saved = loadInput();
    var started = saved || { vendor: 'docusign', plan: 'standard', term: 'annualMonthly', seats: 3, envelopes: 45, sms: 0, idv: 0 };
    setValue('f-vendor', started.vendor);
    fillPlanSelect(started.vendor, started.plan);
    fillTermSelect(started.vendor, started.term);
    setValue('f-plan', started.plan);
    setValue('f-term', started.term);
    setValue('f-seats', started.seats);
    setValue('f-envelopes', started.envelopes);
    setValue('f-sms', started.sms || 0);
    setValue('f-idv', started.idv || 0);

    on($('f-vendor'), 'change', function () {
      var vendorId = $('f-vendor').value;
      fillPlanSelect(vendorId, null);
      fillTermSelect(vendorId, null);
      paintAudit();
    });
    ['f-plan', 'f-term', 'f-seats', 'f-envelopes', 'f-sms', 'f-idv'].forEach(function (id) {
      var el = $(id);
      on(el, 'input', function () { paintAudit(); });
      on(el, 'change', function () { paintAudit(); });
    });

    Array.prototype.forEach.call(document.querySelectorAll('[data-preset]'), function (btn) {
      on(btn, 'click', function () {
        var key = btn.getAttribute('data-preset');
        var preset = PRESETS[key];
        if (!preset) return;
        applyInput(preset);
        paintAudit();
        var panel = $('a-total');
        if (panel && panel.scrollIntoView) panel.scrollIntoView({ block: 'center' });
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll('[data-seat]'), function (btn) {
      on(btn, 'click', function () {
        var step = parseInt(btn.getAttribute('data-seat'), 10) || 0;
        setValue('f-seats', Math.max(1, Math.min(999, (readNum('f-seats', 1) || 1) + step)));
        paintAudit();
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll('[data-env]'), function (btn) {
      on(btn, 'click', function () {
        setValue('f-envelopes', Math.max(0, parseInt(btn.getAttribute('data-env'), 10) || 0));
        paintAudit();
      });
    });

    on($('btn-reset'), 'click', function () {
      try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
      applyInput({ vendor: 'docusign', plan: 'standard', term: 'annualMonthly', seats: 3, envelopes: 45, sms: 0, idv: 0 });
      paintAudit();
    });

    on($('a-copy'), 'click', function () {
      var out = paintAudit();
      var r = out.r;
      var lines = [
        'SignAudit — ' + r.vendorName + ' ' + r.planName + ', ' + r.termLabel.toLowerCase() + ', ' + r.seats + ' users',
        'Subscription ' + C.money(r.base) + ' + overage ' + C.money(r.overage) + ' + add-ons ' + C.money(r.addons) + ' = ' + C.money(r.total) + ' a year',
        r.perEnvelope ? C.money(r.perEnvelope) + ' per envelope' : '',
        out.alts.length && out.alts[0].cheaper ? 'Cheapest alternative: ' + out.alts[0].vendorName + ' ' + out.alts[0].planName + ' at ' + C.money(out.alts[0].total) + ' a year — ' + C.money(out.alts[0].saving) + ' less' : '',
        'Prices checked ' + P.asOf + ' · https://wish3333.github.io/signaudit/'
      ].filter(Boolean);
      copyText(lines.join('\n'), function (ok) {
        var btn = $('a-copy');
        if (!btn) return;
        var old = btn.getAttribute('data-label') || btn.textContent;
        btn.setAttribute('data-label', old);
        btn.textContent = ok ? 'Copied' : 'Select the text above';
        root.setTimeout(function () { btn.textContent = old; }, 2200);
      });
    });

    paintAudit();
  }

  function num0(n) { return C.num0(n); }

  /* ---------- renewal page ---------- */

  function emailTemplate(r, planName, vendorName) {
    return 'Subject: Non-renewal notice — ' + vendorName + ' account renewing ' + r.renewalLabel + '\n\n' +
      'Hello,\n\n' +
      'I am writing about our ' + vendorName + ' ' + planName + ' account. The current term runs from ' + r.startLabel +
      ' and renews automatically on ' + r.renewalLabel + '.\n\n' +
      'Please treat this as notice that we do not intend to renew on ' + r.renewalLabel +
      '. Confirm in writing that the subscription ends on that date, that no further term is charged, and send the final invoice.\n\n' +
      'If a renewal quote is open, please withdraw it. We will reach out separately if we decide to return.\n\n' +
      'Thank you,\n';
  }

  var currentRenewal = null;

  function paintRenewal() {
    var startEl = $('r-start');
    var term = $('r-term') ? $('r-term').value : 'annual';
    var r = C.renew({ startDate: startEl ? startEl.value : '', term: term, today: C.todayISO() });
    currentRenewal = r;
    if (!r.ok) {
      text('r-error', r.error);
      show('r-error', true);
      text('r-renewal', '—');
      text('r-refund', '—');
      text('r-days', '—');
      show('r-body', false);
      return;
    }
    show('r-error', false);
    show('r-body', true);
    text('r-renewal', r.renewalLabel);
    text('r-refund', r.refundLabel);
    text('r-notice', r.noticeLabel);
    text('r-cancel', r.cancelLabel);
    text('r-days', (r.toRenewal >= 0 ? r.toRenewal + ' days' : 'Renewed ' + Math.abs(r.toRenewal) + ' days ago'));
    text('r-daysnote', r.toRenewal >= 0 ? 'until the auto-renewal' : 'the term already renewed');
    text('r-refundnote', r.refundOpen
      ? r.toRefund + ' days left in the 30-day refund window (once per customer).'
      : 'The 30-day refund window closed ' + Math.abs(r.toRefund) + ' days ago.');

    html('r-steps', r.steps.map(function (s) {
      return '<li><span class="step-date">' + esc(C.pretty(s.when)) + '</span>' +
        '<span class="step-body"><strong>' + esc(s.title) + '</strong>' + esc(s.body) + '</span></li>';
    }).join(''));

    var area = $('r-email');
    if (area) area.value = emailTemplate(r, ($('r-plan') && $('r-plan').value) || 'eSignature', ($('r-vendor') && $('r-vendor').value) || 'DocuSign');
  }

  function downloadIcs(r) {
    if (!r || !r.ok) return;
    var blob = new Blob([r.ics], { type: 'text/calendar' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'signaudit-renewal.ics';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function initRenewal() {
    var today = new Date();
    var start = new Date(today.getTime());
    start.setMonth(start.getMonth() - 8);
    var iso = start.toISOString().slice(0, 10);
    var el = $('r-start');
    if (el && !el.value) el.value = iso;
    ['r-start', 'r-term', 'r-plan', 'r-vendor'].forEach(function (id) {
      on($(id), 'input', paintRenewal);
      on($(id), 'change', paintRenewal);
    });
    on($('r-ics'), 'click', function () { downloadIcs(currentRenewal); });
    on($('r-copy'), 'click', function () {
      var area = $('r-email');
      copyText(area ? area.value : '', function (ok) {
        var btn = $('r-copy');
        if (!btn) return;
        btn.textContent = ok ? 'Copied' : 'Press Ctrl or Cmd + C';
        root.setTimeout(function () { btn.textContent = 'Copy the email'; }, 2200);
      });
    });
    paintRenewal();
  }

  /* ---------- compare page ---------- */

  function initCompare() {
    var body = $('cmp-body');
    if (!body) return;
    var rows = [];
    Object.keys(P.vendors).forEach(function (id) {
      var v = P.vendors[id];
      v.plans.forEach(function (pl) {
        var terms = v.terms.map(function (t) {
          var price = pl.price[t.id];
          if (price === null || price === undefined) return esc(t.short) + ' —';
          return esc(t.short) + ' <strong>' + C.money(price) + '</strong>' + (pl.flat ? '' : '/user');
        }).join('<br>');
        var overage = 'unlimited';
        if (pl.overage) {
          var vals = Object.keys(pl.overage).filter(function (k) {
            return typeof pl.overage[k] === 'number' && !/Prepay$/.test(k);
          }).map(function (k) { return pl.overage[k]; });
          var lo = Math.min.apply(null, vals);
          var hi = Math.max.apply(null, vals);
          overage = C.money(lo) + (hi > lo ? '–' + C.money(hi) : '') + ' each';
        } else if (pl.envPerUserPerMonth || pl.envPerMonth) {
          overage = 'not sold on this plan';
        }
        rows.push('<tr><td><strong>' + esc(v.name) + '</strong> ' + esc(pl.name) + '</td>' +
          '<td>' + terms + '</td>' +
          '<td>' + esc(pl.envelopes) + '</td>' +
          '<td>' + overage + '</td>' +
          '<td>' + esc(v.refund) + '</td></tr>');
      });
    });
    body.innerHTML = rows.join('');
  }

  /* ---------- boot ---------- */

  function boot() {
    initShared();
    var page = document.body ? document.body.getAttribute('data-page') : '';
    if (page === 'audit') initAudit();
    if (page === 'renewal') initRenewal();
    if (page === 'compare') initCompare();
  }

  /* Pages that only need the shared wiring (affiliate links, dates). */
  var KNOWN_PAGES = ['audit', 'renewal', 'compare', 'guide', 'privacy'];

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(typeof window !== 'undefined' ? window : globalThis);
