"""Verify generated application output offline, including mobile DOM and no external requests."""
import hashlib
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

folder = Path(sys.argv[1]).resolve()
receipt = json.loads((folder/"receipt.json").read_text())
for name, expected in receipt["receipt"]["files"].items():
    assert hashlib.sha256((folder/name).read_bytes()).hexdigest() == expected
results = []
with sync_playwright() as service:
    browser = service.chromium.launch(executable_path=sys.argv[2], args=["--disable-background-networking"])
    for width, height in [(390,844),(1280,800)]:
        page=browser.new_page(viewport={"width":width,"height":height}, offline=True)
        errors=[]; outbound=[]
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.on("request",lambda request: outbound.append(request.url) if not request.url.startswith("file:") else None)
        page.goto((folder/"preview.html").as_uri())
        page.fill("[name=f1]","مستخلص اختباري")
        page.fill("[name=f2]","2026-12-17")
        page.fill("[name=f3]","5")
        page.fill("[name=f4]","11.88")
        page.click("button")
        assert page.locator("tbody tr").count()==1
        assert page.locator("tbody tr td:last-child").inner_text()=="59.40"
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        page.reload()
        assert page.locator("tbody tr").count()==0
        assert not errors and not outbound, (errors,outbound)
        results.append({"width":width,"height":height,"total":"59.40","externalRequests":0,"pageErrors":0,"reset":True})
        page.close()
    browser.close()
print(json.dumps({"build":receipt["receipt"]["buildDigest"],"preview":results}))
