import type { SourceClassification } from "@/types/asset-finder";

function humanizeSlug(slug: string): string {
  const spaced = slug
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .trim();
  return spaced || slug;
}

export function classifySourceUrl(rawUrl: string): SourceClassification {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      error: "Please enter a URL.",
      sourceType: "brand-website",
      supportsAutomaticDiscovery: false,
      explanation: "No URL provided.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: "Invalid URL. Include https:// or http://.",
      sourceType: "brand-website",
      supportsAutomaticDiscovery: false,
      explanation: "The URL could not be parsed.",
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      valid: false,
      error: "Only HTTP and HTTPS URLs are supported.",
      sourceType: "brand-website",
      supportsAutomaticDiscovery: false,
      explanation: "Unsupported protocol.",
    };
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname;

  // Amazon.ca and Amazon.com detection
  const isAmazonCa = host === "amazon.ca" || host.endsWith(".amazon.ca");
  const isAmazonCom = host === "amazon.com" || host.endsWith(".amazon.com");

  if (isAmazonCa || isAmazonCom) {
    const marketplace = isAmazonCa ? "amazon.ca" : "amazon.com";

    // Check for Amazon Brand Storefront: /stores/<BrandSlug>/...
    const storeMatch = path.match(/\/stores\/([^/]+)/i);
    if (storeMatch) {
      const brandName = humanizeSlug(decodeURIComponent(storeMatch[1]));
      return {
        valid: true,
        normalizedUrl: parsed.toString(),
        sourceType: "amazon-store",
        marketplace,
        brandName,
        supportsAutomaticDiscovery: false,
        explanation:
          `Identified an ${marketplace} brand storefront for "${brandName}". ` +
          "Amazon storefronts do not expose an unauthenticated public catalog API, and automated scraping or bypassing bot protection is not permitted. " +
          "Use the official brand website URL if available, or add products via vendor CSV/Excel, ZIP upload, image URLs, or manual entry.",
      };
    }

    // Check for individual Amazon product URL: /dp/ASIN or /gp/product/ASIN
    const asinMatch = path.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
    const asin = asinMatch ? asinMatch[1].toUpperCase() : undefined;
    return {
      valid: true,
      normalizedUrl: parsed.toString(),
      sourceType: "amazon-product",
      marketplace,
      asin,
      supportsAutomaticDiscovery: false,
      explanation:
        `Identified an ${marketplace} product URL` +
        (asin ? ` (ASIN: ${asin})` : "") +
        ". Direct Amazon product scraping without authorized API access is not supported. " +
        "You can create a product record with this ASIN and source URL, then attach vendor-supplied images, paste image URLs, or enter the official brand website.",
    };
  }

  // Direct image URL detection
  if (/\.(jpe?g|png|webp)(\?.*)?$/i.test(path)) {
    return {
      valid: true,
      normalizedUrl: parsed.toString(),
      sourceType: "image-urls",
      supportsAutomaticDiscovery: true,
      explanation: "Identified a direct image URL ready for preview and import.",
    };
  }

  // Official brand website
  const brandGuess = humanizeSlug(
    host.replace(/^www\./, "").split(".")[0] || host
  );
  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    sourceType: "brand-website",
    brandName: brandGuess,
    supportsAutomaticDiscovery: true,
    explanation:
      "Identified an official brand or product website. Discovery will check robots.txt and extract publicly available JSON-LD, OpenGraph, and product image metadata.",
  };
}
