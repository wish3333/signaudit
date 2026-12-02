/* Engine assertions. Runs in quickjs (tests/run_tests.py) and in a browser
 * (tests/engine-tests.html). Every expected number is worked out by hand from
 * the vendor's published price list, not by copying the engine's output. */
var SA_TESTS = (function () {
  'use strict';

  var C = window.SA.calc;
  var P = window.SA.pricing;
  var results = [];

  function record(name, pass, expected, actual) {
    results.push({ name: name, pass: pass, expected: expected, actual: actual });
  }
  function eq(name, actual, expected) {
    record(name, actual === expected, expected, actual);
  }
  function near(name, actual, expected, tol) {
    var ok = typeof actual === 'number' && Math.abs(actual - expected) <= (tol || 0.005);
    record(name, ok, expected, actual);
  }
  function ok(name, cond, detail) {
    record(name, !!cond, true, detail === undefined ? cond : detail);
  }
  function has(name, text, needle) {
    record(name, String(text).indexOf(needle) !== -1, 'contains ' + needle, text);
  }
  function hasNot(name, text, needle) {
    record(name, String(text).indexOf(needle) === -1, 'not ' + needle, text);
  }

  function docu(plan, term, seats, env, extra) {
    var input = { vendor: 'docusign', plan: plan, term: term, seats: seats, envelopes: env };
    if (extra) for (var k in extra) input[k] = extra[k];
    return C.compute(input);
  }
  function other(vendor, plan, term, seats, env) {
    return C.compute({ vendor: vendor, plan: plan, term: term, seats: seats, envelopes: env });
  }

  function moneyTests() {
    eq('money formats cents', C.money(1944), '$1,944.00');
    eq('money without cents', C.money(1944, false), '$1,944');
    eq('money thousands', C.money(9440, false), '$9,440');
    eq('money negative', C.money(-120), '−$120.00');
    eq('money handles null', C.money(null), '—');
    eq('num0 groups', C.num0(1800), '1,800');
    eq('pct rounds', C.pct(0.8148), '81%');
    eq('pct zero', C.pct(0), '0%');
  }

  function docuStandardTests() {
    /* 3 seats, Standard, annual contract billed monthly, 45 envelopes a month.
       Subscription 3 x $30 x 12 = $1,080. Allowance 300, sent 540, 240 over
       at $3.60 = $864. Year $1,944. */
    var r = docu('standard', 'annualMonthly', 3, 45);
    near('standard annual-monthly base', r.base, 1080);
    eq('standard annual-monthly allowance', r.allowance, 300);
    eq('standard annual-monthly sent', r.sent, 540);
    eq('standard annual-monthly over qty', r.overQty, 240);
    near('standard annual-monthly overage rate', r.overageRate, 3.60);
    near('standard annual-monthly overage', r.overage, 864);
    near('standard annual-monthly total', r.total, 1944);
    near('standard annual-monthly monthly', r.monthly, 162);
    near('standard annual-monthly per envelope', r.perEnvelope, 3.60);
    near('standard annual-monthly utilisation', r.utilisation, 1.8);
    eq('standard annual-monthly seats billed', r.seats, 3);
    ok('standard annual-monthly is a commitment', r.commitment);
    has('annual-monthly badge names the 20% surcharge', JSON.stringify(r.badges), '+$180.00 to pay the same contract monthly');

    /* Same team paying the year up front: $25 a seat. */
    var up = docu('standard', 'annual', 3, 45);
    near('standard annual base', up.base, 900);
    near('standard annual total', up.total, 1764);
    near('standard annual per envelope', up.perEnvelope, 3.2666666, 0.001);
    hasNot('annual prepay shows no surcharge badge', JSON.stringify(up.badges), 'pay the same contract monthly');

    /* No contract: $45 a seat, 10 envelopes per user a month, $5.40 overage. */
    var m = docu('standard', 'monthly', 3, 45);
    near('standard monthly base', m.base, 1620);
    eq('standard monthly allowance', m.allowance, 360);
    eq('standard monthly over qty', m.overQty, 180);
    near('standard monthly overage rate', m.overageRate, 5.40);
    near('standard monthly overage', m.overage, 972);
    near('standard monthly total', m.total, 2592);
    ok('standard monthly is not a commitment', !m.commitment);

    /* Personal: 5 a month, $15 without a contract. */
    var p = docu('personal', 'monthly', 1, 4);
    near('personal monthly base', p.base, 180);
    eq('personal allowance', p.allowance, 60);
    eq('personal over qty', p.overQty, 0);
    near('personal total', p.total, 180);
    near('personal per envelope', p.perEnvelope, 3.75);
    ok('personal annual is $120', C.round2(docu('personal', 'annual', 1, 4).total) === 120);

    /* Personal over its ceiling: no overage rate exists, so the plan cannot serve it. */
    var over = docu('personal', 'annual', 1, 8);
    eq('personal over ceiling qty', over.overQty, 36);
    eq('personal over ceiling rate', over.overageRate, null);
    near('personal over ceiling overage', over.overage, 0);
    ok('personal over ceiling cannot serve', !over.canServeVolume);
    has('personal over ceiling explains the upgrade', JSON.stringify(over.notes), 'moving to Standard');
    /* seats are fixed on Personal */
    eq('personal ignores extra seats', docu('personal', 'annual', 9, 4).seats, 1);

    /* Business Pro: 10 seats, 150 a month, annual prepaid. */
    var bp = docu('businessPro', 'annual', 10, 150);
    near('business pro base', bp.base, 4800);
    eq('business pro allowance', bp.allowance, 1000);
    eq('business pro over qty', bp.overQty, 800);
    near('business pro overage rate', bp.overageRate, 5.80);
    near('business pro overage', bp.overage, 4640);
    near('business pro total', bp.total, 9440);

    /* Pre-purchase note: 800 x ($5.80 - $4.80) = $800. */
    has('business pro prepay note', JSON.stringify(bp.notes), '$800.00');
  }

  function addonTests() {
    var r = docu('standard', 'annual', 3, 45, { sms: 40, idv: 5 });
    near('sms add-on', r.addonLines[0].amount, 172.80);
    near('id add-on', r.addonLines[1].amount, 144);
    near('addons total', r.addons, 316.80);
    near('total with add-ons', r.total, 2080.80);
    has('add-on line labels sms', JSON.stringify(r.addonLines), 'SMS');
    var none = docu('standard', 'annual', 3, 45);
    eq('no add-ons when none entered', none.addons, 0);
    var personal = docu('personal', 'annual', 1, 4, { sms: 10 });
    eq('personal cannot take add-ons', personal.addons, 0);
    has('personal add-on note', JSON.stringify(personal.notes), 'need Standard or Business Pro');
  }

  function badgeTests() {
    /* Buying more allowance than you use: 5 seats, 10 envelopes a month. */
    var r = docu('standard', 'annual', 5, 10);
    eq('five seats allowance', r.allowance, 500);
    has('unused allowance badge', JSON.stringify(r.badges), 'Paying for 500 envelopes, sending 120');
    ok('unused allowance is a warning', r.badges.some(function (b) { return b.tone === 'warn'; }));

    /* Dropbox Sign Standard bills at least two users. */
    var d = other('dropboxsign', 'standard', 'yearly', 1, 20);
    eq('dropbox minimum two seats', d.seats, 2);
    near('dropbox one user is billed for two', d.total, 600);
    has('dropbox minimum badge', JSON.stringify(d.badges), 'Billed for 2 users minimum');
  }

  function otherVendorTests() {
    var b = other('boldsign', 'business', 'yearly', 3, 45);
    near('boldsign business yearly 3 seats', b.total, 540);
    eq('boldsign business has no cap', b.allowance, null);
    near('boldsign business per envelope', b.perEnvelope, 1.00, 0.01);

    var bm = other('boldsign', 'business', 'monthly', 3, 45);
    near('boldsign business monthly 3 seats', bm.total, 900);

    var g = other('boldsign', 'growth', 'yearly', 3, 45);
    near('boldsign growth 3 seats', g.total, 180);
    eq('boldsign growth allowance', g.allowance, 1800);
    eq('boldsign growth over qty', g.overQty, 0);

    var gOver = other('boldsign', 'growth', 'yearly', 1, 60);
    eq('boldsign growth single user allowance', gOver.allowance, 600);
    eq('boldsign growth over qty', gOver.overQty, 120);
    ok('boldsign growth cannot serve the overage', !gOver.canServeVolume);

    var prem = other('boldsign', 'premium', 'yearly', 12, 300);
    near('boldsign premium flat price', prem.base, 1188);
    eq('boldsign premium allowance', prem.allowance, 3000);
    eq('boldsign premium over qty', prem.overQty, 600);
    near('boldsign premium overage', prem.overage, 300);
    near('boldsign premium total', prem.total, 1488);

    var s = other('signwell', 'business', 'yearly', 3, 45);
    near('signwell business 3 senders', s.total, 360);
    var s10 = other('signwell', 'business', 'yearly', 10, 150);
    near('signwell business 10 senders', s10.total, 1368);
    var s10m = other('signwell', 'business', 'monthly', 10, 150);
    near('signwell business 10 senders monthly', s10m.total, (36 + 7 * 15) * 12);
    var l2 = other('signwell', 'light', 'yearly', 2, 40);
    near('signwell light two senders', l2.total, 240);

    var d = other('dropboxsign', 'essentials', 'yearly', 1, 30);
    near('dropbox essentials yearly', d.total, 180);
    var dm = other('dropboxsign', 'essentials', 'monthly', 1, 30);
    near('dropbox essentials monthly', dm.total, 240);
    var ds = other('dropboxsign', 'standard', 'yearly', 3, 45);
    near('dropbox standard three users', ds.total, 900);
  }

  function alternativeTests() {
    var bundle = C.alternatives({ vendor: 'docusign', plan: 'standard', term: 'annualMonthly', seats: 3, envelopes: 45 });
    var list = bundle.list;
    eq('three alternatives', list.length, 3);
    /* BoldSign Growth carries 150 envelopes a month across three users at
       $5 a seat, so it wins on price. SignWell Business and Light both cost
       $360 for three senders; the tie goes to the richer plan. */
    eq('cheapest is bold sign', list[0].vendorName, 'BoldSign');
    eq('cheapest plan is growth', list[0].planName, 'Growth');
    near('bold growth total', list[0].total, 180);
    near('bold growth saving', list[0].saving, 1764);
    near('bold growth saving pct', list[0].savingPct, 1764 / 1944, 0.0001);
    ok('bold growth is cheaper', list[0].cheaper);
    eq('signwell second', list[1].vendorName, 'SignWell');
    eq('signwell tie goes to business', list[1].planName, 'Business');
    near('signwell total', list[1].total, 360);
    near('signwell saving', list[1].saving, 1584);
    eq('dropbox third', list[2].vendorName, 'Dropbox Sign');
    near('dropbox saving', list[2].saving, 1044);
    ok('alternatives never include docusign', !list.some(function (a) { return a.vendorId === 'docusign'; }));

    /* With add-ons the comparison flags that they are excluded. */
    var withAddons = C.alternatives({ vendor: 'docusign', plan: 'standard', term: 'annual', seats: 3, envelopes: 45, sms: 10 });
    ok('add-ons excluded flag', withAddons.addonsExcluded);

    /* The current vendor is never offered back as an alternative. */
    var onBold = C.alternatives({ vendor: 'boldsign', plan: 'business', term: 'yearly', seats: 3, envelopes: 45 });
    ok('current vendor excluded from alternatives', !onBold.list.some(function (a) { return a.vendorId === 'boldsign'; }));
    eq('two alternatives when bold is current', onBold.list.length, 2);
    ok('cheaper plan at the same vendor is surfaced', !!onBold.sameVendor);
    eq('same-vendor plan is growth', onBold.sameVendor.planName, 'Growth');
    near('same-vendor saving', onBold.sameVendor.saving, 360);

    /* Cheapest plan picker. Growth's 50 envelopes per user a month is a wide
       allowance: 12 seats carry 7,200 a year, so it stays the cheapest. */
    var big = C.bestPlan('boldsign', 12, 150);
    eq('boldsign 12 seats picks growth', big.planName, 'Growth');
    near('boldsign 12 seats cost', big.total, 720);
    /* 3 seats and 45 a month fits Growth. */
    var small = C.bestPlan('boldsign', 3, 45);
    eq('boldsign 3 seats picks growth', small.planName, 'Growth');
    near('boldsign 3 seats cost', small.total, 180);
    /* 30 seats and 100 a month: Premium's flat price beats 30 Growth seats. */
    var heavy = C.bestPlan('boldsign', 30, 100);
    eq('boldsign 30 seats picks premium', heavy.planName, 'Premium');
    near('boldsign 30 seats cost', heavy.total, 1188);

    /* The current plan is already cheapest: a solo user on Dropbox Essentials. */
    var solo = C.alternatives({ vendor: 'dropboxsign', plan: 'essentials', term: 'yearly', seats: 1, envelopes: 5 });
    ok('solo finds at least one alternative', solo.list.length >= 2);
    ok('cheapest alternative for a solo is below $180', solo.list[0].total <= 180);
  }

  function errorTests() {
    var none = C.compute({ vendor: 'docusign', plan: 'standard', term: 'annual', seats: 3, envelopes: 0 });
    ok('zero volume is not ok', !none.ok);
    has('zero volume explains itself', JSON.stringify(none.errors), 'at least one envelope');

    var empty = C.compute({ vendor: 'docusign', plan: 'standard', term: 'annual', seats: 3, envelopes: '' });
    ok('missing volume is an error', !empty.ok);

    var junk = C.compute({ vendor: 'nope', plan: 'x', term: 'y', seats: 1, envelopes: 1 });
    ok('unknown vendor is an error', !junk.ok);

    var negative = C.compute({ vendor: 'docusign', plan: 'standard', term: 'annual', seats: 1, envelopes: -5 });
    ok('negative volume is an error', !negative.ok);
  }

  function dateTests() {
    var r = C.renew({ startDate: '2025-12-15', term: 'annual', today: '2026-12-03' });
    ok('renewal ok', r.ok);
    eq('renewal date', C.iso(r.renewal), '2026-12-15');
    eq('refund closes', C.iso(r.refundEnd), '2026-01-14');
    eq('notice date', C.iso(r.notice), '2026-11-15');
    eq('cancel by', C.iso(r.cancelBy), '2026-12-08');
    eq('days to renewal', r.toRenewal, 12);
    eq('refund closed', r.refundOpen, false);

    var fresh = C.renew({ startDate: '2026-11-25', term: 'annual', today: '2026-12-03' });
    eq('refund still open', fresh.refundOpen, true);
    eq('days left in refund', fresh.toRefund, 22);

    var monthly = C.renew({ startDate: '2026-11-20', term: 'monthly', today: '2026-12-03' });
    eq('monthly renews next month', C.iso(monthly.renewal), '2026-12-20');

    eq('leap day clamps', C.iso(C.addYears(C.parseISO('2024-02-29'), 1)), '2025-02-28');
    eq('month end clamps', C.iso(C.addMonths(C.parseISO('2026-01-31'), 1)), '2026-02-28');
    eq('bad date rejected', C.renew({ startDate: '2026-02-30', term: 'annual', today: '2026-12-03' }).ok, false);
    eq('empty date rejected', C.renew({ startDate: '', term: 'annual', today: '2026-12-03' }).ok, false);

    var ics = r.ics;
    has('ics opens', ics, 'BEGIN:VCALENDAR');
    has('ics has renewal date', ics, 'DTSTART;VALUE=DATE:20261215');
    has('ics has notice date', ics, 'DTSTART;VALUE=DATE:20261208');
    has('ics closes', ics, 'END:VCALENDAR');
    ok('ics uses CRLF', ics.indexOf('\r\n') !== -1);
    var tooLong = ics.split('\r\n').filter(function (line) {
      return new TextEncoderShim(line).bytes() > 75;
    });
    eq('ics lines fold under 76 bytes', tooLong.length, 0);

    /* The checklist drops dates that are already behind us. */
    var past = C.renew({ startDate: '2025-01-10', term: 'annual', today: '2026-12-03' });
    ok('past refund step is dropped', !past.steps.some(function (s) { return s.title.indexOf('Refund window') === 0; }));
  }

  /* UTF-8 byte length without depending on TextEncoder (absent in quickjs). */
  function TextEncoderShim(s) {
    this.s = s;
    this.bytes = function () {
      var n = 0;
      for (var i = 0; i < this.s.length; i++) {
        var c = this.s.charCodeAt(i);
        n += c < 0x80 ? 1 : c < 0x800 ? 2 : 3;
      }
      return n;
    };
  }

  function dataTests() {
    var ids = Object.keys(P.vendors);
    eq('four vendors', ids.length, 4);
    ids.forEach(function (id) {
      var v = P.vendors[id];
      ok(id + ' has terms', v.terms.length >= 2);
      ok(id + ' has plans', v.plans.length >= 2);
      ok(id + ' has sources', v.sources.length >= 1);
      v.plans.forEach(function (pl) {
        var term = v.terms[0].id;
        ok(id + ' ' + pl.id + ' has a first-term price', typeof pl.price[term] === 'number');
      });
    });
    ok('alternative order has three vendors', P.alternativeOrder.length === 3);
    P.alternativeOrder.forEach(function (id) {
      ok('alternative ' + id + ' exists', !!P.vendors[id]);
    });
    eq('price book is dated', P.asOf, '2026-12-03');
  }

  /* The numbers printed in the pages must match the engine. */
  function pageNumberTests() {
    var a = docu('standard', 'annualMonthly', 3, 45);
    eq('page example: studio total', C.money(a.total, false), '$1,944');
    var b = docu('businessPro', 'annual', 10, 150);
    eq('page example: agency total', C.money(b.total, false), '$9,440');
    eq('page example: agency overage', C.money(b.overage, false), '$4,640');
    eq('page example: studio on bold', C.money(C.bestPlan('boldsign', 3, 45).total, false), '$180');
    eq('page example: studio on signwell', C.money(C.bestPlan('signwell', 3, 45).total, false), '$360');
    eq('page example: studio on dropbox', C.money(C.bestPlan('dropboxsign', 3, 45).total, false), '$900');
    eq('page example: agency on signwell', C.money(C.bestPlan('signwell', 10, 150).total, false), '$1,200');
    eq('page example: agency on bold', C.money(C.bestPlan('boldsign', 10, 150).total, false), '$600');
    eq('page example: agency on dropbox', C.money(C.bestPlan('dropboxsign', 10, 150).total, false), '$3,000');
    eq('page example: 10 users standard annual-monthly', C.money(docu('standard', 'annualMonthly', 10, 150).total, false), '$6,480');
    eq('page example: 3 users business pro', C.money(docu('businessPro', 'annual', 3, 45).total, false), '$2,832');
    /* The feature-equivalent tiers quoted in the compare-page note. */
    eq('page note: bold business 10 seats', C.money(other('boldsign', 'business', 'yearly', 10, 150).total, false), '$1,800');
    eq('page note: signwell business 10 seats', C.money(other('signwell', 'business', 'yearly', 10, 150).total, false), '$1,368');
  }

  function run() {
    results = [];
    moneyTests();
    docuStandardTests();
    addonTests();
    badgeTests();
    otherVendorTests();
    alternativeTests();
    errorTests();
    dateTests();
    dataTests();
    pageNumberTests();
    var passed = results.filter(function (r) { return r.pass; }).length;
    return { total: results.length, passed: passed, results: results };
  }

  return { run: run };
})();
