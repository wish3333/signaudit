#!/usr/bin/env python3
"""Static audit for the SignAudit site.

    python3 tools/verify.py

Checks, without a browser:
  * every page has a title, description, canonical, og:url, one h1, unique ids
  * every internal link and asset resolves to a real file, and every path is
    relative so the site survives being served from /signaudit/
  * every id app.js touches exists in the page that runs it
  * every label points at a real form field; every image has alt text
  * HTML parses without unclosed tags; CSS braces balance; 48px touch targets
  * JS files compile
  * sitemap and robots agree with the pages
  * the site serves over HTTP: every page and asset returns 200, and a wrong
    path 404s
  * the engine test suite passes (if quickjs is installed)

Exit code 0 means everything passed.
"""
from __future__ import annotations

import http.server
import json
import re
import socket
import socketserver
import sys
import threading
import time
import urllib.error
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = "https://wish3333.github.io/signaudit/"
PAGES = [
    "index.html",
    "compare.html",
    "renewal.html",
    "docusign-annual-commitment.html",
    "docusign-envelope-overage.html",
    "privacy.html",
]
ASSETS = [
    "styles.css", "calc.js", "app.js", "data/pricing-2026.js",
    "icons/icon16.png", "icons/icon32.png", "icons/icon48.png", "icons/icon128.png",
    "og.png", "robots.txt", "sitemap.xml", ".nojekyll",
]

SECTION_PAGE = {
    "initAudit": "index.html",
    "initRenewal": "renewal.html",
    "initCompare": "compare.html",
}

NAV_PAGES = {"index.html", "compare.html", "renewal.html"}
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}

errors: list[str] = []
warnings: list[str] = []
checks = 0


def ok(cond: bool, message: str) -> bool:
    global checks
    checks += 1
    if not cond:
        errors.append(message)
    return cond


def warn(cond: bool, message: str) -> None:
    global checks
    checks += 1
    if not cond:
        warnings.append(message)


def checks_add(n: int) -> None:
    global checks
    checks += n


