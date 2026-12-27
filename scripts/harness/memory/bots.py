"""Requests as bots send them (27.12.2026): at a fixed rate, whether or not the earlier ones were answered, most of
them for a single draft's page. Used by bots.sh.
usage: bots.py addresses <port>                              the addresses, mixed as counted, one per line
       bots.py flow <port> <per second> <seconds> <offset>   asks for them, read from stdin from <offset> on"""
import asyncio
import collections
import json
import random
import re
import sys
import time
import urllib.request

# What the site's own page count held of bots on 27.12.2026 between midnight and 10:00 (`zaehlung`, kinds under 40 left out).
COUNTED = {
    'draft': 5095, 'draft list': 575, 'land draft': 410, 'land law': 343, 'petition': 304, 'eu list': 218,
    'changes': 184, 'vorlage': 129, 'land list': 105, 'petition list': 75, 'feed': 47, 'calendar': 47,
}


def get(port, path):
    with urllib.request.urlopen(f'http://127.0.0.1:{port}{path}', timeout=60) as res:
        return res.read().decode()


def addresses(port):
    running = json.loads(get(port, '/api/drafts'))
    periods = [running['gp'], *[g for g in running['availableGps'] if g != running['gp']]][:3]
    drafts = [d for g in periods for d in json.loads(get(port, f'/api/drafts?gp={g}'))['items']]
    site = [re.sub(r'^https?://[^/]+', '', url) for url in re.findall(r'<loc>([^<]+)', get(port, '/sitemap.xml'))]
    of = lambda pattern: [p for p in site if re.search(pattern, p)]
    by_kind = {
        'draft': sorted({f"/bund/entwuerfe/{d['gp']}/{d['inr']}" for d in drafts}),
        'draft list': ['/bund/entwuerfe', *[f'/bund/entwuerfe?gp={g}' for g in periods]],
        'land draft': sorted({d['path'] for d in json.loads(get(port, f'/api/laender?gp={periods[0]}'))['items'] if d.get('path')}),
        'land law': of(r'^/laender/.+/gesetze/'),
        'petition': of(r'^/bund/(petitionen|buergerinitiativen|bundesratspetitionen|volksbegehren)/'),
        'eu list': ['/eu-recht'],
        'changes': ['/vision/aenderungen'],
        'vorlage': sorted({f"/bund/regierungsvorlagen/{v['gp']}/{v['inr']}" for d in drafts for v in ((d.get('chain') or {}).get('rvLinks') or [])}),
        'land list': ['/laender/alle', '/laender/salzburg', '/laender/oberoesterreich', '/laender/wien', '/laender/tirol', '/laender/burgenland'],
        'petition list': ['/bund/anliegen'],
        'feed': ['/feed.xml'],
        'calendar': ['/kalender.ics'],
    }
    random.seed(1)
    for paths in by_kind.values():
        random.shuffle(paths)
    kinds = [k for k in COUNTED if by_kind[k]]
    print(' '.join(f'{k}: {len(by_kind[k])}' for k in COUNTED), file=sys.stderr)
    taken = collections.Counter()
    for kind in random.choices(kinds, [COUNTED[k] for k in kinds], k=1500):
        print(by_kind[kind][taken[kind] % len(by_kind[kind])])
        taken[kind] += 1


async def flow(port, rate, seconds, offset, paths):
    answers, waited, waiting, most = collections.Counter(), [], 0, 0

    async def one(i):
        nonlocal waiting, most
        waiting += 1
        most = max(most, waiting)
        began, answer = time.time(), 'cut off'
        try:
            reader, writer = await asyncio.open_connection('127.0.0.1', port)
            # A forwarded address makes a request a visitor's, and one address each keeps the limit per address out of it.
            address = f'198.51.{i // 250 % 250}.{i % 250}'
            writer.write(f'GET {paths[(offset + i) % len(paths)]} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\nx-forwarded-for: {address}\r\n\r\n'.encode())
            status = await asyncio.wait_for(reader.readline(), 60)
            answer = status.split()[1].decode() if status else answer
            while await reader.read(65536):
                pass
            writer.close()
        except asyncio.TimeoutError:
            answer = 'over 60 s'
        except OSError:
            answer = 'refused'
        answers[answer] += 1
        waited.append(time.time() - began)
        waiting -= 1

    tasks = []
    for i in range(int(rate * seconds)):
        tasks.append(asyncio.create_task(one(i)))
        await asyncio.sleep(1 / rate)
    left = waiting
    await asyncio.wait(tasks, timeout=30)
    waited.sort()
    median = waited[len(waited) // 2] if waited else 0
    print(f'{len(tasks)} sent, answered {dict(answers)}, median of the answered {median:.1f} s, {waiting} still open 30 s after the last; '
          f'waiting at once: at most {most}, {left} when the flow ended')


if sys.argv[1] == 'addresses':
    addresses(int(sys.argv[2]))
else:
    asyncio.run(flow(int(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), int(sys.argv[5]), sys.stdin.read().split()))
