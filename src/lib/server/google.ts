import { cookies } from "next/headers";
import { decryptJson, encryptJson } from "./crypto";
import type {
  CalendarEventItem,
  YouTubeCommentItem,
  YouTubeDashboardData,
  YouTubeVideoItem,
} from "../types";

export const GOOGLE_COOKIE_NAME = "ultron_google_session";
export const GOOGLE_STATE_COOKIE = "ultron_google_oauth_state";

export const READ_ONLY_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/calendar.readonly",
];

export const CALENDAR_WRITE_SCOPE = "https://www.googleapis.com/auth/calendar.events";

export interface GoogleTokenSession {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // epoch ms
  scope: string;
  email?: string;
  name?: string;
  picture?: string;
}

export function isGoogleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function getRedirectUri(origin: string): string {
  return process.env.GOOGLE_REDIRECT_URI || `${origin}/api/auth/google/callback`;
}

export function buildGoogleAuthUrl(params: {
  origin: string;
  state: string;
  includeCalendarWrite?: boolean;
}): string {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new Error("Missing GOOGLE_CLIENT_ID");

  const scopes = [...READ_ONLY_SCOPES];
  if (params.includeCalendarWrite) {
    scopes.push(CALENDAR_WRITE_SCOPE);
  }

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", getRedirectUri(params.origin));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", scopes.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", params.state);
  return url.toString();
}

export async function exchangeCodeForSession(
  code: string,
  origin: string
): Promise<GoogleTokenSession> {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth environment variables are missing");
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: getRedirectUri(origin),
      grant_type: "authorization_code",
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google token exchange failed: ${errText}`);
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope?: string;
  };

  let profile: { email?: string; name?: string; picture?: string } = {};
  try {
    const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${data.access_token}` },
    });
    if (userRes.ok) {
      profile = (await userRes.json()) as { email?: string; name?: string; picture?: string };
    }
  } catch {
    // Non-fatal
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
    scope: data.scope || READ_ONLY_SCOPES.join(" "),
    email: profile.email,
    name: profile.name,
    picture: profile.picture,
  };
}

export async function readGoogleSession(): Promise<GoogleTokenSession | null> {
  const store = await cookies();
  const raw = store.get(GOOGLE_COOKIE_NAME)?.value;
  if (!raw) return null;
  return decryptJson<GoogleTokenSession>(raw);
}

export async function writeGoogleSessionCookie(session: GoogleTokenSession): Promise<void> {
  const store = await cookies();
  store.set(GOOGLE_COOKIE_NAME, encryptJson(session), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function getValidGoogleSession(): Promise<GoogleTokenSession | null> {
  const session = await readGoogleSession();
  if (!session) return null;

  if (Date.now() < session.expiresAt) {
    return session;
  }

  if (!session.refreshToken || !process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return null;
  }

  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        refresh_token: session.refreshToken,
        grant_type: "refresh_token",
      }),
    });

    if (!res.ok) return null;

    const refreshed = (await res.json()) as {
      access_token: string;
      expires_in: number;
      scope?: string;
    };

    const updated: GoogleTokenSession = {
      ...session,
      accessToken: refreshed.access_token,
      expiresAt: Date.now() + (refreshed.expires_in - 60) * 1000,
      scope: refreshed.scope || session.scope,
    };

    try {
      await writeGoogleSessionCookie(updated);
    } catch {
      // May not be writable in certain read contexts
    }

    return updated;
  } catch {
    return null;
  }
}

export function hasCalendarWriteScope(session: GoogleTokenSession | null): boolean {
  if (!session?.scope) return false;
  return (
    session.scope.includes(CALENDAR_WRITE_SCOPE) ||
    session.scope.includes("https://www.googleapis.com/auth/calendar")
  );
}

