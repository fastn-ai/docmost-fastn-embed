#!/usr/bin/env python3
"""Fire a Docmost page event at the fastn webhook trigger, signed exactly like Docmost does.

  ./send-test-event.py created|updated|deleted [options]
    --customer docmost-test-acme   x-end-org-id (default docmost-test-acme)
    --page UUID                    page id (default a fixed test page)
    --title "Expense policy"       --space-slug handbook --space-name Handbook
    --no-markdown                  leave out the markdown field (FASTN_SEND_PAGE_CONTENT=false)
    --updated-at ISO               page.updatedAt (changes the deterministic event id)
    --no-sign | --bad-sign | --stale  signature variants for negative tests
    --no-key                       leave out x-api-key (expect 401)
    --url URL                      override FASTN_WEBHOOK_URL

Reads FASTN_API_KEY, FASTN_WEBHOOK_SECRET and FASTN_WEBHOOK_URL from docmost/.env and never prints them.
"""
import argparse, base64, hashlib, hmac, json, re, sys, time, urllib.request, urllib.error
from datetime import datetime, timezone

ENV = '/Users/hamzakhattak/docmost-fastn/docmost/.env'


def env(name):
    m = re.search(r'^' + name + r'=(.*)$', open(ENV).read(), re.M)
    return m.group(1).strip() if m else ''


def signing_key(secret):
    return base64.b64decode(secret[6:]) if secret.startswith('whsec_') else secret.encode()


def main():
    p = argparse.ArgumentParser()
    p.add_argument('kind', choices=['created', 'updated', 'deleted'])
    p.add_argument('--customer', default='docmost-test-acme')
    p.add_argument('--customer-name', default='Acme')
    p.add_argument('--page', default='0b8e1f8e-3c55-4f0a-9a10-5d1f0c0a1001')
    p.add_argument('--slug-id', default='abc123')
    p.add_argument('--title', default='Expense policy')
    p.add_argument('--space-id', default='5a0c2b7e-1111-4c4c-8888-000000000001')
    p.add_argument('--space-slug', default='handbook')
    p.add_argument('--space-name', default='Handbook')
    p.add_argument('--updated-at', default=None)
    p.add_argument('--no-markdown', action='store_true')
    p.add_argument('--no-sign', action='store_true')
    p.add_argument('--bad-sign', action='store_true')
    p.add_argument('--stale', action='store_true')
    p.add_argument('--no-key', action='store_true')
    p.add_argument('--url', default=None)
    a = p.parse_args()

    now = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')
    updated = a.updated_at or now
    event = 'page.' + a.kind
    evt_id = 'evt_' + hashlib.sha256(f'{event}:{a.page}:{updated}'.encode()).hexdigest()[:32]
    space = {'id': a.space_id, 'slug': a.space_slug, 'name': a.space_name}
    if a.kind == 'deleted':
        page = {'id': a.page, 'slugId': a.slug_id, 'title': a.title, 'space': space, 'deletedAt': updated}
    else:
        slug = re.sub(r'[^a-z0-9]+', '-', a.title.lower()).strip('-')
        page = {'id': a.page, 'slugId': a.slug_id, 'title': a.title,
                'url': f'http://localhost:3000/s/{a.space_slug}/p/{slug}-{a.slug_id}',
                'space': space, 'parentPageId': None, 'createdAt': '2026-12-24T09:00:00.000Z', 'updatedAt': updated,
                'lastUpdatedBy': {'id': '7d1e2f3a-0000-4000-8000-00000000jane', 'name': 'Jane Doe'}}
        if not a.no_markdown:
            page['markdown'] = f'# {a.title}\n\nEmployees can claim travel and meals. Receipts within 30 days.\n\n_Updated {updated}_\n'
    body = {'id': evt_id, 'event': event, 'version': 1, 'occurredAt': now,
            'customer': {'id': a.customer, 'name': a.customer_name}, 'page': page}
    raw = json.dumps(body, separators=(',', ':'), ensure_ascii=False)  # same as JSON.stringify

    ts = int(time.time()) - (600 if a.stale else 0)
    headers = {'content-type': 'application/json', 'user-agent': 'node', 'x-end-org-id': a.customer, 'webhook-id': evt_id, 'webhook-timestamp': str(ts)}
    key = env('FASTN_API_KEY')
    if not a.no_key:
        headers['x-api-key'] = key
    secret = env('FASTN_WEBHOOK_SECRET')
    if secret and not a.no_sign:
        mac = base64.b64encode(hmac.new(signing_key(secret), f'{evt_id}.{ts}.{raw}'.encode(), hashlib.sha256).digest()).decode()
        if a.bad_sign:
            mac = base64.b64encode(b'not-the-right-signature-000000000').decode()
        headers['webhook-signature'] = 'v1,' + mac

    url = a.url or env('FASTN_WEBHOOK_URL')
    req = urllib.request.Request(url, data=raw.encode(), headers=headers, method='POST')
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            code, resp = r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        code, resp = e.code, e.read().decode()
    for s in (key, secret):
        if s:
            resp = resp.replace(s, '<redacted>')
    print(json.dumps({'event': event, 'id': evt_id, 'pageId': a.page, 'title': a.title, 'http': code, 'response': resp[:500]}))


if __name__ == '__main__':
    main()
