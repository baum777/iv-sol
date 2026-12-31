from playwright.sync_api import sync_playwright
from pathlib import Path
from datetime import datetime, timezone, timedelta

root = Path(__file__).resolve().parents[1]
MINT = 'A' * 44
SIG = 'B' * 85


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


def with_trade(real=False):
    token = dict(agentId='M01', mint=MINT, symbol='TEST', trades=3, avgEntryUsd=0.5,
                 realizedPnlUsd=12.5, unrealizedPnlUsd=-1.25, lastTradeAt=now())
    trade = dict(agentId='M01', mint=MINT, symbol='TEST', at=now(), side='BUY', valueUsd=100)
    if real:
        trade.update(signature=SIG, finality='finalized')
    else:
        trade.update(evidenceId='ev_test_1')
    return projection(modes={
        'PAPER': mode('PAPER', tokens=[token], trades=[] if real else [trade]),
        'REAL': mode('REAL', tokens=[token], trades=[trade] if real else []),
    })


def with_records():
    doc = with_trade()
    doc['modes']['PAPER']['publicRecords'] = [
        dict(agentId='M01', mint=MINT, category='Traded', publication='APPROVED', at=now(-60),
             title='Entry thesis', summary='Entered on momentum confirmation.'),
        dict(agentId='M01', mint=MINT, category='Traded', publication='APPROVED', at=now(-10),
             title='Position review', summary='Held through the pullback.'),
        dict(agentId='M01', mint=MINT, category='Watching', publication='APPROVED', at=now(),
             title='Watching note', summary='Must not appear.'),
        dict(agentId='M01', mint='B' * 44, category='Traded', publication='APPROVED', at=now(),
             title='Other mint', summary='Must not appear.'),
        dict(agentId='M02', mint=MINT, category='Traded', publication='APPROVED', at=now(),
             title='Other agent', summary='Must not appear.'),
        dict(agentId='M01', mint=MINT, category='Traded', publication='DRAFT', at=now(),
             title='Draft', summary='Must not appear.'),
    ]
    return doc


def with_meta_records():
    """D03's own records: an independent research peer with no trading authority."""
    doc = projection()
    doc['modes']['PAPER']['publicRecords'] = [
        dict(agentId='D03', category='Findings', publication='APPROVED', at=now(),
             title='Finding', summary='Independent review of the entry.'),
        dict(agentId='D03', category='Proposals', publication='APPROVED', at=now(),
             title='Proposal', summary='No veto, no trading authority.'),
        dict(agentId='D03', category='Findings', publication='DRAFT', at=now(),
             title='Draft finding', summary='Must not appear.'),
        dict(agentId='M01', category='Findings', publication='APPROVED', at=now(),
             title='Agent finding', summary='Must not appear in the meta peer.'),
    ]
    return doc


class Harness:
    def __init__(self, pw, body=None, policy=True):
        self.state = dict(config=True, body=body, policy=policy)
        self.browser = pw.chromium.launch(channel='chrome', chromium_sandbox=True)
        self.page = self.browser.new_page()
        self.page.route('**/*', self.route)
        self.page.goto('https://localhost/index.html')
        self.page.wait_for_load_state('networkidle')

    def route(self, route):
        path = route.request.url.split('/')[-1]
        if path in ('index.html', 'room.css', 'room.js', 'favicon.svg'):
            route.fulfill(path=root / path)
        elif path == 'launch-fee-policy.js' and self.state['policy']:
            route.fulfill(path=root / path)
        elif path == 'observatory-config.json':
            route.fulfill(json={'projectionUrl': '/observatory.json'})
        elif path == 'observatory.json':
            if self.state['body'] is None:
                route.fulfill(status=404, body='')
            else:
                route.fulfill(json=self.state['body'])
        else:
            route.fulfill(status=404, body='')

    def refresh(self):
        self.page.evaluate('refresh()')

    def room_source(self):
        return self.page.evaluate("() => fetch('/room.js').then(r => r.text())")

    def close(self):
        self.browser.close()