export async function fetchTodayCalendarEvents(
  accessToken: string,
  timeZone = "Asia/Kolkata"
): Promise<CalendarEventItem[]> {
  // Compute start & end of today in the requested timezone safely
  const now = new Date();
  const dateFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const todayStr = dateFmt.format(now); // YYYY-MM-DD

  // Pad +/- 14 hours around UTC midnight of todayStr to capture all timezones cleanly,
  // then filter or query with explicit offset if available.
  const startWindow = new Date(`${todayStr}T00:00:00.000Z`);
  startWindow.setUTCHours(startWindow.getUTCHours() - 14);
  const endWindow = new Date(`${todayStr}T23:59:59.999Z`);
  endWindow.setUTCHours(endWindow.getUTCHours() + 14);

  const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
  url.searchParams.set("timeMin", startWindow.toISOString());
  url.searchParams.set("timeMax", endWindow.toISOString());
  url.searchParams.set("singleEvents", "true");
  url.searchParams.set("orderBy", "startTime");
  url.searchParams.set("maxResults", "25");
  url.searchParams.set("timeZone", timeZone);

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Calendar API error (${res.status}): ${err}`);
  }

  const data = (await res.json()) as {
    items?: {
      id: string;
      summary?: string;
      location?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }[];
  };

  return (data.items || [])
    .filter((ev) => {
      const startVal = ev.start?.dateTime || ev.start?.date || "";
      if (!startVal) return false;
      if (ev.start?.date) return ev.start.date === todayStr;
      return dateFmt.format(new Date(startVal)) === todayStr;
    })
    .map((ev) => ({
      id: ev.id,
      summary: ev.summary || "(No title)",
      start: ev.start?.dateTime || ev.start?.date || "",
      end: ev.end?.dateTime || ev.end?.date || "",
      location: ev.location,
      htmlLink: ev.htmlLink,
      allDay: Boolean(ev.start?.date && !ev.start?.dateTime),
    }));
}

export async function createCalendarEvent(
  accessToken: string,
  params: {
    summary: string;
    startIso: string;
    endIso?: string;
    description?: string;
    timeZone?: string;
  }
): Promise<{ id: string; summary: string; htmlLink?: string; start: string }> {
  const startDate = new Date(params.startIso);
  if (Number.isNaN(startDate.getTime())) {
    throw new Error("Invalid start date/time for calendar event");
  }
  const endDate = params.endIso
    ? new Date(params.endIso)
    : new Date(startDate.getTime() + 30 * 60 * 1000);

  const body = {
    summary: params.summary,
    description: params.description || "Scheduled by ULTRON",
    start: {
      dateTime: startDate.toISOString(),
      timeZone: params.timeZone || "Asia/Kolkata",
    },
    end: {
      dateTime: endDate.toISOString(),
      timeZone: params.timeZone || "Asia/Kolkata",
    },
  };

  const res = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }
  );

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Calendar create failed (${res.status}): ${err}`);
  }

  const created = (await res.json()) as {
    id: string;
    summary: string;
    htmlLink?: string;
    start?: { dateTime?: string };
  };

  return {
    id: created.id,
    summary: created.summary,
    htmlLink: created.htmlLink,
    start: created.start?.dateTime || startDate.toISOString(),
  };
}

