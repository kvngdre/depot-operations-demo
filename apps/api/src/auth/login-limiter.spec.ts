import {
  LoginLimiter,
  MAX_PER_ADDRESS,
  MAX_PER_EMAIL,
  networkOf,
  WINDOW_MS,
} from './login-limiter';

const BLOCKED = 'Too many sign-in attempts';

describe('LoginLimiter', () => {
  const email = 'someone@demo.example';
  const address = '203.0.113.5';
  let limiter: LoginLimiter;

  beforeEach(() => {
    limiter = new LoginLimiter();
  });

  it('blocks one email until the window ends, and leaves others alone', () => {
    for (let i = 0; i < MAX_PER_EMAIL; i++) limiter.countEmail(email, 0);
    expect(() => limiter.countEmail(email, WINDOW_MS - 1)).toThrow(BLOCKED);
    expect(() => limiter.countEmail('other@demo.example', 0)).not.toThrow();
    expect(() => limiter.countEmail(email, WINDOW_MS)).not.toThrow();
  });

  it('clears the email count after a successful sign-in, but not the address count', () => {
    for (let i = 0; i < MAX_PER_EMAIL; i++) limiter.countEmail(email, 0);
    for (let i = 0; i < MAX_PER_ADDRESS; i++) limiter.countAddress(address, 0);
    limiter.succeeded(email);
    expect(() => limiter.countEmail(email, 1)).not.toThrow();
    expect(() => limiter.countAddress(address, 1)).toThrow(BLOCKED);
    expect(() => limiter.countAddress('203.0.113.6', 1)).not.toThrow();
  });
});

describe('networkOf', () => {
  it.each([
    ['203.0.113.5', '203.0.113.5'],
    ['::ffff:203.0.113.5', '203.0.113.5'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['2001:0DB8:1:2::9', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
    [undefined, 'unknown'],
  ])('groups %s as %s', (address, network) => {
    expect(networkOf(address)).toBe(network);
  });
});
