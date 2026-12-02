import asyncio, os
from playwright.async_api import async_playwright
PASS=os.environ['SQ_PASS']
OUT=os.environ.get('OUT', 'shots/gallery'); os.makedirs(OUT, exist_ok=True)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={'width':1920,'height':1080})
        pg=await ctx.new_page()
        errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8080/board.html')
        await pg.evaluate(f'localStorage.setItem("sq:pass", "{PASS}")')
        await pg.goto('http://localhost:8080/board.html?preview=1')
        await pg.wait_for_function('window.SQ_PREVIEW', timeout=20000)
        n = await pg.evaluate('SQ_PREVIEW.count')
        bad=[]
        for i in range(n):
            for rev in (0,1):
                await pg.evaluate(f'SQ_PREVIEW.go({i},{rev})')
                await pg.wait_for_timeout(900)
                o = await pg.evaluate('SQ_PREVIEW.overflow()')
                qid = (await pg.text_content('#stageLabel')).split('·')[1].strip()
                if o['main']>2 or o['scene']>2: bad.append((qid, 'reveal' if rev else 'question', o))
                await pg.screenshot(path=f'{OUT}/{i+1:03d}_{qid}_{"r" if rev else "q"}.png', scale='css')
        print('checked', n, 'questions x2; overflow:', len(bad))
        for x in bad: print(' ', x)
        print('errors', errs[:5])
        await b.close()
asyncio.run(main())