export async function fetchYouTubeDashboardData(
  accessToken: string
): Promise<YouTubeDashboardData> {
  const channelUrl = new URL("https://www.googleapis.com/youtube/v3/channels");
  channelUrl.searchParams.set("part", "snippet,statistics,contentDetails");
  channelUrl.searchParams.set("mine", "true");

  const chRes = await fetch(channelUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  if (!chRes.ok) {
    const err = await chRes.text();
    throw new Error(`YouTube channel fetch failed (${chRes.status}): ${err}`);
  }

  const chJson = (await chRes.json()) as {
    items?: {
      id: string;
      snippet: {
        title: string;
        customUrl?: string;
        thumbnails?: { default?: { url?: string }; medium?: { url?: string } };
      };
      statistics: {
        subscriberCount?: string;
        viewCount?: string;
        videoCount?: string;
      };
      contentDetails?: {
        relatedPlaylists?: { uploads?: string };
      };
    }[];
  };

  const ch = chJson.items?.[0];
  if (!ch) {
    throw new Error("No YouTube channel found for this Google account.");
  }

  const uploadsPlaylistId = ch.contentDetails?.relatedPlaylists?.uploads;
  let latestVideos: YouTubeVideoItem[] = [];
  const topComments: YouTubeCommentItem[] = [];

  if (uploadsPlaylistId) {
    const plUrl = new URL("https://www.googleapis.com/youtube/v3/playlistItems");
    plUrl.searchParams.set("part", "contentDetails");
    plUrl.searchParams.set("playlistId", uploadsPlaylistId);
    plUrl.searchParams.set("maxResults", "5");

    const plRes = await fetch(plUrl.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });

    if (plRes.ok) {
      const plData = (await plRes.json()) as {
        items?: { contentDetails?: { videoId?: string } }[];
      };
      const videoIds = (plData.items || [])
        .map((i) => i.contentDetails?.videoId)
        .filter((id): id is string => Boolean(id));

      if (videoIds.length > 0) {
        const vidUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
        vidUrl.searchParams.set("part", "snippet,statistics");
        vidUrl.searchParams.set("id", videoIds.join(","));

        const vidRes = await fetch(vidUrl.toString(), {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: "no-store",
        });

        if (vidRes.ok) {
          const vidData = (await vidRes.json()) as {
            items?: {
              id: string;
              snippet: {
                title: string;
                publishedAt: string;
                thumbnails?: { medium?: { url?: string }; default?: { url?: string } };
              };
              statistics: {
                viewCount?: string;
                likeCount?: string;
                commentCount?: string;
              };
            }[];
          };

          latestVideos = (vidData.items || []).map((v) => ({
            id: v.id,
            title: v.snippet.title,
            publishedAt: v.snippet.publishedAt,
            thumbnail:
              v.snippet.thumbnails?.medium?.url ||
              v.snippet.thumbnails?.default?.url ||
              "",
            viewCount: Number(v.statistics.viewCount || 0),
            likeCount: Number(v.statistics.likeCount || 0),
            commentCount: Number(v.statistics.commentCount || 0),
          }));

          // Fetch top comments for up to the 3 most recent videos
          for (const vid of latestVideos.slice(0, 3)) {
            const cUrl = new URL("https://www.googleapis.com/youtube/v3/commentThreads");
            cUrl.searchParams.set("part", "snippet");
            cUrl.searchParams.set("videoId", vid.id);
            cUrl.searchParams.set("order", "relevance");
            cUrl.searchParams.set("maxResults", "5");

            const cRes = await fetch(cUrl.toString(), {
              headers: { Authorization: `Bearer ${accessToken}` },
              cache: "no-store",
            });
            if (!cRes.ok) continue;

            const cData = (await cRes.json()) as {
              items?: {
                id: string;
                snippet: {
                  topLevelComment: {
                    id: string;
                    snippet: {
                      authorDisplayName: string;
                      textDisplay: string;
                      textOriginal?: string;
                      likeCount?: number;
                      publishedAt: string;
                    };
                  };
                };
              }[];
            };

            for (const thread of cData.items || []) {
              const s = thread.snippet.topLevelComment.snippet;
              topComments.push({
                id: thread.snippet.topLevelComment.id,
                videoId: vid.id,
                videoTitle: vid.title,
                author: s.authorDisplayName,
                text: s.textOriginal || s.textDisplay,
                likeCount: s.likeCount || 0,
                publishedAt: s.publishedAt,
              });
            }
          }
        }
      }
    }
  }

  return {
    channel: {
      id: ch.id,
      title: ch.snippet.title,
      customUrl: ch.snippet.customUrl,
      thumbnail:
        ch.snippet.thumbnails?.medium?.url || ch.snippet.thumbnails?.default?.url,
      subscriberCount: Number(ch.statistics.subscriberCount || 0),
      viewCount: Number(ch.statistics.viewCount || 0),
      videoCount: Number(ch.statistics.videoCount || 0),
    },
    latestVideos,
    topComments: topComments.slice(0, 10),
  };
}
