import { NextRequest, NextResponse } from "next/server";
import { generateYouTubeSuggestions } from "@/lib/server/gemini";
import { fetchYouTubeDashboardData, getValidGoogleSession } from "@/lib/server/google";
import type { MemoryItem, YouTubeDashboardData } from "@/lib/types";

export async function POST(req: NextRequest) {
  const session = await getValidGoogleSession();
  if (!session) {
    return NextResponse.json({ error: "Google account not connected." }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      youtube?: YouTubeDashboardData;
      memories?: MemoryItem[];
    };

    const youtube =
      body.youtube || (await fetchYouTubeDashboardData(session.accessToken));
    const memories = Array.isArray(body.memories) ? body.memories : [];

    const suggestions = await generateYouTubeSuggestions({ youtube, memories });
    return NextResponse.json(suggestions);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate YouTube suggestions";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
