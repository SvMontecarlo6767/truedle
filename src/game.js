// Rules without any screen: dates, scores and streaks. Days are local "YYYY-MM-DD" strings.

export function dayKey(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function dayBefore(day) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export const marks = (game, picks) => picks.map((pick, i) => pick === game.statements[i].answer);
export const score = (game, picks) => marks(game, picks).filter(Boolean).length;
export const isDone = (game, entry) => entry?.picks.length === game.statements.length;

/**
 * Days in a row with a finished case. Only cases started on their own day count (`live`).
 * Today may still be open without breaking the streak.
 */
export function streak(games, entries, today) {
  const counts = (day) => {
    const game = games.find((g) => g.date === day);
    return Boolean(game && entries[day]?.live && isDone(game, entries[day]));
  };
  let day = counts(today) ? today : dayBefore(today);
  let length = 0;
  for (; counts(day); day = dayBefore(day)) length++;
  return length;
}

/** Adds ranks to rows sorted by points. Equal points share a rank: 1, 1, 3. */
export function withRanks(rows) {
  let rank = 0;
  return rows.map((row, i) => {
    if (row.points !== rows[i - 1]?.points) rank = i + 1;
    return { ...row, rank };
  });
}

/** One player's row in the ranking of a day, or null if nothing counts yet. */
export function scoreRow(name, games, progress, day) {
  const row = { name, group: '', total: 0 }; // group: reserved for private groups
  for (const mode in games) {
    const game = games[mode].find((g) => g.date === day);
    const entry = progress[mode]?.[day];
    if (!game || !entry?.live || !isDone(game, entry)) continue;
    row[mode] = score(game, entry.picks);
    row[`${mode}Marks`] = marks(game, entry.picks);
    row.total += row[mode];
  }
  return Object.keys(row).length > 3 ? row : null;
}

export function shareText(name, label, game, picks, link) {
  const row = marks(game, picks).map((ok) => (ok ? '🟩' : '🟥')).join('');
  return `${name} ${label} · Case #${game.caseNumber}\n${row} ${score(game, picks)}/${picks.length}\n${link}`;
}
