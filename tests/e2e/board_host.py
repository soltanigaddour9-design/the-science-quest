# Competition-day architecture: the SMARTBOARD hosts; teacher and team phones connect remotely over WebRTC.
import asyncio, os, json, time
from playwright.async_api import async_playwright
BASE = os.environ.get('BASE', 'http://localhost:8080/'); PEER = 'peer=localhost:9000'
PASS = os.environ['SQ_PASS']; OUT = os.environ.get('OUT', 'shots/boardhost'); os.makedirs(OUT, exist_ok=True)
ARGS = ['--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required']
async def tap(pg, sel):
    return await pg.evaluate('(s) => { const e = document.querySelector(s); if (!e) return false; e.scrollIntoView({block:"center"}); e.click(); return true; }', sel)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS, **({'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}))
        errs = []
        def watch(n, pg):
            pg.on('pageerror', lambda e: errs.append(f'{n}: PAGEERROR {e}'))
            pg.on('console', lambda m: errs.append(f'{n}: {m.text}') if m.type == 'error' and 'vibrate' not in m.text else None)
        B = await (await b.new_context(viewport={'width': 1920, 'height': 1080})).new_page(); watch('board', B)
        await B.goto(BASE + 'board.html?' + PEER)
        await B.fill('#pass', PASS)
        await B.click('[data-k="mode"] [data-v="demo"]'); await B.click('[data-k="scale"] [data-v="quick"]')
        await B.select_option('#human', '10A'); await B.click('#create')
        await B.wait_for_selector('.pair', timeout=20000)
        cred = await B.evaluate('SQ_HOST.credentials()')
        await B.screenshot(path=f'{OUT}/pair.png')
        await tap(B, '#cont'); await B.wait_for_selector('.lobby', timeout=10000)
        T = await (await b.new_context(viewport={'width': 390, 'height': 844})).new_page(); watch('teacher', T)
        await T.goto(f"{BASE}teacher.html?room={cred['room']}&pin={cred['pin']}&{PEER}")
        await T.wait_for_selector('#primary', timeout=20000)
        bad = await (await b.new_context()).new_page(); watch('intruder', bad)
        await bad.goto(f"{BASE}teacher.html?room={cred['room']}&pin=000000&{PEER}")
        await bad.wait_for_timeout(6000)
        intruder_blocked = await bad.evaluate('!document.querySelector("#primary")')
        S = await (await b.new_context(viewport={'width': 390, 'height': 844})).new_page(); watch('student', S)
        await S.goto(f"{BASE}play.html?room={cred['room']}&{PEER}")
        await S.click('[data-t="10A"]')
        for d in '0000': await S.click(f'[data-k="{d}"]')
        await S.wait_for_timeout(5000)
        wrong_code_rejected = await S.evaluate('!!document.querySelector(".codebox")')
        for d in cred['codes']['10A']: await S.click(f'[data-k="{d}"]')
        await S.wait_for_selector('#ready', timeout=20000)
        await tap(S, '#ready'); await T.wait_for_timeout(1500)
        await tap(T, '#primary')  # START
        t0 = time.time(); spins = 0; answered = 0
        while time.time() - t0 < 300:
            st = await B.evaluate('(() => { const s = SQ_HOST.engine.s; return { phase: s.phase, round: s.round, team: s.cur && s.cur.team, qid: s.cur && s.cur.qid, ans: s.cur ? Object.keys(s.cur.answers) : [] }; })()')
            if st['round'] >= 2: break
            if st['phase'] == 'spin_wait' and st['team'] == '10A':
                await asyncio.sleep(1); await tap(T, '#primary'); spins += 1; await asyncio.sleep(2)
            if st['phase'] == 'question' and st['team'] == '10A' and '10A' not in st['ans']:
                await S.wait_for_timeout(800)
                await S.evaluate('document.querySelector(".choice[data-i], .choice[data-tf]") && document.querySelector(".choice[data-i], .choice[data-tf]").click()')
                await S.evaluate('document.querySelector("[data-j]") && document.querySelector("[data-j]").click()')
                await S.evaluate('(() => { const k = document.querySelector("[data-nk=\'7\']"); if (k) k.click(); document.querySelectorAll("[data-mj=\'0\']").forEach((b) => b.click()); })()')
                await S.wait_for_timeout(300); await tap(S, '#lock'); await S.wait_for_timeout(400); await tap(S, '.modal [data-ok]'); answered += 1
                await S.wait_for_timeout(1500)
                await S.screenshot(path=f'{OUT}/student_locked.png')
            await asyncio.sleep(0.7)
        await B.screenshot(path=f'{OUT}/board_r2.png'); await T.screenshot(path=f'{OUT}/teacher_r2.png')
        # End competition from the remote teacher (typed confirmation), then the report must reach the teacher phone
        await tap(T, '#end'); await T.wait_for_timeout(500)
        await T.fill('.modal input', 'END'); await tap(T, '.modal [data-ok]')
        await T.wait_for_timeout(4000)
        rep = await T.evaluate('(() => { try { return JSON.parse(localStorage.getItem("sq:report")); } catch { return null; } })()')
        phase = await B.evaluate('SQ_HOST.engine.s.phase')
        await B.screenshot(path=f'{OUT}/board_ended.png')
        async with T.context.expect_page() as np:
            await tap(T, '#primary')
        R = await np.value; await R.wait_for_load_state(); await R.wait_for_timeout(1500)
        certs = await R.evaluate('document.querySelectorAll(".cert").length')
        await R.screenshot(path=f'{OUT}/certs.png')
        print(json.dumps({'room': cred['room'], 'intruder_blocked': intruder_blocked, 'wrong_code_rejected': wrong_code_rejected, 'spins_by_teacher': spins, 'student_answers': answered,
                          'ended_phase': phase, 'certificates_rendered': certs, 'errors': errs}, indent=1))
        await b.close()
asyncio.run(main())
