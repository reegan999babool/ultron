import { NextRequest, NextResponse } from "next/server";
import { generateMorningBrief } from "@/lib/server/gemini";
import {
  fetchTodayCalendarEvents,
  fetchYouTubeDashboardData,
  getValidGoogleSession,
} from "@/lib/server/google";
import type { MemoryItem } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      watchlist?: string[];
      memories?: MemoryItem[];
      timeZone?: string;
      localDateLabel?: string;
    };

    const timeZone = body.timeZone || "Asia/Kolkata";
    const localDateLabel =
      body.localDateLabel ||
      new Date().toLocaleDateString("en-IN", {
        timeZone,
        weekday: "long",
        day: "numeric",
        month: "short",
        year: "numeric",
      });

    const watchlist = Array.isArray(body.watchlist) ? body.watchlist : [];
    const memories = Array.isArray(body.memories) ? body.memories : [];

    const session = await getValidGoogleSession();
    let events: Awaited<ReturnType<typeof fetchTodayCalendarEvents>> = [];
    let youtube: Awaited<ReturnType<typeof fetchYouTubeDashboardData>> | null = null;

    if (session) {
      const [calRes, ytRes] = await Promise.allSettled([
        fetchTodayCalendarEvents(session.accessToken, timeZone),
        fetchYouTubeDashboardData(session.accessToken),
      ]);
      if (calRes.status === "fulfilled") events = calRes.value;
      if (ytRes.status === "fulfilled") youtube = ytRes.value;
    }

    const brief = await generateMorningBrief({
      watchlist,
      events,
      youtube,
      memories,
      localDateLabel,
    });

    return NextResponse.json({
      brief,
      events,
      youtube,
      googleConnected: Boolean(session),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate Morning Brief";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
