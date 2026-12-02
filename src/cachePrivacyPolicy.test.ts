import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sanitizeStateForLocalCache } from './cachePrivacyPolicy.js';

describe('local cache privacy policy', () => {
  it('keeps public event shells but removes PII-heavy collections', () => {
    const cached = sanitizeStateForLocalCache({
      _version: 2,
      settings: { systemName: 'FFACG', adminEmail: 'admin@example.com', adminPassword: 'secret', systemLogo: 'data:image/png;base64,aA==' },
      events: [{
        id: 'evt-1',
        title: 'Event',
        businessPassword: 'secret',
        exhibitors: [{
          id: 'exh-1',
          name: 'Exhibitor',
          boothNumber: 'A1',
          phone: '13800138000',
          idNumber: 'ID123',
          password: 'pw',
          hasSubmitted: true,
        }],
      }],
      signees: [{ phone: '13900139000', idNumber: 'ID456', photo: 'data:image/png;base64,aA==' }],
      tickets: [{ phone: '13700137000', idNumber: 'ID789', verifyCode: 'vc', photo: 'data:image/png;base64,aA==' }],
      verifyRecords: [{ identityInfo: 'ID789' }],
      _identityVerificationReceipts: ['opaque-sensitive-receipt'],
    });

    const json = JSON.stringify(cached);
    assert.equal(cached.settings.systemName, 'FFACG');
    assert.equal('adminPassword' in cached.settings, false);
    assert.equal('adminEmail' in cached.settings, false);
    assert.equal('systemLogo' in cached.settings, false);
    assert.deepEqual(cached.signees, []);
    assert.deepEqual(cached.tickets, []);
    assert.deepEqual(cached.verifyRecords, []);
    assert.deepEqual(cached.events[0].exhibitors, []);
    assert.equal(json.includes('Exhibitor'), false);
    assert.equal(json.includes('13800138000'), false);
    assert.equal(json.includes('ID123'), false);
    assert.equal(json.includes('secret'), false);
    assert.equal(json.includes('verifyCode'), false);
    assert.equal(json.includes('opaque-sensitive-receipt'), false);
    assert.equal('_identityVerificationReceipts' in cached, false);
  });
});
