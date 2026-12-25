"""Create or update the Docmost workflows in fastn (REST, key from docmost/.env via bin/fapi).

  python3 build/create_workflows.py            # create missing, update existing (ids in build/workflow_ids.json)
Prints status only; never prints keys.
"""
import json, os, subprocess, sys

FAPI = '/Users/hamzakhattak/docmost-fastn/fastn/bin/fapi'
W = '/Users/hamzakhattak/docmost-fastn/fastn/workflows/'
IDS = '/Users/hamzakhattak/docmost-fastn/fastn/build/workflow_ids.json'
CUSTOMER = 'docmost-01a2a927-56e2-73f8-8b91-990502cad8da'
HANDBOOK = {'id': '01a2a928-55d6-7f5c-8d6d-89d32266490e', 'slug': 'handbook', 'name': 'Handbook'}
DRAFT = os.environ.get('TCR')
CONNECTOR_IDS = {'googleDrive': '771fd846-8d4e-4cef-8045-571d3a0eafcc', 'googleSheets': '38d254e2-b92e-44f4-81cd-8251fd9373d9'}  # test-case draft id, once created

subprocess.run(['python3', '/Users/hamzakhattak/docmost-fastn/fastn/build/assemble.py'], check=True, capture_output=True)


def api(m, p, b=None):
    o = subprocess.run([FAPI, m, p] + ([json.dumps(b)] if b is not None else []), capture_output=True, text=True).stdout
    b2, c = o.rsplit('\nHTTP', 1)
    return int(c.strip()), (json.loads(b2) if b2.strip() else {})


d = lambda desc, **k: dict(description=desc, **k)


def page(title, pid, kind='updated', md=True, updated='2026-12-24T18:00:00.000Z', space=HANDBOOK):
    if kind == 'deleted':
        return {'id': pid, 'slugId': 'pr0be1', 'title': title, 'space': space, 'deletedAt': updated}
    p = {'id': pid, 'slugId': 'pr0be1', 'title': title,
         'url': f"http://localhost:3000/s/{space['slug']}/p/{title.lower().replace(' ', '-')}-pr0be1",
         'space': space, 'parentPageId': None, 'createdAt': '2026-12-24T09:00:00.000Z', 'updatedAt': updated,
         'lastUpdatedBy': {'id': '7d1e2f3a-0000-4000-8000-000000000001', 'name': 'Jane Doe'}}
    if md:
        p['markdown'] = f'# {title}\n\nEmployees can claim travel and meals. Receipts within 30 days.\n'
    return p


def event(eid, kind, pg, version=1):
    return {'id': eid, 'event': 'page.' + kind, 'version': version, 'occurredAt': pg.get('updatedAt') or pg.get('deletedAt'),
            'customer': {'id': CUSTOMER, 'name': 'Acme'}, 'page': pg}


# Test runs use the self-install of each widget (partner org, partner connections): multi-tenancy.md section 8.
INST = {'Docmost to Google Drive: page copies': 'inst_f7f716d89ad6', 'Docmost Google Drive settings: folder options': 'inst_f7f716d89ad6', 'Docmost to Google Sheets: page log': 'inst_1839a83c80b8'}
H = json.dumps({'x-installation-id': 'inst_f7f716d89ad6'})
TRIG = lambda **h: dict(h, **{'x-fastn-trigger-id': 'f674077c-afe8-4387-af47-bc9010afc76a'})


def case(cid, wf, group, scenario, pass_, mode, inp, headers=None, mock=None, expect=None):
    hdr = dict(headers or {}, **{'x-installation-id': INST[wf], 'x-org-id': 'personal_9c9048ed9a7147457a48'})
    c = {'id': cid, 'workflow': wf, 'group': group, 'scenario': scenario, 'pass': pass_, 'mode': mode,
         'input': json.dumps(inp), 'headers': json.dumps(hdr)}
    if mock:
        c['mockScenarios'] = mock
    if expect:
        c['expect'] = expect
    return c