class Doc(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.tags: list[tuple[str, dict]] = []
        self.stack: list[tuple[str, int]] = []
        self.unclosed: list[str] = []
        self.ids: list[str] = []
        self.labels: list[str] = []
        self.imgs_without_alt = 0
        self.h1_count = 0
        self.scripts: list[str] = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        self.tags.append((tag, attrs))
        if attrs.get("id"):
            self.ids.append(attrs["id"])
        if tag == "label" and attrs.get("for"):
            self.labels.append(attrs["for"])
        if tag == "img" and "alt" not in attrs:
            self.imgs_without_alt += 1
        if tag == "h1":
            self.h1_count += 1
        if tag == "script" and attrs.get("src"):
            self.scripts.append(attrs["src"])
        if tag in VOID:
            return
        self.stack.append((tag, self.getpos()[0]))

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                for t, line in self.stack[i + 1:]:
                    self.unclosed.append(f"<{t}> opened at line {line} never closed")
                del self.stack[i:]
                break


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def local_targets(html: str) -> list[str]:
    out = []
    for m in re.finditer(r'(?:href|src)="([^"]+)"', html):
        url = m.group(1).strip()
        if not url or url.startswith("#"):
            continue
        if re.match(r"^[a-z]+:", url) or url.startswith("//"):
            continue
        out.append(url)
    return out


def audit_page(page: str) -> None:
    text = read(ROOT / page)
    doc = Doc()
    doc.feed(text)

    ok(text.lstrip().lower().startswith("<!doctype html>"), f"{page}: missing doctype")
    ok('lang="en"' in text, f"{page}: missing lang attribute")
    ok('charset="utf-8"' in text, f"{page}: missing charset")
    ok('name="viewport"' in text and "width=device-width" in text, f"{page}: missing mobile viewport")

    m = re.search(r"<title>(.*?)</title>", text, re.S)
    title = m.group(1).strip() if m else ""
    ok(bool(title), f"{page}: missing title")
    warn(len(title) <= 72, f"{page}: title is {len(title)} characters (over 72)")

    m = re.search(r'<meta name="description" content="([^"]*)"', text)
    desc = m.group(1) if m else ""
    ok(bool(desc), f"{page}: missing meta description")
    warn(50 <= len(desc) <= 185, f"{page}: description is {len(desc)} characters")

    canonical = re.search(r'<link rel="canonical" href="([^"]+)"', text)
    expected = BASE + ("" if page == "index.html" else page)
    ok(bool(canonical), f"{page}: missing canonical")
    if canonical:
        ok(canonical.group(1) == expected, f"{page}: canonical is {canonical.group(1)}, expected {expected}")

    og_url = re.search(r'<meta property="og:url" content="([^"]+)"', text)
    ok(bool(og_url) and og_url.group(1) == expected, f"{page}: og:url mismatch")
    og_img = re.search(r'<meta property="og:image" content="([^"]+)"', text)
    ok(bool(og_img) and og_img.group(1) == BASE + "og.png", f"{page}: og:image mismatch")

    ok(doc.h1_count == 1, f"{page}: {doc.h1_count} h1 elements (expected 1)")
    dupes = {i for i in doc.ids if doc.ids.count(i) > 1}
    ok(not dupes, f"{page}: duplicate ids {sorted(dupes)}")
    ok(doc.imgs_without_alt == 0, f"{page}: {doc.imgs_without_alt} images without alt")
    ok(not doc.unclosed, f"{page}: unclosed tags {doc.unclosed[:4]}")

    ids = set(doc.ids)
    for target in doc.labels:
        ok(target in ids, f"{page}: label for '{target}' points at nothing")
        ok(any(t in ("input", "select", "textarea") for t, a in doc.tags if a.get("id") == target),
           f"{page}: label for '{target}' is not a form field")

    for url in local_targets(text):
        ok(not url.startswith("/"), f"{page}: absolute path '{url}' breaks under /signaudit/")
        clean = url.split("#")[0].split("?")[0]
        if not clean:
            continue
        ok((ROOT / clean).exists(), f"{page}: '{url}' does not exist")

    count = text.count('aria-current="page"')
    if page in NAV_PAGES:
        ok(count == 1, f"{page}: {count} aria-current markers")
    else:
        ok(count == 0, f"{page}: has an aria-current marker but is not in the nav")

    body = re.search(r'<body data-page="([^"]+)"', text)
    ok(bool(body), f"{page}: missing data-page")
    if body:
        app = read(ROOT / "app.js")
        known = re.search(r"KNOWN_PAGES = \[([^\]]+)\]", app)
        keys = set(re.findall(r"'(\w+)'", known.group(1))) if known else set()
        ok(body.group(1) in keys, f"{page}: app.js does not know data-page '{body.group(1)}'")

    # Every external link that opens a new tab must be rel-safe. A commercial
    # link is written rel="sponsored noopener noreferrer", so noopener does not
    # have to come first — only to be present in the rel value.
    for m in re.finditer(r'<a [^>]*target="_blank"[^>]*>', text):
        ok(re.search(r'rel="[^"]*\bnoopener\b', m.group(0)) is not None
           or re.search(r"rel='[^']*\bnoopener\b", m.group(0)) is not None,
           f"{page}: target=_blank without rel=noopener in {m.group(0)[:60]}")


def audit_js_ids() -> None:
    app = read(ROOT / "app.js")
    # Split the file at each init function so the ids can be mapped to a page.
    starts = [(m.group(1), m.start()) for m in re.finditer(r"function ([A-Za-z_][A-Za-z0-9_]*)\(", app)]
    starts.append(("__end__", len(app)))
    mapped = 0
    for i in range(len(starts) - 1):
        name, start = starts[i]
        end = starts[i + 1][1]
        page = SECTION_PAGE.get(name)
        if not page:
            continue
        mapped += 1
        body = app[start:end]
        used = set(re.findall(r"\$\(\s*'([A-Za-z0-9_-]+)'\s*\)", body))
        used |= set(re.findall(r"(?:text|html|show|setValue|readNum|toggleClass)\(\s*'([A-Za-z0-9_-]+)'", body))
        page_ids = set(re.findall(r'id="([^"]+)"', read(ROOT / page)))
        for ident in sorted(used - page_ids):
            errors.append(f"{page}: {name} touches #{ident} but the page has no such id")
        checks_add(1)
    ok(mapped == len(SECTION_PAGE), "app.js: could not map every init function to a page")

    keys = set()
    for page in PAGES:
        keys |= set(re.findall(r'data-affiliate="([^"]+)"', read(ROOT / page)))
    config = set(re.findall(r"^\s{2}(\w+): \{", app, re.M))
    for k in sorted(keys - config):
        errors.append(f'data-affiliate="{k}" has no entry in AFFILIATE_LINKS')
    checks_add(1)

    # The affiliate block must stay at the top, where the README says it is.
    head = app[: app.find("(function (root)")]
    ok("var AFFILIATE_LINKS" in head, "app.js: AFFILIATE_LINKS is not at the top of the file")
    ok("isAffiliate" in head, "app.js: affiliate entries have no isAffiliate flag")


def audit_css() -> None:
    css = read(ROOT / "styles.css")
    ok(css.count("{") == css.count("}"), "styles.css: unbalanced braces")
    ok("url(http://" not in css and "@import" not in css, "styles.css: remote resource")
    ok("min-height: 48px" in css, "styles.css: inputs lack a 48px touch height")
    ok("@media" in css, "styles.css: no media queries")
    ok("prefers-reduced-motion" in css, "styles.css: no reduced-motion fallback")
    ok("360px" in css or "430px" in css, "styles.css: no small-screen breakpoint")
    for w in re.findall(r"(?<!max-)(?<!min-)width:\s*(\d{3,})px", css):
        ok(int(w) <= 360, f"styles.css: fixed width {w}px will overflow a 360px screen")
    # No web fonts and no external assets: the page must load nothing remote.
    ok("fonts.googleapis" not in css and "@import" not in css, "styles.css: loads a remote font")
    ok("url(http" not in css, "styles.css: remote url() in CSS")


def audit_sitemap() -> None:
    sm = read(ROOT / "sitemap.xml")
    locs = re.findall(r"<loc>([^<]+)</loc>", sm)
    ok(len(locs) == len(PAGES), f"sitemap lists {len(locs)} urls, site has {len(PAGES)} pages")
    for loc in locs:
        ok(loc.startswith(BASE), f"sitemap url {loc} is not under {BASE}")
        rel = loc[len(BASE):] or "index.html"
        ok((ROOT / rel).exists(), f"sitemap points at missing file {rel}")
    for page in PAGES:
        expected = BASE + ("" if page == "index.html" else page)
        ok(expected in locs, f"sitemap is missing {expected}")

    robots = read(ROOT / "robots.txt")
    ok("Sitemap: " + BASE + "sitemap.xml" in robots, "robots.txt: wrong or missing sitemap line")
    ok("User-agent: *" in robots, "robots.txt: missing user-agent block")


def audit_js_syntax() -> str:
    try:
        import quickjs
    except ImportError:
        return "skipped (quickjs not installed)"
    ctx = quickjs.Context()
    for rel in ["calc.js", "app.js", "data/pricing-2026.js", "tests/engine.test.js"]:
        src = read(ROOT / rel)
        try:
            ctx.eval("new Function(" + json.dumps(src) + ")")
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{rel}: does not compile — {exc}")
        checks_add(1)
    return "ok"


def audit_engine_tests() -> str:
    try:
        import quickjs
    except ImportError:
        return "skipped (quickjs not installed)"
    ctx = quickjs.Context()
    ctx.eval("globalThis.window = globalThis;")
    for rel in ["data/pricing-2026.js", "calc.js", "tests/engine.test.js"]:
        ctx.eval(read(ROOT / rel))
    summary = json.loads(ctx.eval("JSON.stringify(SA_TESTS.run())"))
    for r in summary["results"]:
        if not r["pass"]:
            errors.append(f"engine test failed: {r['name']} (expected {r['expected']!r}, got {r['actual']!r})")
    checks_add(summary["total"])
    return f"{summary['passed']}/{summary['total']} assertions"


def audit_http() -> str:
    """Serve the site under a /signaudit/ prefix, the way GitHub Pages will.

    A temp directory holds a symlink named signaudit, so a relative link that
    only works at the domain root fails here.
    """
    import tempfile

    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(serve_root), **kwargs)

        def log_message(self, *args):
            pass

    with tempfile.TemporaryDirectory() as tmp:
        serve_root = Path(tmp)
        (serve_root / "signaudit").symlink_to(ROOT, target_is_directory=True)

        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]

        httpd = socketserver.TCPServer(("127.0.0.1", port), Handler)
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        time.sleep(0.3)

        tested = 0
        try:
            for rel in PAGES + ASSETS + ["tests/engine.test.js"]:
                url = f"http://127.0.0.1:{port}/signaudit/{rel}"
                try:
                    with urllib.request.urlopen(url, timeout=5) as r:
                        status = r.status
                        body = r.read()
                    ok(status == 200, f"HTTP /signaudit/{rel}: {status}")
                    if rel != ".nojekyll":
                        ok(len(body) > 0, f"HTTP /signaudit/{rel}: empty body")
                except Exception as exc:  # noqa: BLE001
                    errors.append(f"HTTP /signaudit/{rel}: {exc}")
                tested += 1
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{port}/signaudit/nope.html", timeout=5)
            except urllib.error.HTTPError as exc:
                ok(exc.code == 404, f"404 handling returned {exc.code}")
        finally:
            httpd.shutdown()

    return f"{tested} files served under /signaudit/"


