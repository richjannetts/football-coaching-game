import './style.css';
import { registerSW } from 'virtual:pwa-register';
import * as store from './lib/storage.js';
import * as narrator from './lib/narrator.js';
import * as sfx from './lib/sfx.js';
import { createStage, ABORT } from './game/stage.js';
import { chapter1 } from './game/chapter1.js';
import { chapter2 } from './game/chapter2.js';
import { chapter3 } from './game/chapter3.js';
import { chapter4 } from './game/chapter4.js';
import { chapter5 } from './game/chapter5.js';
import { chapter6 } from './game/chapter6.js';
import { chapter7 } from './game/chapter7.js';
import { chapter8 } from './game/chapter8.js';
import { chapter9 } from './game/chapter9.js';
import { chapter10 } from './game/chapter10.js';
import quiz from './data/quiz.json';
import levels from './data/levels.json';
import stickers from './data/stickers.json';
import { buildAlbum, newShinies } from './lib/album.js';
import { quizFor } from './lib/quiz.js';
import { detectPlatform } from './lib/platform.js';
import { hasPointed } from './lib/firstTap.js';
import { installScreen, welcomeScreen, startScreen, storyScreen, setupScreen, menuScreen, teamScreen, albumScreen, gateScreen, grownUpsScreen, cupScreen, cupWinScreen } from './screens.js';
import * as teams from './lib/teamState.js';
import difficulty from './data/difficulty.json';
import replayData from './data/replays.json';
import { readReplays, startReplay, finishReplayLevel, addGoal, pathProgress } from './lib/replays.js';
import { buildClock, orderOf, levelAfter, minuteOf } from './lib/clock.js';
import { readCup, winRound, ladder, scoreBefore, roundLevels, goalLevelsFor } from './lib/cup.js';
import { LAST_STEP, readHelp, restartOf, stepFor, recordHelp } from './lib/help.js';
import { burst, burstFrom } from './lib/confetti.js';
import { hasLeadIn, leadInPages, leadInPicture } from './lib/leadin.js';


const app = document.getElementById('app');
const VERSION = __APP_VERSION__;
// A level can list extra spots it needs, such as the kick-in spot on the side line.
chapter5.spots = ['kick-in-left'];
chapter8.spots = ['corner-right'];
chapter10.spots = ['penalty-spot'];
// Levels that blow their own half-time or final whistle.
chapter6.ownHalfTime = true;
chapter10.ownFullTime = true;
const chapters = { 1: chapter1, 2: chapter2, 3: chapter3, 4: chapter4, 5: chapter5, 6: chapter6, 7: chapter7, 8: chapter8, 9: chapter9, 10: chapter10 };

let profile = store.load('profile');
let progress = store.load('progress', {});
// Playing a match again against a new team (see src/lib/replays.js).
let replays = readReplays(store.load('replays'));
const saveReplays = (next) => {
  replays = next;
  store.save('replays', replays);
};
let updateReady = false;
// The level being played, so it can be stopped if she leaves the game.
let liveStage = null;
let onMenu = false;
let skippedInstall = false;
let applyUpdate = () => {};

const isInstalled = () => globalThis.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

const platform = detectPlatform(navigator.userAgent, navigator.maxTouchPoints || 0);

// Android Chrome offers its own install box. Keep hold of it so the install
// screen can show a one-tap "Install Spots!" button.
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  if (app.querySelector('.install')) boot();
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
});

function show(el) {
  onMenu = false;
  // A replay's other team is only laid over the top while a level plays.
  if (!el.classList.contains('chapter')) {
    teams.setMatch(null);
    tellNames();
  }
  app.replaceChildren(el);
  window.scrollTo(0, 0);
}

// ---- Screen size ----
// Use the real window height, and check again after the phone turns, so the
// game always fills the screen the right way round.
function fitHeight() {
  document.documentElement.style.setProperty('--app-h', `${window.innerHeight}px`);
  window.scrollTo(0, 0);
}
const refit = () => [0, 150, 500].forEach((ms) => setTimeout(fitHeight, ms));
window.addEventListener('resize', refit);
window.addEventListener('orientationchange', refit);
fitHeight();

// ---- Offline support and updates ----
// The service worker stores every file on first visit. A new version is only
// offered on the menu, between chapters, never in the middle of one.
if ('serviceWorker' in navigator) {
  applyUpdate = registerSW({
    onNeedRefresh() {
      updateReady = true;
      if (onMenu) goMenu(false);
    },
  });
}

