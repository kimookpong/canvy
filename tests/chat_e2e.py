"""Browser tests for the AI chat panel: Canvy's default AI through the Worker, and the person's own AI straight from the browser.
Run:  python tests/chat_e2e.py   (starts tests/worker-server.mjs; both AIs are faked, nothing leaves the machine)"""
import subprocess, os, sys, json, socket, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get('SHOTS')
s = socket.socket(); s.bind(('127.0.0.1', 0)); DUMP = s.getsockname()[1]; s.close()
srv = subprocess.Popen(['node', os.path.join(ROOT, 'tests/worker-server.mjs')], stdout=subprocess.PIPE, text=True, env={**os.environ, 'CANVY_TEST_DUMP': str(DUMP)})
BASE = srv.stdout.readline().strip()
failures = []
def check(name, cond):
    print(('ok   ' if cond else 'FAIL ') + name, flush=True)
    if not cond: failures.append(name)
def ready(pg): pg.wait_for_function("typeof doc!=='undefined'&&doc&&STORE.ok")
def shot(pg, n):
    if SHOTS: pg.screenshot(path=os.path.join(SHOTS, n + '.png'))
def ask(pg, text, wait=True):
    pg.wait_for_timeout(300)  # the Worker takes 4 questions a second from everyone together
    pg.fill('#chatIn', text); pg.press('#chatIn', 'Enter')
    if wait: pg.wait_for_function("!CHAT.run")

KEY = 'sk-own-secret-1234567890'
own = []
def own_ai(route):
    r = route.request; own.append((r.method, r.url, r.headers.get('authorization'), r.post_data))
    h = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
    if r.method == 'OPTIONS': return route.fulfill(status=204, headers=h)
    if r.headers.get('authorization') != 'Bearer ' + KEY: return route.fulfill(status=401, headers=h, body='{}')
    if r.url.endswith('/models'): return route.fulfill(headers=h, json={'data': [{'id': 'my-model'}, {'id': 'other'}]})
    body = 'data: ' + json.dumps({'choices': [{'delta': {'content': '<think>hidden</think>From my own AI\n```canvy\nOne -> Two\n```'}}]}) + '\n\ndata: [DONE]\n\n'
    route.fulfill(headers={**h, 'Content-Type': 'text/event-stream'}, body=body)

