import { DEV_MODE, GAME_NAME } from '../config.js';
import * as feedback from './feedback.js';
import { dayBefore, dayKey, isDone, marks, score, scoreRow, shareText, streak, withRanks } from './game.js';
import { forgetPlayer, loadRanking, postScore } from './online.js';
import { read, write } from './storage.js';

const PROGRESS = 'truedle.progress'; // { atlas: { day: { picks, live } }, archive: ... }
const LAST_MODE = 'truedle.mode';
const NAME = 'truedle.name';
const SENT = 'truedle.sent'; // { day: the row that was handed in }
const LABELS = { atlas: 'Atlas', archive: 'Archive' };

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const card = $('card');
const finding = $('finding');
const steps = finding.querySelectorAll('#stamp, #verdict, #score, .note');

let games = { atlas: [], archive: [] };
let progress = read(PROGRESS, {});
let mode = read(LAST_MODE, 'atlas') === 'archive' ? 'archive' : 'atlas';
let game; // the case on screen, undefined if there is none
let rehearsal; // dev replay of a closed case, never saved
let index = 0;
let busy = false;
let drop = 0;
let room = { setMode() {}, setFrame() {}, setLabel() {} };

const entries = () => (progress[mode] ??= {});
const entry = () => rehearsal ?? entries()[game.date];
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const longDate = (day) => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

// Tells the camera which part of the screen the paper leaves free
function frameScene() {
  const dock = $('dock');
  const beside = matchMedia('(orientation: landscape) and (max-height: 560px)').matches;
  // offsetTop ignores transforms, so the camera aims at where the card will end up
  room.setFrame(beside
    ? { left: 0, top: 40, right: dock.offsetLeft, bottom: innerHeight }
    : { left: 0, top: 64, right: innerWidth, bottom: Math.max(dock.offsetTop + drop + 14, innerHeight * 0.36) });
}

function showScreen(name) {
  document.body.dataset.screen = name;
  for (const id of ['home', 'play', 'result']) $(id).hidden = id !== name;
  $('live').textContent = '';
  frameScene();
}

// ---- Start screen ----

function showHome(day = dayKey()) {
  rehearsal = undefined;
  document.body.dataset.mode = mode;
  document.querySelectorAll('#tabs button').forEach((tab) => tab.setAttribute('aria-pressed', tab.dataset.mode === mode));
  game = games[mode].find((g) => g.date === day);
  $('home-case').textContent = game ? `Case #${game.caseNumber}` : 'No new case';
  $('home-date').textContent = longDate(day);
  $('start').hidden = !game;
  if (game) {
    const played = entry()?.picks.length ?? 0;
    $('start').textContent = isDone(game, entry()) ? 'See result' : played ? 'Continue' : 'Start';
  }
  const days = streak(games[mode], entries(), dayKey());
  $('home-note').textContent = !game ? 'Today has no case on file. Past cases are still open.'
    : days ? `Streak: ${plural(days, 'day')}` : 'Five statements. Which ones are lies?';
  room.setLabel(LABELS[mode].toUpperCase());
  room.setMode('idle');
  showScreen('home');
}

function openCase() {
  if (isDone(game, entry())) {
    showResult();
    return;
  }
  // `live` marks a case started on its own day: only those count for the streak
  if (!rehearsal) entries()[game.date] ??= { picks: [], live: game.date === dayKey() };
  index = entry().picks.length;
  showStatement();
}

// ---- One statement ----

function showStatement() {
  $('case').textContent = `CASE #${game.caseNumber} · ${LABELS[mode].toUpperCase()}`;
  $('count').textContent = `STATEMENT ${index + 1} OF ${game.statements.length}`;
  $('statement').textContent = game.statements[index].text;
  $('next').textContent = index + 1 < game.statements.length ? 'Next statement' : 'Close the case';
  finding.hidden = $('next').hidden = true;
  $('answers').hidden = false;
  $('answers').classList.remove('locked');
  document.querySelector('.pressed')?.classList.remove('pressed');
  steps.forEach((el) => el.classList.remove('on'));
  card.scrollTop = 0;
  room.setMode('idle');
  showScreen('play');
}