def test_damping():
    with sync_playwright() as pw:
        h = Harness(pw)
        p = h.page
        src = p.evaluate("() => frame.toString()")
        assert 'DAMP_MS' in src and 'Math.exp' in src
        assert '.115' not in src

        trajectory = p.evaluate("""() => new Promise(resolve => {
            select(0);
            const out = [];
            const start = performance.now();
            const tick = () => {
                const t = performance.now() - start;
                out.push([t, zoom]);
                if (t < 1000) requestAnimationFrame(tick); else resolve(out);
            };
            requestAnimationFrame(tick);
        })""")

        early = [z for t, z in trajectory if t < 200]
        late = [z for t, z in trajectory if t > 700]
        assert early and late, trajectory
        assert max(early) < 1.7, early
        assert min(late) > 1.8, late
        values = [z for _, z in trajectory]
        assert all(b >= a - 1e-9 for a, b in zip(values, values[1:])), values
        assert max(values) <= 1.881, values
        h.close()


def test_room_states():
    with sync_playwright() as pw:
        h = Harness(pw)
        p = h.page

        assert p.evaluate("() => roomState()") == {'active': False, 'flow': False, 'mode': ''}
        assert p.locator('#cap-state').inner_text() == 'Offline · no verified activity'
        p.wait_for_timeout(700)
        assert p.evaluate("() => particles") == 0
        offline_shot = p.evaluate("() => document.getElementById('world').toDataURL()")

        h.state['body'] = projection()
        h.refresh()
        assert p.evaluate("() => roomState()") == {'active': True, 'flow': False, 'mode': 'PAPER'}
        assert p.locator('#cap-state').inner_text() == 'PAPER · no activity reported yet'
        p.wait_for_timeout(700)
        assert p.evaluate("() => particles") == 0

        h.state['body'] = with_trade()
        h.refresh()
        assert p.evaluate("() => roomState()") == {'active': True, 'flow': True, 'mode': 'PAPER'}
        assert p.locator('#cap-state').inner_text() == 'PAPER · evidence flowing'
        p.wait_for_timeout(700)
        assert p.evaluate("() => particles") == 16
        assert p.evaluate("() => document.getElementById('world').toDataURL()") != offline_shot

        p.evaluate("() => select(0)")
        p.wait_for_timeout(700)
        assert p.evaluate("() => particles") == 4

        h.state['body'] = with_trade(real=True)
        h.refresh()
        p.locator('[data-mode="REAL"]').first.click()
        assert p.locator('#cap-state').inner_text() == 'REAL · finalized receipts'
        h.close()


def test_arrival():
    with sync_playwright() as pw:
        h = Harness(pw)
        p = h.page
        source = h.room_source()
        assert 'IntersectionObserver' in source
        assert 'disconnect' in source
        assert 'arrivalStart' in source

        p.wait_for_timeout(1500)
        assert p.evaluate("() => arrived") is True
        assert p.evaluate("() => particles") == 0

        h2 = Harness(pw)
        h2.page.emulate_media(reduced_motion='reduce')
        h2.page.wait_for_timeout(1500)
        first = h2.page.evaluate("() => document.getElementById('world').toDataURL()")
        h2.page.wait_for_timeout(400)
        second = h2.page.evaluate("() => document.getElementById('world').toDataURL()")
        assert first == second, 'Reduced Motion muss ein statisches Bild ergeben'
        assert h2.page.evaluate("() => arrived") is True
        h.close()
        h2.close()


def test_canvas_a11y():
    with sync_playwright() as pw:
        h = Harness(pw)
        p = h.page
        offline = 'Four agents and one meta peer, offline, no verified activity.'

        assert p.evaluate("() => document.getElementById('world').getAttribute('role')") == 'img'
        assert p.evaluate("() => document.getElementById('world').tabIndex") == -1
        assert p.evaluate("() => document.getElementById('world').getAttribute('aria-live')") is None
        assert p.evaluate("() => document.getElementById('world-live').getAttribute('aria-live')") == 'polite'
        assert p.evaluate("() => document.getElementById('world').parentElement.contains(document.getElementById('world-live'))")
        assert p.evaluate("() => document.getElementById('world').getAttribute('aria-label')") == offline
        assert p.locator('#world-live').text_content() == offline

        h.state['body'] = with_trade()
        h.refresh()
        assert p.evaluate("() => document.getElementById('world').getAttribute('aria-label')") == 'Four agents, PAPER mode, evidence available.'
        assert p.locator('#world-live').text_content() == 'Four agents, PAPER mode, evidence available.'

        h.state['body'] = projection()
        h.refresh()
        assert p.evaluate("() => document.getElementById('world').getAttribute('aria-label')") == 'Four agents, PAPER mode, no activity reported yet.'
        h.close()


