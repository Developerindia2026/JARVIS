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

/**
 * What Jarvis says when a clap or "Hey Jarvis" wakes it. One sentence each.
 * After a change run `npm run build:greetings`: the Windows app has them as sound files.
 */
export const WAKE_GREETINGS: Record<TimeOfDay, string[]> = {
  morning: [
    "Good morning Boss, Jarvis aapke liye hazir hai",
    "Good morning Sir, aaj kahan se shuru karein",
    "Suprabhat Boss, main taiyaar hoon, hukum kijiye",
    "Good morning Sir, umeed hai neend achhi hui, boliye kya karna hai",
    "Subah ki shuruaat Jarvis ke saath, boliye Boss",
  ],
  afternoon: [
    "Good afternoon Boss, Jarvis hazir hai",
    "Good afternoon Sir, boliye main kya madad karoon",
    "Ji Boss, dopahar mein bhi main poori tarah taiyaar hoon",
    "Hello Sir, aapne bulaya aur main aa gaya",
    "Good afternoon Boss, agla kaam bataiye",
  ],
  evening: [
    "Good evening Boss, Jarvis aapki seva mein hazir hai",
    "Good evening Sir, din kaisa raha, boliye kya karna hai",
    "Ji Sir, shaam ho gayi par main thaka nahi hoon",
    "Good evening Boss, main sun raha hoon",
    "Welcome back Sir, bataiye kya karna hai",
  ],
  night: [
    "Ji Boss, itni raat ko bhi Jarvis hazir hai",
    "Hello Sir, der raat ka kaam, main saath hoon",
    "Main jaag raha hoon Boss, boliye",
    "Ji Sir, raat ho ya din, Jarvis taiyaar hai",
    "Boss, aap bhi jaag rahe hain, main bhi, boliye kya karein",
  ],
};

/** A random greeting that was not among the last ones (`recent`). */
export function pickGreeting(date: Date, recent: string[], random: () => number = Math.random): string {
  const all = WAKE_GREETINGS[getTimeOfDay(date.getHours())];
  const fresh = all.filter((text) => !recent.includes(text));
  const choices = fresh.length ? fresh : all.filter((text) => text !== recent.at(-1));
  return choices[Math.floor(random() * choices.length)];
}
