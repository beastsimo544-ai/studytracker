import { NextResponse } from "next/server";
import { createPaddlePortalSession } from "@/lib/paddle-server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  getSupabaseAdmin,
  verifySupabaseAccessToken,
} from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`paddle:portal:ip:${ip}`, {
    limit: 10,
    windowMs: 60_000,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSeconds) },
      }
    );
  }

  const authHeader = req.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim() || "";

  if (!token) {
    return NextResponse.json(
      { error: "Missing authorization token." },
      { status: 401 }
    );
  }

  const user = await verifySupabaseAccessToken(token);
  if (!user) {
    return NextResponse.json(
      { error: "Invalid or expired session." },
      { status: 401 }
    );
  }

  const userLimit = checkRateLimit(`paddle:portal:user:${user.id}`, {
    limit: 6,
    windowMs: 60_000,
  });
  if (!userLimit.allowed) {
    return NextResponse.json(
      { error: "Too many portal requests. Please wait a minute." },
      {
        status: 429,
        headers: { "Retry-After": String(userLimit.retryAfterSeconds) },
      }
    );
  }

  try {
    const admin = getSupabaseAdmin();
    const { data: profile, error } = await admin
      .from("profiles")
      .select("paddle_customer_id, paddle_subscription_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: `Could not load billing profile: ${error.message}` },
        { status: 500 }
      );
    }

    const customerId =
      typeof profile?.paddle_customer_id === "string"
        ? profile.paddle_customer_id.trim()
        : "";

    if (!customerId) {
      return NextResponse.json(
        { error: "No Paddle billing account found for this user yet." },
        { status: 404 }
      );
    }

    const subscriptionId =
      typeof profile?.paddle_subscription_id === "string"
        ? profile.paddle_subscription_id.trim()
        : null;

    const session = await createPaddlePortalSession(customerId, subscriptionId);

    return NextResponse.json({
      url: session.overviewUrl,
      cancelUrl: session.cancelUrl,
      updatePaymentMethodUrl: session.updatePaymentMethodUrl,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Unable to create Paddle customer portal session.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
