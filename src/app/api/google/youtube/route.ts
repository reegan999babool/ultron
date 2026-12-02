import { NextResponse } from "next/server";
import { fetchYouTubeDashboardData, getValidGoogleSession } from "@/lib/server/google";

export async function GET() {
  const session = await getValidGoogleSession();
  if (!session) {
    return NextResponse.json({ error: "Google account not connected." }, { status: 401 });
  }

  try {
    const data = await fetchYouTubeDashboardData(session.accessToken);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch YouTube data";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
