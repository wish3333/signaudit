#!/usr/bin/env python3
"""Run the real app.js against a minimal DOM, headless.

    python3 tests/dom_smoke.py

Each page's body is parsed into a tree, handed to the DOM shim in tests/dom.js,
then app.js is executed and driven the way a person would: a field changes, a
preset is clicked, a vendor is switched. Assertions read back what the result
panel shows.

This checks wiring and arithmetic, not pixels: the sandbox has no browser that
opens a local page, so CSS layout is verified separately in tools/verify.py.
"""
from __future__ import annotations

import json
import sys
from html.parser import HTMLParser
from pathlib import Path

try:
    import quickjs
except ImportError:
    sys.exit("quickjs is not installed. Run: pip install quickjs")

ROOT = Path(__file__).resolve().parent.parent
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link",
        "meta", "source", "track", "wbr"}

failures: list[str] = []
checks = 0


class Tree(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.root = {"tag": "document", "attrs": {}, "children": []}
        self.stack = [self.root]
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        node = {"tag": tag, "attrs": {k: (v if v is not None else "") for k, v in attrs}, "children": []}
        self.stack[-1]["children"].append(node)
        if tag in ("script", "style"):
            self.skip += 1
        if tag not in VOID:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        node = {"tag": tag, "attrs": {k: (v if v is not None else "") for k, v in attrs}, "children": []}
        self.stack[-1]["children"].append(node)

    def handle_endtag(self, tag):
        if tag in ("script", "style") and self.skip:
            self.skip -= 1
        if tag in VOID:
            return
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i]["tag"] == tag:
                del self.stack[i:]
                return

    def handle_data(self, data):
        if self.skip:
            return
        if data.strip():
            self.stack[-1]["children"].append({"text": data})


def body_tree(page: str) -> dict:
    parser = Tree()
    parser.feed((ROOT / page).read_text(encoding="utf-8"))

    def find(node):
        if node.get("tag") == "body":
            return node
        for child in node.get("children", []):
            if child.get("tag"):
                hit = find(child)
                if hit:
                    return hit
        return None

    body = find(parser.root)
    if body is None:
        raise SystemExit(f"{page}: no body")
    return body


def new_ctx(page: str, seed_storage: str | None = None):
    ctx = quickjs.Context()
    ctx.eval("globalThis.window = globalThis;")
    if seed_storage:
        ctx.eval("globalThis.__seedStorage = " + json.dumps(seed_storage))
    ctx.eval((ROOT / "tests/dom.js").read_text(encoding="utf-8"))
    ctx.eval("__buildDOM(" + json.dumps(body_tree(page)) + ")")
    for rel in ["data/pricing-2026.js", "calc.js", "app.js"]:
        ctx.eval((ROOT / rel).read_text(encoding="utf-8"))
    ctx.eval("document.fire('DOMContentLoaded')")
    return ctx


def get(ctx, ident: str, prop: str = "textContent"):
    return json.loads(ctx.eval(
        f"JSON.stringify((document.getElementById({json.dumps(ident)}) || {{}}).{prop} ?? null)"))


def set_value(ctx, ident: str, value: str, event: str = "input"):
    ctx.eval(f"(function(){{var el=document.getElementById({json.dumps(ident)});"
             f"if(!el) throw new Error('no element {ident}');"
             f"el.value={json.dumps(value)};el.fire('{event}');}})()")


def click(ctx, ident: str):
    ctx.eval(f"(function(){{var el=document.getElementById({json.dumps(ident)});"
             f"if(!el) throw new Error('no element {ident}');el.fire('click');}})()")


def check(name: str, actual, expected_contains: str | None = None, equals=None, absent=None):
    global checks
    checks += 1
    text = "" if actual is None else str(actual)
    if equals is not None and text != str(equals):
        failures.append(f"{name}: expected {equals!r}, got {text!r}")
    if expected_contains is not None and expected_contains not in text:
        failures.append(f"{name}: expected to contain {expected_contains!r}, got {text!r}")
    if absent is not None and absent in text:
        failures.append(f"{name}: should not contain {absent!r}, got {text!r}")


def no_exception(name: str, ctx, code: str):
    global checks
    checks += 1
    try:
        ctx.eval(code)
    except Exception as exc:  # noqa: BLE001
        failures.append(f"{name}: threw {exc}")


