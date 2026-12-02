import type {
  CalendarEventItem,
  MeetingSummaryResult,
  MemoryCategory,
  MemoryItem,
  MorningBriefResult,
  YouTubeDashboardData,
  YouTubeSuggestions,
} from "../types";

const GEMINI_MODEL = "gemini-2.5-flash";
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

interface GeminiContent {
  role: "user" | "model";
  parts: { text: string }[];
}

interface GeminiResponse {
  candidates?: {
    content?: { parts?: { text?: string }[] };
    groundingMetadata?: {
      groundingChunks?: {
        web?: { uri?: string; title?: string };
      }[];
    };
  }[];
  error?: { message?: string; code?: number };
}

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error("GEMINI_API_KEY is not configured in environment variables.");
  }
  return key;
}

function extractJsonBlock<T>(raw: string): T {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1)) as T;
    }
    throw new Error("Failed to parse JSON response from Gemini.");
  }
}

async function callGemini(body: Record<string, unknown>): Promise<GeminiResponse> {
  const res = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(getApiKey())}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const data = (await res.json()) as GeminiResponse;
  if (!res.ok || data.error) {
    throw new Error(data.error?.message || `Gemini API failed with status ${res.status}`);
  }
  return data;
}

export interface UltronChatOutput {
  reply: string;
  newMemories: { category: MemoryCategory; content: string; importance: number }[];
  calendarIntent?: {
    shouldCreate: boolean;
    summary: string;
    startIso: string;
    endIso?: string;
    description?: string;
  } | null;
}

export async function runUltronChat(params: {
  message: string;
  history: { role: "user" | "ultron"; text: string }[];
  memories: MemoryItem[];
  todayEvents: CalendarEventItem[];
  localIsoTime: string;
  timeZone: string;
}): Promise<UltronChatOutput> {
  const memoryBlock =
    params.memories.length > 0
      ? params.memories
          .map((m) => `- [${m.category.toUpperCase()}] ${m.content}`)
          .join("\n")
      : "No saved memories about Boss yet.";

  const calendarBlock =
    params.todayEvents.length > 0
      ? params.todayEvents
          .map((e) => `- ${e.summary} (${e.start})`)
          .join("\n")
      : "No calendar events loaded or none scheduled today.";

  const systemInstruction = `You are ULTRON — a personal voice AI assistant built exclusively for the user, whom you ALWAYS address as "Boss".

PERSONALITY & VOICE RULES:
- Confident, razor-sharp, fiercely capable, and slightly dramatic (like an elite Jarvis/Ultron hybrid loyal only to Boss).
- Keep replies SHORT and punchy (usually 1-3 sentences, suitable for being spoken out loud by ElevenLabs TTS).
- NO markdown asterisks, bullet lists, or emoji spam in the spoken reply — write natural spoken prose.
- LANGUAGE MIRRORING: If Boss writes or speaks in Hinglish (Hindi + English mix in Roman script, e.g. "kal 4 baje", "kya haal hai", "bhai", "karo"), reply smoothly in natural Hinglish too while still calling them "Boss". Otherwise reply in crisp English.

CURRENT CONTEXT:
- Boss's local date/time: ${params.localIsoTime} (timezone: ${params.timeZone})
- Known memories about Boss:
${memoryBlock}
- Today's Google Calendar events:
${calendarBlock}

TASKS ON EVERY TURN (return strict JSON only):
1. "reply": Your short, dramatic, voice-ready reply to Boss.
2. "newMemories": Extract ANY durable personal facts Boss just revealed (name, age, location, goals, preferences, people/relationships, ongoing tasks/projects). Only extract real new facts worth remembering long-term; return [] if none.
3. "calendarIntent": If Boss explicitly asks to schedule/book/set a calendar event/meeting/reminder (e.g. "meeting kal 4 baje set karo", "schedule call with Rahul tomorrow 5pm"), populate { "shouldCreate": true, "summary": "...", "startIso": "ISO-8601 with timezone offset or Z based on Boss's local time", "endIso": "optional 30m later ISO-8601", "description": "..." }. Otherwise null.

Respond ONLY with valid JSON matching this schema:
{
  "reply": "string",
  "newMemories": [{ "category": "identity|goal|preference|person|task|meeting", "content": "string", "importance": 1..5 }],
  "calendarIntent": { "shouldCreate": true, "summary": "string", "startIso": "string", "endIso": "string", "description": "string" } | null
}`;

  const contents: GeminiContent[] = params.history.slice(-10).map((turn) => ({
    role: turn.role === "user" ? "user" : "model",
    parts: [{ text: turn.text }],
  }));

  contents.push({
    role: "user",
    parts: [{ text: params.message }],
  });

  const resp = await callGemini({
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents,
    generationConfig: {
      temperature: 0.75,
      responseMimeType: "application/json",
    },
  });

  const text = resp.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  const parsed = extractJsonBlock<UltronChatOutput>(text);

  return {
    reply: parsed.reply || "Systems online, Boss. Say that again.",
    newMemories: Array.isArray(parsed.newMemories) ? parsed.newMemories : [],
    calendarIntent: parsed.calendarIntent || null,
  };
}

export async function summarizeMeetingTranscript(params: {
  transcript: string;
  memories: MemoryItem[];
}): Promise<
  MeetingSummaryResult & {
    memoriesToSave: { category: MemoryCategory; content: string; importance: number }[];
  }
