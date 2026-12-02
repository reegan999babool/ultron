import { NextRequest, NextResponse } from "next/server";
import { runUltronChat } from "@/lib/server/gemini";
import {
  createCalendarEvent,
  fetchTodayCalendarEvents,
  getValidGoogleSession,
  hasCalendarWriteScope,
} from "@/lib/server/google";
import type { ChatMessage, MemoryItem } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      message?: string;
      history?: { role: "user" | "ultron"; text: string }[];
      memories?: MemoryItem[];
      localIsoTime?: string;
      timeZone?: string;
    };

    const message = body.message?.trim();
    if (!message) {
      return NextResponse.json({ error: "Message is required." }, { status: 400 });
    }

    const timeZone = body.timeZone || "Asia/Kolkata";
    const localIsoTime = body.localIsoTime || new Date().toISOString();
    const memories = Array.isArray(body.memories) ? body.memories : [];
    const history = Array.isArray(body.history) ? body.history : [];

    const googleSession = await getValidGoogleSession();
    let todayEvents = [] as Awaited<ReturnType<typeof fetchTodayCalendarEvents>>;
    if (googleSession) {
      try {
        todayEvents = await fetchTodayCalendarEvents(googleSession.accessToken, timeZone);
      } catch {
        // Non-fatal if calendar scope temporarily fails
      }
    }

    const result = await runUltronChat({
      message,
      history,
      memories,
      todayEvents,
      localIsoTime,
      timeZone,
    });

    let calendarAction: ChatMessage["calendarAction"] | undefined;

    if (result.calendarIntent?.shouldCreate) {
      if (!googleSession) {
        calendarAction = {
          status: "needs_auth",
          summary: result.calendarIntent.summary,
          start: result.calendarIntent.startIso,
          message: "Connect Google in Command Center to save this to your Calendar.",
        };
      } else if (!hasCalendarWriteScope(googleSession)) {
        calendarAction = {
          status: "needs_write_scope",
          summary: result.calendarIntent.summary,
          start: result.calendarIntent.startIso,
          message: "Grant Calendar write access to add this meeting automatically.",
        };
      } else {
        try {
          const created = await createCalendarEvent(googleSession.accessToken, {
            summary: result.calendarIntent.summary,
            startIso: result.calendarIntent.startIso,
            endIso: result.calendarIntent.endIso,
            description: result.calendarIntent.description,
            timeZone,
          });
          calendarAction = {
            status: "created",
            summary: created.summary,
            start: created.start,
            htmlLink: created.htmlLink,
            message: `Event "${created.summary}" added to your Google Calendar.`,
          };
        } catch (err) {
          calendarAction = {
            status: "error",
            summary: result.calendarIntent.summary,
            start: result.calendarIntent.startIso,
            message: err instanceof Error ? err.message : "Failed to create event.",
          };
        }
      }
    }

    return NextResponse.json({
      reply: result.reply,
      newMemories: result.newMemories,
      calendarAction,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Chat request failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