try:
    with sync_playwright() as p:
        b = p.chromium.launch(); errors = []
        c = b.new_context(viewport={'width': 1280, 'height': 800}, locale='en-US'); to_canvy = []
        c.route('https://ai.example/**', own_ai)
        c.route('**/*histats*/**', lambda r: r.abort()); pg = c.new_page(); pg.on('pageerror', lambda e: errors.append(str(e))); seen = []
        pg.on('request', lambda r: (seen.append(r.url), to_canvy.append((r.url, (r.post_data_buffer or b'').decode('utf-8', 'replace'), str(r.headers))) if r.url.startswith(BASE) else None))
        pg.goto(BASE + '/app/'); ready(pg)
        check('starts with no chat box, only a button', not pg.is_visible('#chatPanel') and pg.is_visible('#btnChat'))
        check('nothing is asked of the AI before the panel opens', not any('/api/ai' in u for u in seen))
        check('no visit counter in the editor', not any('histats' in u for u in seen))

        pg.click('#btnChat'); pg.wait_for_selector('#chatOk:not([hidden])')
        r = pg.evaluate("(()=>{const r=document.querySelector('#chatPanel').getBoundingClientRect();return [r.right,r.width]})()")
        check('opens on the right', r[0] > 1260 and 360 <= r[1] <= 380)
        check('says where messages go before the first one', not pg.is_visible('#chatForm') and 'Typhoon' in pg.inner_text('#chatOk')); shot(pg, 'consent')
        pg.click('#chatOkBtn')
        check('shows how many are left', pg.inner_text('#chatLeft') == '6 left today')
        ask(pg, 'Draw a checkout flow')
        check('reply is text plus a preview, and the canvas is untouched', pg.is_visible('.chat .pv svg') and pg.evaluate("els.length===0&&undoStack.length===0&&!DRY") and pg.inner_text('.chat .ai .txt b') == 'flow'); shot(pg, 'reply')
        check('arrows in the preview join the boxes, as they will on the canvas', pg.evaluate("""(()=>{
          const list=chatDraw(splitReply(CHAT.msgs[1].t).find(p=>p.code).code),of=id=>list.find(e=>e.id===id);
          return list.filter(e=>e.type==='arrow').every(a=>{const b=document.querySelector('.chat .pv g[data-id="'+a.id+'"]').getBBox(),x=of(a.start),y=of(a.end);return b.x>x.x+x.w/2&&b.x+b.width<y.x+y.w/2})})()"""))
        check('HTML in a reply is shown as text, never run', pg.evaluate("!window.__xss&&!document.querySelector('#chatLog img')") and '<img' in pg.inner_text('#chatLog'))
        check('one fewer left', pg.inner_text('#chatLeft') == '5 left today')
        pg.click('.chat .card .btn.dark')
        check('Add to canvas draws it', pg.evaluate("els.filter(e=>SHAPES.has(e.type)).map(e=>e.label).join()") == 'Customer,Cart,Paid?,Ship')
        b0 = pg.evaluate("(()=>{const r=document.querySelector('#world').getBoundingClientRect();return [r.left,r.right]})()")
        check('the drawing is centred beside the panel, not under it', b0[0] > 60 and b0[1] < 1280 - 384 and abs((b0[0] + b0[1]) / 2 - 448) < 30)
        for w in (1280, 1000):
            pg.set_viewport_size({'width': w, 'height': 800}); check(f'the command bar covers nothing at {w}px', pg.evaluate("(()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),c=r('.cmd');return ['.zoom','.undo','#chatPanel'].every(s=>{const o=r(s);return c.right<=o.left||c.left>=o.right||c.bottom<=o.top||c.top>=o.bottom})})()"))
        pg.wait_for_timeout(200)  # the page hears about the new size a moment later
        check('the shape toolbar stays clear of the panel', pg.evaluate("document.querySelector('#props').getBoundingClientRect().right<=document.querySelector('#chatPanel').getBoundingClientRect().left")); shot(pg, 'narrow'); pg.set_viewport_size({'width': 1280, 'height': 800})
        pg.evaluate("undo()"); check('one undo takes it back', pg.evaluate("els.length") == 0); pg.evaluate("redo()"); pg.evaluate("sel=new Set();render()"); shot(pg, 'added')

        n = pg.evaluate("els.length"); ask(pg, 'one more step'); pg.click('.chat .ai:last-child .btn.dark')
        check('a follow-up attaches to the boxes already there', pg.evaluate("els.filter(e=>e.label==='Paid?').length===1&&els.some(e=>e.label==='Remind customer')") and pg.evaluate("els.length") == n + 2)
        sent = json.loads([d for u, d, _ in to_canvy if u.endswith('/api/ai/chat')][-1])
        check('the model is told what is on the canvas', '[1] user: Customer' in sent['diagram'] and '[3] Paid? -> [4] Ship : yes' in sent['diagram'] and len(sent['messages']) == 3)

        did = pg.evaluate("doc.id"); pg.click('.chat .ai:last-child .btn:nth-child(2)')
        check('Open as new diagram keeps the old one and the conversation', pg.evaluate("doc.id") != did and pg.evaluate(f"STORE.get(K.doc('{did}')).elements.length") == n + 2 and pg.evaluate("CHAT.msgs.length") == 4)
        pg.evaluate("openDoc(newDoc('Empty one'))"); check('each diagram has its own conversation', pg.evaluate("CHAT.msgs.length") == 0)
        pg.evaluate(f"loadDoc('{did}')"); check('and it comes back with the diagram', pg.evaluate("CHAT.msgs.length") == 4)

        pg.keyboard.press('Escape'); pg.fill('#chatIn', 'slow'); pg.press('#chatIn', 'Enter'); pg.wait_for_selector('#chatStop:not([hidden])'); pg.click('#chatStop'); pg.wait_for_function("!CHAT.run")
        check('Stop works', 'Stopped' in pg.inner_text('.chat .oops'))
        ask(pg, 'broken please'); check('a failure says so and offers another try', 'did not answer' in pg.inner_text('.chat .oops') and pg.is_visible('.chat .oops .btn'))
        ask(pg, 'a sequence'); check('other diagram types preview too', pg.evaluate("document.querySelectorAll('.chat .ai:last-child .pv g[data-id]').length") >= 4)
        for _ in range(4):
            ask(pg, 'again')
        check('a clear message when the day is used up', 'No questions left today' in pg.inner_text('.chat .oops')); shot(pg, 'limit')

        # where conversations live
        pg.evaluate("chatStore(doc.id,[{r:'u',t:'PRIVATE-QUESTION-42'},{r:'a',t:'PRIVATE-ANSWER-42'}],[]);STORE.flush()"); pg.wait_for_timeout(300)
        pg.reload(); ready(pg); check('closed again after a reload', not pg.is_visible('#chatPanel'))
        pg.keyboard.press('Shift+C'); pg.wait_for_selector('#chatPanel:not([hidden])')
        check('the conversation is kept in this browser', 'PRIVATE-QUESTION-42' in pg.inner_text('#chatLog'))
        packed = pg.evaluate("(async()=>JSON.stringify(await unpack(await packDoc()))+docJson()+JSON.stringify(doc))()")
        check('and is not in share links, files or the diagram', 'PRIVATE' not in packed)
        pg.evaluate("cloudSaveNew()"); pg.wait_for_timeout(400)
        dump = urllib.request.urlopen(f'http://127.0.0.1:{DUMP}/').read().decode()
        check('the server keeps no messages, only a count', 'proj:' in dump and 'PRIVATE' not in dump and 'checkout flow' not in dump and 'one more step' not in dump and 'd:20' in dump)

        # the person's own AI
        pg.click('#chatGear'); pg.check('#aiOwn'); pg.fill('#aiBase', 'http://ai.example/v1'); pg.fill('#aiModel', 'my-model'); pg.click('#chatSet .btn.dark')
        check('own AI: plain http to another machine is refused', 'https://' in pg.inner_text('#aiMsg') and not own)
        pg.fill('#aiBase', 'https://ai.example/v1/'); pg.fill('#aiKey', 'wrong-key-000000'); pg.click('#aiTest'); pg.wait_for_function("document.querySelector('#aiMsg').textContent.includes('refused the key')")
        check('own AI: a wrong key is reported and not saved', pg.evaluate("!LS.get('canvy:ai',{}).key"))
        pg.fill('#aiKey', KEY); pg.click('#aiTest'); pg.wait_for_function("document.querySelector('#aiMsg').textContent.includes('It works')")
        check('own AI: Test works, lists models and saves', pg.evaluate("document.querySelectorAll('#aiModelList option').length") == 2 and pg.evaluate("LS.get('canvy:ai').key") == KEY); shot(pg, 'settings')
        check('own AI: the saved key is not shown again', pg.input_value('#aiKey') == '' and '7890' in pg.inner_text('#aiKeyNote'))
        pg.click('#chatBack'); k = len(to_canvy); ask(pg, 'use mine')
        last = own[-1]; msg = json.loads(last[3])
        check('own AI: asked directly, with the model and instructions', last[1] == 'https://ai.example/v1/chat/completions' and last[2] == 'Bearer ' + KEY and msg['model'] == 'my-model' and msg['messages'][0]['role'] == 'system')
        check('own AI: reply shows without its hidden thinking', 'From my own AI' in pg.inner_text('#chatLog') and 'hidden' not in pg.inner_text('#chatLog'))
        check('own AI: neither the message nor the key goes to Canvy', not any('use mine' in d for _, d, _ in to_canvy) and not any(KEY in u + d + h for u, d, h in to_canvy) and not any('/api/ai/chat' in u for u, _, _ in to_canvy[k:]))
        check('own AI: the key is not in links or files', KEY not in pg.evaluate("(async()=>JSON.stringify(await unpack(await packDoc()))+docJson())()"))
        pg.click('#chatGear'); pg.fill('#aiBase', 'https://other.example/v1'); pg.click('#chatSet .btn.dark')
        check('own AI: a saved key is never sent to a new address', 'key again' in pg.inner_text('#aiMsg') and not any('other.example' in u for u in seen))
        pg.click('#aiKeyDel'); check('own AI: Remove key', pg.evaluate("!LS.get('canvy:ai').key"))
        pg.press('#aiBase', 'Escape'); pg.press('#chatIn', 'Escape'); check('Escape closes the panel', not pg.is_visible('#chatPanel') and pg.evaluate("chatW()") == 0)
        pg.close()

        t = c.new_page(); t.on('pageerror', lambda e: errors.append(str(e))); t.goto(BASE + '/app/?lang=th'); ready(t); t.click('#btnChat'); t.wait_for_selector('#chatForm:not([hidden])'); t.evaluate("openDoc(newDoc('ใหม่'))")
        check('Thai interface', t.inner_text('#chatPanel h3') == 'แชทกับ AI' and t.inner_text('#chatGo') == 'ส่ง' and t.get_attribute('#chatIn', 'placeholder').startswith('ถาม')); shot(t, 'thai')
        t.click('#chatGear'); shot(t, 'thai-settings'); t.close()

        # changing and explaining a drawing that is already there
        e = b.new_context(viewport={'width': 1280, 'height': 800}, locale='en-US'); ep = e.new_page(); ep.on('pageerror', lambda x: errors.append(str(x))); bodies = []
        ep.on('request', lambda r: bodies.append(json.loads(r.post_data)) if r.url.endswith('/api/ai/chat') else None)
        ep.route('**/api/ai/chat', lambda r: r.continue_(headers={**r.request.headers, 'cf-connecting-ip': '9.9.9.9'}))
        ep.goto(BASE + '/app/'); ready(ep); ep.evaluate("LS.set('canvy:ai:ok',1);applyCommand('user:Customer -> Cart -> Pay');sel.clear();byId(els[0].id).fill='none';render()")
        ep.click('#btnChat'); ep.wait_for_selector('#chatForm:not([hidden])'); check('with a drawing it offers to explain it', 'What is this diagram for?' in ep.inner_text('.hello'))
        ask(ep, 'purpose of this?'); check('a question gets words, not a drawing', 'how a customer pays' in ep.inner_text('.chat .ai') and ep.query_selector('.chat .card') is None)
        check('it reads every shape and arrow', bodies[-1]['diagram'].split('\n')[0] == '[1] user: Customer' and bodies[-1]['diagram'].split('\n')[1].startswith('[2] box: Cart (') and bodies[-1]['diagram'].split('\n')[3:] == ['[4] arrow: [1] Customer -> [2] Cart', '[5] arrow: [2] Cart -> [3] Pay'])
        was = ep.evaluate("JSON.stringify(els)"); ask(ep, 'call it basket and check stock')
        diff = ep.inner_text('.chat .diff'); shot(ep, 'edit-card')
        check('a change lists what is new and different, before it happens', 'In stock?' in diff and 'Cart  ⇒  Basket' in ep.evaluate("document.querySelector('.chat .diff').textContent") and ep.evaluate("JSON.stringify(els)") == was)
        ep.click('.chat .card .btn.dark'); ep.evaluate("sel.clear();render()"); shot(ep, 'edited')
        check('the change is made to the shapes already there', ep.evaluate("(()=>{const a=JSON.parse(arguments0),b=n=>els.find(e=>e.label===n);return b('Basket').id===a[1].id&&b('Pay').id===a[2].id&&!els.some(e=>e.label==='Cart')&&b('Basket').fill===a[1].fill&&b('Basket').y===a[1].y})()".replace('arguments0', json.dumps(was))))
        check('the whole drawing is in view afterwards', ep.evaluate("(()=>{const r=document.querySelector('#world').getBoundingClientRect();return r.left>60&&r.right<innerWidth-384})()"))
        pairs = "els.filter(e=>e.type==='arrow').map(a=>byId(a.start).label+'>'+byId(a.end).label+(a.label?':'+a.label:'')).sort().join()"
        check('the new step sits in the middle of the arrow', ep.evaluate(pairs) == 'Basket>In stock?,Customer>Basket,In stock?>Out of stock:no,In stock?>Pay')
        check('and room is made, so nothing overlaps', ep.evaluate("(()=>{const s=els.filter(e=>e.type!=='arrow');return s.every((a,i)=>s.every((b,j)=>i>=j||a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y))})()"))
        ep.wait_for_timeout(400); check('the same change cannot be made twice', 'already like this' in ep.inner_text('.chat .card') and ep.query_selector('.chat .card .btn.dark') is None)
        ep.evaluate("undo()"); check('one undo restores it exactly', ep.evaluate("JSON.stringify(els)") == was); ep.wait_for_timeout(400); check('and the change is offered again', ep.query_selector('.chat .card .btn.dark') is not None)
        did = ep.evaluate("doc.id"); ep.click('.chat .card .btn:nth-child(2)'); check('or it opens as a new diagram, leaving this one alone', ep.evaluate("doc.id") != did and ep.evaluate("els.some(e=>e.label==='Basket')") and ep.evaluate(f"JSON.stringify(STORE.get(K.doc('{did}')).elements)") == was)
        ask(ep, 'nonsense'); check('a change it cannot read is not half-made', 'could not read this change' in ep.inner_text('.chat .ai:last-child') and ep.query_selector('.chat .ai:last-child .btn.dark') is None)
        run = '''(src,cmds,opt)=>{openDoc(newDoc());applyCommand(src);if(opt)opt();const refs=els.map(e=>e.id),r=editResult(cmds,refs,'k');return r}'''
        def edit(src, cmds, look, opt='null'): return ep.evaluate("(()=>{const r=(" + run + ")(" + json.dumps(src) + "," + json.dumps(cmds) + "," + opt + "),L=n=>r.els.find(e=>e.label===n),P=r.els.filter(e=>e.type==='arrow').map(a=>{const f=i=>(r.els.find(e=>e.id===i)||{}).label;return f(a.start)+'>'+f(a.end)}).sort().join();return " + look + "})()")
        check('edit: delete a middle step and join its neighbours', edit('A -> B -> C', 'delete 2\nconnect 1 -> 3', "!L('B')&&P==='A>C'"))
        check('edit: change kind and colour, keep the centre', edit('A -> B -> C', 'shape 2: decision\ncolor 2: purple', "L('B').type==='diamond'&&L('B').fill==='lilac'&&Math.abs(center(L('B'))[0]-center(els[1])[0])<1"))
        check('edit: loosely written commands still work', edit('A -> B', '- rename [1] to "Start here"\nconnect 2 -(back)-> 1\nadd new1: {OK?}\nconnect 2 -> new1', "!!L('Start here')&&P==='B>OK?,B>Start here,Start here>B'&&L('OK?').type==='diamond'&&r.bad===0"))
        # written this way by the real model
        L5 = 'start:ยื่นใบลา -> หัวหน้าตรวจ -> {อนุมัติ?}'
        check('edit: an empty label after a colon still connects', edit(L5, 'delete 2\nconnect 1 -> 3: ', "P==='ยื่นใบลา>อนุมัติ?'&&r.bad===0"))
        check('edit: a label copied after the number is ignored', edit(L5, 'add new1: decision: วันลาพอไหม\ninsert new1 on 4\nconnect new1 -> [2] หัวหน้าตรวจ : ใช่\nrename [3] อนุมัติ?: ผ่านไหม', "r.bad===0&&!!L('ผ่านไหม')&&r.els.find(a=>a.type==='arrow'&&a.label==='ใช่').end===L('หัวหน้าตรวจ').id"))
        check('edit: delete by number and name', edit(L5, 'delete [2] หัวหน้าตรวจ, [1] ยื่นใบลา', "r.els.length===1&&r.bad===0"))
        check('edit: a colour note is not part of the label', edit(L5, 'add new1: box: แจ้งหัวหน้า (purple)\nadd new2: box: ส่งเอกสาร (ฉบับจริง)', "!!L('แจ้งหัวหน้า')&&!!L('ส่งเอกสาร (ฉบับจริง)')"))
        check('edit: locked shapes are left alone', edit('A -> B', 'rename 1: X\ndelete 1', "!!L('A')&&r.locked===2", '()=>{els[0].locked=true}'))
        check('edit: tidy down turns the drawing', edit('A -> B -> C', 'tidy down', "L('C').y>L('B').y&&L('B').y>L('A').y&&Math.abs(center(L('A'))[0]-center(L('C'))[0])<2&&props.dir==='LR'"))
        check('edit: a label is text, never HTML, and odd names are harmless', edit('A -> B', 'rename 1: <img src=x onerror=alert(1)>\nshape 2: constructor\ncolor 2: __proto__', "r.els[0].label.includes('<img')&&r.bad===2&&!preview(r.els).querySelector('img')"))
        check('sequence messages are read with who sends them', ep.evaluate("(()=>{openDoc(newDoc());applyCommand('sequenceDiagram\\n  Ann->>Bob: hello\\n  Bob-->>Ann: fine');CHAT.refs=[];return chatCanvas()})()").replace('[', '').replace(']', '').find('Ann -> 2 Bob : hello') > 0)
        check('a very large drawing is cut with a note, not silently', ep.evaluate("(()=>{openDoc(newDoc());for(let i=0;i<700;i++)els.push(makeShape('rect',i*200,0,120,60,{label:'A step with a long name number '+i}));const t=chatCanvas();return t.length<16000&&/more items are not listed/.test(t)})()"))
        e.close()

        v = c.new_page(); v.goto(BASE + '/app/?view=1#c=a%20-%3E%20b'); ready(v); v.wait_for_timeout(300); v.keyboard.press('Shift+C'); check('no chat in view-only links', not v.is_visible('#btnChat') and not v.is_visible('#chatPanel')); v.close()
        m = b.new_context(viewport={'width': 390, 'height': 780}); mp = m.new_page(); mp.goto(BASE + '/app/'); ready(mp); mp.click('#btnChat'); mp.wait_for_selector('#chatOk:not([hidden])')
        r = mp.evaluate("(()=>{const r=document.querySelector('#chatPanel').getBoundingClientRect();return [r.left,r.right,r.bottom]})()"); check('phone: fits the screen', r[0] >= 0 and r[1] <= 390 and r[2] <= 780); shot(mp, 'phone'); m.close()
        w = b.new_context(); wp = w.new_page(); wp.route('**/api/ai', lambda r: r.fulfill(status=404, body='no')); wp.goto(BASE + '/app/'); ready(wp); wp.click('#btnChat'); wp.wait_for_selector('#chatLog .btn.dark')
        check('without Canvy\'s AI it offers your own', 'own' in wp.inner_text('#chatLog') or 'ของตัวเอง' in wp.inner_text('#chatLog')); shot(wp, 'off'); w.close()
        check('no page errors', not errors)
        if errors: print(errors)
        b.close()
finally:
    srv.terminate()
print('\n' + (f'{len(failures)} failed' if failures else 'all passed'))
sys.exit(1 if failures else 0)
