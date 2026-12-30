from playwright.sync_api import sync_playwright
from pathlib import Path
from datetime import datetime, timezone, timedelta

root = Path(__file__).resolve().parents[1]
projection = {}
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome',chromium_sandbox=True)
 p=b.new_page()
 def route(r):
  path=r.request.url.split('/')[-1]
  if path in ('index.html','observatory-config.json','room.css','room.js','favicon.svg'): r.fulfill(path=root / path)
  elif path=='observatory.json' and projection: r.fulfill(json=projection)
  else: r.fulfill(status=404,body='')
 p.route('**/*',route)
 p.goto('https://localhost/index.html')
 p.wait_for_function("() => document.getElementById('status').textContent === 'RUNTIME OFFLINE'", timeout=20000)
 print(p.evaluate('''() => {
 const now=new Date().toISOString();
 const mode=m=>({executionMode:m,qualification:'QUALIFIED',agents:['M01','M02','M03','M04'].map(id=>({id,trades:0})),tokens:[],positions:[],trades:[],history:[]});
 const raw={schema:'iv-sol-observatory/v1',asOf:now,revision:'test',provenance:'synthetic test only',qualification:'QUALIFIED',modes:{PAPER:mode('PAPER'),REAL:mode('REAL')}};
 const check=expected=>{if(Object.keys(validate(raw).modes).join()!=expected)throw Error(expected)};
 check('PAPER,REAL');
 raw.modes.PAPER.trades.push({});check('REAL');
 raw.modes.PAPER=mode('PAPER'); raw.modes.PAPER.rewards={};check('REAL');
 raw.modes.PAPER=mode('PAPER'); raw.modes.REAL.agents.pop();check('PAPER');
 raw.modes.REAL=mode('REAL');raw.modes.REAL.history.push({});check('PAPER');
 return '5 mode checks passed';
}'''))
 projection.update(schema='iv-sol-observatory/v1', revision='local-test', provenance='synthetic browser fixture',
                   asOf=datetime.now(timezone.utc).isoformat(), qualification='QUALIFIED',
                   modes={'PAPER':dict(executionMode='PAPER',qualification='QUALIFIED',history=[],positions=[],
                       tokens=[],trades=[],agents=[dict(id=f'M0{i}',trades=0) for i in range(1,5)])})
 p.evaluate('refresh()')
 assert p.locator('#status').inner_text() == 'QUALIFIED PROJECTION'
 p.locator('[data-mode="REAL"]').first.click()
 assert p.locator('#status').inner_text() == 'MODE UNAVAILABLE'
 p.locator('[data-mode="PAPER"]').first.click()
 projection['asOf']=(datetime.now(timezone.utc)-timedelta(minutes=6)).isoformat()
 p.evaluate('refresh()')
 assert p.locator('#status').inner_text() == 'RUNTIME OFFLINE'
 print('Offline, PAPER, REAL isolation and expiry passed')
 b.close()