P1 = 'd0c00000-0000-4000-8000-0000000000a1'
P2 = 'd0c00000-0000-4000-8000-0000000000a2'
P9 = 'd0c00000-0000-4000-8000-0000000000a9'
ENG = {'id': 'd0c00000-0000-4000-8000-00000000e001', 'slug': 'engineering', 'name': 'Engineering'}
DW = 'Docmost to Google Drive: page copies'
SW = 'Docmost to Google Sheets: page log'
OW = 'Docmost Google Drive settings: folder options'
E = lambda r, op, v=None: {'path': r, 'op': op, **({'value': v} if v is not None else {})}

drive_cases = [
    case('D01', DW, 'Create', 'A new Handbook page is copied to Drive as <Page title>.md in the Handbook folder', "result.fileName === 'fastn-probe-test Expense policy.md'", 'live',
         event('evt_d01d01d01d01d01d01d01d01d01d001', 'created', page('fastn-probe-test Expense policy', P1, 'created')), expect=E('result.fileName', '===', 'fastn-probe-test Expense policy.md')),
    case('D02', DW, 'Create', 'The copy lands inside the space folder (read back from Drive)', 'result.readBack.inSpaceFolder === true', 'live',
         event('evt_d01d01d01d01d01d01d01d01d01d001', 'created', page('fastn-probe-test Expense policy', P1, 'created')), expect=E('result.readBack.inSpaceFolder', '===', True)),
    case('D03', DW, 'Update', 'An edit to the same page updates the same file (no second file)', 'result.matchedExisting === true', 'live',
         event('evt_d03d03d03d03d03d03d03d03d03d0b3', 'updated', page('fastn-probe-test Expense policy', P1, updated='2026-12-24T18:01:00.000Z')), expect=E('result.matchedExisting', '===', True)),
    case('D04', DW, 'Update', 'A renamed page renames the same Drive file', "result.fileName === 'fastn-probe-test Travel policy.md'", 'live',
         event('evt_d04d04d04d04d04d04d04d04d04d004', 'updated', page('fastn-probe-test Travel policy', P1, updated='2026-12-24T18:02:00.000Z')), expect=E('result.fileName', '===', 'fastn-probe-test Travel policy.md')),
    case('D05', DW, 'Idempotency', 'The same event delivered twice writes once; the second run is a duplicate', "result.action === 'duplicate'", 'live',
         event('evt_d04d04d04d04d04d04d04d04d04d004', 'updated', page('fastn-probe-test Travel policy', P1, updated='2026-12-24T18:02:00.000Z')), expect=E('result.action', '===', 'duplicate')),
    case('D06', DW, 'No page text', 'Without the markdown field the file holds title, link and timestamps only', 'result.hasBody === false', 'live',
         event('evt_d06d06d06d06d06d06d06d06d06d006', 'updated', page('fastn-probe-test Travel policy', P1, md=False, updated='2026-12-24T18:03:00.000Z')), expect=E('result.hasBody', '===', False)),
    case('D07', DW, 'Delete', 'A trashed page moves its copy into the Archived folder (read back)', 'result.readBack.inArchive === true', 'live',
         event('evt_d07d07d07d07d07d07d07d07d07d007', 'deleted', page('fastn-probe-test Travel policy', P1, 'deleted', updated='2026-12-24T18:04:00.000Z')), expect=E('result.readBack.inArchive', '===', True)),
    case('D08', DW, 'Delete', 'The archived copy is moved, never trashed or deleted', 'result.readBack.trashed === false', 'live',
         event('evt_d07d07d07d07d07d07d07d07d07d007', 'deleted', page('fastn-probe-test Travel policy', P1, 'deleted', updated='2026-12-24T18:04:00.000Z')), expect=E('result.readBack.trashed', '===', False)),
    case('D09', DW, 'Delete', 'Trashing a page that was never copied is reported (not_found), not an error, and nothing is moved', 'result.fileId is empty', 'live',
         event('evt_d09d09d09d09d09d09d09d09d09d009', 'deleted', page('fastn-probe-test Never copied', P9, 'deleted')), expect=E('result.fileId', 'is empty')),
    case('D10', DW, 'Spaces filter', 'A page outside the spaces chosen in settings (spaces = handbook) is skipped', "result.reason === 'space not selected'", 'live',
         event('evt_d10d10d10d10d10d10d10d10d10d010', 'created', page('fastn-probe-test Eng page', P2, 'created', space=ENG)), expect=E('result.reason', '===', 'space not selected')),
    case('D11', DW, 'Input', 'An event type this flow does not handle is skipped', "result.action === 'skipped'", 'mock',
         dict(event('evt_d11', 'created', page('x', P1, 'created')), event='page.restored'), expect=E('result.action', '===', 'skipped')),
    case('D12', DW, 'Input', 'A future event version is skipped, not misread', "result.reason === 'unsupported version 2'", 'mock',
         event('evt_d12', 'created', page('x', P1, 'created'), version=2), expect=E('result.reason', '===', 'unsupported version 2')),
    case('D13', DW, 'Input', 'An event without page.id fails clearly', "error includes 'page.id is required'", 'mock',
         event('evt_d13', 'created', {'title': 'x'}), expect=E('error', 'includes', 'page.id is required')),
    case('D14', DW, 'Input', 'An event without id fails clearly', "error includes 'id is required'", 'mock',
         dict(event('', 'created', page('x', P1, 'created'))), expect=E('error', 'includes', 'id is required')),
    case('D15', DW, 'Signature', 'A webhook delivery with a stale timestamp and a wrong signature is rejected', "outcome === 'failed'", 'live',
         event('evt_d15', 'created', page('x', P1, 'created')), TRIG(**{'webhook-id': 'evt_d15', 'webhook-timestamp': '1798000000', 'webhook-signature': 'v1,AAAA'}),
         expect=E('outcome', '===', 'failed')),
    case('D16', DW, 'Signature', 'A signed webhook delivery whose webhook-id differs from the event id is rejected', "outcome === 'failed'", 'live',
         event('evt_d16', 'created', page('x', P1, 'created')), TRIG(**{'webhook-id': 'evt_other', 'webhook-timestamp': '1798000000', 'webhook-signature': 'v1,AAAA'}), expect=E('outcome', '===', 'failed')),
    case('D17', DW, 'Failure', 'Drive search failing (401) fails the run and names Google Drive', "error includes 'Google Drive'", 'mock',
         event('evt_d17', 'created', page('x', P1, 'created')), mock={'googleDrive.listFiles': 'error'}, expect=E('error', 'includes', 'Google Drive')),
    case('D18', DW, 'Failure', 'Drive upload failing fails the run (nothing reported as copied)', "outcome === 'failed'", 'mock',
         event('evt_d18', 'created', page('x', P1, 'created')), mock={'googleDrive.uploadFile': 'error', 'googleDrive.listFiles': 'empty'}, expect=E('outcome', '===', 'failed')),
]

