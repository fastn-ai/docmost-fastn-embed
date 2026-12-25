import sys, json; sys.path.insert(0,'/Users/hamzakhattak/docmost-fastn/fastn/build')
from create_workflows import api
cid, val = sys.argv[1], sys.argv[2]
c,r=api('GET',f'/api/v1/configs/{cid}'); cfg=r['data']['config']; ent=cfg['entities'][0]['configuration']
ent.setdefault('value',{})['spaces']=val
for f in ent['fields']:
    if f['key']=='spaces': f['value']=val
print(api('PUT',f'/api/v1/configs/{cid}',{'config':cfg})[0])