function setDrop(px) {
  drop = px;
  card.style.setProperty('--drop', `${px}px`);
}

async function answer(button) {
  if (busy) return;
  busy = true;
  const statement = game.statements[index];
  const pick = button.dataset.answer === 'true';
  const right = pick === statement.answer;
  // Saved before the verdict, so reloading the page gives no second try
  entry().picks.push(pick);
  write(PROGRESS, progress);
  feedback.click();
  button.classList.add('pressed');
  $('answers').classList.add('locked');

  // The card drops out of the way: all eyes on the machine
  setDrop(Math.round(card.offsetHeight * 0.72));
  card.classList.add('away');
  room.setMode('tense');
  frameScene();
  await wait(750);
  room.setMode(statement.answer ? 'calm' : 'spike');
  await wait(1500);

  const word = statement.answer ? 'TRUE' : 'FALSE';
  const verdict = statement.answer ? 'Statement confirmed.' : 'Statement contradicted.';
  $('stamp').textContent = word;
  $('stamp').className = `is-${statement.answer}`;
  $('verdict').textContent = verdict;
  $('score').textContent = right ? '✓ CORRECT' : '✗ WRONG';
  $('score').className = `is-${right}`;
  $('reveal').textContent = statement.reveal;
  $('fact').textContent = statement.funFact;

  // The card grows upwards: hold its top edge in place, then slide the whole card up
  const oldTop = card.getBoundingClientRect().top;
  card.classList.add('instant');
  $('answers').hidden = true;
  finding.hidden = $('next').hidden = false;
  setDrop(drop + oldTop - card.getBoundingClientRect().top);
  card.getBoundingClientRect(); // flush, so the jump is not animated
  card.classList.remove('instant', 'away');
  drop = 0;
  frameScene();
  await wait(430);

  $('stamp').classList.add('on');
  await wait(160);
  feedback.stamp();
  await wait(380);
  $('verdict').classList.add('on');
  await wait(260);
  $('score').classList.add('on');
  if (right) {
    feedback.right();
  } else {
    feedback.wrong();
    $('stage').classList.add('shake');
  }
  $('live').textContent = `${word}. ${verdict} ${right ? 'Correct' : 'Wrong'}. ${statement.reveal} ${statement.funFact}`;
  await wait(300);
  finding.querySelector('.note').classList.add('on');
  $('next').focus({ preventScroll: true });
  busy = false;
}

// ---- Result ----

// One deflection per statement: violent for a lie, small for the truth
function tracePath() {
  const parts = game.statements.map(({ answer }, i) => {
    const size = answer ? 7 : 46;
    const peaks = [0, 0.35, -0.6, 1, -0.9, 0.55, -0.3, 0.12, 0];
    return peaks.map((p, k) => `${i * 120 + 24 + k * 9} ${(64 - p * size).toFixed(1)}`).join(' L');
  });
  return `M0 64 L${parts.join(' L')} L600 64`;
}

function showResult() {
  const { picks, live } = entry();
  const points = score(game, picks);
  $('result-case').textContent = `CASE #${game.caseNumber} · ${LABELS[mode].toUpperCase()}`;
  $('points').textContent = `${points}/${picks.length}`;
  $('trace').setAttribute('d', tracePath());
  $('marks').replaceChildren(...marks(game, picks).map((ok, i) => {
    const li = document.createElement('li');
    li.className = `is-${ok}`;
    li.textContent = ok ? '✓' : '✗';
    li.setAttribute('aria-label', `Statement ${i + 1}: ${ok ? 'correct' : 'wrong'}`);
    return li;
  }));
  const days = streak(games[mode], entries(), dayKey());
  $('result-note').textContent = live ? `Streak: ${plural(days, 'day')}` : 'Practice case. It does not count towards your streak.';
  $('share').textContent = 'Share';
  $('link').hidden = true;
  room.setMode('idle');
  showScreen('result');
  syncScores();
}