narrator.prepare(import.meta.env.BASE_URL);
sfx.setEnabled(!store.load('soundsOff'));
const tellNames = () => {
  const t = teams.myTeam(profile);
  narrator.setVars({ name: profile?.name || '', team: t.name, them: t.theirName, colours: teams.ourKitWords(profile) });
};
tellNames();
if (isInstalled()) store.askToKeepData();

// ---- Screens ----
function boot() {
  if (!isInstalled() && !skippedInstall) {
    show(
      installScreen({
        platform,
        canInstall: !!installPrompt,
        onInstall: async () => {
          const prompt = installPrompt;
          if (!prompt) return;
          prompt.prompt();
          const { outcome } = await prompt.userChoice;
          if (outcome === 'accepted') installPrompt = null;
          boot();
        },
        onSkip: () => {
          skippedInstall = true;
          boot();
        },
      })
    );
    return;
  }
  if (!store.load('agreed')) {
    show(
      welcomeScreen({
        onAgree: () => {
          store.save('agreed', true);
          boot();
        },
      })
    );
    return;
  }
  // Always start with one tap, so sound is allowed to play.
  show(
    startScreen({
      profile,
      onStart: () => (profile ? goMenu(true) : goStory()),
    })
  );
}

// ---- A new player's first run ----
// A short story, then she makes her player, meets her team-mates, sets up
// the other team, and a last story page takes her to the path (Rich asked
// for a lead-in and for both teams to be set up first, 27th November 2026).
// Everything here can be changed later from the My team button.
const COACH = stickers.pages.flatMap((p) => p.stickers || []).find((st) => st.kind === 'coach');
const storyPages = (part) =>
  part === 'start'
    ? [
        { line: 'story.morning', scene: 'morning' },
        { line: 'story.coach', scene: 'coach' },
        { line: 'story.you', scene: 'you' },
      ]
    : [
        // The sticker book is explained before her first level (Rich, 27th
        // November 2026), then the team goes to the pitch.
        { line: 'story.stickers', scene: 'stickers' },
        { line: 'story.ready', scene: 'ready' },
      ];

// Every step has a back button that goes one step back (Rich asked, 27th
// November 2026): story, her player, her team-mates, the other team, and
// the last story page.
function goStory(part = 'start', atEnd = false) {
  tellNames();
  const pages = storyPages(part);
  const el = storyScreen({
    pages,
    startAt: atEnd ? pages.length - 1 : 0,
    team: teams.myTeam(profile),
    profile,
    coach: COACH,
    album: albumNow(),
    onBack: part === 'start' ? null : () => goTeam(true, 'them'),
    onDone: () => (part === 'start' ? firstSetup() : goMenu(true)),
  });
  show(el);
  el.begin(); // called from a tap, so sound can start
}

// Her own player, on the first run: back goes to the last story page.
function firstSetup() {
  goSetup(() => goTeam(true, 'name'), () => goStory('start', true));
}

function goSetup(then, back) {
  const el = setupScreen({
    profile,
    onBack: back,
    onDone: (next) => {
      profile = next;
      store.save('profile', profile);
      tellNames();
      if (typeof then === 'function') then();
      else goMenu(true);
    },
  });
  show(el);
  el.begin(); // called from a tap, so sound can start
}

// The team screen. Tapping a player opens the same setup screen as her own.
// mode 'both' comes from the menu. 'name', 'us' then 'them' are the
// first-run steps: name the team, meet the team-mates, set up the other team.
function goTeam(speak = true, mode = 'both') {
  const el = teamScreen({
    team: teams.myTeam(profile),
    kits: teams.kitOptions,
    mode,
    onBack: () => {
      tellNames();
      if (mode === 'name') firstSetup();
      else if (mode === 'us') goTeam(true, 'name');
      else if (mode === 'them') goTeam(true, 'us');
      else goMenu(false);
    },
    onNext: () => {
      tellNames();
      if (mode === 'name') goTeam(true, 'us');
      else if (mode === 'us') goTeam(true, 'them');
      else goStory('end');
    },
    onPlayer: (i) => {
      const p = teams.myTeam(profile).squad[i];
      if (p.you) return goSetup(() => goTeam(false, mode), () => goTeam(false, mode));
      const setup = setupScreen({
        profile: p,
        who: 'friend',
        kit: p.keeper ? 'keeper' : 'us',
        onBack: () => goTeam(false, mode),
        onDone: (next) => {
          teams.savePlayer(i, next);
          goTeam(false, mode);
        },
      });
      show(setup);
      setup.begin();
    },
    onTeamName: teams.saveTeamName,
    onTheirName: teams.saveTheirName,
    onTheirKit: teams.saveTheirKit,
    onOurKit: teams.saveOurKit,
  });
  show(el);
  if (speak) el.begin();
}

