/**
 * Greeting helpers
 * ----------------
 * Pure functions (no React) so they are easy to test and debug:
 *   getGreeting(new Date("2026-01-01T09:00")) // → "Good morning"
 */

export type TimeOfDay = "morning" | "afternoon" | "evening" | "night";

/** Works out the part of the day from an hour (0–23). */
export function getTimeOfDay(hour: number): TimeOfDay {
  if (hour >= 5 && hour < 12) return "morning"; //  5:00 – 11:59
  if (hour >= 12 && hour < 17) return "afternoon"; // 12:00 – 16:59
  if (hour >= 17 && hour < 22) return "evening"; // 17:00 – 21:59
  return "night"; // 22:00 – 4:59
}

/** Text shown for each part of the day. Change the wording here. */
const GREETINGS: Record<TimeOfDay, string> = {
  morning: "Good morning",
  afternoon: "Good afternoon",
  evening: "Good evening",
  night: "Good night",
};

/** Returns the greeting for the given time (defaults to the user's local time). */
export function getGreeting(date: Date = new Date()): string {
  return GREETINGS[getTimeOfDay(date.getHours())];
}
