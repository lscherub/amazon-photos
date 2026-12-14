import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { safeFetchBytes } from "@/lib/security/url-validator";

export const maxDuration = 15;

const ALLOWED_IMAGE_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(req: NextRequest) {
  let body: { url?: unknown };
  try {
    body = (await req.json()) as { url?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
  if (!rawUrl) {
    return NextResponse.json({ error: "Image URL is required." }, { status: 400 });
  }

  try {
    const fetched = await safeFetchBytes(rawUrl, {
      timeoutMs: 8000,
      maxBytes: MAX_IMAGE_BYTES,
      accept: "image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5",
    });

    if (fetched.status < 200 || fetched.status >= 300) {
      return NextResponse.json(
        { error: `Image host returned HTTP ${fetched.status}.` },
        { status: 422 }
      );
    }

    const baseMime = fetched.contentType.split(";")[0].trim().toLowerCase();
    if (baseMime && !ALLOWED_IMAGE_MIME.has(baseMime) && !baseMime.startsWith("image/")) {
      return NextResponse.json(
        { error: `Unsupported content type: ${baseMime || "unknown"}.` },
        { status: 415 }
      );
    }

    // Validate actual image bytes and extract dimensions using sharp
    const metadata = await sharp(Buffer.from(fetched.bytes)).metadata();
    if (!metadata.format || !metadata.width || !metadata.height) {
      return NextResponse.json(
        { error: "Fetched file is not a valid raster image." },
        { status: 422 }
      );
    }

    const mimeOut =
      metadata.format === "jpeg"
        ? "image/jpeg"
        : metadata.format === "png"
        ? "image/png"
        : metadata.format === "webp"
        ? "image/webp"
        : metadata.format === "gif"
        ? "image/gif"
        : "application/octet-stream";

    return new NextResponse(Buffer.from(fetched.bytes), {
      status: 200,
      headers: {
        "Content-Type": mimeOut,
        "Cache-Control": "no-store",
        "X-Image-Width": String(metadata.width),
        "X-Image-Height": String(metadata.height),
        "X-Image-Format": metadata.format,
        "X-Image-Bytes": String(fetched.bytes.byteLength),
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch external image.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
