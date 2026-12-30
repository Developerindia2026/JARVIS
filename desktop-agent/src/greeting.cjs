/** Chooses one of the recorded greetings (voice/<part of the day>-<number>.wav), never the last ones again. */
const fs = require('node:fs');

/** As getTimeOfDay in src/lib/greeting.ts */
function partOfDay(hour) {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  return hour >= 17 && hour < 22 ? 'evening' : 'night';
}

function pickGreeting(folder, date, recent, random = Math.random) {
  const all = fs.readdirSync(folder).filter((name) => name.startsWith(`${partOfDay(date.getHours())}-`) && name.endsWith('.wav'));
  const fresh = all.filter((name) => !recent.includes(name));
  const choices = fresh.length ? fresh : all;
  return choices.length ? choices[Math.floor(random() * choices.length)] : null;
}

module.exports = { partOfDay, pickGreeting };
