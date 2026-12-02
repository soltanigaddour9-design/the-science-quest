# End-to-end: two-phone demo (teacher phone hosts) + student phone + a smartboard display, over real WebRTC.
import asyncio, json, os, random, sys, time
from playwright.async_api import async_playwright

BASE = 'http://localhost:8080/'
PEER = 'peer=localhost:9000'
PASS = os.environ['SQ_PASS']
ARGS = ['--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader', '--enable-unsafe-swiftshader']
OUT = os.environ.get('OUT', 'shots/flow')
os.makedirs(OUT, exist_ok=True)
SCALE = sys.argv[1] if len(sys.argv) > 1 else 'quick'
MAXMIN = float(sys.argv[2]) if len(sys.argv) > 2 else 30
log = []
errs = []
shot_keys = set()

def L(*a):
    s = ' '.join(str(x) for x in a)
    log.append(s); print(s, flush=True)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS)
        tctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True)
        sctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True)
        bctx = await b.new_context(viewport={'width': 1920, 'height': 1080})
        pages = {}
        def watch(name, pg):
            pg.on('console', lambda m: errs.append(f'{name}: {m.type}: {m.text}') if m.type == 'error' else None)
            pg.on('pageerror', lambda e: errs.append(f'{name}: PAGEERROR {e}'))
        T = await tctx.new_page(); watch('teacher', T); pages['teacher'] = T
        await T.goto(BASE + 'teacher.html?' + PEER)
        await T.fill('#pass', PASS)
        if SCALE == 'full':
            await T.click('[data-k="scale"] [data-v="full"]', force=True)
        await T.select_option('#human', '10A')
        await T.click('#demo', force=True)
        await T.wait_for_function('window.SQ_HOST && window.SQ_HOST.net.status === "online"', timeout=20000)
        cred = await T.evaluate('window.SQ_HOST.credentials()')
        room = cred['room']; code = cred['codes']['10A']
        L('ROOM', room, 'code10A', code)
        S = await sctx.new_page(); watch('student', S); pages['student'] = S
        await S.goto(f"{BASE}play.html?room={room}&team=10A&code={code}&{PEER}")
        B = await bctx.new_page(); watch('board', B); pages['board'] = B
        await B.goto(f"{BASE}board.html?room={room}&{PEER}")
        await S.wait_for_selector('#ready', timeout=20000)
        await B.wait_for_selector('.lobby', timeout=20000)
        await asyncio.sleep(1.5)
        await snap(pages, 'lobby')

        did = {'emergency': False, 'pause': False, 'reconnect': False, 'hostrestart': False, 'ready': False}
        t0 = time.time()
        last_phase = None
        while time.time() - t0 < MAXMIN * 60:
            try:
                st = await T.evaluate('(() => { const s = window.SQ_HOST.engine.s; return { phase: s.phase, seq: s.seq, round: s.round, stage: s.stage, paused: s.paused, cur: s.cur ? { kind: s.cur.kind, team: s.cur.team, teams: s.cur.teams, qid: s.cur.qid, answers: Object.keys(s.cur.answers), replaced: s.cur.replaced } : null, cut: s.cut } })()')
            except Exception as e:
                L('eval error', e); await asyncio.sleep(1); continue
            ph = st['phase']
            key = ph + (':' + st['cur']['kind'] if st['cur'] else '') + (':' + str(st['stage']) if st['stage'] else '')
            if ph != last_phase:
                L(f"[{int(time.time()-t0)}s] phase {ph} round {st['round']} stage {st['stage']} cur {st['cur'] and (st['cur']['kind'], st['cur']['team'], st['cur']['qid'])}")
                last_phase = ph
            if key not in shot_keys and ph not in ('countdown',):
                shot_keys.add(key)
                await asyncio.sleep(1.2 if ph not in ('spinning', 'box_open') else 2.2)
                await snap(pages, key.replace(':', '_'))
            if st['paused'] and did['pause'] and not did.get('resumed'):
                pass
            if ph == 'aw_board':
                await asyncio.sleep(4); await snap(pages, 'final'); break
            if ph == 'lobby':
                if not did['ready']:
                    await tap(S, '#ready'); did['ready'] = True; await asyncio.sleep(1)
                await tap(T, '#primary'); await asyncio.sleep(1)
            elif ph == 'op_ready' and await S.query_selector('#ready'):
                await tap(S, '#ready')
            elif ph == 'spin_wait' and st['cur']['team'] == '10A' and not st['paused']:
                await asyncio.sleep(1)
                await tap(T, '#primary')
            elif ph == 'box_pick' and st['cur']['team'] == '10A':
                btns = await S.query_selector_all('.boxgrid button:not([disabled])')
                if btns:
                    await random.choice(btns).evaluate('e => e.click()'); await asyncio.sleep(0.5)
                    ok = await S.query_selector('.modal [data-ok]')
                    if ok: await ok.evaluate('e => e.click()')
                    await asyncio.sleep(1)
            elif ph in ('turn', 'get_ready') and st['cur'] and st['cur'].get('team') == '10A' and st['round'] == 1 and await S.query_selector('#dp'):
                await tap(S, '#dp'); await asyncio.sleep(0.5)
                ok = await S.query_selector('.modal [data-ok]')
                if ok: await ok.evaluate('e => e.click()'); L('student used Double Points')
                await asyncio.sleep(1)
            elif ph == 'question' and '10A' in st['cur']['teams'] and '10A' not in st['cur']['answers'] and not st['paused']:
                # emergency test once (round 1, human turn)
                if not did['emergency'] and st['round'] == 1:
                    did['emergency'] = True
                    await asyncio.sleep(1.5)
                    await tap(T, '#emer'); await asyncio.sleep(0.4)
                    await tap(T, '.modal [data-r="ambiguous"]'); await tap(T, '#doE')
                    L('EMERGENCY triggered'); await asyncio.sleep(1.2); await snap(pages, 'emergency'); continue
                # pause test once
                if not did['pause'] and st['round'] == 1 and did['emergency']:
                    did['pause'] = True
                    await tap(T, '#pause'); await asyncio.sleep(2.5); await snap(pages, 'paused')
                    rem1 = await T.evaluate('window.SQ_HOST.engine.remaining()'); await asyncio.sleep(3)
                    rem2 = await T.evaluate('window.SQ_HOST.engine.remaining()')
                    L('PAUSE remaining frozen:', rem1, rem2, 'OK' if rem1 == rem2 else 'FAIL')
                    await tap(T, '#pause'); await asyncio.sleep(1)
                    continue
                await answer(S, T, st)
            elif ph in ('leaderboard',) and st['round'] == 2 and not did['reconnect']:
                did['reconnect'] = True
                L('RECONNECT test: closing student page')
                await S.close(); await asyncio.sleep(3)
                S = await sctx.new_page(); watch('student2', S); pages['student'] = S
                await S.goto(f"{BASE}play.html?room={room}&{PEER}")
                try:
                    await S.wait_for_function('document.querySelector(".ph-top .netdot") && getComputedStyle(document.querySelector(".ph-top .netdot")).color.includes("149")', timeout=20000)
                    L('RECONNECT OK (saved credentials, same team)')
                except Exception as e:
                    L('RECONNECT FAIL', e)
            elif ph == 'versus' and not did['hostrestart']:
                did['hostrestart'] = True
                L('HOST RESTART test: reloading the host page')
                await T.reload();
                await T.wait_for_function('window.SQ_HOST && window.SQ_HOST.net.status === "online"', timeout=30000)
                st2 = await T.evaluate('({phase: SQ_HOST.engine.s.phase, paused: SQ_HOST.engine.s.paused})')
                L('after restart:', st2)
                await asyncio.sleep(6)
                await snap(pages, 'after_restart')
                await tap(T, '#primary')  # RESUME
                await asyncio.sleep(1)
            await asyncio.sleep(0.6)
        # report page
        try:
            async with tctx.expect_page() as newp:
                await tap(T, '#primary')
            R = await newp.value; await R.wait_for_load_state(); await asyncio.sleep(2)
            await R.set_viewport_size({'width': 1300, 'height': 900})
            await R.screenshot(path=f'{OUT}/certificates.png')
            await R.click('[data-tab="report"]', force=True); await asyncio.sleep(1)
            await R.screenshot(path=f'{OUT}/report.png', full_page=True)
        except Exception as e:
            L('report page error', e)
        final = await T.evaluate('JSON.stringify({winner: SQ_HOST.engine.s.winner, standings: SQ_HOST.engine.s.standings, used: SQ_HOST.engine.s.used.length, cancelled: SQ_HOST.engine.s.cancelled.length, hist: SQ_HOST.engine.s.history.length})')
        L('FINAL', final)
        L('ERRORS:', len(errs)); [L(' ', e) for e in errs[:40]]
        await b.close()

