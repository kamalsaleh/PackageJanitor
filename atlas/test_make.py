"""Integration check for a PackageJanitor-managed HigherHomologicalAlgebra checkout."""

import subprocess
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(sys.argv[1]).resolve()
packages = sorted(p.parent for p in root.glob("*/PackageInfo.g"))
assert packages, "No HigherHomologicalAlgebra packages found"
janitor = Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=sys.argv[2] if len(sys.argv) > 2 else None
    )
    for folder in [root, *packages]:
        output = folder / ("tmp" if folder == root else "doc") / "atlas.html"
        subprocess.run(
            ["make", "atlas", f"PACKAGEJANITOR={janitor}"], cwd=folder, check=True
        )
        subprocess.run(
            ["git", "check-ignore", "-q", str(output)], cwd=folder, check=True
        )
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda error, errors=errors: errors.append(error))
        page.goto(output.as_uri())
        expected = packages if folder == root else [folder]
        assert sorted(page.evaluate("meta.selected")) == sorted(
            p.name for p in expected
        )
        assert page.locator('[data-id^="o:"]').count()
        page.select_option("#mode", "map")
        page.select_option("#choice", "IsAbelianCategory")
        assert page.locator(".dag").count() >= 3
        assert not errors, errors
        print("PASS", folder.name, flush=True)
        page.close()
