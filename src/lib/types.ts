export type CoreState = "idle" | "listening" | "thinking" | "speaking" | "meeting";

export type MemoryCategory =
  | "identity"
  | "goal"
  | "preference"
  | "person"
  | "task"
  | "meeting";

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  content: string;
  source: "auto" | "manual" | "meeting";
  importance: number; // 1..5
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "ultron";
  text: string;
  timestamp: string;
  savedMemories?: string[];
  calendarAction?: {
    status: "created" | "needs_auth" | "needs_write_scope" | "error";
    summary?: string;
    start?: string;
    htmlLink?: string;
    message?: string;
  };
}

export interface CalendarEventItem {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  htmlLink?: string;
  allDay?: boolean;
}

export interface YouTubeVideoItem {
  id: string;
  title: string;
  publishedAt: string;
  thumbnail: string;
  viewCount: number;
  likeCount: number;
  commentCount: number;
}

export interface YouTubeCommentItem {
  id: string;
  videoId: string;
  videoTitle: string;
  author: string;
  text: string;
  likeCount: number;
  publishedAt: string;
}

export interface YouTubeDashboardData {
  channel: {
    id: string;
    title: string;
    customUrl?: string;
    thumbnail?: string;
    subscriberCount: number;
    viewCount: number;
    videoCount: number;
  };
  latestVideos: YouTubeVideoItem[];
  topComments: YouTubeCommentItem[];
}

export interface YouTubeSuggestions {
  videoIdeas: {
    title: string;
    hook: string;
    angle: string;
  }[];
  commentDrafts: {
    commentId: string;
    author: string;
    originalComment: string;
    draftReply: string;
  }[];
}

export interface MeetingSummaryResult {
  title: string;
  summary: string;
  keyDecisions: string[];
  actionItems: string[];
  spokenDebrief: string;
}

export interface MorningBriefResult {
  disclaimer: string;
  generatedAt: string;
  spokenScript: string;
  calendarSummary: string;
  youtubeSummary: string;
  marketBrief: string;
  watchlistNotes: {
    symbol: string;
    headline: string;
    sentiment: "bullish" | "bearish" | "neutral";
  }[];
  sources: { title: string; uri: string }[];
}

export interface UserSettings {
  wakeWordEnabled: boolean;
  autoSpeak: boolean;
  speechLang: "en-IN" | "en-US" | "hi-IN";
  browserFallbackTts: boolean;
}
