import test from 'node:test';
import assert from 'node:assert/strict';
import { lanAddresses } from '../network.js';

const v4 = (address, extra = {}) => ({ address, family: 'IPv4', internal: false, ...extra });
const pick = (interfaces) => lanAddresses(interfaces)[0]?.address;

test('Linux with a VPN picks the Wi-Fi, not tun0', () => {
  assert.equal(pick({
    lo: [v4('127.0.0.1', { internal: true })],
    tun0: [v4('10.83.5.68')],
    wlp0s20f3: [v4('192.168.1.106')],
    docker0: [v4('172.17.0.1')],
  }), '192.168.1.106');
});

test('macOS picks en0 over VPN (utun), Internet Sharing (bridge100) and AirDrop', () => {
  const list = lanAddresses({
    lo0: [v4('127.0.0.1', { internal: true })],
    utun4: [v4('10.8.0.2')],
    bridge100: [v4('192.168.2.1')],
    awdl0: [{ address: 'fe80::1', family: 'IPv6', internal: false }],
    en0: [v4('192.168.0.42'), { address: 'fe80::2', family: 'IPv6', internal: false }],
  });
  assert.equal(list[0].address, '192.168.0.42');
  assert.ok(list.find((a) => a.name === 'bridge100').virtual);
  assert.ok(list.find((a) => a.name === 'utun4').virtual);
});

test('macOS on an office network (10.x on en0) still beats a VM bridge on 192.168.x', () => {
  assert.equal(pick({ en0: [v4('10.0.4.17')], bridge101: [v4('192.168.64.1')] }), '10.0.4.17');
});

test('Windows picks "Wi-Fi" over WSL, VirtualBox and VMware adapters', () => {
  assert.equal(pick({
    'vEthernet (WSL)': [v4('172.28.160.1')],
    'VirtualBox Host-Only Network': [v4('192.168.56.1')],
    'VMware Network Adapter VMnet8': [v4('192.168.152.1')],
    'Wi-Fi': [v4('192.168.15.7')],
    'Loopback Pseudo-Interface 1': [v4('127.0.0.1', { internal: true })],
  }), '192.168.15.7');
});

test('Windows cabled "Ethernet" is a physical network', () => {
  const [best] = lanAddresses({ Ethernet: [v4('10.1.1.20')], 'vEthernet (Default Switch)': [v4('172.20.0.1')] });
  assert.equal(best.address, '10.1.1.20');
  assert.equal(best.virtual, false);
});

test('older Node versions report family as the number 4', () => {
  assert.equal(pick({ en0: [{ address: '192.168.1.5', family: 4, internal: false }] }), '192.168.1.5');
});

test('no private network: nothing to pick (server falls back to localhost)', () => {
  assert.equal(pick({ lo0: [v4('127.0.0.1', { internal: true })] }), undefined);
});
