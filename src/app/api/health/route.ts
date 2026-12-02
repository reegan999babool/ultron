import { NextResponse } from "next/server";
import {
  getValidGoogleSession,
  hasCalendarWriteScope,
  isGoogleConfigured,
} from "@/lib/server/google";

export async function GET() {
  const session = await getValidGoogleSession();

  return NextResponse.json({
    ok: true,
    integrations: {
      gemini: Boolean(process.env.GEMINI_API_KEY),
      elevenlabs: Boolean(
        process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_VOICE_ID
      ),
      googleOAuthConfigured: isGoogleConfigured(),
      googleConnected: Boolean(session),
      hasCalendarWrite: hasCalendarWriteScope(session),
      googleUser: session
        ? {
            email: session.email,
            name: session.name,
            picture: session.picture,
          }
        : null,
    },
  });
}
