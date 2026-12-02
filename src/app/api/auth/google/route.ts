import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  buildGoogleAuthUrl,
  GOOGLE_STATE_COOKIE,
  isGoogleConfigured,
} from "@/lib/server/google";

export async function GET(req: NextRequest) {
  if (!isGoogleConfigured()) {
    return NextResponse.redirect(
      new URL("/brief?error=google_not_configured", req.url)
    );
  }

  const mode = req.nextUrl.searchParams.get("mode");
  const returnTo = req.nextUrl.searchParams.get("returnTo") || "/brief";
  const includeCalendarWrite = mode === "write";

  const nonce = crypto.randomBytes(16).toString("hex");
  const statePayload = Buffer.from(
    JSON.stringify({ nonce, returnTo }),
    "utf8"
  ).toString("base64url");

  const authUrl = buildGoogleAuthUrl({
    origin: req.nextUrl.origin,
    state: statePayload,
    includeCalendarWrite,
  });

  const res = NextResponse.redirect(authUrl);
  res.cookies.set(GOOGLE_STATE_COOKIE, nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return res;
}
