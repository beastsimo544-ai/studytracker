import { NextResponse, type NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
};

const HEADER_CANDIDATES = [
  "x-vercel-ip-country",
  "cf-ipcountry",
  "cloudfront-viewer-country",
  "x-country-code",
];

const PLACEHOLDERS = new Set(["XX", "T1", "ZZ"]);

function detectCountry(request: NextRequest): string | null {
  for (const name of HEADER_CANDIDATES) {
    const raw = (request.headers.get(name) || "").trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(raw) && !PLACEHOLDERS.has(raw)) {
      return raw;
    }
  }
  return null;
}

export async function GET(request: NextRequest) {
  return NextResponse.json(
    { countryCode: detectCountry(request) },
    { headers: CORS_HEADERS }
  );
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}
