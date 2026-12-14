import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isPrivateOrReservedIp,
  sanitizeFilename,
  validateExternalUrlSyntax,
} from "../src/lib/security/url-validator.ts";
import { classifySourceUrl } from "../src/lib/discovery/source-classifier.ts";

describe("URL & SSRF Security Validation", () => {
  it("allows valid public HTTP/HTTPS URLs", () => {
    const res = validateExternalUrlSyntax(
      "https://www.amazon.ca/stores/AdvancedOrthomolecularResearch/page"
    );
    assert.equal(res.valid, true);
  });

  it("blocks non-HTTP protocols", () => {
    assert.equal(validateExternalUrlSyntax("file:///etc/passwd").valid, false);
    assert.equal(validateExternalUrlSyntax("ftp://example.com/file").valid, false);
  });

  it("blocks localhost and internal hostnames", () => {
    assert.equal(validateExternalUrlSyntax("http://localhost:3000").valid, false);
    assert.equal(validateExternalUrlSyntax("http://127.0.0.1/admin").valid, false);
    assert.equal(
      validateExternalUrlSyntax("http://metadata.google.internal/computeMetadata/v1/").valid,
      false
    );
    assert.equal(validateExternalUrlSyntax("http://service.local/api").valid, false);
  });

  it("detects private and reserved IPv4/IPv6 ranges", () => {
    assert.equal(isPrivateOrReservedIp("10.0.0.5"), true);
    assert.equal(isPrivateOrReservedIp("172.16.5.4"), true);
    assert.equal(isPrivateOrReservedIp("192.168.1.1"), true);
    assert.equal(isPrivateOrReservedIp("169.254.169.254"), true);
    assert.equal(isPrivateOrReservedIp("::1"), true);
    assert.equal(isPrivateOrReservedIp("fe80::1"), true);
    assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);
  });

  it("sanitizes unsafe filenames and path traversal", () => {
    assert.equal(sanitizeFilename("../../etc/passwd"), "etc-passwd");
    assert.equal(sanitizeFilename("Ortho-Adapt Vegan / 90 Caps?.webp"), "Ortho-Adapt-Vegan-90-Caps-.webp");
  });
});

describe("Source Classifier", () => {
  it("classifies Amazon.ca brand store URLs without pretending auto-scraping", () => {
    const res = classifySourceUrl(
      "https://www.amazon.ca/stores/AdvancedOrthomolecularResearch/page"
    );
    assert.equal(res.valid, true);
    assert.equal(res.sourceType, "amazon-store");
    assert.equal(res.marketplace, "amazon.ca");
    assert.equal(res.brandName, "Advanced Orthomolecular Research");
    assert.equal(res.supportsAutomaticDiscovery, false);
  });

  it("classifies Amazon.com product URLs and extracts ASIN", () => {
    const res = classifySourceUrl("https://www.amazon.com/dp/B07XYZ1234");
    assert.equal(res.valid, true);
    assert.equal(res.sourceType, "amazon-product");
    assert.equal(res.marketplace, "amazon.com");
    assert.equal(res.asin, "B07XYZ1234");
    assert.equal(res.supportsAutomaticDiscovery, false);
  });

  it("classifies official brand websites as supporting permitted discovery", () => {
    const res = classifySourceUrl("https://aor.ca/products/ortho-adapt");
    assert.equal(res.valid, true);
    assert.equal(res.sourceType, "brand-website");
    assert.equal(res.supportsAutomaticDiscovery, true);
  });

  it("classifies direct image URLs", () => {
    const res = classifySourceUrl("https://cdn.example.com/bottle-front.webp");
    assert.equal(res.valid, true);
    assert.equal(res.sourceType, "image-urls");
  });
});
