import net from "node:net";
import dns from "node:dns/promises";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata",
]);

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return -1;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();

  // Strip IPv6 zone index if present
  const zoneIdx = normalized.indexOf("%");
  const cleanIp = zoneIdx >= 0 ? normalized.slice(0, zoneIdx) : normalized;

  if (net.isIPv4(cleanIp)) {
    const val = ipv4ToInt(cleanIp);
    if (val < 0) return true;
    const inRange = (start: string, maskBits: number) => {
      const startInt = ipv4ToInt(start);
      const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
      return (val & mask) === (startInt & mask);
    };
    return (
      inRange("0.0.0.0", 8) || // "This" network
      inRange("10.0.0.0", 8) || // Private RFC1918
      inRange("100.64.0.0", 10) || // CGNAT RFC6598
      inRange("127.0.0.0", 8) || // Loopback
      inRange("169.254.0.0", 16) || // Link-local / cloud metadata
      inRange("172.16.0.0", 12) || // Private RFC1918
      inRange("192.0.0.0", 24) || // IETF protocol assignments
      inRange("192.0.2.0", 24) || // TEST-NET-1
      inRange("192.168.0.0", 16) || // Private RFC1918
      inRange("198.18.0.0", 15) || // Benchmarking
      inRange("198.51.100.0", 24) || // TEST-NET-2
      inRange("203.0.113.0", 24) || // TEST-NET-3
      inRange("224.0.0.0", 4) || // Multicast
      inRange("240.0.0.0", 4) // Reserved / broadcast
    );
  }

  if (net.isIPv6(cleanIp)) {
    if (
      cleanIp === "::" ||
      cleanIp === "::1" ||
      cleanIp.startsWith("fe80:") || // Link-local
      cleanIp.startsWith("fc") || // Unique local fc00::/7
      cleanIp.startsWith("fd") || // Unique local fc00::/7
      cleanIp.startsWith("ff") // Multicast
    ) {
      return true;
    }
    // IPv4-mapped IPv6 ::ffff:a.b.c.d
    if (cleanIp.startsWith("::ffff:")) {
      const mapped = cleanIp.slice(7);
      if (net.isIPv4(mapped)) {
        return isPrivateOrReservedIp(mapped);
      }
    }
    return false;
  }

  return true;
}

export function validateExternalUrlSyntax(rawUrl: string): {
  valid: boolean;
  url?: URL;
  error?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: "URL is required." };
  }
  if (trimmed.length > 2048) {
    return { valid: false, error: "URL exceeds maximum allowed length (2048 characters)." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: "Invalid URL format. Include https:// or http://." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { valid: false, error: "Only HTTP and HTTPS URLs are allowed." };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: "URLs containing credentials are not allowed." };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host) {
    return { valid: false, error: "URL must include a valid hostname." };
  }

  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost") ||
    host.endsWith(".arpa")
  ) {
    return { valid: false, error: "Local and internal network hostnames are blocked." };
  }

  // Strip brackets for IPv6 literals
  const unbracketed = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  if (net.isIP(unbracketed) && isPrivateOrReservedIp(unbracketed)) {
    return { valid: false, error: "Private, loopback, and reserved IP addresses are blocked." };
  }

  return { valid: true, url: parsed };
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  const check = validateExternalUrlSyntax(rawUrl);
  if (!check.valid || !check.url) {
    throw new Error(check.error || "Invalid URL.");
  }

  const host = check.url.hostname;
  const unbracketed = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;

  if (net.isIP(unbracketed)) {
    if (isPrivateOrReservedIp(unbracketed)) {
      throw new Error("Target IP address is private or reserved.");
    }
    return check.url;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(host, { all: true });
  } catch {
    throw new Error(`Unable to resolve hostname: ${host}`);
  }

  if (!records.length) {
    throw new Error(`No DNS records found for hostname: ${host}`);
  }

  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error("Hostname resolves to a private or reserved IP address.");
    }
  }

  return check.url;
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  accept?: string;
}

export async function safeFetchText(
  rawUrl: string,
  options: SafeFetchOptions = {}
): Promise<{ finalUrl: string; status: number; contentType: string; text: string }> {
  const { finalUrl, response } = await safeFetchResponse(rawUrl, options);
  const contentType = response.headers.get("content-type") || "";
  const buffer = await readBoundedBody(response, options.maxBytes ?? 2 * 1024 * 1024);
  const text = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
  return { finalUrl, status: response.status, contentType, text };
}

export async function safeFetchBytes(
  rawUrl: string,
  options: SafeFetchOptions = {}
): Promise<{ finalUrl: string; status: number; contentType: string; bytes: Uint8Array }> {
  const { finalUrl, response } = await safeFetchResponse(rawUrl, options);
  const contentType = response.headers.get("content-type") || "";
  const bytes = await readBoundedBody(response, options.maxBytes ?? 10 * 1024 * 1024);
  return { finalUrl, status: response.status, contentType, bytes };
}

async function safeFetchResponse(
  rawUrl: string,
  options: SafeFetchOptions
): Promise<{ finalUrl: string; response: Response }> {
  const maxRedirects = options.maxRedirects ?? 3;
  const timeoutMs = options.timeoutMs ?? 8000;
  let currentUrl = (await assertSafePublicUrl(rawUrl)).toString();

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const response = await fetch(currentUrl, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "User-Agent": "BrandAssetFinder/1.0 (+https://vercel.com)",
        Accept: options.accept || "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        throw new Error(`Redirect response (${response.status}) missing Location header.`);
      }
      if (hop === maxRedirects) {
        throw new Error("Too many redirects while fetching external URL.");
      }
      const resolvedNext = new URL(location, currentUrl).toString();
      currentUrl = (await assertSafePublicUrl(resolvedNext)).toString();
      continue;
    }

    return { finalUrl: currentUrl, response };
  }

  throw new Error("Exceeded maximum redirects.");
}

async function readBoundedBody(response: Response, maxBytes: number): Promise<Uint8Array> {
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number.parseInt(contentLengthHeader, 10);
    if (!Number.isNaN(declared) && declared > maxBytes) {
      throw new Error(`Response size (${declared} bytes) exceeds limit (${maxBytes} bytes).`);
    }
  }

  if (!response.body) {
    return new Uint8Array(0);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error(`Response body exceeded ${maxBytes} bytes limit.`);
    }
    chunks.push(value);
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

export function sanitizeFilename(name: string, fallback = "asset"): string {
  const cleaned = name
    .replace(/[/\\?%*:|"<>]/g, "-")
    .replace(/\.\.+/g, "-")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100);

  return cleaned || fallback;
}