sheet_cases = [
    case('S01', SW, 'Log', 'A page.created event appends one row to the page log', 'result.range is not empty', 'live',
         event('evt_s01s01s01s01s01s01s01s01s01s001', 'created', page('fastn-probe-test Expense policy', P1, 'created')), expect=E('result.range', 'is not empty')),
    case('S02', SW, 'Log', 'The row read back from the sheet equals the row written (time, event, space, title, link, editor)', 'result.rowMatches === true', 'live',
         event('evt_s01s01s01s01s01s01s01s01s01s001', 'created', page('fastn-probe-test Expense policy', P1, 'created')), expect=E('result.rowMatches', '===', True)),
    case('S03', SW, 'Log', 'The event column says created/updated/deleted', "result.row[1] === 'updated'", 'live',
         event('evt_s03s03s03s03s03s03s03s03s03s003', 'updated', page('fastn-probe-test Expense policy', P1, updated='2026-12-24T18:01:00.000Z')), expect=E('result.row.1', '===', 'updated')),
    case('S04', SW, 'Log', 'The last editor name is written', "result.row[5] === 'Jane Doe'", 'live',
         event('evt_s03s03s03s03s03s03s03s03s03s003', 'updated', page('fastn-probe-test Expense policy', P1, updated='2026-12-24T18:01:00.000Z')), expect=E('result.row.5', '===', 'Jane Doe')),
    case('S05', SW, 'Log', 'A page.deleted event is logged with an empty link', "result.row[1] === 'deleted'", 'live',
         event('evt_s05s05s05s05s05s05s05s05s05s005', 'deleted', page('fastn-probe-test Expense policy', P1, 'deleted')), expect=E('result.row.1', '===', 'deleted')),
    case('S06', SW, 'Idempotency', 'The same event delivered twice adds one row; the second run is a duplicate', "result.action === 'duplicate'", 'live',
         event('evt_s05s05s05s05s05s05s05s05s05s005', 'deleted', page('fastn-probe-test Expense policy', P1, 'deleted')), expect=E('result.action', '===', 'duplicate')),
    case('S07', SW, 'Safety', 'A title that looks like a formula is stored as text', "result.readBack[3] === '=SUM(1,2) fastn-probe-test'", 'live',
         event('evt_s07s07s07s07s07s07s07s07s07s007', 'created', page('=SUM(1,2) fastn-probe-test', P2, 'created')), expect=E('result.readBack.3', '===', '=SUM(1,2) fastn-probe-test')),
    case('S08', SW, 'Spaces filter', 'A page outside the chosen spaces (spaces = handbook) is not logged', "result.reason === 'space not selected'", 'live',
         event('evt_s08s08s08s08s08s08s08s08s08s008', 'created', page('fastn-probe-test Eng page', P2, 'created', space=ENG)), expect=E('result.reason', '===', 'space not selected')),
    case('S09', SW, 'Input', 'An unsupported event type is skipped', "result.action === 'skipped'", 'mock',
         dict(event('evt_s09', 'created', page('x', P1, 'created')), event='page.moved'), expect=E('result.action', '===', 'skipped')),
    case('S10', SW, 'Input', 'An event without page.id fails clearly', "error includes 'page.id is required'", 'mock',
         event('evt_s10', 'created', {'title': 'x'}), expect=E('error', 'includes', 'page.id is required')),
    case('S11', SW, 'Signature', 'A webhook delivery with a stale timestamp and a wrong signature is rejected', "outcome === 'failed'", 'live',
         event('evt_s11', 'created', page('x', P1, 'created')), TRIG(**{'webhook-id': 'evt_s11', 'webhook-timestamp': '1798000000', 'webhook-signature': 'v1,AAAA'}),
         expect=E('outcome', '===', 'failed')),
    case('S12', SW, 'Signature', 'A signed webhook delivery whose webhook-id differs from the event id is rejected', "outcome === 'failed'", 'live',
         event('evt_s12', 'created', page('x', P1, 'created')), TRIG(**{'webhook-id': 'evt_other', 'webhook-timestamp': '1798000000', 'webhook-signature': 'v1,AAAA'}), expect=E('outcome', '===', 'failed')),
    case('S13', SW, 'Failure', 'Sheets append failing fails the run and names Google Sheets', "error includes 'Google Sheets'", 'mock',
         event('evt_s13', 'created', page('x', P1, 'created')), mock={'googleSheets.appendValues': 'error'}, expect=E('error', 'includes', 'Google Sheets')),
    case('S14', SW, 'Failure', 'Spreadsheet metadata read failing (404) fails the run', "outcome === 'failed'", 'mock',
         event('evt_s14', 'created', page('x', P1, 'created')), mock={'googleSheets.getSpreadsheet': 'not_found'}, expect=E('outcome', '===', 'failed')),
]

