"""Browser tests for Canvy accounts: Google sign-in, saving to the account, short links, sync and AI-saved diagrams.
Run:  python tests/cloud_e2e.py   (starts tests/worker-server.mjs with Node; Google is faked, nothing leaves the machine)"""
import subprocess, os, sys, json, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen(['node', os.path.join(ROOT, 'tests/worker-server.mjs')], stdout=subprocess.PIPE, text=True)
BASE = srv.stdout.readline().strip()
failures = []
def check(name, cond):
    print(('ok   ' if cond else 'FAIL ') + name)
    if not cond: failures.append(name)

def fake_google(ctx, code):
    # Canvy's /auth/google answers as usual; instead of following it to Google we jump straight to the callback,
    # as Google would after the person picks the account named by "code". Google itself is never contacted.
    from urllib.parse import urlparse, parse_qs
    def start(route):
        resp = route.fetch(max_redirects=0)
        q = parse_qs(urlparse(resp.headers['location']).query)
        route.fulfill(status=302, headers={'Location': f"{q['redirect_uri'][0]}?code={code}&state={q['state'][0]}", 'Set-Cookie': resp.headers['set-cookie']})
    ctx.route('**/auth/google?*', start)
    ctx.route('https://accounts.google.com/**', lambda route: route.abort())

def ready(pg): pg.wait_for_function("typeof doc!=='undefined'&&doc&&STORE.ok")

