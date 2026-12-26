import { BlockList, isIP, isIPv4 } from 'node:net';

const notPublic = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
] as const) {
  notPublic.addSubnet(network, prefix, 'ipv4');
}
notPublic.addAddress('::', 'ipv6');
notPublic.addAddress('::1', 'ipv6');
notPublic.addSubnet('fc00::', 7, 'ipv6');
notPublic.addSubnet('fe80::', 10, 'ipv6');

/**
 * Who counts as one visitor: an IPv4 address or a /64 network of IPv6, because one
 * person has all addresses of it. Null when we do not see the real address: limits
 * would then treat everyone as the same person.
 */
export function visitorOf(address: string | undefined): string | null {
  const text = address?.trim() ?? '';
  // How IPv4 looks on a server that listens on IPv6.
  const mapped = /^::ffff:([\d.]+)$/i.exec(text)?.[1];
  const ip = mapped ?? text;
  // A zone, such as fe80::1%eth0, only exists on a local network.
  if (!isIP(ip) || ip.includes('%')) return null;
  if (notPublic.check(ip, isIPv4(ip) ? 'ipv4' : 'ipv6')) return null;
  return isIPv4(ip) ? ip : `${networkOf(ip)}::/64`;
}

/** The first four of the eight groups. */
function networkOf(ip: string): string {
  const [start = '', end] = ip.split('::');
  const before = start ? start.split(':') : [];
  const after = end ? end.split(':') : [];
  // An IPv4 address at the end takes the place of two groups.
  const count = before.length + after.length + (ip.includes('.') ? 1 : 0);
  const zeros = end === undefined ? [] : Array.from({ length: 8 - count }, () => '0');
  return [...before, ...zeros, ...after]
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':');
}
