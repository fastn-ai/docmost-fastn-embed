"""Replay every attached test case of the Docmost workflows (testSavedWorkflow), grade it, save the validation.

  python3 build/run_suite.py [slug ...] [--no-save]
Writes build/suite_results.json. Live cases run in id order (D01 before D03 etc.) because some build on earlier ones.
"""
import json, sys, time
sys.path.insert(0, '/Users/hamzakhattak/docmost-fastn/fastn/build')
from create_workflows import api, WF, IDS

ids = json.load(open(IDS))
args = [a for a in sys.argv[1:] if not a.startswith('--')]
save = '--no-save' not in sys.argv


def get(obj, path):
    cur = obj
    for part in path.split('.'):
        if isinstance(cur, list):
            try:
                cur = cur[int(part)]
            except Exception:
                return None
        elif isinstance(cur, dict):
            cur = cur.get(part)
        else:
            return None
    return cur


def grade(ex, outcome):
    v = get(outcome, ex['path'])
    op, want = ex['op'], ex.get('value')
    if op == '===': return v == want
    if op == '!==': return v != want
    if op == 'includes': return isinstance(v, (str, list)) and want in v
    if op == '>': return isinstance(v, (int, float)) and v > want
    if op == '>=': return isinstance(v, (int, float)) and v >= want
    if op == '<': return isinstance(v, (int, float)) and v < want
    if op == 'exists': return v is not None
    if op == 'is empty': return v in (None, '', [], {})
    if op == 'is not empty': return v not in (None, '', [], {})
    return False


all_results = {}
for slug, w in WF.items():
    if args and slug not in args:
        continue
    wid = ids[slug]
    results, version = [], None
    for c in w['cases']:
        body = {'input': json.loads(c['input']), 'headers': json.loads(c['headers'])}
        if c['mode'] == 'mock':
            body['mockMode'] = True
            if c.get('mockScenarios'):
                body['mockScenarios'] = c['mockScenarios']
        for attempt in range(5):
            code, r = api('POST', f'/api/v1/workflows/{wid}/test', body)
            if code != 429:
                break
            time.sleep(5)
        d = r.get('data', r) if isinstance(r, dict) else {}
        err = d.get('error') or r.get('error')
        if isinstance(err, dict):
            err = err.get('message') or json.dumps(err)
        outcome = {'result': d.get('result'), 'error': err, 'outcome': 'failed' if (err or code >= 400) else 'completed'}
        ok = grade(c['expect'], outcome)
        run_id = d.get('testRunId') or d.get('runId')
        version = d.get('versionId') or version
        res = {'id': c['id'], 'status': 'pass' if ok else 'fail'}
        if run_id:
            res['testRunId'] = run_id
        if not ok:
            res['error'] = f"HTTP {code}; got {json.dumps(get(outcome, c['expect']['path']))[:200]}; error {str(err)[:300]}"
        results.append(res)
        print(slug, c['id'], c['mode'], res['status'], '' if ok else res['error'])
    all_results[slug] = {'results': results, 'versionId': version}
    if save and results:
        mode = 'live' if any(c['mode'] == 'live' for c in w['cases']) else 'mock'
        body = {'mode': mode, 'results': results}
        if version:
            body['versionId'] = version
        code, r = api('POST', f'/api/v1/workflows/{wid}/validation', body)
        print('  saved validation', code, json.dumps((r.get('data') or {}).get('status') or r.get('error'))[:300],
              'unverified:', len((r.get('data') or {}).get('unverified') or []))
json.dump(all_results, open('/Users/hamzakhattak/docmost-fastn/fastn/build/suite_results.json', 'w'), indent=1)