async function share() {
  const text = shareText(GAME_NAME, LABELS[mode], game, entry().picks, location.origin + location.pathname);
  try {
    await navigator.clipboard.writeText(text);
    $('share').textContent = 'Copied';
  } catch {
    // Clipboard blocked, for example without https: show the text ready to copy
    $('link').hidden = false;
    $('link').value = text;
    $('link').select();
    frameScene();
  }
}

// ---- Ranking ----

let syncing = Promise.resolve();

// Hands in finished cases of today and yesterday that the server does not have yet
function syncScores() {
  syncing = syncing.then(async () => {
    const name = read(NAME, '');
    const sent = read(SENT, {});
    if (!name) return;
    for (const day of [dayBefore(dayKey()), dayKey()]) {
      const row = scoreRow(name, games, progress, day);
      if (!row || JSON.stringify(sent[day]) === JSON.stringify(row)) continue;
      await postScore(day, row);
      write(SENT, { [day]: row });
    }
  }).catch((error) => console.warn('Score not sent, will retry:', error.message));
  return syncing;
}

let rankingRequest = 0;

async function showRanking(field) {
  const request = ++rankingRequest;
  const day = dayKey();
  const name = read(NAME, '');
  document.querySelectorAll('#ranking-tabs button').forEach((tab) => tab.setAttribute('aria-pressed', tab.dataset.field === field));
  $('join').hidden = Boolean(name);
  $('ranking-date').textContent = longDate(day);
  $('ranking-list').replaceChildren();
  $('ranking-note').textContent = 'Loading …';
  if (!$('ranking').open) $('ranking').showModal();
  try {
    await syncScores();
    const { rows, me } = await loadRanking(day, field);
    if (request !== rankingRequest) return; // another tab was tapped meanwhile
    $('ranking-list').replaceChildren(...[...withRanks(rows), ...(me ? [me] : [])].map((row) => {
      const li = document.createElement('li');
      if (row.mine) li.className = 'mine';
      const points = `${row.points}/${field === 'total' ? 10 : 5}`;
      li.append(...[`${row.rank}.`, row.name, points].map((text) => Object.assign(document.createElement('span'), { textContent: text })));
      return li;
    }));
    const listed = me || rows.some((row) => row.mine);
    $('ranking-note').textContent = !rows.length ? 'No results yet today.'
      : name && !listed ? "Close today's case to get on the list." : '';
  } catch (error) {
    if (request !== rankingRequest) return;
    console.warn('Ranking not loaded:', error.message);
    $('ranking-note').textContent = 'The ranking is out of reach. Check your connection and try again.';
  }
}

// ---- Past cases ----

function showFiles() {
  const today = dayKey();
  const rows = games[mode].filter((g) => DEV_MODE || g.date <= today).reverse().map((g) => {
    const saved = entries()[g.date];
    const state = isDone(g, saved) ? `${score(g, saved.picks)}/5` : saved?.picks.length ? 'Started' : g.date > today ? 'Future' : 'Open';
    const row = document.createElement('button');
    row.type = 'button';
    row.append(...[`Case #${g.caseNumber}`, longDate(g.date), state].map((text) => Object.assign(document.createElement('span'), { textContent: text })));
    row.addEventListener('click', () => {
      $('files').close();
      showHome(g.date);
    });
    return row;
  });
  $('files-title').textContent = `${LABELS[mode]} case files`;
  $('files-list').replaceChildren(...rows);
  $('files').showModal();
}

// ---- Wiring ----

