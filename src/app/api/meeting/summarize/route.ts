import { NextRequest, NextResponse } from "next/server";
import { summarizeMeetingTranscript } from "@/lib/server/gemini";
import type { MemoryItem } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      transcript?: string;
      memories?: MemoryItem[];
    };

    const transcript = body.transcript?.trim();
    if (!transcript || transcript.length < 10) {
      return NextResponse.json(
        { error: "Meeting transcript is too short to summarize." },
        { status: 400 }
      );
    }

    const result = await summarizeMeetingTranscript({
      transcript,
      memories: Array.isArray(body.memories) ? body.memories : [],
    });

    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to summarize meeting transcript";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
