import { NextResponse } from "next/server";
import { GOOGLE_COOKIE_NAME } from "@/lib/server/google";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(GOOGLE_COOKIE_NAME);
  return res;
}
