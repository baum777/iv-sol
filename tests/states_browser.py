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
        self.state['hold'] = False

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


def test_architecture():
    with sync_playwright() as pw:
        h = Harness(pw)
        h.page.wait_for_load_state('networkidle')
        p = h.page

        nav = p.evaluate("() => [...document.querySelectorAll('.nav a')].map(a => [a.getAttribute('href'), a.textContent])")
        assert nav == [['#system', 'System'], ['#benefit', 'Benefit'], ['#performance', 'Performance'],
                       ['#proof', 'Proof'], ['#token', 'Token']], nav
        assert p.evaluate("() => ['system','benefit','performance','proof','token'].every(id => document.getElementById(id))")

        assert p.locator('.sec-head').count() == 5
        assert p.locator('#system .cards .card').count() == 3
        assert p.locator('#benefit .cards .card').count() == 4
        assert p.locator('#token .cards .card').count() == 3
        assert p.locator('#token #copy-mint').count() == 1
        assert p.locator('#token #mint-label').count() == 1
        assert p.locator('header #copy-mint').count() == 0
        assert p.locator('#performance #asof').count() == 1
        assert p.locator('#proof #inside .ws div').count() == 4
        assert p.locator('#token .notdo div').count() == 4

        text = p.locator('body').inner_text()
        for sentence in [
            'Four autonomous agents trade on Solana. This page shows what they did — and whether it is proven.',
            'FIRE, WATER, AIR and EARTH trade independently. D03 reviews — it never trades.',
            'PAPER: every execution carries an evidence ID. REAL: every execution carries a finalized Solana signature.',
            '$IV links the four agents to the desk. Where value goes is defined in section 02.',
            'How does trading turn into value — and where does it go?',
            'Only finalized REAL transfers count as value. The split below is the constitution\'s target, not a payout.',
            '[To be confirmed: what $IV holders receive, who qualifies, and when.]',
            'What the desk has achieved',
            'Every row has a source',
            'PAPER rows link to an evidence ID. REAL rows link to a finalized Solana transaction. Nothing is interpolated.',
            'This page is read-only. It never connects a wallet and never signs anything.',
            'Why an agent entered or left a position.',
            'What each agent currently expects to happen.',
            'Selection, origin, modifications, evaluation.',
            'Findings, competing hypotheses, evaluation, proposals. No veto, no trading authority.',
            'This page never asks for a wallet or a signature.',
            'No trade, transfer or signing operation is offered here.',
            'Allocation is shown as a target, never as a return or APY.',
            'Missing or stale reports are shown as missing, never as zero.',
            '[To be confirmed: how holders participate and what they receive.]',
        ]:
            assert sentence in text, sentence
        assert text.count('APY') == 1, text.count('APY')
        assert 'guaranteed' not in text

        assert p.locator('#chip-system').inner_text().strip().upper() == 'OFFLINE'
        assert p.locator('#chip-performance').inner_text().strip().upper() == 'OFFLINE'
        assert p.locator('#chip-proof').inner_text().strip().upper() == 'OFFLINE'
        assert p.locator('#chip-token').inner_text().strip().upper() == 'UNVERIFIED'
        assert p.locator('#chip-value').inner_text().strip().upper() == 'OFFLINE'

        h.state['body'] = projection()
        h.refresh()
        assert p.locator('#chip-system').inner_text().strip().upper() == 'VERIFIED'
        assert p.locator('#chip-performance').inner_text().strip().upper() == 'VERIFIED'
        assert p.locator('#chip-proof').inner_text().strip().upper() == 'VERIFIED'
        assert p.locator('#chip-token').inner_text().strip().upper() == 'UNVERIFIED'
        assert p.locator('#chip-value').inner_text().strip().upper() == 'VERIFIED'
        assert 'no transfers reported' in p.locator('#value-src').inner_text()

        h.state['body'] = projection(token=dict(verified=True, mint=USDC))
        h.refresh()
        assert p.locator('#chip-token').inner_text().strip().upper() == 'VERIFIED'
        assert p.locator('#mint-state').inner_text().strip().startswith('Mint · ')
        h.close()


