import { NextRequest, NextResponse } from "next/server";
import {
  exchangeCodeForSession,
  GOOGLE_COOKIE_NAME,
  GOOGLE_STATE_COOKIE,
} from "@/lib/server/google";
import { encryptJson } from "@/lib/server/crypto";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const stateRaw = req.nextUrl.searchParams.get("state");
  const oauthError = req.nextUrl.searchParams.get("error");

  if (oauthError) {
    return NextResponse.redirect(
      new URL(`/brief?error=${encodeURIComponent(oauthError)}`, req.url)
    );
  }

  if (!code || !stateRaw) {
    return NextResponse.redirect(new URL("/brief?error=missing_code", req.url));
  }

  let parsedState: { nonce?: string; returnTo?: string } = {};
  try {
    parsedState = JSON.parse(
      Buffer.from(stateRaw, "base64url").toString("utf8")
    ) as { nonce?: string; returnTo?: string };
  } catch {
    return NextResponse.redirect(new URL("/brief?error=invalid_state", req.url));
  }

  const expectedNonce = req.cookies.get(GOOGLE_STATE_COOKIE)?.value;
  if (!expectedNonce || parsedState.nonce !== expectedNonce) {
    return NextResponse.redirect(new URL("/brief?error=state_mismatch", req.url));
  }

  const safeReturnTo =
    parsedState.returnTo && parsedState.returnTo.startsWith("/")
      ? parsedState.returnTo
      : "/brief";

  try {
    const session = await exchangeCodeForSession(code, req.nextUrl.origin);
    const res = NextResponse.redirect(
      new URL(`${safeReturnTo}?connected=1`, req.url)
    );
    res.cookies.delete(GOOGLE_STATE_COOKIE);
    res.cookies.set(GOOGLE_COOKIE_NAME, encryptJson(session), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "oauth_failed";
    return NextResponse.redirect(
      new URL(`/brief?error=${encodeURIComponent(msg)}`, req.url)
    );
  }
}
