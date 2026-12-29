from playwright.sync_api import sync_playwright
from pathlib import Path
from datetime import datetime, timezone, timedelta

root = Path(__file__).resolve().parents[1]
MINT = 'A' * 44
USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'


def now(minutes=0):
    return (datetime.now(timezone.utc) + timedelta(minutes=minutes)).isoformat()


def mode(name, **over):
    data = dict(executionMode=name, qualification='QUALIFIED',
                agents=[dict(id=f'M0{i}', trades=0) for i in range(1, 5)],
                tokens=[], positions=[], trades=[], history=[])
    data.update(over)
    return data


def projection(**over):
    doc = dict(schema='iv-sol-observatory/v1', asOf=now(), revision='local-test',
               provenance='synthetic browser fixture', qualification='QUALIFIED',
               modes={'PAPER': mode('PAPER'), 'REAL': mode('REAL')})
    doc.update(over)
    return doc


class Harness:
    """Routet alle Requests aus dem Repo-Root und steuert Config und Projektion."""

    def __init__(self, pw, body=None, hold=False, config=True):
        self.state = dict(config=config, body=body, status=200, hold=hold)
        self.held = []
        self.browser = pw.chromium.launch(channel='chrome', chromium_sandbox=True)
        self.context = self.browser.new_context(permissions=['clipboard-read', 'clipboard-write'])
        self.page = self.context.new_page()
        self.page.route('**/*', self.route)
        self.page.goto('https://localhost/index.html')

    def route(self, route):
        path = route.request.url.split('/')[-1]
        if path in ('index.html', 'room.css', 'room.js', 'favicon.svg'):
            route.fulfill(path=root / path)
        elif path == 'observatory-config.json':
            if self.state['config']:
                route.fulfill(json={'projectionUrl': '/observatory.json'})
            else:
                route.fulfill(status=404, body='')
        elif path == 'observatory.json':
            if self.state['hold']:
                self.held.append(route)
                return
            self.fulfill_projection(route)
        else:
            route.fulfill(status=404, body='')

    def fulfill_projection(self, route):
        body = self.state['body']
        if body is None:
            route.fulfill(status=404, body='')
        elif isinstance(body, str):
            route.fulfill(status=self.state['status'], body=body, content_type='application/json')
        else:
            route.fulfill(json=body)

    def release(self):
        for route in self.held:
            self.fulfill_projection(route)
        self.held = []

    def refresh(self):
        self.page.evaluate('refresh()')

    def status(self):
        return self.page.locator('#status').inner_text()

    def banner(self):
        if not self.page.locator('#banner').is_visible():
            return ''
        return self.page.locator('#banner-text').inner_text()

    def close(self):
        self.context.close()
        self.browser.close()


def test_causes():
    with sync_playwright() as pw:
        h = Harness(pw)
        h.page.wait_for_load_state('networkidle')

        # F2 — Abruf fehlgeschlagen (Projektion 404)
        assert h.status() == 'RUNTIME OFFLINE'
        assert h.banner() == 'The report could not be loaded. Values are withheld instead of guessed.'

        # F1 — kein Backend konfiguriert
        h.state['config'] = False
        h.refresh()
        assert h.banner() == ('Live data is not connected. Everything below shows what will appear here '
                              '— no values are invented.')

        # F3 — Schema ungültig
        h.state['config'] = True
        h.state['body'] = '{"schema":"wrong"}'
        h.refresh()
        assert h.banner() == 'The report could not be verified.'

        # F3 — Body kein JSON
        h.state['body'] = 'not json at all'
        h.refresh()
        assert h.banner() == 'The report could not be verified.'

        # F4 — Projektion älter als fünf Minuten
        h.state['body'] = projection(asOf=now(-6))
        h.refresh()
        assert h.banner() == 'The last report is older than five minutes.'
        assert h.status() == 'RUNTIME OFFLINE'

        # F5 — Zeitstempel in der Zukunft
        h.state['body'] = projection(asOf=now(2))
        h.refresh()
        assert h.banner() == 'The report timestamp is invalid.'

        # F6 — Modus nicht qualifiziert
        h.state['body'] = projection(modes={'PAPER': mode('PAPER')})
        h.refresh()
        assert h.status() == 'QUALIFIED PROJECTION'
        assert h.banner() == ''
        h.page.locator('[data-mode="REAL"]').first.click()
        assert h.status() == 'MODE UNAVAILABLE'
        assert h.banner() == 'This mode has no qualified report yet. Switch to PAPER/REAL to compare.'

        # qualifiziert — kein Banner
        h.page.locator('[data-mode="PAPER"]').first.click()
        assert h.banner() == ''
        h.close()


def test_banner_slot_height():
    with sync_playwright() as pw:
        h = Harness(pw)
        h.page.wait_for_load_state('networkidle')
        with_banner = h.page.evaluate("() => document.querySelector('.banner-slot').getBoundingClientRect().height")
        assert h.page.evaluate("() => getComputedStyle(document.querySelector('.banner-slot')).minHeight") == '64px'
        h.state['body'] = projection()
        h.refresh()
        assert h.banner() == ''
        without_banner = h.page.evaluate("() => document.querySelector('.banner-slot').getBoundingClientRect().height")
        assert with_banner == without_banner, (with_banner, without_banner)
        h.close()


if __name__ == '__main__':
    test_causes()
    test_banner_slot_height()
    print('states: causes and banner slot passed')
