import { signDelivery } from './fastn-signature';

// Public test vector from the Standard Webhooks specification; not a secret.
const SPEC_SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const SPEC_ID = 'msg_p5jXN8AQM9LWM0D4loKWxJek';
const SPEC_TIMESTAMP = 1614265330;
const SPEC_BODY = '{"test": 2432232314}';

describe('signDelivery', () => {
  it('matches the Standard Webhooks example vector', () => {
    expect(signDelivery(SPEC_SECRET, SPEC_ID, SPEC_TIMESTAMP, SPEC_BODY)).toBe(
      'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=',
    );
  });

  it('is stable for the same id, timestamp and body', () => {
    const a = signDelivery('raw-secret', 'evt_1', 100, '{"a":1}');
    const b = signDelivery('raw-secret', 'evt_1', 100, '{"a":1}');
    expect(a).toBe(b);
  });

  it('changes when the body changes', () => {
    const a = signDelivery(SPEC_SECRET, SPEC_ID, SPEC_TIMESTAMP, SPEC_BODY);
    const b = signDelivery(SPEC_SECRET, SPEC_ID, SPEC_TIMESTAMP, '{"test": 1}');
    expect(a).not.toBe(b);
  });
});
