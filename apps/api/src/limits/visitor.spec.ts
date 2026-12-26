import { visitorOf } from './visitor.js';

describe('visitorOf', () => {
  it.each([
    ['203.0.113.7', '203.0.113.7'],
    [' 203.0.113.7 ', '203.0.113.7'],
    ['::ffff:203.0.113.7', '203.0.113.7'],
    // Everything in one network is one person, however it is written.
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['2001:0DB8:0001:0002::9', '2001:db8:1:2::/64'],
    ['2001:db8:1:3::9', '2001:db8:1:3::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['2001:db8::', '2001:db8:0:0::/64'],
    ['2001:db8::1.2.3.4', '2001:db8:0:0::/64'],
  ])('%s counts as %s', (address, visitor) => {
    expect(visitorOf(address)).toBe(visitor);
  });

  it.each([
    ...[undefined, '', 'unknown', '1.2.3', '203.0.113.7:80', '<script>', '2001:db8::1%eth0'],
    ...['127.0.0.1', '10.0.1.2', '172.18.0.1', '192.168.1.1', '100.64.0.1', '169.254.1.1'],
    ...['::1', '::', 'fd00::1', 'fe80::1', '::ffff:172.18.0.1'],
  ])('%s is nobody we know', (address) => {
    expect(visitorOf(address)).toBeNull();
  });
});
