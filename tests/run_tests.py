#!/usr/bin/env python3
"""Run the SignAudit engine assertions headless.

    python3 tests/run_tests.py

Loads the real data and calc.js into quickjs, then runs tests/engine.test.js.
Exit code 0 means every assertion passed.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

try:
    import quickjs
except ImportError:
    sys.exit("quickjs is not installed. Run: pip install quickjs")

ROOT = Path(__file__).resolve().parent.parent


def main() -> int:
    ctx = quickjs.Context()
    ctx.eval("globalThis.window = globalThis;")
    for rel in ["data/pricing-2026.js", "calc.js", "tests/engine.test.js"]:
        ctx.eval((ROOT / rel).read_text(encoding="utf-8"))

    summary = json.loads(ctx.eval("JSON.stringify(SA_TESTS.run())"))
    for r in summary["results"]:
        if not r["pass"]:
            print(f"FAIL  {r['name']}: expected {r['expected']!r}, got {r['actual']!r}")
    print(f"{summary['passed']}/{summary['total']} engine assertions passed")
    return 0 if summary["passed"] == summary["total"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
