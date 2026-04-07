// ============================================================
// Google Calendar Service
// Fetches and processes calendar events for stress signal
// ============================================================

/**
 * Fetch events from Google Calendar API using user's access token
 * This runs server-side when the Android app forwards the OAuth token
 */
async function fetchCalendarEvents(accessToken, timeMin, timeMax) {
  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
  url.searchParams.set('timeMin', timeMin);
  url.searchParams.set('timeMax', timeMax);
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('orderBy', 'startTime');
  url.searchParams.set('maxResults', '50');
  // Only fetch timing — no titles, descriptions, attendees (privacy!)
  url.searchParams.set('fields', 'items(start,end,status)');

  const response = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Accept': 'application/json',
    },
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw Object.assign(
      new Error(`Google Calendar API error: ${response.status}`),
      { statusCode: response.status, body: errorBody }
    );
  }

  const data = await response.json();
  return data.items || [];
}

/**
 * Process raw calendar events into stress signals
 * Returns: { meetings_last_3h, meetings_next_3h, back_to_back_count, free_gap_minutes }
 */
function processCalendarEvents(events, nowTimestamp) {
  const now = new Date(nowTimestamp || Date.now());
  const threeHoursAgo = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  const threeHoursAhead = new Date(now.getTime() + 3 * 60 * 60 * 1000);

  // Filter to timed events only (skip all-day events)
  const timedEvents = events.filter(event => {
    return event.start?.dateTime && event.end?.dateTime && event.status !== 'cancelled';
  });

  // Parse event times
  const parsed = timedEvents.map(event => ({
    start: new Date(event.start.dateTime),
    end: new Date(event.end.dateTime),
  }));

  // Sort by start time
  parsed.sort((a, b) => a.start - b.start);

  // Count meetings in last 3 hours
  const meetingsLast3h = parsed.filter(e =>
    e.start >= threeHoursAgo && e.start <= now
  ).length;

  // Count meetings in next 3 hours
  const meetingsNext3h = parsed.filter(e =>
    e.start > now && e.start <= threeHoursAhead
  ).length;

  // Count back-to-back meetings (gap < 5 minutes)
  let backToBackCount = 0;
  for (let i = 0; i < parsed.length - 1; i++) {
    const gapMs = parsed[i + 1].start - parsed[i].end;
    if (gapMs < 5 * 60 * 1000 && gapMs >= 0) {
      backToBackCount++;
    }
  }

  // Calculate free gap minutes in the next 3 hours
  let busyMinutesNext3h = 0;
  const upcomingEvents = parsed.filter(e =>
    e.start > now && e.start <= threeHoursAhead
  );

  for (const event of upcomingEvents) {
    const effectiveEnd = event.end > threeHoursAhead ? threeHoursAhead : event.end;
    const effectiveStart = event.start < now ? now : event.start;
    busyMinutesNext3h += (effectiveEnd - effectiveStart) / (60 * 1000);
  }

  const freeGapMinutes = Math.max(0, 180 - busyMinutesNext3h);

  return {
    meetings_last_3h: meetingsLast3h,
    meetings_next_3h: meetingsNext3h,
    back_to_back_count: backToBackCount,
    free_gap_minutes: Math.round(freeGapMinutes),
  };
}

/**
 * Full flow: fetch + process calendar for a user
 */
async function getCalendarStressSignals(accessToken, timestamp) {
  const now = new Date(timestamp || Date.now());
  const sixHoursAgo = new Date(now.getTime() - 6 * 60 * 60 * 1000);
  const sixHoursAhead = new Date(now.getTime() + 6 * 60 * 60 * 1000);

  try {
    const events = await fetchCalendarEvents(
      accessToken,
      sixHoursAgo.toISOString(),
      sixHoursAhead.toISOString()
    );

    const signals = processCalendarEvents(events, now.toISOString());

    return {
      success: true,
      signals,
      events_fetched: events.length,
    };
  } catch (error) {
    console.error('[Calendar] Failed to fetch events:', error.message);

    // Return default (low stress) on failure — don't block predictions
    return {
      success: false,
      error: error.message,
      signals: {
        meetings_last_3h: 0,
        meetings_next_3h: 0,
        back_to_back_count: 0,
        free_gap_minutes: 180,
      },
    };
  }
}

module.exports = {
  fetchCalendarEvents,
  processCalendarEvents,
  getCalendarStressSignals,
};