opt_cases = [case(f'O{i:02d}', OW, 'Options', s, p, m, {'fieldId': 'settings.driveFolderId', 'data': {}, **({'query': qq} if qq else {})}, mock=mk, expect=ex)
             for i, (s, p, m, qq, mk, ex) in enumerate([
                 ('Lists the default Docmost folder choice first', "result.options[0].value === '__auto__'", 'live', None, None, E('result.options.0.value', '===', '__auto__')),
                 ("Lists the customer's top-level Drive folders", 'result.pageInfo.total > 1', 'live', None, None, E('result.pageInfo.total', '>', 1)),
                 ('Search narrows the list', 'result.pageInfo.total >= 1', 'live', 'docmost', None, E('result.pageInfo.total', '>=', 1)),
                 ('Each option has a label', 'result.options[0].label is not empty', 'mock', None, None, E('result.options.0.label', 'is not empty')),
                 ('No more pages are reported', 'result.pageInfo.hasNextPage === false', 'mock', None, None, E('result.pageInfo.hasNextPage', '===', False)),
                 ('Hub contract shape', 'result.pageInfo exists', 'mock', None, None, E('result.pageInfo', 'exists')),
                 ('Drive list failing fails the run', "outcome === 'failed'", 'mock', None, {'googleDrive.listFiles': 'error'}, E('outcome', '===', 'failed')),
                 ('Drive list failing names Google Drive', "error includes 'Google Drive'", 'mock', None, {'googleDrive.listFiles': 'error'}, E('error', 'includes', 'Google Drive')),
                 ('A search with no match still offers nothing but matches', 'result.pageInfo.total === 0', 'mock', 'zzzz-no-such-folder', None, E('result.pageInfo.total', '===', 0)),
                 ('Runs as the customer', "outcome === 'completed'", 'mock', None, None, E('outcome', '===', 'completed')),
             ], 1)]

