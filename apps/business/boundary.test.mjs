import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessBoundary, assertBusinessServer } from '../../server/_core/businessBoundary.ts';

function check(originalUrl, host = 'hrb.it.com', method = 'GET') {
  const req = { headers: {host}, method, originalUrl, path: originalUrl.split('?')[0] };
  let state = 0;
  const resp = {set(){return this},status(n){state=n;return this},end(){}};
  businessBoundary(req, resp, () => { state = 200 });
  return state;
}
test('production runtime requires both Business flags', () => {
  assertBusinessServer({VITE_HRB_APP_SCOPE:'business',HRB_APP_SCOPE:'business'});
  for(const v of ['office',undefined,'']){
    assert.throws(()=>assertBusinessServer({VITE_HRB_APP_SCOPE:v,HRB_APP_SCOPE:'business'}));
    assert.throws(()=>assertBusinessServer({VITE_HRB_APP_SCOPE:'business',HRB_APP_SCOPE:v}));
  }
});
test('retired UI routes never get the Business shell or login fallback', () => {
  for(const p of ['/office','/office-services','/apps/office/a','/sectors/agriculture','/AGRI','/locations/farms','/sectors%2Fagriculture','//sectors//agriculture','/farm','/house','/sawti','/ledger','/login?app=office','/login?next=%2Fsectors%2Fagriculture','/login?next=%252Foffice']) {
    assert.equal(check(p),404,p);
    assert.equal(check(p,'hrb.it.com','HEAD'),404,p);
  }
  assert.equal(check('/%xx'),400);
  assert.equal(check('/','office.hrb.it.com:443'),421);
});
test('commercial paths and existing authentication remain operational', () => {
  for(const p of ['/','/login','/login?mode=signup&next=%2Finventory%2Fitems','/api/auth/microsoft/callback','/api/version','/ready','/accounting/journal-entries','/monitoring/cameras','/integrations','/sectors/manufacturing','/retail/pos','/logistics/tracking','/crm']) assert.equal(check(p),200,p);
  assert.equal(check('/api/auth/logout','hrb.it.com','POST'),200);
});
