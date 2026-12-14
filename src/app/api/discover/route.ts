import { NextRequest, NextResponse } from "next/server";
import { classifySourceUrl } from "@/lib/discovery/source-classifier";
import { discoverBrandWebsite } from "@/lib/discovery/website-extractor";
import { assertSafePublicUrl } from "@/lib/security/url-validator";
import type { DiscoveryApiResponse } from "@/types/asset-finder";

export const maxDuration = 15;

export async function POST(req: NextRequest) {
  let body: { url?: unknown };
  try {
    body = (await req.json()) as { url?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
  const classification = classifySourceUrl(rawUrl);

  if (!classification.valid || !classification.normalizedUrl) {
    return NextResponse.json(
      { error: classification.error || "Invalid URL." },
      { status: 400 }
    );
  }

  // SSRF validation before any outbound request or further processing
  try {
    await assertSafePublicUrl(classification.normalizedUrl);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "URL failed security validation.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  // Amazon Brand Store or Amazon Product URL: never scrape or bypass bot protection
  if (
    classification.sourceType === "amazon-store" ||
    classification.sourceType === "amazon-product"
  ) {
    const response: DiscoveryApiResponse = {
      classification,
      status: "restricted",
      message: classification.explanation,
      limitations: [
        "Amazon storefronts and product pages do not provide an unauthenticated public catalog API.",
        "Automated scraping, CAPTCHA solving, or bot-protection bypass is intentionally disabled.",
      ],
      alternatives: [
        "Enter the brand's official website URL to discover publicly available JSON-LD product data.",
        "Import a vendor CSV or Excel spreadsheet containing product details and image URLs.",
        "Upload vendor-provided product images or a ZIP archive directly.",
        "Create a product entry manually with the ASIN and attach images.",
      ],
      products: [],
    };
    return NextResponse.json(response);
  }

  // Direct image URL
  if (classification.sourceType === "image-urls") {
    const response: DiscoveryApiResponse = {
      classification,
      status: "discovered",
      message: "Direct image URL validated. You can preview and attach it to any product.",
      limitations: [],
      alternatives: [],
      products: [],
    };
    return NextResponse.json(response);
  }

  // Official Brand Website
  try {
    const result = await discoverBrandWebsite(
      classification.normalizedUrl,
      classification.brandName || ""
    );

    const response: DiscoveryApiResponse = {
      classification,
      status: result.products.length > 0 ? "discovered" : "partial",
      message: result.message,
      limitations: result.limitations,
      alternatives:
        result.products.length === 0
          ? [
              "Paste a direct product detail page URL from the brand's website.",
              "Paste individual image URLs from the brand's site or vendor portal.",
              "Import a vendor CSV/Excel sheet or upload product images manually.",
            ]
          : [],
      products: result.products,
    };

    return NextResponse.json(response);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to inspect the target website.";
    const response: DiscoveryApiResponse = {
      classification,
      status: "error",
      message: msg,
      limitations: [msg],
      alternatives: [
        "Verify the URL is publicly accessible without login.",
        "Upload vendor-provided images or import a CSV/Excel catalog instead.",
      ],
      products: [],
    };
    return NextResponse.json(response, { status: 200 });
  }
}