ev_schema = {'type': 'object', 'required': ['id', 'event', 'version', 'page'], 'properties': {
    'id': d('Event id evt_<32 hex>; stable across retries (also the webhook-id header and the dedup key)', type='string'),
    'event': d('page.created, page.updated or page.deleted', type='string'),
    'version': d('Event contract version (1)', type='integer'),
    'occurredAt': d('When Docmost built the event, ISO 8601', type='string'),
    'customer': d('The Docmost workspace (fastn customer)', type='object', properties={'id': d('docmost-<workspaceId>', type='string'), 'name': d('Workspace name', type='string')}),
    'page': d('The page', type='object', properties={
        'id': d('Page uuid', type='string'), 'slugId': d('Page slug id', type='string'), 'title': d('Page title', type='string'),
        'url': d('Link to the page in Docmost (not on page.deleted)', type='string'),
        'space': d('Space of the page', type='object', properties={'id': d('Space uuid', type='string'), 'slug': d('Space slug', type='string'), 'name': d('Space name', type='string')}),
        'parentPageId': d('Parent page uuid or null', type=['string', 'null']),
        'createdAt': d('Page created, ISO 8601', type='string'), 'updatedAt': d('Page last updated, ISO 8601', type='string'),
        'deletedAt': d('When the page was trashed (page.deleted only)', type='string'),
        'lastUpdatedBy': d('Last editor', type='object', properties={'id': d('User uuid', type='string'), 'name': d('Display name', type='string')}),
        'markdown': d('Page body as Markdown, only when the instance sets FASTN_SEND_PAGE_CONTENT=true', type='string')})}}
hdr_schema = {'type': 'object', 'required': [], 'properties': {
    'x-end-org-id': d('Customer (resolved by the webhook trigger)', type='string'),
    'webhook-id': d('Standard Webhooks id (= body id)', type='string'),
    'webhook-timestamp': d('Unix seconds of this delivery attempt', type='string'),
    'webhook-signature': d('v1,<base64 HMAC-SHA256 of id.timestamp.body>; present when Docmost has FASTN_WEBHOOK_SECRET', type='string'),
    'x-fastn-trigger-id': d('Set by fastn on webhook-trigger deliveries; turns the signature check on', type='string')}}
hdr_example = {'x-end-org-id': CUSTOMER, 'webhook-id': 'evt_d01d01d01d01d01d01d01d01d01d001', 'webhook-timestamp': '1798134211', 'webhook-signature': '<secret>'}
ex_in = json.loads(drive_cases[0]['input'])

drive_out = {'event': 'page.created', 'action': 'created', 'pageId': P1, 'fileId': '1abc', 'fileName': 'fastn-probe-test Expense policy.md', 'folder': 'Docmost/Handbook',
             'rootCreated': False, 'hasBody': True, 'contentLength': 120, 'readBack': {'name': 'fastn-probe-test Expense policy.md', 'inSpaceFolder': True, 'trashed': False, 'webViewLink': 'https://drive.google.com/file/d/1abc/view'},
             'eventId': 'evt_d01d01d01d01d01d01d01d01d01d001', 'signature': 'verified'}