def test_empty_explanations():
    with sync_playwright() as pw:
        h = Harness(pw)
        h.page.wait_for_load_state('networkidle')
        p = h.page

        for selector in ['#token-rows .empty', '#position-rows .empty', '#trade-rows .empty']:
            assert p.locator(selector).count() == 1, selector
            assert p.locator(selector + ' strong').count() == 1
            assert p.locator(selector + ' .why').count() == 1
            assert p.locator(selector + ' .when').count() == 1
            assert p.locator(selector + ' .why').inner_text().startswith('Why it is empty · ')
            assert p.locator(selector + ' .when').inner_text().startswith('When it fills · ')

        assert p.locator('#chart-msg .why').count() == 1
        assert p.locator('#chart-msg .when').count() == 1
        assert 'no qualified report is connected.' in p.locator('#token-rows .why').inner_text()

        assert p.locator('#treasury-src').count() == 1
        assert p.locator('#treasury-chip').inner_text().strip().upper() == 'OFFLINE'

        assert p.evaluate("() => document.querySelectorAll('th').length") == 17
        assert p.evaluate("() => [...document.querySelectorAll('th')].every(th => th.getAttribute('scope') === 'col')")

        h.state['body'] = projection()
        h.refresh()
        assert p.locator('#token-rows .empty strong').inner_text() == 'No traded tokens reported'
        assert 'no matching executed-token records.' in p.locator('#token-rows .why').inner_text()
        assert p.locator('#trade-rows .empty strong').inner_text() == 'No trades reported'
        assert 'no trades reported in this mode.' in p.locator('#trade-rows .why').inner_text()

        h.state['body'] = projection(modes={'PAPER': mode('PAPER'), 'REAL': mode('REAL', rewards=dict(treasuryUsd=1))})
        h.refresh()
        assert p.locator('#treasury-chip').inner_text().strip().upper() == 'VERIFIED'
        h.close()


def test_metrics_source_line():
    with sync_playwright() as pw:
        h = Harness(pw)
        h.page.wait_for_load_state('networkidle')
        p = h.page
        assert 'Why it is empty · no qualified report is connected.' in p.locator('#metrics-src').inner_text()
        assert 'When it fills · as soon as runtime evidence arrives (checked every 30 s).' in p.locator('#metrics-src').inner_text()

        h.state['body'] = projection()
        h.refresh()
        assert p.locator('#metrics-src').inner_text() == 'Source · qualified projection · revision local-test'
        assert p.locator('#asof').inner_text().startswith('PAPER · reported ')

        h.state['body'] = projection(modes={'PAPER': mode('PAPER')})
        h.refresh()
        p.locator('[data-mode="REAL"]').first.click()
        assert 'this mode has no qualified report yet.' in p.locator('#metrics-src').inner_text()
        h.close()


def test_connecting():
    with sync_playwright() as pw:
        h = Harness(pw, body=projection(), hold=True)
        p = h.page
        assert p.locator('#status').inner_text() == 'CONNECTING'
        assert p.locator('#status-dot').evaluate("el => el.classList.contains('pulse')")
        assert not p.locator('#banner').is_visible()

        h.release()
        p.wait_for_function("() => document.getElementById('status').textContent === 'QUALIFIED PROJECTION'",
                            timeout=20000)
        assert not p.locator('#status-dot').evaluate("el => el.classList.contains('pulse')")
        assert p.locator('#status-dot').evaluate("el => el.classList.contains('live')")
        assert not p.locator('#banner').is_visible()

        # ein späterer Abruf zeigt kein CONNECTING mehr
        h.state['body'] = projection(asOf=now(-6))
        h.refresh()
        assert p.locator('#status').inner_text() == 'RUNTIME OFFLINE'
        h.close()


def test_status_pill():
    with sync_playwright() as pw:
        h = Harness(pw)
        h.page.wait_for_load_state('networkidle')
        p = h.page

        assert p.evaluate("() => document.getElementById('status-btn').tagName") == 'BUTTON'
        assert p.evaluate("() => document.getElementById('status-btn').contains(document.getElementById('status'))")
        assert p.evaluate("() => !document.getElementById('status-btn').contains(document.getElementById('status-live'))")
        assert p.evaluate("() => document.getElementById('status-live').getAttribute('aria-live')") == 'polite'
        assert p.evaluate("() => document.querySelector('#status-btn [role=status]') === null")
        assert p.locator('#status-live').text_content() == 'RUNTIME OFFLINE'
        assert not p.locator('#status-why').is_visible()

        p.locator('#status-btn').click()
        assert p.locator('#status-why').is_visible()
        assert p.locator('#status-btn').get_attribute('aria-expanded') == 'true'
        assert p.locator('#why-offline').inner_text() == 'Offline: no qualified report is connected.'
        assert p.locator('#why-mode').inner_text() == 'Mode unavailable: this mode has no qualified report.'
        assert p.evaluate("() => document.getElementById('why-offline').classList.contains('current')")
        assert not p.evaluate("() => document.getElementById('why-mode').classList.contains('current')")

        p.locator('#status-btn').click()
        assert not p.locator('#status-why').is_visible()
        assert p.locator('#status-btn').get_attribute('aria-expanded') == 'false'

        p.locator('#status-btn').focus()
        p.keyboard.press('Enter')
        assert p.locator('#status-why').is_visible()

        h.state['body'] = projection(modes={'PAPER': mode('PAPER')})
        h.refresh()
        p.locator('[data-mode="REAL"]').first.click()
        assert p.evaluate("() => document.getElementById('why-mode').classList.contains('current')")
        assert p.locator('#status-live').text_content() == 'MODE UNAVAILABLE'
        h.close()


