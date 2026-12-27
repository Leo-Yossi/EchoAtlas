from pathlib import Path
from playwright.sync_api import sync_playwright
import os,subprocess,tempfile,time,json,urllib.request as http,sys
exe=Path(sys.argv[1]).resolve()
with sync_playwright() as p,tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
 os.environ["ATLAS_TEST_DIR"]=folder
 proc=subprocess.Popen([str(exe)],stdout=subprocess.DEVNULL,stderr=None)
 try:
  endpoint=Path(folder)/'endpoint'
  for i in range(80):
   if endpoint.exists():break
   if proc.poll()!=None:raise RuntimeError(proc.returncode)
   time.sleep(.1)
  browser=p.chromium.launch(executable_path=os.environ.get('ATLAS_TEST_BROWSER'),headless=True)
  page=browser.new_page()
  page.set_default_timeout(6000)
  page.on('pageerror',lambda e: print('ERROR',e))
  page.on('console',lambda m:print(m.text[:300]) if m.type=='error' else None)
  page.on('response',lambda r:print(r.status,r.url.split('/')[-1]) if r.status>=400 else None)
  page.goto(endpoint.read_text())
  page.wait_for_selector('.hero')
  page.screenshot(path='../home.png')
  page.click('.hero button')
  page.click('.go')
  for i in range(40):
   page.wait_for_timeout(150)
   if page.locator('video').evaluate('v=>v.currentTime')>0.15:break
  else:raise AssertionError('WAV playback')
  page.click('.blind')
  page.fill('textarea','test')
  page.click('.submit')
  page.click('.hard')
  page.click('[data-page=review]')
  page.wait_for_selector('.insights')
  page.click('[data-page=profile]')
  page.click('[data-page=corpus]')
  page.click('[data-page=home]')
  page.click('#pair')
  code=page.inner_text('.code')
  def api(route,data=None,token=''):
   req=http.Request('http://127.0.0.1:18376/api/'+route,json.dumps(data).encode() if data else None,{'Authorization':'Bearer '+token,'Content-Type':'application/json'})
   return json.load(http.urlopen(req))
  tok=api('pair',dict(code=code))['token']
  url='https://example.org/video'
  api('capture',dict(title='Fixture',url=url,cues=[dict(start=0,end=3,text='Real sync')],action='save',index=0),tok)
  page.locator('.title').filter(has_text='Fixture').first.click()
  page.click('.known')
  page.wait_for_timeout(500)
  assert 'Real sync' in api('status?url='+url,None,tok)['known']
  print('PASS desktop, playback, marks and extension API')
  page.close()
  browser.close()
 finally:
  if proc.poll()==None:proc.terminate();proc.wait()








