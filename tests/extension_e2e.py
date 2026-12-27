"""Run with desktop closed. Test copy exposes shadow root, grants loopback access."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
import subprocess, shutil, os, io, wave, base64

root = Path(__file__).resolve().parents[1]
node = """
const s=new (require('./store.cjs').Store)(':memory:')
const b=require('./bridge.cjs').bridge(s,id=>{
 if(id!=='pair' && !s.events().some(e=>e.type==='progress')){
   s.event(id,'progress',1)
   s.event(id,'known',1,'maybe')
 }
})
b.server.listen(18376,'127.0.0.1',()=>console.log(b.issue()))
"""
def run(temp, code, pw):
    ext = temp / "ext"
    shutil.copytree(root / "extension", ext)
    panel = ext / "panel.js"
    panel.write_text(panel.read_text(encoding="utf8").replace("mode:'closed'", "mode:'open'"), encoding="utf8")
    chrome = os.getenv("CHROME_EXE") or next((Path.home() / "AppData/Local/ms-playwright").glob("chromium-*/chrome-win64/chrome.exe"))
    ctx = pw.chromium.launch_persistent_context(str(temp / "profile"), executable_path=str(chrome),headless=True,
        args=[f"--disable-extensions-except={ext}",f"--load-extension={ext}","--no-sandbox"])
    ctx.set_default_timeout(4500)
    try:
        worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        popup = ctx.new_page()
        popup.goto(worker.url.replace("worker.js","popup.html"))
        popup.locator("input").fill(code)
        popup.locator("button").first.click()
        expect(popup.locator("#state")).to_have_text("配对成功")
        print("paired")
        page = ctx.new_page()
        page.on("pageerror", lambda e: print(str(e)))
        data = io.BytesIO()
        with wave.open(data, "wb") as wav:
            wav.setparams((1,2,8000,0,"NONE",""))
            wav.writeframes(bytes(160000))
        html = '<title>Test video</title><video controls src="data:audio/wav;base64,'+base64.b64encode(data.getvalue()).decode()+'"></video><span class="ytp-caption-segment">Find out</span>'
        page.route("http://127.0.0.1:19122/**", lambda route: route.fulfill(content_type="text/html",body=html))
        page.goto("http://127.0.0.1:19122/video")
        worker.evaluate("""async()=>{const [tab]=await chrome.tabs.query({url:'http://127.0.0.1:19122/*'})
        await chrome.scripting.executeScript({target:{tabId:tab.id},files:['core.js','panel.js']})}""")
        expect(page.locator("article")).to_have_text("Find out")
        page.locator("#hide").click()
        expect(page.locator(".ytp-caption-segment")).to_have_css("opacity","0")
        page.locator("#hide").click()
        srt="1\n00:00:00,000 --> 00:00:03,000\nFind out\n\n2\n00:00:04,000 --> 00:00:09,000\nMaybe later"
        page.locator("#file").set_input_files(dict(name="a.srt",mimeType="text/plain",buffer=srt.encode()))
        expect(page.locator("#info")).to_contain_text("导入")
        page.locator("article span").first.click()
        expect(page.locator("#term")).to_have_value("Find")
        for button in ["save","hard"]:
            page.locator("#"+button).click()
            expect(page.locator("#msg")).to_have_text("已写入桌面库")
        page.locator("#log").check()
        page.locator("#play").click()
        expect(page.locator("#msg")).to_have_text("已同步重听")
        page.locator("#read").click()
        expect(page.locator("#stats")).to_contain_text("收藏 1 · 掌握 1 · 薄弱 1")
        page.locator("#resume").click()
        expect(page.locator("article")).to_have_text("Maybe later")
        page.locator("#close").click()
        expect(page.locator("article")).to_have_count(0)
        print("PASS captions, masking, SRT, save, hard, replay, status, resume, close")
    finally:
        ctx.close()

if __name__=="__main__":
    proc = subprocess.Popen(["node","-e",node], cwd=root, stdout=subprocess.PIPE,text=True)
    try:
        code = proc.stdout.readline().strip()
        assert len(code)==6,"Close the desktop app before running this test"
        with TemporaryDirectory(ignore_cleanup_errors=True) as d, sync_playwright() as pw:
            run(Path(d),code,pw)
    finally:
        proc.terminate()
        proc.wait()

