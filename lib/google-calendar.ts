"use client";

/**
 * Google Calendar — public calendar read via an API key.
 *
 * No OAuth, no consent screen, no tokens: the teaching calendar itself is
 * shared publicly ("Make available to public" in its Google Calendar settings),
 * so its events can be read with a simple key-authenticated GET. The API key is
 * a public value (it ships to the browser) and should be restricted in the
 * Google Cloud Console to the GitHub Pages HTTP referrer.
 */

const API_KEY = "AIzaSyA2qVO1s5viC6n8M0PlCkpgf4jWTyf_ols";
const CALENDAR_ID =
  "4af8ca65cfc251c1efd5f6b1d56fd7f33d1fd57bc4cd92dfe5678e71543e8190@group.calendar.google.com";

export type CalendarEvent = {
  id: string;
  summary: string;
  start: string | null;
  end: string | null;
  /** Base recurring-event id when this is an instance of a recurring series. */
  recurringEventId: string | null;
};

const NETWORK_ERROR_MESSAGE =
  "לא ניתן להתחבר ליומן Google. בדקו את החיבור לאינטרנט או ה־VPN ונסו שוב.";

/** Fetch with short retries; network-level failures become a readable error. */
async function fetchCalendar(url: string): Promise<Response> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fetch(url);
    } catch (err) {
      lastError = err;
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
      }
    }
  }
  console.error("Google Calendar request failed:", lastError);
  throw new Error(NETWORK_ERROR_MESSAGE);
}

/** Upcoming events from the public teaching calendar. */
export async function listUpcomingEvents(
  max = 5,
  timeMax?: Date,
  timeMin: Date = new Date(),
): Promise<CalendarEvent[]> {
  const url = new URL(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(CALENDAR_ID)}/events`,
  );
  url.searchParams.set("key", API_KEY);
  url.searchParams.set("maxResults", String(max));
  url.searchParams.set("singleEvents", "true");
  url.searchParams.set("orderBy", "startTime");
  url.searchParams.set("timeMin", timeMin.toISOString());
  if (timeMax) url.searchParams.set("timeMax", timeMax.toISOString());

  const res = await fetchCalendar(url.toString());
  if (!res.ok) {
    let detail = "";
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      detail = body.error?.message ?? "";
    } catch {
      // ignore JSON parse failure
    }
    throw new Error(detail || `Google Calendar API error ${res.status}`);
  }

  const data = (await res.json()) as {
    items?: {
      id?: string;
      summary?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
      recurringEventId?: string;
    }[];
  };

  return (data.items ?? []).map((e) => ({
    id: e.id ?? "",
    summary: e.summary ?? "(ללא כותרת)",
    start: e.start?.dateTime ?? e.start?.date ?? null,
    end: e.end?.dateTime ?? e.end?.date ?? null,
    recurringEventId: e.recurringEventId ?? null,
  }));
}

/** All events starting within the next `days` days (up to `max`). */
export async function listEventsInDays(
  days: number,
  max = 50,
): Promise<CalendarEvent[]> {
  const timeMax = new Date(Date.now() + days * 86_400_000);
  return listUpcomingEvents(max, timeMax);
}

/** Every event scheduled for today (from 00:00, including ones already past). */
export async function listTodayEvents(): Promise<CalendarEvent[]> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return listUpcomingEvents(50, end, start);
}

/**
 * Future instances of a recurring series, up to a full year ahead.
 * Unlike a plain 50-event window, this reaches lessons that are far in the
 * future (or not yet created) so they can be linked to their student.
 */
export async function listSeriesEvents(
  recurringEventId: string,
  max = 250,
): Promise<CalendarEvent[]> {
  const timeMax = new Date(Date.now() + 365 * 86_400_000);
  const all = await listUpcomingEvents(max, timeMax);
  return all.filter((e) => e.recurringEventId === recurringEventId);
}
