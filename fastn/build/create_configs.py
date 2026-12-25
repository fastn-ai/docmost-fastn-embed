"""Config templates (the Configure screen) for the Docmost Drive and Sheets widgets."""
import json, sys
sys.path.insert(0, '/Users/hamzakhattak/docmost-fastn/fastn/build')
from create_workflows import api
SPACES = {'key': 'spaces', 'type': 'text', 'label': 'Spaces to copy', 'required': False,
          'help': 'Space slugs or names, separated by commas (for example: handbook, engineering). Leave empty for every space.'}
CFG = {
 'drive': dict(widget_id='wgt_37b73d75ecb9', title='Where should Docmost save page copies?',
   description='Each page is saved as **<Space>/<Page title>.md**. Trashed pages move to an **Archived** folder; nothing is deleted.',
   fields=[{'key': 'driveFolderId', 'type': 'select', 'label': 'Drive folder', 'required': False, 'defaultValue': '__auto__',
            'help': 'Pick a folder, or leave the default and fastn creates a "Docmost" folder in My Drive.',
            'optionsSource': {'mode': 'dynamic', 'flowId': 'wf_fb74e9c62ef3'}}, SPACES], label='Google Drive settings'),
 'sheets': dict(widget_id='wgt_a6da192e1f00', title='Where should Docmost log page changes?',
   description='One row per page created, updated or deleted: time, event, space, title, link and last editor.',
   fields=[{'key': 'spreadsheet', 'type': 'text', 'label': 'Spreadsheet link', 'required': False,
            'help': 'Paste a Google Sheets link. Leave empty and fastn creates a "Docmost page log" spreadsheet in your Drive.'}, SPACES], label='Google Sheets settings'),
}
ids = {}
for k, c in CFG.items():
    body = {'widget_id': c['widget_id'], 'title': c['title'], 'description': c['description'],
            'config': {'entities': [{'id': 'settings', 'configuration': {'key': 'settings', 'type': 'object', 'label': c['label'], 'fields': c['fields']}}]}}
    code, r = api('POST', '/api/v1/configs', body)
    ids[k] = (r.get('data') or {}).get('id')
    print(k, code, ids[k], json.dumps(r.get('error') or r.get('details') or '')[:400])
json.dump(ids, open('/Users/hamzakhattak/docmost-fastn/fastn/build/config_ids.json', 'w'))
