"""mkevent.py KIND [title] [opts as k=v] -> prints a Docmost v1 event JSON (unsigned) for sandbox runs."""
import hashlib, json, sys, re
from datetime import datetime, timezone
kind = sys.argv[1]; title = sys.argv[2] if len(sys.argv) > 2 else 'fastn-probe-test Expense policy'
o = dict(a.split('=', 1) for a in sys.argv[3:])
page_id = o.get('page', '0b8e1f8e-3c55-4f0a-9a10-5d1f0c0a2001')
updated = o.get('updatedAt', datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z'))
ev = 'page.' + kind
space = {'id': o.get('spaceId', '5a0c2b7e-1111-4c4c-8888-000000000001'), 'slug': o.get('spaceSlug', 'handbook'), 'name': o.get('spaceName', 'Handbook')}
if kind == 'deleted':
    page = {'id': page_id, 'slugId': 'abc123', 'title': title, 'space': space, 'deletedAt': updated}
else:
    page = {'id': page_id, 'slugId': 'abc123', 'title': title, 'url': 'http://localhost:3000/s/%s/p/%s-abc123' % (space['slug'], re.sub(r'[^a-z0-9]+', '-', title.lower()).strip('-')),
            'space': space, 'parentPageId': None, 'createdAt': '2026-12-24T09:00:00.000Z', 'updatedAt': updated,
            'lastUpdatedBy': {'id': '7d1e2f3a-0000-4000-8000-000000000001', 'name': 'Jane Doe'}}
    if o.get('markdown', '1') == '1':
        page['markdown'] = '# %s\n\nEmployees can claim travel and meals. Receipts within 30 days.\n\n_Updated %s_\n' % (title, updated)
print(json.dumps({'id': 'evt_' + hashlib.sha256(f'{ev}:{page_id}:{updated}'.encode()).hexdigest()[:32], 'event': ev, 'version': 1, 'occurredAt': updated,
                  'customer': {'id': o.get('customer', 'docmost-probe'), 'name': 'Acme'}, 'page': page}))