drive_out_schema = {'type': 'object', 'properties': {
    'event': d('Event handled', type=['string', 'null']), 'action': d('created, updated, archived, already_archived, not_found, skipped or duplicate', type='string'),
    'previousAction': d('On a duplicate: what the first delivery did', type=['string', 'null']),
    'reason': d('Why it was skipped', type='string'), 'space': d('Space slug of a skipped page', type=['string', 'null']),
    'matchedExisting': d('An update found the existing copy by docmostPageId', type='boolean'),
    'pageId': d('Docmost page id', type='string'), 'fileId': d('Drive file id of the copy', type=['string', 'null']), 'fileName': d('Drive file name read back', type='string'),
    'folder': d('Folder path the copy is in', type='string'), 'rootCreated': d('Whether this run created the Docmost root folder', type='boolean'),
    'hasBody': d('Whether the file holds the page Markdown (false = details only)', type='boolean'), 'contentLength': d('Characters written', type='integer'),
    'readBack': d('The file as read back from Drive', type='object', properties={'name': d('File name', type='string'), 'inSpaceFolder': d('Parent is the space folder', type='boolean'),
                                                                               'inArchive': d('Parent is the Archived folder', type='boolean'), 'trashed': d('Trashed flag', type='boolean'), 'webViewLink': d('Link to open it', type=['string', 'null'])}),
    'eventId': d('Event id', type='string'), 'signature': d('verified, unsigned or not-a-webhook-delivery', type='string')}}
sheet_out = {'event': 'page.created', 'action': 'logged', 'eventId': 'evt_s01s01s01s01s01s01s01s01s01s001', 'spreadsheetId': '1ZO9', 'spreadsheetCreated': False, 'tab': 'Sheet1', 'range': 'Sheet1!A2:H2',
             'headerWritten': False, 'row': ['2026-12-24T09:00:00.000Z', 'created', 'Handbook', 'Expense policy', 'http://localhost:3000/s/handbook/p/expense-policy-abc123', 'Jane Doe', P1, 'evt_s01'],
             'readBack': ['2026-12-24T09:00:00.000Z', 'created', 'Handbook', 'Expense policy', 'http://localhost:3000/s/handbook/p/expense-policy-abc123', 'Jane Doe', P1, 'evt_s01'], 'rowMatches': True, 'signature': 'verified'}
row_desc = 'Time, event, space, title, link, last editor, page id, event id'
sheet_out_schema = {'type': 'object', 'properties': {
    'event': d('Event handled', type=['string', 'null']), 'action': d('logged, skipped or duplicate', type='string'), 'previousAction': d('On a duplicate: logged', type=['string', 'null']),
    'reason': d('Why it was skipped', type='string'), 'space': d('Space slug of a skipped page', type=['string', 'null']), 'eventId': d('Event id', type='string'),
    'spreadsheetId': d('Spreadsheet written to', type='string'), 'spreadsheetCreated': d('Whether this run created "Docmost page log"', type='boolean'),
    'tab': d('Sheet tab written to', type='string'), 'range': d('Range Sheets reports for the new row', type=['string', 'null']), 'headerWritten': d('Whether the header row was added', type='boolean'),
    'row': d(row_desc, type='array', items=d('Cell text', type='string')), 'readBack': d('The row read back from Sheets', type=['array', 'null'], items=d('Cell text', type='string')),
    'rowMatches': d('Read-back equals what was written', type='boolean'), 'signature': d('verified, unsigned or not-a-webhook-delivery', type='string')}}
opt_out_schema = {'type': 'object', 'properties': {
    'options': d('Dropdown choices', type='array', items=d('One choice', type='object', properties={'label': d('Shown text', type='string'), 'value': d('Drive folder id, or __auto__', type='string')})),
    'pageInfo': d('Paging info', type='object', properties={'hasNextPage': d('More pages', type='boolean'), 'offset': d('Offset', type='integer'), 'limit': d('Page size', type='integer'),
                                                            'endCursor': d('Cursor', type=['string', 'null']), 'total': d('Number of options', type='integer')})}}
opt_in_schema = {'type': 'object', 'required': [], 'properties': {'fieldId': d('Dot-path id of the field asking', type='string'), 'data': d('Current form values', type='object'), 'query': d('Search text', type='string')}}

