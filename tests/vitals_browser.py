from playwright.sync_api import sync_playwright
from pathlib import Path

root = Path(__file__).resolve().parents[1]

VITALS = """() => new Promise(resolve => {
  let lcp = 0, cls = 0;
  new PerformanceObserver(l => { for (const e of l.getEntries()) lcp = e.startTime })
    .observe({type: 'largest-contentful-paint', buffered: true});
  new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) cls += e.value })
    .observe({type: 'layout-shift', buffered: true});
  setTimeout(() => resolve({lcp, cls}), 2000);
})"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', chromium_sandbox=True)
    page = browser.new_page(viewport={'width': 1440, 'height': 900})

    def route(r):
        path = r.request.url.split('/')[-1]
        if path in ('index.html', 'room.css', 'room.js', 'favicon.svg', 'observatory-config.json'):
            r.fulfill(path=root / path)
        else:
            r.fulfill(status=404, body='')

    page.route('**/*', route)
    page.goto('https://localhost/index.html')
    page.wait_for_load_state('networkidle')
    vitals = page.evaluate(VITALS)
    print('LCP', round(vitals['lcp']), 'ms · CLS', round(vitals['cls'], 4))
    assert vitals['lcp'] <= 1500, vitals
    assert vitals['lcp'] > 0, vitals
    assert vitals['cls'] <= 0.05, vitals

    rows = page.evaluate("() => [...document.querySelectorAll('tr')].map(tr => tr.tabIndex)")
    assert rows and all(t < 0 for t in rows), rows
    assert page.evaluate("() => document.getElementById('world').tabIndex") == -1
    stops = page.evaluate("() => document.querySelectorAll('a[href], button, select, summary').length")
    print('focusable elements:', stops)

    # 390 px: der Banner erscheint beim initialen Übergang CONNECTING -> RUNTIME OFFLINE
    narrow = browser.new_page(viewport={'width': 390, 'height': 900})
    narrow.route('**/*', route)
    narrow.goto('https://localhost/index.html')
    narrow.wait_for_load_state('networkidle')
    narrow.wait_for_function("() => document.getElementById('status').textContent !== 'CONNECTING'", timeout=15000)
    assert narrow.locator('#banner').is_visible()
    small = narrow.evaluate(VITALS)
    print('390 px · LCP', round(small['lcp']), 'ms · CLS', round(small['cls'], 4))
    assert small['cls'] <= 0.05, small
    narrow.close()

    browser.close()
    print('vitals and tab order passed')
