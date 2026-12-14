import type { DiscoveredProductPayload } from "@/types/asset-finder";
import { safeFetchText, validateExternalUrlSyntax } from "@/lib/security/url-validator";

interface RobotsPolicy {
  disallowedPaths: string[];
  sitemaps: string[];
}

function parseRobotsTxt(content: string): RobotsPolicy {
  const disallowedPaths: string[] = [];
  const sitemaps: string[] = [];
  let activeWildcard = false;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.split("#")[0].trim();
    if (!line) continue;

    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;

    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (key === "user-agent") {
      activeWildcard = value === "*";
    } else if (key === "disallow" && activeWildcard && value) {
      disallowedPaths.push(value);
    } else if (key === "sitemap" && value) {
      sitemaps.push(value);
    }
  }

  return { disallowedPaths, sitemaps };
}

function isPathAllowedByRobots(pathname: string, disallowedPaths: string[]): boolean {
  for (const rule of disallowedPaths) {
    if (rule === "/") return false;
    if (rule && pathname.startsWith(rule)) return false;
  }
  return true;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractMetaContent(html: string, attrName: string, attrValue: string): string {
  const pattern1 = new RegExp(
    `<meta[^>]*${attrName}=["']${attrValue}["'][^>]*content=["']([^"']*)["'][^>]*>`,
    "i"
  );
  const pattern2 = new RegExp(
    `<meta[^>]*content=["']([^"']*)["'][^>]*${attrName}=["']${attrValue}["'][^>]*>`,
    "i"
  );
  const match = html.match(pattern1) || html.match(pattern2);
  return match ? decodeHtmlEntities(match[1]) : "";
}

function resolveHttpUrl(candidate: string, baseUrl: string): string | null {
  if (!candidate || candidate.startsWith("data:") || candidate.startsWith("javascript:")) {
    return null;
  }
  try {
    const resolved = new URL(candidate, baseUrl).toString();
    const check = validateExternalUrlSyntax(resolved);
    return check.valid ? resolved : null;
  } catch {
    return null;
  }
}

function collectJsonLdNodes(html: string): Record<string, unknown>[] {
  const nodes: Record<string, unknown>[] = [];
  const scriptRegex =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as unknown;
      const queue: unknown[] = Array.isArray(parsed) ? [...parsed] : [parsed];
      while (queue.length > 0) {
        const item = queue.shift();
        if (!item || typeof item !== "object") continue;
        const record = item as Record<string, unknown>;
        if (Array.isArray(record["@graph"])) {
          queue.push(...(record["@graph"] as unknown[]));
        }
        nodes.push(record);
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return nodes;
}

function isProductType(typeValue: unknown): boolean {
  if (typeof typeValue === "string") {
    return typeValue.toLowerCase() === "product";
  }
  if (Array.isArray(typeValue)) {
    return typeValue.some((t) => typeof t === "string" && t.toLowerCase() === "product");
  }
  return false;
}

function extractImageUrlsFromUnknown(val: unknown, baseUrl: string): string[] {
  const urls: string[] = [];
  if (typeof val === "string") {
    const resolved = resolveHttpUrl(val, baseUrl);
    if (resolved) urls.push(resolved);
  } else if (Array.isArray(val)) {
    for (const item of val) {
      urls.push(...extractImageUrlsFromUnknown(item, baseUrl));
    }
  } else if (val && typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if (typeof obj.url === "string") {
      const resolved = resolveHttpUrl(obj.url, baseUrl);
      if (resolved) urls.push(resolved);
    }
    if (typeof obj.contentUrl === "string") {
      const resolved = resolveHttpUrl(obj.contentUrl, baseUrl);
      if (resolved) urls.push(resolved);
    }
  }
  return urls;
}

function extractProductFromHtml(
  html: string,
  pageUrl: string,
  fallbackBrand: string
): { product: DiscoveredProductPayload | null; candidateLinks: string[] } {
  const nodes = collectJsonLdNodes(html);
  const productNodes = nodes.filter((n) => isProductType(n["@type"]));

  const imageSet = new Set<string>();
  const ogImage = extractMetaContent(html, "property", "og:image");
  if (ogImage) {
    const resolved = resolveHttpUrl(ogImage, pageUrl);
    if (resolved) imageSet.add(resolved);
  }

  // Extract <img> tags as supplementary product images (filter obvious icons/svgs)
  const imgRegex = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi;
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imgRegex.exec(html)) !== null && imageSet.size < 20) {
    const src = imgMatch[1];
    if (!src || /\.svg(\?|$)/i.test(src) || /sprite|logo|icon|favicon|pixel/i.test(src)) {
      continue;
    }
    const resolved = resolveHttpUrl(src, pageUrl);
    if (resolved) imageSet.add(resolved);
  }

  // Candidate product links for collection/storefront pages
  const candidateLinks = new Set<string>();
  const origin = new URL(pageUrl).origin;
  const linkRegex = /<a[^>]+href=["']([^"']+)["'][^>]*>/gi;
  let linkMatch: RegExpExecArray | null;
  while ((linkMatch = linkRegex.exec(html)) !== null && candidateLinks.size < 25) {
    const href = linkMatch[1];
    const resolved = resolveHttpUrl(href, pageUrl);
    if (!resolved || !resolved.startsWith(origin)) continue;
    if (/\/(product|products|item|shop|supplement|catalog)\//i.test(resolved)) {
      candidateLinks.add(resolved);
    }
  }

  if (productNodes.length > 0) {
    const node = productNodes[0];
    const name = typeof node.name === "string" ? decodeHtmlEntities(node.name) : "";
    let brand = fallbackBrand;
    if (typeof node.brand === "string") {
      brand = decodeHtmlEntities(node.brand);
    } else if (node.brand && typeof node.brand === "object") {
      const bName = (node.brand as Record<string, unknown>).name;
      if (typeof bName === "string") brand = decodeHtmlEntities(bName);
    }

    const description =
      typeof node.description === "string" ? decodeHtmlEntities(node.description) : "";
    const sku = typeof node.sku === "string" ? node.sku.trim() : "";
    const upc =
      typeof node.gtin12 === "string"
        ? node.gtin12
        : typeof node.gtin13 === "string"
        ? node.gtin13
        : typeof node.gtin === "string"
        ? node.gtin
        : "";

    for (const imgUrl of extractImageUrlsFromUnknown(node.image, pageUrl)) {
      imageSet.add(imgUrl);
    }

    if (name) {
      return {
        product: {
          name,
          brand,
          sku: sku || undefined,
          upc: upc || undefined,
          sourceUrl: pageUrl,
          description: {
            productName: name,
            brand,
            fullDescription: description,
            shortDescription: description.slice(0, 240),
          },
          imageUrls: Array.from(imageSet),
        },
        candidateLinks: Array.from(candidateLinks),
      };
    }
  }

  // Fallback to OpenGraph / Title if page looks like a product page
  const ogType = extractMetaContent(html, "property", "og:type").toLowerCase();
  const ogTitle = extractMetaContent(html, "property", "og:title");
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = ogTitle || (titleMatch ? decodeHtmlEntities(titleMatch[1]) : "");
  const metaDesc =
    extractMetaContent(html, "property", "og:description") ||
    extractMetaContent(html, "name", "description");

  const looksLikeProduct =
    ogType.includes("product") ||
    /\/(product|products|item)\//i.test(new URL(pageUrl).pathname);

  if (looksLikeProduct && pageTitle) {
    return {
      product: {
        name: pageTitle,
        brand: fallbackBrand,
        sourceUrl: pageUrl,
        description: {
          productName: pageTitle,
          brand: fallbackBrand,
          fullDescription: metaDesc,
          shortDescription: metaDesc.slice(0, 240),
        },
        imageUrls: Array.from(imageSet),
      },
      candidateLinks: Array.from(candidateLinks),
    };
  }

  return { product: null, candidateLinks: Array.from(candidateLinks) };
}