WF = {
    'docmost-drive-folder-options': dict(name=OW, file='docmost-drive-folder-options.js', conn='googleDrive', actions=['listFiles'], tier='instant', timeout=20000,
        description="Lists the customer's top-level Google Drive folders (plus a 'Docmost folder, created for you' default) for the Drive integration's settings dropdown.",
        inSchema=opt_in_schema, inEx={'fieldId': 'settings.driveFolderId', 'data': {}}, hSchema={'type': 'object', 'properties': {}, 'required': []}, hEx={},
        out={'options': [{'label': 'A "Docmost" folder in My Drive (created for you)', 'value': '__auto__'}, {'label': 'Docmost', 'value': '1sBp'}], 'pageInfo': {'hasNextPage': False, 'offset': 0, 'limit': 2, 'endCursor': None, 'total': 2}},
        outSchema=opt_out_schema, cases=opt_cases),
    'docmost-drive-page-copies': dict(name=DW, file='docmost-drive-page-copies.js', conn='googleDrive', actions=['listFiles', 'getFile', 'createFolder', 'moveFile', 'updateFile', 'uploadFile', 'updateFileContent'], tier='instant', timeout=25000,
        description='Saves each Docmost page as <Space>/<Title>.md in the customer\'s Google Drive (default folder "Docmost"); edits and renames update the same file (appProperties.docmostPageId), trashed pages move to Archived. Verifies Standard Webhooks signatures; idempotent per event id; optional spaces filter.',
        inSchema=ev_schema, inEx=ex_in, hSchema=hdr_schema, hEx=hdr_example, out=drive_out, outSchema=drive_out_schema, cases=drive_cases),
    'docmost-sheets-page-log': dict(name=SW, file='docmost-sheets-page-log.js', conn='googleSheets', actions=['createSpreadsheet', 'getSpreadsheet', 'getValues', 'appendValues'], tier='instant', timeout=25000,
        description='Appends one row per Docmost page event (time, event, space, title, link, last editor, page id, event id) to the customer\'s spreadsheet, or to a "Docmost page log" spreadsheet it creates. RAW values (no formulas). Verifies signatures; idempotent per event id; optional spaces filter.',
        inSchema=ev_schema, inEx=json.loads(sheet_cases[0]['input']), hSchema=hdr_schema, hEx=hdr_example, out=sheet_out, outSchema=sheet_out_schema, cases=sheet_cases),
}

if __name__ == '__main__':
    only = sys.argv[1:]
    ids = json.load(open(IDS)) if os.path.exists(IDS) else {}
    for slug, w in WF.items():
        if only and slug not in only:
            continue
        cases = [{k: v for k, v in c.items() if k != 'workflow'} for c in w['cases']]
        body = {'slug': slug, 'name': w['name'], 'description': w['description'], 'executionTier': w['tier'], 'timeoutMs': w['timeout'],
                'code': open(W + w['file']).read(), 'inputSchema': w['inSchema'], 'inputExample': w['inEx'], 'testInput': json.dumps(w['inEx']),
                'testHeaders': w['cases'][0]['headers'], 'headersSchema': w['hSchema'], 'headersExample': w['hEx'],
                'outputExample': w['out'], 'outputSchema': w['outSchema'], 'testCases': cases}
        if DRAFT:
            body['testCaseDraftId'] = DRAFT
        # The code calls actions through a helper (drive()[action]), which the manifest scanner cannot see: declare it.
        body['connectorManifest'] = [{'slug': w['conn'], 'connectorId': CONNECTOR_IDS[w['conn']], 'scope': 'MULTI_TENANT', 'connectionId': None,
                                      'actions': [{'slug': a} for a in w['actions']]}]
        if ids.get(slug):
            code, res = api('PUT', '/api/v1/workflows/' + ids[slug], body)
        else:
            code, res = api('POST', '/api/v1/workflows', body)
        data = res.get('data', res)
        ids[slug] = data.get('id') or ids.get(slug)
        err = res.get('error')
        print(slug, code, ids[slug], (json.dumps(err)[:400] if err else ''))
        if ids[slug] and code < 300:
            c2, r2 = api('PATCH', f"/api/v1/workflows/{ids[slug]}/manifest/{w['conn']}", {'scope': 'MULTI_TENANT'})
            c3, r3 = api('POST', f"/api/v1/workflows/{ids[slug]}/publish", {'message': os.environ.get('MSG', 'Docmost build')})
            v = (r3.get('data') or {}).get('version') or {}
            print('   scope', c2, '' if c2 < 300 else str(r2)[:200], '| publish', c3, v.get('id'), v.get('versionNumber'), '' if c3 < 300 else str(r3)[:200])
    json.dump(ids, open(IDS, 'w'), indent=1)
