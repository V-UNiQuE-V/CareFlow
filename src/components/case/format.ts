/** Display formatting. Hospital time is IST; all stored times are ISO UTC. */
const TZ = "Asia/Kolkata";

const time = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
const day = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "numeric", month: "short" });

/** "10:42" today, "18:10, 30 Nov" otherwise. */
export function when(iso: string, now: string): string {
  const sameDay = day.format(new Date(iso)) === day.format(new Date(now));
  return sameDay ? time.format(new Date(iso)) : `${time.format(new Date(iso))}, ${day.format(new Date(iso))}`;
}

/** "1 h 20 min" between two instants (absolute). */
export function span(fromIso: string, toIso: string): string {
  const mins = Math.round(Math.abs(Date.parse(toIso) - Date.parse(fromIso)) / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