function extractProductUrlsFromSitemap(xml: string, origin: string): string[] {
  const urls: string[] = [];
  const locRegex = /<loc>([^<]+)<\/loc>/gi;
  let match: RegExpExecArray | null;
  while ((match = locRegex.exec(xml)) !== null && urls.length < 30) {
    const loc = decodeHtmlEntities(match[1]);
    if (!loc.startsWith(origin)) continue;
    if (/\/(product|products|shop|item)\//i.test(loc)) {
      urls.push(loc);
    }
  }
  return urls;
}

export async function discoverBrandWebsite(
  targetUrl: string,
  brandHint: string
): Promise<{
  products: DiscoveredProductPayload[];
  limitations: string[];
  message: string;
}> {
  const parsed = new URL(targetUrl);
  const origin = parsed.origin;
  const limitations: string[] = [];

  // 1. Check robots.txt
  let policy: RobotsPolicy = { disallowedPaths: [], sitemaps: [] };
  try {
    const robots = await safeFetchText(`${origin}/robots.txt`, {
      timeoutMs: 4000,
      maxBytes: 256 * 1024,
      accept: "text/plain,*/*",
    });
    if (robots.status >= 200 && robots.status < 300) {
      policy = parseRobotsTxt(robots.text);
    }
  } catch {
    // No robots.txt or unreachable; proceed cautiously
  }

  if (!isPathAllowedByRobots(parsed.pathname, policy.disallowedPaths)) {
    return {
      products: [],
      limitations: [
        `The site's robots.txt disallows automated access to ${parsed.pathname}.`,
      ],
      message:
        "Discovery stopped to respect the website's robots.txt policy. Please upload vendor-provided assets or enter product details manually.",
    };
  }

  // 2. Fetch the target page
  const pageRes = await safeFetchText(targetUrl, {
    timeoutMs: 8000,
    maxBytes: 2 * 1024 * 1024,
  });

  if (pageRes.status === 401 || pageRes.status === 403 || pageRes.status === 429) {
    return {
      products: [],
      limitations: [
        `Target website returned HTTP ${pageRes.status} (access restricted or rate-limited).`,
      ],
      message:
        "The website blocked automated retrieval. Use manual product entry, vendor CSV/Excel import, or image uploads instead.",
    };
  }

  if (pageRes.status < 200 || pageRes.status >= 400) {
    return {
      products: [],
      limitations: [`Target website returned HTTP ${pageRes.status}.`],
      message: `Unable to retrieve page (HTTP ${pageRes.status}).`,
    };
  }

  const products: DiscoveredProductPayload[] = [];
  const visited = new Set<string>([pageRes.finalUrl]);

  const primary = extractProductFromHtml(pageRes.text, pageRes.finalUrl, brandHint);
  if (primary.product) {
    products.push(primary.product);
  }

  // 3. If no single product was found, try up to 6 discovered product links or sitemap product URLs
  const candidateQueue = [...primary.candidateLinks];

  if (products.length === 0 && candidateQueue.length === 0) {
    const sitemapUrl = policy.sitemaps[0] || `${origin}/sitemap.xml`;
    try {
      const sitemapRes = await safeFetchText(sitemapUrl, {
        timeoutMs: 5000,
        maxBytes: 1024 * 1024,
        accept: "application/xml,text/xml,*/*",
      });
      if (sitemapRes.status >= 200 && sitemapRes.status < 300) {
        for (const u of extractProductUrlsFromSitemap(sitemapRes.text, origin)) {
          if (!candidateQueue.includes(u)) candidateQueue.push(u);
        }
      }
    } catch {
      // Sitemap optional
    }
  }

  const maxFollowUpPages = 6;
  let fetchedCount = 0;
  for (const candidate of candidateQueue) {
    if (fetchedCount >= maxFollowUpPages) break;
    if (visited.has(candidate)) continue;
    visited.add(candidate);

    try {
      const candidatePath = new URL(candidate).pathname;
      if (!isPathAllowedByRobots(candidatePath, policy.disallowedPaths)) continue;

      fetchedCount += 1;
      const subRes = await safeFetchText(candidate, {
        timeoutMs: 6000,
        maxBytes: 1.5 * 1024 * 1024,
      });
      if (subRes.status >= 200 && subRes.status < 300) {
        const extracted = extractProductFromHtml(subRes.text, subRes.finalUrl, brandHint);
        if (extracted.product) {
          products.push(extracted.product);
        }
      }
    } catch {
      // Skip individual failed product pages
    }
  }

  if (candidateQueue.length > maxFollowUpPages) {
    limitations.push(
      `Found ${candidateQueue.length} candidate product links; inspected the first ${maxFollowUpPages} to keep discovery fast and within serverless limits. You can add additional product URLs directly.`
    );
  }

  if (products.length === 0) {
    limitations.push(
      "No structured JSON-LD Product metadata or OpenGraph product tags were detected on the accessible HTML (the site may render its catalog client-side with JavaScript)."
    );
  }

  return {
    products,
    limitations,
    message:
      products.length > 0
        ? `Discovered ${products.length} product(s) from ${parsed.hostname}.`
        : `Inspected ${parsed.hostname} but no structured product metadata was found.`,
  };
}
