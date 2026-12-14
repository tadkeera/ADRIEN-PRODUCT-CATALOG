#!/usr/bin/env python3
"""
Capture the bottle posters from the real model-viewer render.

The offline rasteriser in render-preview.py cannot warp the cylindrical label
correctly, so the bottle posters are screenshots of the actual WebGL output —
the same thing a visitor sees. Requires the repo served on :8091 and Playwright.

    python3 scripts/capture-posters.py
"""
import os
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TABS = {"gojoint": "gojoint-bottle-poster.jpg", "energex": "energex-bottle-poster.jpg"}
BASE = "http://127.0.0.1:8091/index.html?tab={tab}#studio"


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader"])
        ctx = browser.new_context(viewport={"width": 900, "height": 780},
                                  device_scale_factor=2, service_workers="block")
        for tab, name in TABS.items():
            page = ctx.new_page()
            page.goto(BASE.format(tab=tab), wait_until="load")
            page.wait_for_timeout(7000)
            page.evaluate("() => document.querySelector('[data-studio-action=\"rotate\"]').click()")
            page.evaluate("() => document.querySelector('[data-studio-action=\"hotspots\"]').click()")
            page.wait_for_timeout(900)
            page.locator(".studio-viewer").screenshot(
                path=os.path.join(ROOT, "assets", "models", name), type="jpeg", quality=90)
            print("  wrote", name)
            page.close()
        browser.close()


if __name__ == "__main__":
    main()