def test_why_rows():
    with sync_playwright() as pw:
        h = Harness(pw, body=with_records())
        p = h.page

        assert p.locator('#trade-rows tr.why-row').count() == 1
        assert p.locator('#trade-rows tr.why-row summary').inner_text() == 'Why'
        p.locator('#trade-rows tr.why-row summary').first.click()
        body = p.locator('#trade-rows tr.why-row .body').inner_text()
        assert 'Position review' in body and 'Held through the pullback.' in body
        assert 'Entry thesis' in body and 'Entered on momentum confirmation.' in body
        assert body.index('Position review') < body.index('Entry thesis'), body
        for forbidden in ['Watching note', 'Other mint', 'Other agent', 'Draft']:
            assert forbidden not in body, forbidden
        assert p.evaluate("() => getComputedStyle(document.querySelector('#trade-rows tr.why-row .body')).whiteSpace") == 'normal'

        assert p.evaluate("() => [...document.querySelectorAll('#trade-rows tr')].every(tr => tr.tabIndex < 0)")
        assert p.evaluate("() => document.querySelector('#trade-rows tr.why-row summary').tabIndex") == 0

        h.state['body'] = with_trade()
        h.refresh()
        p.locator('#trade-rows tr.why-row summary').first.click()
        assert p.locator('#trade-rows tr.why-row .body').inner_text().strip() == 'No decision summary published.'
        h.close()


def test_workspace_empty():
    with sync_playwright() as pw:
        h = Harness(pw)
        p = h.page

        p.locator('#keys button').first.click()
        records = p.locator('#records').inner_text()
        assert 'No public entries available for M01 / Traded' in records
        assert 'Why it is empty · no qualified report is connected.' in records
        assert 'When it fills · as soon as the agent publishes an approved entry.' in records

        p.locator('#rewards summary').click()
        p.locator('#flows .control button').nth(1).click()
        flows = p.locator('#flows').inner_text()
        assert 'No verified transfers available' in flows
        assert 'Why it is empty · no qualified REAL report is connected.' in flows
        assert 'When it fills · as soon as a finalized transfer is reported (checked every 30 s).' in flows

        # MODE UNAVAILABLE — wie F6 in states_browser.py
        h.state['body'] = projection(modes={'PAPER': mode('PAPER')})
        h.refresh()
        p.locator('[data-mode="REAL"]').first.click()
        p.locator('#keys button').first.click()
        records = p.locator('#records').inner_text()
        assert 'Why it is empty · this mode has no qualified report yet.' in records
        h.close()


def test_traded_tab_names_tokens_when_a_report_is_connected():
    """The Traded tab's empty state is state-dependent, and both states are now pinned.

    Offline there is no report at all, so the panel can only say that no approved entry is
    published; with a qualified report connected it names traded tokens, because that is what the
    tab shows. The open point was that only the offline sentence was asserted, which left the
    connected wording free to drift. Both are asserted now and the page is unchanged.
    """
    with sync_playwright() as pw:
        h = Harness(pw)
        p = h.page
        h.state['body'] = projection()
        h.refresh()
        p.locator('#keys button').first.click()
        records = p.locator('#records').inner_text()
        assert 'No trades reported for FIRE' in records, records
        assert 'Tokens this agent traded in the selected mode.' in records
        assert 'Why it is empty · no traded token is reported for this agent in this mode.' in records
        assert 'When it fills · as soon as a traded token for this agent is reported (checked every 30 s).' in records
        h.close()


def test_a_token_row_the_page_rejects_leaves_the_room_dark():
    """The page drops a whole mode when a token row does not survive its filter.

    The endpoint would serve this document - it validates no mint - so a publication the publisher
    believed successful would leave the Observatory dark. That is the failure the contract now
    refuses before publication, and this is the page-side half of the evidence.
    """
    with sync_playwright() as pw:
        h = Harness(pw)
        p = h.page
        doc = with_trade()
        for name in ('PAPER', 'REAL'):
            doc['modes'][name]['tokens'][0]['mint'] = 'Mint111'
        h.state['body'] = doc
        h.refresh()
        assert p.evaluate("() => roomState().active") is False
        assert p.locator('#cap-state').inner_text() == 'Offline · no verified activity'
        h.close()