def with_token():
    token = dict(agentId='M01', mint=MINT, symbol='TEST', trades=3, avgEntryUsd=0.5,
                 realizedPnlUsd=12.5, unrealizedPnlUsd=-1.25, lastTradeAt=now())
    return projection(modes={'PAPER': mode('PAPER', tokens=[token]), 'REAL': mode('REAL')})


def test_transitions():
    with sync_playwright() as pw:
        h = Harness(pw)
        h.page.wait_for_load_state('networkidle')
        p = h.page

        assert p.evaluate("() => getComputedStyle(document.documentElement).getPropertyValue('--dur-2').trim()") == '120ms'
        assert p.evaluate("() => getComputedStyle(document.documentElement).getPropertyValue('--dur-5').trim()") == '240ms'
        assert p.evaluate("() => getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim()") == 'cubic-bezier(.16,1,.3,1)'

        # T3 auf <details>
        p.locator('#rewards summary').click()
        assert p.evaluate("() => getComputedStyle(document.querySelector('#rewards details .body')).animationName") == 'expand'
        p.locator('#rewards summary').click()

        # T3 auf dem Workspace-Panel
        p.locator('#keys button').first.click()
        assert p.evaluate("() => getComputedStyle(document.getElementById('work')).animationName") == 'expand'
        p.locator('#closeWork').click()

        # T2 — kein Count-up: der Wert ist zu jedem Zeitpunkt einer der beiden Endwerte
        h.state['body'] = projection()
        h.refresh()
        p.wait_for_function("() => document.getElementById('total-trades').textContent === '0'", timeout=5000)
        assert p.locator('#total-trades').inner_text() == '0'
        h.state['body'] = projection(modes={'PAPER': mode('PAPER', agents=[
            dict(id='M01', trades=7), dict(id='M02', trades=0), dict(id='M03', trades=0), dict(id='M04', trades=0)]),
            'REAL': mode('REAL')})
        h.refresh()
        seen = set()
        for _ in range(8):
            seen.add(p.locator('#total-trades').inner_text())
        assert seen <= {'0', '7'}, seen
        p.wait_for_timeout(400)
        assert p.locator('#total-trades').inner_text() == '7'
        assert not p.evaluate("() => document.getElementById('total-trades').classList.contains('swap-out')")

        # T2 — Vorzeichen und .negative bleiben erhalten
        h.state['body'] = projection(modes={'PAPER': mode('PAPER', agents=[
            dict(id='M01', trades=1, realizedPnlUsd=1.5, unrealizedPnlUsd=-2.5),
            dict(id='M02', trades=0, realizedPnlUsd=0, unrealizedPnlUsd=0),
            dict(id='M03', trades=0, realizedPnlUsd=0, unrealizedPnlUsd=0),
            dict(id='M04', trades=0, realizedPnlUsd=0, unrealizedPnlUsd=0)]),
            'REAL': mode('REAL')})
        h.refresh()
        p.wait_for_function("() => document.getElementById('total-pnl').textContent.startsWith('+')"
                            " && !document.getElementById('total-pnl').classList.contains('swap-out')"
                            " && document.getElementById('unrealized').textContent.startsWith('-')"
                            " && !document.getElementById('unrealized').classList.contains('swap-out')",
                            timeout=5000)
        assert p.locator('#total-pnl').inner_text().startswith('+')
        assert p.evaluate("() => document.getElementById('unrealized').classList.contains('negative')")

        # T7 — Zeilen-Highlight
        h.state['body'] = with_token()
        h.refresh()
        assert p.evaluate("() => getComputedStyle(document.querySelector('#token-rows tr')).backgroundColor") == 'rgba(0, 0, 0, 0)'
        p.locator('#token-rows tr').first.hover()
        p.wait_for_timeout(250)
        assert p.evaluate("() => getComputedStyle(document.querySelector('#token-rows tr')).backgroundColor") != 'rgba(0, 0, 0, 0)'

        # T8 — Press
        p.locator('[data-mode="PAPER"]').first.scroll_into_view_if_needed()
        box = p.locator('[data-mode="PAPER"]').first.bounding_box()
        p.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
        p.mouse.down()
        p.wait_for_function("() => getComputedStyle(document.querySelector('[data-mode=\"PAPER\"]')).opacity === '0.7'", timeout=5000)
        assert p.evaluate("() => getComputedStyle(document.querySelector('[data-mode=\"PAPER\"]')).opacity") == '0.7'
        p.mouse.up()
        h.close()