// The sticker album as it stands: worked out from her progress and team.
function albumNow() {
  const t = teams.myTeam(profile);
  return buildAlbum(stickers, { squad: t.squad, teamName: t.name, progress, levels });
}

// The album page a sticker sits on, with its page number.
function pageOf(album, st) {
  const index = album.pages.findIndex((p) => p.id === st.page);
  return index < 0 ? null : { ...album.pages[index], index };
}

function goAlbum() {
  const el = albumScreen({ album: albumNow(), onBack: () => goMenu(false) });
  show(el);
  el.begin();
}

// ---- The cup and the match clock ----
// The matches make a cup of four: Round 1, the quarter-final, the semi-final
// and the final, each with something new (Rich, 27th December 2026). Round 1
// of her first cup is her first time through the match, saved in
// progress. Every other round is played like a replay (src/lib/replays.js),
// so her own progress, stickers and team never change.
// justPassed: the level she has only now finished for the first time, so
// the clock can show its hand moving on.
let justPassed = null;
// Set when she wins the final, so the celebration is never missed, even if
// she taps the house instead of the arrow.
let pendingCupWin = false;
const MATCH = levels.matches[0];
const CUP = levels.cup;
const ROUNDS = CUP.rounds;
// Round 1 of her first cup is saved in progress: is it finished?
const firstRoundDone = () => roundLevels(ROUNDS[0]).every((n) => progress[`ch${n}`]);
// Before the four matches, Round 1 was levels 1 to 4.
const playedBefore = [1, 2, 3, 4].every((n) => progress[`ch${n}`]);
const savedCup = store.load('cup');
let cup = readCup(savedCup, ROUNDS, playedBefore);
const saveCup = (next) => {
  cup = next;
  store.save('cup', cup);
};

// A player from before the four matches starts the new cup at Round 1. A
// match she was part way through no longer fits, so it is put away. Her
// stickers, levels and cups won all stay.
if (cup.moved && savedCup?.v !== cup.v) {
  if (replays.current) saveReplays({ ...replays, current: null });
  saveCup(cup);
}

// How much help she gets at each restart (see src/lib/help.js).
let help = readHelp(store.load('help'), progress, CUP.sameRestart);
store.save('help', help);
const helpId = (n) => restartOf(n, CUP.sameRestart);
// Her first run counts as match 0. Every other match has its own number.
const matchNo = () => replays.current?.number ?? 0;
const helpStep = (n) => stepFor(help, helpId(n), matchNo());

// Her very first time through the match: Round 1 of her first cup.
const firstRun = () => !replays.current && !cup.moved && cup.won === 0 && cup.round === 0 && !firstRoundDone();
// Is a round going now, or is she between rounds?
const playing = () => !!replays.current || firstRun();
// The round being played, or next to play.
function roundNow() {
  const cur = replays.current;
  const index = cur && Number.isInteger(cur.round) ? cur.round : cup.round;
  return { ...(ROUNDS[index] || ROUNDS[0]), index };
}
// Which moments the clock shows as finished.
function clockProgress() {
  if (replays.current) return pathProgress(replays, progress);
  if (firstRun()) return progress;
  return pathProgress({ current: { done: [] } }, progress);
}
const tellRound = (round) => narrator.setVars({ round: round.spoken });