def test_d03_statement():
    with sync_playwright() as pw:
        h = Harness(pw)
        p = h.page

        inside = p.locator('#proof #inside').inner_text()
        assert 'Independent research peer · No veto or trading authority' in inside
        for name in ['Findings', 'Competing hypotheses', 'Evaluation', 'Proposals']:
            assert name in inside, name

        ids = p.evaluate("() => [...document.querySelectorAll('#agents .aid')].map(e => e.textContent)")
        assert ids == ['M01', 'M02', 'M03', 'M04'], ids
        assert 'D03' not in p.locator('#rewards .rlegend').inner_text()
        h.close()


def test_d03_records_render_only_in_their_own_meta_tabs():
    """D03 is a meta peer: its records are published, and only under its own tabs."""
    with sync_playwright() as pw:
        h = Harness(pw)
        p = h.page
        h.state['body'] = with_meta_records()
        h.refresh()
        p.locator('#meta').click()
        records = p.locator('#records').inner_text()
        assert 'D03 / Meta intelligence' in p.locator('#who').inner_text()
        assert 'Finding' in records and 'Independent review of the entry.' in records
        assert 'Draft finding' not in records
        assert 'Agent finding' not in records
        p.locator('#tabs button').nth(3).click()
        records = p.locator('#records').inner_text()
        assert 'Proposal' in records and 'No veto, no trading authority.' in records
        assert 'Finding' not in records
        h.close()


def test_launch_fees_panel():
    """The SOL launch block renders the policy module and degrades to a stated fallback."""
    with sync_playwright() as pw:
        h = Harness(pw)
        p = h.page
        legend = p.locator('#launch-fees-body .rlegend > span').all_inner_texts()
        assert legend == ['20% Owner', '60% Handelskapital', '20% Inferenzbudget'], legend
        key = p.locator('#launch-fees .ph .k')
        assert key.text_content() == 'SOL launch policy'
        assert key.inner_text() == 'SOL LAUNCH POLICY'
        assert p.locator('#launch-fees-body p.sub').last.inner_text() == 'No verified receipts published.'
        assert 'Verified receipts published.' not in p.locator('#launch-fees-body').inner_text()
        h.close()

        h2 = Harness(pw, policy=False)
        errors = []
        h2.page.on('pageerror', lambda e: errors.append(str(e)))
        h2.refresh()
        assert h2.page.locator('#launch-fees-body').inner_text().strip() == 'Launch fee policy unavailable.'
        assert errors == [], errors
        h2.close()


def test_room_acceptance():
    with sync_playwright() as pw:
        h = Harness(pw)
        p = h.page

        # A6 — der Raum zeigt nie Größe
        source = p.evaluate("() => frame.toString()")
        assert 'pnl' not in source.lower(), 'frame() darf nicht von PnL abhängen'
        assert 'usd(' not in source
        assert 'realizedPnlUsd' not in source
        assert 'equityUsd' not in source
        assert 'drawdownPct' not in source

        # A5 — offline kein Partikelfluss
        p.wait_for_timeout(700)
        assert p.evaluate("() => roomState().flow") is False
        assert p.evaluate("() => particles") == 0

        # A7 — jede Trade-Zeile führt zum Beleg oder zur ehrlichen Abwesenheit
        h.state['body'] = with_records()
        h.refresh()
        trades = p.locator('#trade-rows tr:not(.why-row)').count()
        why = p.locator('#trade-rows tr.why-row').count()
        assert trades == 1 and why == trades, (trades, why)
        for i in range(why):
            p.locator('#trade-rows tr.why-row summary').nth(i).click()
            body = p.locator('#trade-rows tr.why-row .body').nth(i).inner_text().strip()
            assert body, 'jede Warum-Zeile braucht Inhalt'
        assert p.locator('#trade-rows tr:not(.why-row) a[href^="https://solscan.io"]').count() == 0
        assert p.locator('#trade-rows tr:not(.why-row)').first.inner_text().strip()
        h.close()


if __name__ == '__main__':
    test_damping()
    test_room_states()
    test_arrival()
    test_canvas_a11y()
    test_why_rows()
    test_workspace_empty()
    test_traded_tab_names_tokens_when_a_report_is_connected()
    test_a_token_row_the_page_rejects_leaves_the_room_dark()
    test_d03_statement()
    test_d03_records_render_only_in_their_own_meta_tabs()
    test_launch_fees_panel()
    test_room_acceptance()
    print('room: all room and transparency checks passed')
