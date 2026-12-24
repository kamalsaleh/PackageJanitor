"""Browser regression test for the combined HigherHomologicalAlgebra + CAP snapshot."""

import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path=sys.argv[2] if len(sys.argv) > 2 else None,
        args=["--no-sandbox"],
    )
    t = b.new_page(viewport={"width": 1380, "height": 850})
    t.set_default_timeout(2500)
    errors = []
    t.on("pageerror", lambda e: (errors.append(e), print(e)))
    t.goto(Path(sys.argv[1]).resolve().as_uri())

    def choose(id, val):
        t.select_option("#" + id, val)

    def count():
        return t.locator('[data-id^="o:"]').count()

    for p in t.evaluate("meta.selected"):
        choose("pkg", p)
        print(p, t.locator("#page").inner_text())
        assert count()
    choose("pkg", "HomotopyCategories")
    choose("mode", "filters")
    choose("choice", "IsHomotopyCategoryObject")
    t.fill("#find", "IsHomotopyCategoryMorphism")
    t.locator("#results .add").first.click()
    assert t.locator('[data-id="f:IsHomotopyCategoryObject"]').count() == 1
    choose("mode", "map")
    choose("choice", "IsAbelianCategory")
    assert t.locator(".dag").count() == 19
    t.locator(".dag").filter(has_text="IsAbelianCategory").first.click()
    assert t.locator("#mode").input_value() == "defs"
    assert "27 operations" in t.locator("#page").inner_text()
    t.fill("#query", "LiftAlongMonomorphism")
    t.locator('[data-id="o:LiftAlongMonomorphism"]').click()
    assert t.locator("aside .katex").count()
    choose("mode", "cap")
    choose("pkg", "TriangulatedCategories")
    assert count()
    t.fill("#query", "StandardConeObject")
    assert count()
    assert not errors
