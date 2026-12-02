import { NextRequest, NextResponse } from "next/server";
import {
  createCalendarEvent,
  fetchTodayCalendarEvents,
  getValidGoogleSession,
  hasCalendarWriteScope,
} from "@/lib/server/google";

export async function GET(req: NextRequest) {
  const session = await getValidGoogleSession();
  if (!session) {
    return NextResponse.json({ error: "Google account not connected." }, { status: 401 });
  }

  const timeZone = req.nextUrl.searchParams.get("timeZone") || "Asia/Kolkata";
  try {
    const events = await fetchTodayCalendarEvents(session.accessToken, timeZone);
    return NextResponse.json({
      events,
      hasCalendarWrite: hasCalendarWriteScope(session),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch calendar events";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getValidGoogleSession();
  if (!session) {
    return NextResponse.json({ error: "Google account not connected." }, { status: 401 });
  }

  if (!hasCalendarWriteScope(session)) {
    return NextResponse.json(
      { error: "Calendar write scope not granted yet.", code: "NEEDS_WRITE_SCOPE" },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as {
      summary?: string;
      startIso?: string;
      endIso?: string;
      description?: string;
      timeZone?: string;
    };

    if (!body.summary?.trim() || !body.startIso) {
      return NextResponse.json(
        { error: "summary and startIso are required." },
        { status: 400 }
      );
    }

    const created = await createCalendarEvent(session.accessToken, {
      summary: body.summary.trim(),
      startIso: body.startIso,
      endIso: body.endIso,
      description: body.description,
      timeZone: body.timeZone || "Asia/Kolkata",
    });

    return NextResponse.json({ ok: true, event: created });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create event";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
