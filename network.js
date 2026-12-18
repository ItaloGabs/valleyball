// Escolha do IP da rede local que vai no QR. A máquina costuma ter mais de uma
// rede (Wi-Fi, cabo, VPN, Docker, máquinas virtuais...); o celular no Wi-Fi só
// alcança a de verdade, então as virtuais ficam por último.
import { networkInterfaces } from 'node:os';

// Interfaces virtuais por sistema:
//   Linux:   tun/tap/wg (VPN), docker0, br-*, veth*, virbr* (libvirt), vboxnet, vmnet, zt (ZeroTier), tailscale
//   macOS:   utun* (VPN, Retransmissão Privada do iCloud), bridge* (Compartilhamento de Internet, VMs),
//            awdl*/llw* (AirDrop), anpi*, ap1, gif/stf (túneis), vnic* (Parallels)
//   Windows: "vEthernet (WSL/Hyper-V)", "VirtualBox Host-Only", "VMware Network Adapter",
//            "Npcap Loopback", "Bluetooth", OpenVPN/WireGuard "TAP-Windows"
const VIRTUAL = /^(lo|tun|tap|wg|ppp|docker|br-|veth|virbr|vboxnet|vmnet|zt|tailscale|utun|bridge|awdl|llw|anpi|ap\d|gif|stf|vnic)|vEthernet|VirtualBox|VMware|Hyper-V|Loopback|Bluetooth|TAP-|WireGuard|OpenVPN|Tailscale|ZeroTier/i;
// Placas físicas: Linux (wlan0, wlp2s0, eth0, enp3s0), macOS (en0, en1), Windows ("Wi-Fi", "Ethernet")
const PHYSICAL = /^(wl|wi|en|eth)/i;
const PRIVATE = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;

/** IPs privados da máquina, do mais provável (Wi-Fi/cabo, 192.168.x) ao menos provável (VPN/virtual). */
export function lanAddresses(interfaces = networkInterfaces()) {
  const found = [];
  for (const [name, entries] of Object.entries(interfaces)) {
    for (const entry of entries || []) {
      // `family` é 'IPv4' nas versões atuais do Node e 4 em algumas antigas
      if ((entry.family !== 'IPv4' && entry.family !== 4) || entry.internal || !PRIVATE.test(entry.address)) continue;
      const virtual = VIRTUAL.test(name);
      const score = (virtual ? 100 : 0) + (PHYSICAL.test(name) ? 0 : 10) + (entry.address.startsWith('192.168.') ? 0 : 1);
      found.push({ name, address: entry.address, virtual, score });
    }
  }
  return found.sort((a, b) => a.score - b.score);
}