function goMenu(speak) {
  if (pendingCupWin) {
    pendingCupWin = false;
    goCupWin();
    return;
  }
  const movedFrom = justPassed;
  justPassed = null;
  const cur = replays.current;
  const round = roundNow();
  const live = playing();
  const clock = buildClock(round.halves, clockProgress(), round.minutes);
  // Between rounds every moment waits for the next round to start.
  if (!live) clock.markers.forEach((m) => (m.state = 'locked'));
  const newCup = !live && cup.round === 0;
  show(
    menuScreen({
      profile,
      team: teams.myTeam(profile),
      album: albumNow(),
      updateReady,
      clock,
      round,
      cup: ladder(ROUNDS, { round: round.index }),
      cupsWon: cup.won,
      opponent: cur ? { name: cur.opponent.name, kit: teams.previewKit(cur.opponent.kit) } : null,
      movedFrom: live ? movedFrom : null,
      nextButton: live ? null : { kind: newCup ? 'cup' : 'round', onTap: () => goCup(false) },
      onAlbum: goAlbum,
      onTeam: () => goTeam(true),
      onChapter: (n, locked) => {
        if (locked) {
          narrator.say([live ? 'menu.locked' : 'menu.lockedRound']);
          return;
        }
        goLevel(n);
      },
      onGrownUps: () => show(gateScreen({ onPass: goGrownUps, onBack: () => goMenu(false) })),
      onUpdate: () => applyUpdate(true),
    })
  );
  onMenu = true;
  if (cur) narrator.setVars({ them: cur.opponent.name });
  tellRound(round);
  if (!speak) return;
  // The first time she has a sticker, the voice shows her the book too.
  const book = albumNow().count > 0 && !hasPointed('album') ? ['menu.album'] : [];
  if (!live) narrator.say([newCup ? (cup.won ? 'menu.newCup' : 'menu.fourCup') : 'menu.nextRound', ...book]);
  else if (movedFrom != null) narrator.say(['menu.moved', ...book]);
  else narrator.say([cur ? 'menu.replay' : 'menu.welcome', ...book]);
}

// The next round of the cup: who we play, and what is new.
// justWon: she has only now won the round before.
function goCup(justWon) {
  const round = { ...ROUNDS[cup.round], index: cup.round };
  const ourKit = teams.myTeam(profile).ourKit;
  const plan = startReplay(replays, { match: MATCH.id, opponents: replayData.opponents, ourKit, mirrorable: replayData.mirrorable, endings: replayData.endings });
  plan.current.round = round.index;
  const opponent = plan.current.opponent;
  const warn = round.consequences && !store.load('consequencesOff') ? ['cup.finalLose'] : [];
  const lines = [...(justWon ? ['sfx.cheer', 'cup.through'] : []), `cup.${round.id}`, ...warn, 'cup.vs', 'cup.go'];
  const el = cupScreen({
    cup: ladder(ROUNDS, cup),
    cupsWon: cup.won,
    round,
    opponent,
    kit: teams.previewKit(opponent.kit),
    lines,
    onBack: () => goMenu(false),
    onPlay: () => {
      saveReplays(plan);
      goMenu(false);
      // Inside the tap, so the voice can start.
      narrator.say(['cup.letsGo']);
    },
  });
  show(el);
  narrator.setVars({ them: opponent.name });
  tellRound(round);
  el.begin();
}

// She won the final: she has won the cup!
function goCupWin() {
  const el = cupWinScreen({
    team: teams.myTeam(profile),
    profile,
    lines: ['sfx.goal', 'cup.won', 'sfx.cheer', 'cup.coach', 'cup.again'],
    celebrate: (fromEl) => {
      const t = teams.myTeam(profile);
      const colours = [t.kit.us.shirt, t.kit.us.stripe, '#ffffff', '#facc15', '#f59e0b'];
      [0, 900, 2000, 3400].forEach((ms) => setTimeout(() => el.isConnected && (ms ? burst({ colours, count: 70 }) : burstFrom(fromEl, { colours, count: 90 })), ms));
    },
    onDone: () => goMenu(true),
  });
  show(el);
  el.begin();
}

function goGrownUps() {
  show(
    grownUpsScreen({
      version: VERSION,
      onBack: () => goMenu(false),
      onEditPlayer: () => goSetup(null, goGrownUps),
      showWords: !!store.load('showWords'),
      onToggleWords: (on) => store.save('showWords', on),
      sounds: sfx.isEnabled(),
      onToggleSounds: (on) => {
        sfx.setEnabled(on);
        store.save('soundsOff', !on);
      },
      consequences: !store.load('consequencesOff'),
      onToggleConsequences: (on) => store.save('consequencesOff', !on),
      replay: replays.current
        ? { name: replays.current.opponent.name, round: roundNow().label, done: replays.current.done.filter((n) => roundLevels(roundNow()).includes(n)).length, total: roundLevels(roundNow()).length }
        : null,
      onStopReplay: () => {
        saveReplays({ ...replays, current: null });
        goGrownUps();
      },
      onDelete: () => {
        narrator.stop();
        store.deleteEverything();
        teams.forgetTeam();
        profile = null;
        progress = {};
        location.reload();
      },
    })
  );
}