def test_audit_defaults() -> None:
    ctx = new_ctx("index.html")
    check("default total", get(ctx, "a-total"), equals="$1,944")
    check("default sub has monthly", get(ctx, "a-total-sub"), expected_contains="$162.00 a month")
    check("default sub has per envelope", get(ctx, "a-total-sub"), expected_contains="$3.60 an envelope")
    check("default context names the plan", get(ctx, "a-context"), expected_contains="DocuSign Standard")
    check("default context names the term", get(ctx, "a-context"), expected_contains="paid monthly")
    check("default inline total", get(ctx, "a-inline-total"), equals="$1,944")
    check("receipt shows the overage", get(ctx, "a-receipt"), expected_contains="240 over the cap × $3.60")
    check("receipt shows the overage amount", get(ctx, "a-receipt"), expected_contains="$864.00")
    check("receipt total", get(ctx, "a-receipt"), expected_contains="Total for 12 months")
    check("capacity line", get(ctx, "a-capacity"), expected_contains="300 envelopes a year")
    check("capacity utilisation", get(ctx, "a-capacity"), expected_contains="180% of the cap")
    check("commitment badge", get(ctx, "a-badges"), expected_contains="12-month commitment")
    check("surcharge badge", get(ctx, "a-badges"), expected_contains="+$180.00")
    check("three-year line", get(ctx, "a-three"), expected_contains="$5,832")
    check("alternative lead names bold sign", get(ctx, "a-alt-lead"), expected_contains="BoldSign Growth")
    check("alternative lead names the saving", get(ctx, "a-alt-lead"), expected_contains="$1,764 less")
    check("three alternative cards", ctx.eval("document.querySelectorAll('[data-alt]').length"), equals=3)
    check("alternative card names signwell", get(ctx, "a-alts"), expected_contains="SignWell")

    # Presets rewrite the whole scenario.
    click(ctx, "btn-reset")
    check("reset keeps the default", get(ctx, "a-total"), equals="$1,944")
    ctx.eval("document.querySelectorAll('[data-preset]')[2].fire('click')")
    check("agency preset total", get(ctx, "a-total"), equals="$9,440")
    check("agency preset badge", get(ctx, "a-badges"), expected_contains="97% of the subscription")
    ctx.eval("document.querySelectorAll('[data-preset]')[0].fire('click')")
    check("solo preset total", get(ctx, "a-total"), equals="$180")
    check("solo preset is monthly", get(ctx, "a-context"), expected_contains="no contract")
    ctx.eval("document.querySelectorAll('[data-preset]')[3].fire('click')")
    check("volume preset total", get(ctx, "a-total"), equals="$2,100")
    check("volume preset overage", get(ctx, "a-receipt"), expected_contains="500 over the cap")


def test_audit_switching() -> None:
    ctx = new_ctx("index.html")
    set_value(ctx, "f-seats", "3")
    set_value(ctx, "f-envelopes", "45")

    # Switching vendor rebuilds the plan and term lists.
    set_value(ctx, "f-vendor", "boldsign", "change")
    check("boldsign default plan", ctx.eval("document.getElementById('f-plan').value"), equals="business")
    check("boldsign default term", ctx.eval("document.getElementById('f-term').value"), equals="yearly")
    check("boldsign business total", get(ctx, "a-total"), equals="$540")
    check("boldsign is not a commitment", get(ctx, "a-badges"), absent="12-month commitment")

    set_value(ctx, "f-plan", "growth", "change")
    check("boldsign growth total", get(ctx, "a-total"), equals="$180")
    check("current vendor is not offered back", get(ctx, "a-alts"), absent="BoldSign Growth")
    check("growth is already the cheapest bold plan", json.loads(ctx.eval(
        "JSON.stringify(document.getElementById('a-same').hidden)")), equals=True)
    set_value(ctx, "f-plan", "business", "change")
    check("cheaper same-vendor plan is surfaced", get(ctx, "a-same"), expected_contains="Growth")
    check("same-vendor hint names the saving", get(ctx, "a-same"), expected_contains="$360 less")
    set_value(ctx, "f-plan", "growth", "change")

    set_value(ctx, "f-vendor", "signwell", "change")
    check("signwell total", get(ctx, "a-total"), equals="$360")
    check("signwell per envelope", get(ctx, "a-total-sub"), expected_contains="$0.67 an envelope")

    set_value(ctx, "f-vendor", "dropboxsign", "change")
    check("dropbox total", get(ctx, "a-total"), equals="$900")
    check("dropbox unlimited line", get(ctx, "a-capacity"), expected_contains="Unlimited envelopes")

    # Back to DocuSign, then walk the term options.
    set_value(ctx, "f-vendor", "docusign", "change")
    set_value(ctx, "f-term", "annual", "change")
    check("annual prepaid total", get(ctx, "a-total"), equals="$1,764")
    set_value(ctx, "f-term", "monthly", "change")
    check("monthly total", get(ctx, "a-total"), equals="$2,592")
    check("monthly cap is lower", get(ctx, "a-capacity"), expected_contains="360 envelopes a year")

    # Personal cannot carry eight envelopes a month.
    set_value(ctx, "f-plan", "personal", "change")
    set_value(ctx, "f-term", "annual", "change")
    set_value(ctx, "f-seats", "1")
    set_value(ctx, "f-envelopes", "8")
    check("personal over ceiling total", get(ctx, "a-total"), equals="$120")
    check("personal over ceiling note", get(ctx, "a-notes"), expected_contains="moving to Standard")

    # Zero volume is an error, not a zero bill.
    set_value(ctx, "f-envelopes", "0")
    check("zero volume clears the number", get(ctx, "a-total"), equals="—")
    check("zero volume explains itself", get(ctx, "a-notes"), expected_contains="at least one envelope")

    # Add-ons appear only for DocuSign and move the total.
    set_value(ctx, "f-plan", "standard", "change")
    set_value(ctx, "f-seats", "3")
    set_value(ctx, "f-envelopes", "45")
    set_value(ctx, "f-sms", "40")
    set_value(ctx, "f-idv", "5")
    check("add-ons are in the receipt", get(ctx, "a-receipt"), expected_contains="SMS, 40 a month")
    check("add-ons change the total", get(ctx, "a-total"), equals="$2,081")
    set_value(ctx, "f-vendor", "signwell", "change")
    check("add-on fieldset hides elsewhere", json.loads(ctx.eval(
        "JSON.stringify(document.getElementById('f-addons').hidden)")), equals=True)

    # Copy and reset must not throw.
    no_exception("copy button", ctx, "document.getElementById('a-copy').fire('click')")
    no_exception("reset button", ctx, "document.getElementById('btn-reset').fire('click')")