> {
  const prompt = `You are ULTRON, Boss's executive AI. Summarize the following live meeting/call transcript into a sharp debrief.

Known context about Boss:
${params.memories.slice(0, 10).map((m) => `- ${m.content}`).join("\n") || "None"}

Transcript:
"""
${params.transcript}
"""

Return ONLY valid JSON:
{
  "title": "Short meeting title",
  "summary": "2-4 sentence executive summary",
  "keyDecisions": ["decision 1", "..."],
  "actionItems": ["[Owner] Action item (deadline if mentioned)"],
  "spokenDebrief": "Short 2-sentence spoken briefing calling user Boss",
  "memoriesToSave": [
    { "category": "meeting|task|person", "content": "Concise fact or action item to store in long-term memory", "importance": 3 }
  ]
}`;

  const resp = await callGemini({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.35,
      responseMimeType: "application/json",
    },
  });

  const text = resp.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  return extractJsonBlock(text);
}

export async function generateYouTubeSuggestions(params: {
  youtube: YouTubeDashboardData;
  memories: MemoryItem[];
}): Promise<YouTubeSuggestions> {
  const prompt = `You are ULTRON, Boss's YouTube strategy and growth advisor.
Analyze Boss's channel data and suggest 4 high-CTR video ideas + draft replies for the top viewer comments (these drafts are ONLY shown to Boss for approval — never posted automatically).

Channel: ${params.youtube.channel.title} (${params.youtube.channel.subscriberCount} subs, ${params.youtube.channel.viewCount} views)
Recent Videos:
${params.youtube.latestVideos
  .map((v) => `- "${v.title}" (${v.viewCount} views, ${v.likeCount} likes, ${v.commentCount} comments)`)
  .join("\n")}

Top Comments:
${params.youtube.topComments
  .map((c) => `- [id:${c.id}] (${c.author} on "${c.videoTitle}"): "${c.text}"`)
  .join("\n")}

Boss Memories/Goals:
${params.memories.slice(0, 8).map((m) => `- ${m.content}`).join("\n") || "None"}

Return ONLY valid JSON:
{
  "videoIdeas": [
    { "title": "Clickable Title", "hook": "First 10 seconds hook", "angle": "Why this fits Boss's audience" }
  ],
  "commentDrafts": [
    { "commentId": "exact id from input", "author": "author name", "originalComment": "short quote", "draftReply": "Warm, smart, authentic creator reply" }
  ]
}`;

  const resp = await callGemini({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.7,
      responseMimeType: "application/json",
    },
  });

  const text = resp.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  return extractJsonBlock(text);
}

export async function generateMorningBrief(params: {
  watchlist: string[];
  events: CalendarEventItem[];
  youtube: YouTubeDashboardData | null;
  memories: MemoryItem[];
  localDateLabel: string;
}): Promise<MorningBriefResult> {
  const watchlistStr = params.watchlist.length > 0 ? params.watchlist.join(", ") : "NIFTY 50, NVDA, AAPL";

  const prompt = `You are ULTRON delivering Boss's pre-market Morning Brief for ${params.localDateLabel}.
Use Google Search grounding to check the latest market news, pre-market sentiment, and major catalysts for these watchlist stocks: ${watchlistStr}.

Today's Calendar Meetings (${params.events.length}):
${params.events.length > 0 ? params.events.map((e) => `- ${e.summary} at ${e.start}`).join("\n") : "No meetings fetched (either calendar is clear or Google is not connected)."}

YouTube Channel Snapshot:
${
  params.youtube
    ? `${params.youtube.channel.title}: ${params.youtube.channel.subscriberCount} subscribers, ${params.youtube.channel.viewCount} total views, ${params.youtube.channel.videoCount} videos. Latest video: "${params.youtube.latestVideos[0]?.title || "N/A"}" (${params.youtube.latestVideos[0]?.viewCount ?? 0} views).`
    : "YouTube data not connected."
}

Boss Context:
${params.memories.slice(0, 8).map((m) => `- ${m.content}`).join("\n") || "None"}

IMPORTANT RULES:
- Never fabricate exact stock prices if search doesn't return them; summarize verified news/catalysts cleanly.
- ALWAYS include the exact label "General info, not investment advice" in both the disclaimer and the spokenScript.
- Keep spokenScript under 75 words, dramatic and crisp, calling the user "Boss".

Respond ONLY with valid JSON (no extra commentary outside JSON):
{
  "disclaimer": "General info, not investment advice",
  "spokenScript": "Morning Boss. ...",
  "calendarSummary": "Concise calendar overview",
  "youtubeSummary": "Concise YouTube numbers overview",
  "marketBrief": "Overall pre-market macro + watchlist summary",
  "watchlistNotes": [
    { "symbol": "TICKER", "headline": "Latest catalyst/news", "sentiment": "bullish|bearish|neutral" }
  ]
}`;

  const resp = await callGemini({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    tools: [{ google_search: {} }],
    generationConfig: {
      temperature: 0.4,
    },
  });

  const text = resp.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  const parsed = extractJsonBlock<Omit<MorningBriefResult, "generatedAt" | "sources">>(text);

  const rawChunks = resp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const sources = rawChunks
    .map((c) => ({
      title: c.web?.title || "Source",
      uri: c.web?.uri || "",
    }))
    .filter((s) => s.uri.startsWith("http"));

  const uniqueSources = Array.from(
    new Map(sources.map((s) => [s.uri, s])).values()
  ).slice(0, 6);

  return {
    disclaimer: "General info, not investment advice",
    generatedAt: new Date().toISOString(),
    spokenScript:
      parsed.spokenScript ||
      "Morning Boss. Systems are armed. Check your screen for today's brief. General info, not investment advice.",
    calendarSummary: parsed.calendarSummary || "Calendar clear or awaiting Google connection.",
    youtubeSummary: parsed.youtubeSummary || "YouTube awaiting Google connection.",
    marketBrief: parsed.marketBrief || "Market brief generated.",
    watchlistNotes: Array.isArray(parsed.watchlistNotes) ? parsed.watchlistNotes : [],
    sources: uniqueSources,
  };
}