// How a level is played. The help follows the restart, not the match.
// Every round after her first brings its own side of the pitch and ending. Each round has its own order, so the score as a level starts,
// the minute on the clock and the level after it all come from the round.
function modeFor(n) {
  const cur = replays.current;
  const round = roundNow();
  const order = orderOf(round.halves);
  const goals = round.goals || {};
  const [firstHalf] = round.halves;
  const step = helpStep(n);
  const story = {
    level: n,
    difficulty: difficulty.order[step],
    // Her first time with no dots at this restart, so the voice says so.
    dotsGone: !difficulty.levels[difficulty.order[step]].dots && help[helpId(n)]?.step !== step,
    // She has played this level before, so the explaining is shorter.
    repeat: !!progress[`ch${n}`],
    next: levelAfter(order, n),
    before: scoreBefore(goals, order, n),
    minute: minuteOf(round.halves, n, round.minutes),
    goal: goals[String(n)] || null,
    halfTimeAfter: round.halves.length > 1 && firstHalf.at(-1) === n,
    fullTimeAfter: order.at(-1) === n,
    goalLevels: goalLevelsFor(round, difficulty.consequences.goalLevels, CUP.comeback),
  };
  if (!cur) return story;
  return {
    ...story,
    mirror: cur.mirror.includes(n),
    goals: { ...cur.goals },
    consequences: !!round.consequences && !store.load('consequencesOff'),
    ending: cur.ending,
    onGoal: (side) => saveReplays(addGoal(replays, side)),
  };
}

// Before each level, a few picture pages: what the restart is, what the
// rule says and how we play it in our team (Rich asked, 8th December 2026).
// The first time she meets a restart she hears it all. After that she sees
// only the rule page, with a white button to hear it all again. Once she is
// on the least help she goes straight to the pitch, where the same white
// button waits. Every page turn is a tap, so the level's first line can
// start inside it.
function goLevel(n, { full = null } = {}) {
  if (!hasLeadIn(n)) return goChapter(n);
  const seen = store.load('leadIns', {});
  const step = helpStep(n);
  if (full == null && step >= LAST_STEP) return goChapter(n);
  const all = full ?? (step === 0 && !seen[helpId(n)]);
  const team = teams.myTeam(profile);
  const mates = team.squad.filter((p) => !p.you && !p.keeper);
  const pages = leadInPages(n, { full: all }).map((p) => ({ line: p.line, draw: () => leadInPicture(p.pic, { profile, mates }) }));
  const el = storyScreen({
    pages,
    team,
    profile,
    coach: COACH,
    cls: 'lead-in',
    onBack: () => goMenu(false),
    more: all ? null : { line: 'lead.again', onTap: () => goLevel(n, { full: true }) },
    onDone: () => {
      if (all) store.save('leadIns', { ...store.load('leadIns', {}), [helpId(n)]: true });
      goChapter(n);
    },
  });
  show(el);
  el.begin(); // called from a tap, so sound can start
}

function goChapter(n) {
  const cur = replays.current;
  teams.setMatch(cur ? cur.opponent : null);
  if (cur) narrator.setVars({ them: cur.opponent.name });
  liveStage?.leave();
  const stage = createStage({ profile, onHome: () => goMenu(true), showWords: !!store.load('showWords'), spots: chapters[n].spots || [], mode: modeFor(n), onExplain: helpStep(n) >= LAST_STEP && hasLeadIn(n) ? () => goLevel(n, { full: true }) : null });
  liveStage = stage;
  show(stage.el);
  stage.el.dataset.chapter = n;
  // The chapter's first line is spoken now, inside the tap that opened it.
  chapters[n](stage)
    .then(() => matchWhistle(n, stage))
    .then(() => finishChapter(n, stage))
    .catch((err) => {
      if (err === ABORT) return;
      console.error(err);
      stage.leave();
      goMenu(false);
    });
}