async def tap(pg, sel):
    ok = await pg.evaluate('(s) => { const e = document.querySelector(s); if (!e) return false; e.scrollIntoView({block: "center"}); e.click(); return true; }', sel)
    if not ok: L('  tap: missing', sel)
    return ok

async def answer(S, T, st):
    q = await T.evaluate(f'SQ_HOST.engine.q("{st["cur"]["qid"]}")')
    correct = random.random() < 0.7
    await S.wait_for_timeout(800)
    try:
        if q['type'] in ('mcq', 'blank'):
            i = q['answer'] if correct else (q['answer'] + 1) % len(q['options'])
            await tap(S, f'.choice[data-i="{i}"]')
        elif q['type'] == 'tf':
            await tap(S, f'.choice[data-tf="{1 if q["answer"]["tf"] == correct else 0}"]')
            await tap(S, f'.choice[data-j="{q["answer"]["j"]}"]')
        elif q['type'] == 'numeric':
            val = str(q['answer'] if correct else q['answer'] + 3)
            for ch in val:
                await tap(S, f'[data-nk="{ch}"]')
        elif q['type'] == 'match':
            for i, j in enumerate(q['answer']):
                await tap(S, f'[data-mi="{i}"][data-mj="{j}"]')
        await snap({'student': S}, f'student_answering_{q["type"]}', only_once=True)
        await tap(S, '#lock'); await S.wait_for_timeout(300)
        await tap(S, '.modal [data-ok]')
        await S.wait_for_timeout(1200)
        L(f'  student answered {q["id"]} ({q["type"]}) intended_correct={correct}')
    except Exception as e:
        L('  answer error', q['id'], e)

async def snap(pages, name, only_once=False):
    if only_once and name in shot_keys: return
    shot_keys.add(name)
    for k, pg in pages.items():
        try:
            await pg.screenshot(path=f'{OUT}/{name}__{k}.png')
        except Exception as e:
            pass

asyncio.run(main())