try:
    with sync_playwright() as p:
        b = p.chromium.launch(); errors = []
        a = b.new_context(viewport={'width': 1280, 'height': 800}); fake_google(a, 'alice')
        pg = a.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(BASE + '/app/'); ready(pg); pg.wait_for_function("CLOUD.ready")
        check('account button shows when the Worker is there', pg.is_visible('#acctBtn') and not pg.evaluate("CLOUD.user"))
        pg.click('#acctBtn'); check('signed-out popover offers Google', pg.is_visible('#acctPop a.gbtn'))
        with pg.expect_navigation(): pg.click('#acctPop a.gbtn')
        ready(pg); pg.wait_for_function("CLOUD.ready&&CLOUD.user")
        check('signed in with Google', pg.evaluate("CLOUD.user.name") == 'Alice' and pg.evaluate("!!document.querySelector('#acctBtn.in')"))

        pg.evaluate("openDoc(newDoc('Checkout flow'));applyCommand('user:Customer -> Cart -> {Paid?}, {Paid?} -(yes)-> end:Ship')")
        pg.click('#btnShare'); pg.wait_for_selector('#cloudShare:not([hidden])')
        pg.click('#cloudBtn'); pg.wait_for_function("document.querySelector('#cloudLink').value.includes('/p/')")
        short = pg.input_value('#cloudLink'); pid = short.rsplit('/', 1)[1]
        check('Save to my account gives a short link', short.startswith(BASE + '/p/') and len(pid) == 8)
        check('diagram is linked to the account', pg.evaluate("doc.cloud&&doc.cloud.id") == pid)
        pg.keyboard.press('Escape')

        # edits sync on their own
        pg.evaluate("applyCommand('Cart -> Coupons')"); pg.wait_for_function("document.querySelector('#saved').textContent.includes('account')&&!CLOUD.busy", timeout=10000)
        pg.wait_for_timeout(3500)
        server = json.loads(urllib.request.urlopen(BASE + '/api/projects/' + pid).read())
        n_local = pg.evaluate("els.length")
        check('edits are saved to the account automatically', pg.evaluate(f"unpack({json.dumps(server['code'])}).then(d=>d.e.length)") == n_local)

        # the drawer lists the account's diagrams
        pg.click('#btnDocs'); pg.click('#docTabs [data-dt=cloud]'); pg.wait_for_selector('#docList .item')
        check('My account tab lists saved diagrams', 'Checkout flow' in pg.inner_text('#docList'))
        pg.keyboard.press('Escape')

        # someone else opens the short link: a copy, not the original
        o = b.new_context(); op = o.new_page(); op.goto(short); ready(op); op.wait_for_function("els.length>0")
        check('short link opens the diagram for anyone', op.evaluate("els.length") == n_local and op.evaluate("doc.name").startswith('Checkout flow'))
        check('someone else gets a copy that is not linked', op.evaluate("!doc.cloud") and 'p=' not in op.url)
        vp = o.new_page(); vp.goto(short + '?view=1'); vp.wait_for_function("typeof READONLY!=='undefined'&&READONLY&&els.length>0")
        check('short link with ?view=1 opens read-only', vp.evaluate("READONLY"))

        # the owner on another device
        a2 = b.new_context(storage_state=a.storage_state()); p2 = a2.new_page(); p2.goto(short); ready(p2); p2.wait_for_function("els.length>0")
        check('owner on another device gets the linked diagram', p2.evaluate("doc.cloud&&doc.cloud.id") == pid and p2.evaluate("els.length") == n_local)

        # an AI agent saves a diagram with an API key
        pg.click('#acctBtn'); pg.click('#acctKeyNew'); pg.wait_for_selector('#acctKey')
        key = pg.input_value('#acctKey')
        check('API key for AI agents', key.startswith('cvy_') and 'claude mcp add' in pg.inner_text('#acctPop'))
        req = urllib.request.Request(BASE + '/mcp', method='POST', headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key},
            data=json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call', 'params': {'name': 'save_diagram', 'arguments': {'diagram': 'erDiagram\n  CUSTOMER ||--o{ ORDER : places', 'title': 'From Claude'}}}).encode())
        r = json.loads(urllib.request.urlopen(req).read())['result']['structuredContent']
        pg.goto(r['short_url']); ready(pg); pg.wait_for_function("els.some(e=>e.type==='table')")
        check('diagram saved by an AI opens as a drawing', pg.evaluate("els.filter(e=>e.type==='table').length") == 2 and pg.evaluate("doc.cloud&&doc.cloud.id") == r['id'])
        pg.wait_for_timeout(3500)
        after = json.loads(urllib.request.urlopen(BASE + '/api/projects/' + r['id']).read())
        check("the owner's browser stores the drawing back, not as a hand edit", bool(after['code']) and after['edited'] is False)
        # the skill's command-line helper, as an agent would run it
        env = {**os.environ, 'CANVY_URL': BASE, 'CANVY_API_KEY': key}
        cli = os.path.join(ROOT, 'skills/canvy-agent/scripts/canvy.mjs')
        saved = json.loads(subprocess.run(['node', cli, 'save', '--title', 'แผนงาน', '--dir', 'TB'], input='timeline\n  2026 : เริ่ม', capture_output=True, text=True, env=env).stdout)
        listed = json.loads(subprocess.run(['node', cli, 'list'], capture_output=True, text=True, env=env).stdout)
        check('skill script saves and lists', saved['short_url'] == BASE + '/p/' + saved['id'] and any(x['id'] == saved['id'] and x['title'] == 'แผนงาน' for x in listed))
        pg.evaluate("applyCommand('Extra box')"); pg.wait_for_timeout(3500)
        blocked = subprocess.run(['node', cli, 'save', '--id', r['id']], input='a -> b', capture_output=True, text=True, env=env)
        check('skill script will not overwrite hand edits', blocked.returncode == 3 and 'by hand' in blocked.stderr)
        link = json.loads(subprocess.run(['node', cli, 'link', '--title', 'x'], input='a -> b', capture_output=True, text=True, env=env).stdout)
        check('skill script makes plain links', link['edit_url'].startswith(BASE + '/app/#c=a%20-%3E%20b'))

        # no account: anyone can make a short link, keep updating it, then move it into an account
        n = b.new_context(viewport={'width': 1280, 'height': 800}); fake_google(n, 'bob'); np_ = n.new_page(); np_.on('pageerror', lambda e: errors.append(str(e)))
        np_.goto(BASE + '/app/'); ready(np_); np_.wait_for_function("CLOUD.ready")
        np_.evaluate("openDoc(newDoc('Guest plan'));applyCommand('Idea -> Draft -> Ship')")
        np_.click('#btnShare'); np_.wait_for_selector('#cloudShare:not([hidden])')
        check('signed out: Share offers Make short link', np_.inner_text('#cloudBtn') == 'Make short link')
        np_.click('#cloudBtn'); np_.wait_for_function("document.querySelector('#cloudLink').value.includes('/p/')")
        gshort = np_.input_value('#cloudLink'); gid = gshort.rsplit('/', 1)[1]
        check('signed out: short link made, edit key kept in this browser', np_.evaluate("!!(doc.cloud&&/^cve_/.test(doc.cloud.key))") and np_.inner_text('#cloudBtn') == 'Sign in to keep it in your account')
        np_.keyboard.press('Escape'); np_.evaluate("applyCommand('Ship -> Celebrate')"); np_.wait_for_timeout(3500)
        g = json.loads(urllib.request.urlopen(BASE + '/api/projects/' + gid).read())
        check('signed out: edits keep updating the short link', np_.evaluate(f"unpack({json.dumps(g['code'])}).then(d=>d.e.some(e=>e.label==='Celebrate'))") and g['account'] is False)
        o2 = b.new_context().new_page(); o2.goto(gshort); ready(o2); o2.wait_for_function("els.length>0")
        check('signed out: the short link opens for others as a copy', o2.evaluate("els.some(e=>e.label==='Celebrate')&&!doc.cloud"))
        np_.reload(); ready(np_); np_.wait_for_function("CLOUD.ready")
        np_.click('#btnShare'); np_.wait_for_timeout(300)
        with np_.expect_navigation(): np_.click('#cloudBtn')
        ready(np_); np_.wait_for_function("CLOUD.user")
        np_.click('#btnShare'); np_.wait_for_function("document.querySelector('#cloudBtn').textContent==='Move to my account'")
        np_.click('#cloudBtn'); np_.wait_for_function("doc.cloud&&!doc.cloud.key")
        g = json.loads(urllib.request.urlopen(BASE + '/api/projects/' + gid).read())
        check('after sign-in: Move to my account keeps the same short link', g['account'] is True and np_.input_value('#cloudLink') == gshort)
        cli = os.path.join(ROOT, 'skills/canvy-agent/scripts/canvy.mjs'); envn = {**os.environ, 'CANVY_URL': BASE}; envn.pop('CANVY_API_KEY', None)
        ln = json.loads(subprocess.run(['node', cli, 'link', '--title', 'No key'], input='kanban\n  Todo\n    [A]', capture_output=True, text=True, env=envn).stdout)
        up = json.loads(subprocess.run(['node', cli, 'save', '--id', ln['id'], '--edit-key', ln['edit_key']], input='a -> b', capture_output=True, text=True, env=envn).stdout)
        check('skill script: short link without a key, updated by its edit key', ln['short_url'] == BASE + '/p/' + ln['id'] and up['id'] == ln['id'] and json.loads(urllib.request.urlopen(BASE + '/api/projects/' + ln['id']).read())['src'] == 'a -> b')

        pg.click('#acctBtn'); pg.click('#acctOut'); pg.wait_for_function("!CLOUD.user")
        check('sign out', not pg.evaluate("!!document.querySelector('#acctBtn.in')"))
        check('no page errors', not errors)
        if errors: print(errors)
        b.close()
finally:
    srv.terminate()
print('\n' + (f'{len(failures)} failed' if failures else 'all passed'))
sys.exit(1 if failures else 0)