// Half-time and full time, for moments that end a half or the match
// without saying so themselves (levels 6 and 10 have their own).
async function matchWhistle(n, stage) {
  const m = stage.mode;
  const ours = stage.players.map((p) => p.el);
  if (m.fullTimeAfter && !chapters[n].ownFullTime) {
    stage.setBusy(true);
    await stage.play(['sfx.whistle', 'ft.whistle', 'ft.handshake'], { 'ft.whistle': () => stage.jump(ours), 'ft.handshake': () => stage.jump([...ours, ...stage.them]) });
  } else if (m.halfTimeAfter && !chapters[n].ownHalfTime) {
    stage.setBusy(true);
    await stage.play(['sfx.whistle', 'ht.whistle']);
  }
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

async function finishChapter(n, stage) {
  const firstTime = !progress[`ch${n}`];
  const round = roundNow();
  const order = orderOf(round.halves);
  const wasFirstRun = firstRun();
  help = recordHelp(help, helpId(n), matchNo(), stage.usedGlow);
  store.save('help', help);
  // In a replay, "first time" means the first time in this round: that is
  // when the clock moves on.
  let movesUp = firstTime;
  let roundWon = false;
  if (replays.current) {
    const r = finishReplayLevel(replays, n, order);
    movesUp = r.firstTime;
    roundWon = r.matchDone;
    saveReplays(r.state);
  }
  const before = albumNow();
  progress = { ...progress, [`ch${n}`]: true };
  store.save('progress', progress);
  if (wasFirstRun && firstRoundDone()) roundWon = true;
  // Winning a round moves her on in the cup. Winning the final wins it.
  let cupWon = false;
  if (roundWon) {
    const w = winRound(cup, ROUNDS);
    saveCup(w.cup);
    cupWon = w.cupWon;
    pendingCupWin = cupWon;
  }
  const next = levelAfter(order, n);
  if (movesUp && next != null && !roundWon) justPassed = n;
  const after = albumNow();
  // Finishing the last level of a match gives its shiny sticker.
  const shiny = newShinies(before, after)[0] || null;
  // "Level three done!" says the level's place in this round's order.
  const place = order.indexOf(n) + 1;
  narrator.setVars({ levelNo: NUMBER_WORDS[place] || String(place) });
  const end = stage.showEnd({
    level: n,
    // A right bonus answer wins the next sticker, once for each level.
    prize: progress[`bonus${n}`] ? null : after.next,
    prizePage: progress[`bonus${n}`] || !after.next ? null : pageOf(after, after.next),
    shiny,
    // Once she has won its sticker, the question has done its job.
    question: progress[`bonus${n}`] ? null : quizFor(quiz, n),
    firstTime,
    onBonus: () => {
      progress = { ...progress, [`bonus${n}`]: true };
      store.save('progress', progress);
    },
    // The first time, the arrow goes back to the clock so she sees it move
    // on. Playing a level again goes straight on to the next one. At full
    // time of a round, the arrow goes on in the cup.
    onNext: roundWon
      ? () => (cupWon ? goMenu(true) : goCup(true))
      : next != null
        ? () => (movesUp ? goMenu(true) : goLevel(next))
        : null,
  });
  stage.setBusy(false);
  stage.showReady(false);
  await stage.play(['sfx.sticker', `c${n}.end`, ...(shiny ? ['end.shiny'] : [])]).catch(() => {});
  await end.startQuiz().catch(() => {});
}

// ---- Always open on the front page ----
// A phone often keeps the game where she left it, so coming back days later
// would drop her straight into a level or the path. Rich wants it to open
// on the front page every time (8th December 2026). So if the game has been
// out of sight for a minute or more, go back to the front page. A quick
// look at another app and back leaves her where she was. The level she was
// in is left; it is saved only when finished, so she just plays it again.
const AWAY_MS = 60 * 1000;
let hiddenAt = null;
function backToFront() {
  if (hiddenAt == null) return;
  const away = Date.now() - hiddenAt;
  hiddenAt = null;
  if (away < AWAY_MS) return;
  if (app.querySelector('.start, .install, .welcome')) return;
  liveStage?.leave();
  liveStage = null;
  narrator.stop();
  boot();
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') hiddenAt = Date.now();
  else backToFront();
});
// Safari can also bring a page back from its memory without a visibility
// change.
window.addEventListener('pagehide', () => {
  hiddenAt ??= Date.now();
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) backToFront();
});

boot();