def audit_copy() -> None:
    """A few copy invariants that the tests cannot infer from the data."""
    index = read(ROOT / "index.html")
    ok("$1,944" in index, "index.html: the worked three-user example is missing")
    ok("$9,440" in index, "index.html: the worked agency example is missing")
    ok("100/user/yr" in index.replace(" ", "") or "100<span" in index, "index.html: the per-seat cap is not stated in the hero cards")
    for page in PAGES:
        text = read(ROOT / page)
        ok("2026-12-03" in text or "data-verified" in text, f"{page}: no verification date")
        ok("not affiliated" in text.lower() or "independent" in text.lower(), f"{page}: no independence notice")
        ok("wish3333.github.io/signaudit" in text, f"{page}: canonical base missing")


def main() -> int:
    for f in PAGES + ASSETS + ["tests/engine.test.js", "tests/run_tests.py", "tools/make-assets.py",
                               "README.md"]:
        ok((ROOT / f).exists(), f"missing file: {f}")

    for page in PAGES:
        audit_page(page)

    audit_js_ids()
    audit_css()
    audit_sitemap()
    audit_copy()
    syntax = audit_js_syntax()
    tests = audit_engine_tests()
    served = audit_http()

    print(f"checks run: {checks}")
    print(f"js syntax: {syntax}")
    print(f"engine tests: {tests}")
    print(f"http: {served}")
    for w in warnings:
        print(f"WARN  {w}")
    if errors:
        print(f"\n{len(errors)} problem(s):")
        for e in errors:
            print(f"  ✗ {e}")
        return 1
    print("\nall checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