def test_audit_persistence() -> None:
    ctx = new_ctx("index.html")
    set_value(ctx, "f-seats", "6")
    set_value(ctx, "f-envelopes", "80")
    saved = ctx.eval("__dumpStorage()")
    ctx2 = new_ctx("index.html", seed_storage=saved)
    check("inputs survive a reload", get(ctx2, "a-total"), equals="$3,456")
    check("reloaded seat count", ctx2.eval("document.getElementById('f-seats').value"), equals="6")


def test_renewal() -> None:
    ctx = new_ctx("renewal.html")
    set_value(ctx, "r-start", "2025-12-15")
    set_value(ctx, "r-term", "annual", "change")
    check("renewal date", get(ctx, "r-renewal"), equals="Dec 15, 2026")
    check("refund date", get(ctx, "r-refund"), equals="Jan 14, 2026")
    check("notice date", get(ctx, "r-notice"), equals="Nov 15, 2026")
    check("cancel date", get(ctx, "r-cancel"), equals="Dec 8, 2026")
    check("countdown", get(ctx, "r-days"), equals="12 days")
    check("refund note says closed", get(ctx, "r-refundnote"), expected_contains="closed")
    check("steps list the notice", get(ctx, "r-steps"), expected_contains="Send the non-renewal notice")
    check("email names the renewal date", get(ctx, "r-email", "value"), expected_contains="Dec 15, 2026")
    check("email names the plan", get(ctx, "r-email", "value"), expected_contains="DocuSign Standard")
    no_exception("ics button", ctx, "document.getElementById('r-ics').fire('click')")
    no_exception("copy email", ctx, "document.getElementById('r-copy').fire('click')")

    set_value(ctx, "r-start", "2026-11-25")
    check("fresh contract is refundable", get(ctx, "r-refundnote"), expected_contains="22 days left")
    check("fresh countdown", get(ctx, "r-days"), equals="357 days")

    set_value(ctx, "r-term", "monthly", "change")
    check("monthly renewal", get(ctx, "r-renewal"), equals="Dec 25, 2026")

    set_value(ctx, "r-start", "")
    check("empty date errors", get(ctx, "r-error"), expected_contains="contract started")


def test_compare() -> None:
    ctx = new_ctx("compare.html")
    body = get(ctx, "cmp-body")
    check("compare lists docusign", body, expected_contains="DocuSign")
    check("compare lists dropbox", body, expected_contains="Dropbox Sign")
    check("compare lists boldsign", body, expected_contains="BoldSign")
    check("compare lists signwell", body, expected_contains="SignWell")
    check("compare shows a standard price", body, expected_contains="$25.00")
    check("compare shows the overage", body, expected_contains="$5.80–$7.80 each")
    check("compare marks unlimited", body, expected_contains="unlimited")
    check("ten plan rows", ctx.eval("document.getElementById('cmp-body').querySelectorAll('tr').length"), equals=10)


def test_shared() -> None:
    for page in ("index.html", "compare.html", "renewal.html",
                 "docusign-annual-commitment.html", "docusign-envelope-overage.html",
                 "privacy.html"):
        ctx = new_ctx(page)
        check(f"{page} verified date", get(ctx, "a-total") if False else
              ctx.eval("document.querySelectorAll('[data-verified]')[0].textContent"),
              equals="2026-12-03")
        if page in ("index.html", "compare.html"):
            check(f"{page} disclosure filled",
                  ctx.eval("document.querySelectorAll('[data-disclosure]')[0].textContent"),
                  expected_contains="independent")
            check(f"{page} affiliate href set",
                  ctx.eval("document.querySelectorAll('[data-affiliate]')[0].getAttribute('href')"),
                  expected_contains="boldsign.com")


def main() -> int:
    test_audit_defaults()
    test_audit_switching()
    test_audit_persistence()
    test_renewal()
    test_compare()
    test_shared()
    print(f"{checks - len(failures)}/{checks} UI assertions passed")
    for f in failures:
        print(f"FAIL  {f}")
    return 0 if not failures else 1


if __name__ == "__main__":
    raise SystemExit(main())
