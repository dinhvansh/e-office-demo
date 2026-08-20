import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

const blockedIpv6 = new BlockList();
for (const [network, prefix] of [
  ["::", 96], // IPv4-compatible and other IPv4-embedded literal forms
  ["::ffff:0:0", 96],
  ["64:ff9b:1::", 48], // local-use NAT64 translation
  ["100::", 64], // discard-only
  ["2001::", 23], // special-purpose IETF assignments
  ["2001:db8::", 32], // documentation
  ["2002::", 16], // deprecated 6to4 can embed a private IPv4 destination
  ["3fff::", 20], // documentation
  ["5f00::", 16], // segment-routing SIDs
  ["fc00::", 7], // unique local
  ["fe80::", 10], // link local
  ["fec0::", 10], // deprecated site local
  ["ff00::", 8], // multicast
] as const) blockedIpv6.addSubnet(network, prefix, "ipv6");

function isBlockedIpv4(address: string): boolean {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b] = parts;
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 0)
    || (a === 192 && b === 2)
    || (a === 192 && b === 88 && parts[2] === 99)
    || (a === 192 && b === 168)
    || (a === 198 && (b === 18 || b === 19))
    || (a === 198 && b === 51 && parts[2] === 100)
    || (a === 203 && b === 0 && parts[2] === 113);
}

function isBlockedIp(address: string): boolean {
  if (isIP(address) === 4) return isBlockedIpv4(address);
  if (isIP(address) === 6) {
    const normalized = address.toLowerCase();
    return blockedIpv6.check(normalized, "ipv6");
  }
  return true;
}

export type SafeWebhookTarget = {
  url: URL;
  address: string;
  family: 4 | 6;
};

export class WebhookUrlSafetyError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = "WebhookUrlSafetyError";
  }
}

export async function resolveSafeWebhookUrl(value: string): Promise<SafeWebhookTarget> {
  let url: URL;
  try { url = new URL(value); } catch { throw new WebhookUrlSafetyError("Invalid webhook URL", "WEBHOOK_URL_INVALID"); }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new WebhookUrlSafetyError("Webhook URL must use HTTP or HTTPS", "WEBHOOK_URL_PROTOCOL_BLOCKED");
  if (url.username || url.password) throw new WebhookUrlSafetyError("Webhook URL must not contain credentials", "WEBHOOK_URL_CREDENTIALS_BLOCKED");
  const hostname = url.hostname.startsWith("[") && url.hostname.endsWith("]")
    ? url.hostname.slice(1, -1)
    : url.hostname;
  const addresses = isIP(hostname)
    ? [{ address: hostname, family: isIP(hostname) as 4 | 6 }]
    : await lookup(hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => isBlockedIp(address))) {
    throw new WebhookUrlSafetyError("Webhook URL resolves to a blocked network address", "WEBHOOK_URL_NETWORK_BLOCKED");
  }
  const selected = addresses[0];
  return { url, address: selected.address, family: selected.family as 4 | 6 };
}

export async function assertSafeWebhookUrl(value: string): Promise<void> {
  await resolveSafeWebhookUrl(value);
}
