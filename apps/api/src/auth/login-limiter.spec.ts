import { LoginLimiter, MAX_FAILURES, WINDOW_MS } from './login-limiter';

describe('LoginLimiter', () => {
  const email = 'someone@demo.example';
  let limiter: LoginLimiter;

  beforeEach(() => {
    limiter = new LoginLimiter();
    for (let i = 0; i < MAX_FAILURES; i++) limiter.begin(email, 0);
  });

  it('blocks further attempts for that email only, until the window ends', () => {
    expect(() => limiter.begin(email, WINDOW_MS - 1)).toThrow('Too many failed sign-ins');
    expect(() => limiter.begin('other@demo.example', 0)).not.toThrow();
    expect(() => limiter.begin(email, WINDOW_MS)).not.toThrow();
  });

  it('starts again after a successful sign-in', () => {
    limiter.succeeded(email);
    expect(() => limiter.begin(email, 1)).not.toThrow();
  });
});