def test_reduced_motion():
    with sync_playwright() as pw:
        h = Harness(pw)
        p = h.page
        p.emulate_media(reduced_motion='reduce')
        p.wait_for_load_state('networkidle')
        assert p.evaluate("() => getComputedStyle(document.documentElement).getPropertyValue('--dur-2').trim()") == '0ms'
        assert p.evaluate("() => getComputedStyle(document.documentElement).getPropertyValue('--dur-4').trim()") == '120ms'
        h.state['body'] = projection()
        h.refresh()
        assert p.locator('#total-trades').inner_text() == '0'
        assert not p.evaluate("() => document.getElementById('total-trades').classList.contains('swap-out')")
        assert p.evaluate("() => getComputedStyle(document.getElementById('work')).animationName") == 'none'
        h.close()


def test_copy_timer():
    with sync_playwright() as pw:
        h = Harness(pw, body=projection(token=dict(verified=True, mint=USDC)))
        p = h.page
        p.wait_for_load_state('networkidle')
        assert not p.locator('#copy-mint').is_disabled()

        p.locator('#copy-mint').click()
        p.wait_for_function("() => document.getElementById('copy-mint').textContent === 'Copied'", timeout=5000)
        assert p.locator('#copy-mint').inner_text() == 'Copied'
        p.wait_for_timeout(2300)
        assert p.locator('#copy-mint').inner_text() == 'Copy CA'

        # zweiter Klick während der Wartezeit startet die Frist neu
        p.locator('#copy-mint').click()
        p.wait_for_function("() => document.getElementById('copy-mint').textContent === 'Copied'", timeout=5000)
        p.wait_for_timeout(1200)
        p.locator('#copy-mint').click()
        assert p.locator('#copy-mint').inner_text() == 'Copied'
        p.wait_for_timeout(1200)
        assert p.locator('#copy-mint').inner_text() == 'Copied'
        p.wait_for_function("() => document.getElementById('copy-mint').textContent === 'Copy CA'", timeout=5000)

        # Mint-Wechsel während der Wartezeit setzt den Button sofort zurück
        p.locator('#copy-mint').click()
        p.wait_for_function("() => document.getElementById('copy-mint').textContent === 'Copied'", timeout=5000)
        h.state['body'] = projection(token=dict(verified=True, mint='So11111111111111111111111111111111111111112'))
        h.refresh()
        assert p.locator('#copy-mint').inner_text() == 'Copy CA'

        h.state['body'] = projection()
        h.refresh()
        assert p.locator('#copy-mint').is_disabled()
        assert p.locator('#mint-label').inner_text() == '$IV · mint not verified'
        h.close()


def test_chip_coverage():
    with sync_playwright() as pw:
        h = Harness(pw)
        h.page.wait_for_load_state('networkidle')
        p = h.page

        for selector in ['#system .cards .card', '#benefit .cards .card',
                         '#token .cards .card', '#token .notdo div']:
            counts = p.evaluate("sel => [...document.querySelectorAll(sel)].map(el => el.querySelectorAll('.chip').length)", selector)
            assert counts and all(c == 1 for c in counts), (selector, counts)

        assert p.evaluate("() => document.querySelector('#token .cards .card .src').textContent.trim() === 'Source · backend mint verification'")
        assert p.locator('#chip-mint').inner_text().strip().upper() == 'UNVERIFIED'
        assert p.evaluate("() => getComputedStyle(document.querySelector('#chip-mint')).textTransform") == 'uppercase'
        assert p.locator('#token .notdo .chip').count() == 4
        assert p.evaluate("() => [...document.querySelectorAll('#token .notdo .chip')].every(c => c.classList.contains('verified'))")
        assert p.evaluate("() => [...document.querySelectorAll('#token .notdo .src')].every(s => s.textContent.trim() === 'This page · read-only build')")

        h.state['body'] = projection(token=dict(verified=True, mint=USDC))
        h.refresh()
        assert p.locator('#chip-mint').inner_text().strip().upper() == 'VERIFIED'
        h.close()


if __name__ == '__main__':
    test_causes()
    test_banner_slot_height()
    test_architecture()
    test_empty_explanations()
    test_metrics_source_line()
    test_connecting()
    test_status_pill()
    test_transitions()
    test_reduced_motion()
    test_copy_timer()
    test_chip_coverage()
    print('states: all state, content and motion checks passed')