function drawSoundButton() {
  const on = feedback.isOn();
  $('sound').setAttribute('aria-pressed', on);
  $('sound').innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="${on ? 'M16.5 8.5a5 5 0 0 1 0 7M19 6a9 9 0 0 1 0 12' : 'm17 9.5 5 5m0-5-5 5'}"/></svg>`;
}

const onClick = (id, action) => $(id).addEventListener('click', (event) => {
  if (busy) return;
  feedback.click();
  action(event);
});

// Any first tap starts the music
document.addEventListener('click', feedback.unlock, true);

$('tabs').addEventListener('click', ({ target }) => {
  if (!target.dataset.mode) return; // the active tab leads back from a past case to today
  feedback.click();
  mode = target.dataset.mode;
  write(LAST_MODE, mode);
  showHome();
});
$('answers').addEventListener('click', ({ target }) => {
  const button = target.closest('.answer');
  if (button) answer(button);
});
onClick('start', openCase);
onClick('next', () => {
  index++;
  if (index < game.statements.length) showStatement();
  else showResult();
});
onClick('share', share);
onClick('back', () => showHome());
onClick('logo', () => showHome());
onClick('open-files', showFiles);
onClick('close-files', () => $('files').close());
for (const button of document.querySelectorAll('.open-ranking')) {
  button.addEventListener('click', () => {
    feedback.click();
    showRanking(mode);
  });
}
onClick('close-ranking', () => $('ranking').close());
$('ranking-tabs').addEventListener('click', ({ target }) => {
  if (target.dataset.field) showRanking(target.dataset.field);
});
$('join').addEventListener('submit', (event) => {
  event.preventDefault();
  const name = $('name').value.trim().replace(/\s+/g, ' ');
  if (!name) return;
  write(NAME, name);
  showRanking(document.querySelector('#ranking-tabs [aria-pressed=true]').dataset.field);
});
onClick('again', () => {
  rehearsal = { picks: [], live: false };
  openCase();
});
onClick('reset', () => {
  progress = {};
  for (const [key, value] of [[PROGRESS, progress], [NAME, ''], [SENT, {}]]) write(key, value);
  forgetPlayer([dayBefore(dayKey()), dayKey()]).catch((error) => console.warn('Player not deleted:', error.message));
  $('files').close();
  showHome();
});
$('sound').addEventListener('click', () => {
  feedback.toggle();
  drawSoundButton();
});
$('stage').addEventListener('animationend', (event) => {
  if (event.animationName === 'shake') $('stage').classList.remove('shake');
});
addEventListener('resize', frameScene);
// Back after midnight: offer the new case
let shownDay = dayKey();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || shownDay === dayKey()) return;
  shownDay = dayKey();
  if (document.body.dataset.screen === 'home') showHome();
});

document.title = GAME_NAME;
$('logo').textContent = $('cover-logo').textContent = GAME_NAME;
document.querySelectorAll('.dev').forEach((el) => { el.hidden = !DEV_MODE; });
drawSoundButton();

try {
  // shortcut: future answers are in these files too; fine among friends, serve per day from a backend to stop cheating
  const load = async (name) => {
    const response = await fetch(`data/${name}.json`);
    if (!response.ok) throw new Error(`${name}: ${response.status}`);
    return response.json();
  };
  const [atlas, archive] = await Promise.all(['atlas', 'archive'].map(load));
  games = { atlas, archive };
  showHome();
  if (scoreRow('', games, progress, dayKey()) || scoreRow('', games, progress, dayBefore(dayKey()))) syncScores();
} catch (error) {
  console.error('Cases not loaded:', error);
  showHome();
  $('home-case').textContent = 'Files missing';
  $('home-note').textContent = 'The case files could not be loaded. Check your connection and reload.';
}
document.fonts.ready.then(frameScene);

try {
  if (new URLSearchParams(location.search).has('lite')) throw new Error('lite view requested');
  const { createScene } = await import('./scene.js');
  room = await createScene($('scene'), LABELS[mode].toUpperCase());
  room.setLabel(LABELS[mode].toUpperCase()); // the player may have switched while it was loading
  frameScene();
  $('scene').classList.add('ready');
} catch (error) {
  // No WebGL: the game stays playable on a plain background
  console.warn('3D scene disabled:', error.message);
  document.body.classList.add('lite');
}
