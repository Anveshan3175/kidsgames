/* =========================================================
   WordSnake - Game Script
   A friendly spelling-snake game for children aged 4-8.
   No frameworks, no build step, no external dependencies.
   ========================================================= */
(function () {
  'use strict';

  /* =========================================================
     SECTION: Game configuration
     ========================================================= */
  const GRID = {
    cols: 20,
    rows: 13,
    wallMargin: 1 // letters/obstacles must stay this many cells away from the wall
  };

  const LETTER_COLORS = ['#2e9bff', '#ff9f45', '#a66cff', '#ff6b9e', '#3fa34d', '#f4b400'];

  // speedMs values are already halved from the original design (bigger number
  // = slower ticks = slower snake), so the snake moves at half its old speed.
  const RAW_LEVELS = [
    {
      id: 1,
      name: 'Level 1',
      wordLength: 4,
      speedMs: 520,
      speedLabel: 'Slow & Steady',
      obstacleCount: 3,
      words: ['FISH', 'BOOK', 'TREE', 'MOON', 'STAR']
    },
    {
      id: 2,
      name: 'Level 2',
      wordLength: 5,
      speedMs: 390,
      speedLabel: 'Medium Speed',
      obstacleCount: 4,
      words: ['TIGER', 'HOUSE', 'CLOUD', 'PLANT', 'WATER']
    },
    {
      id: 3,
      name: 'Level 3',
      wordLength: 6,
      speedMs: 290,
      speedLabel: 'Faster Fun',
      obstacleCount: 5,
      words: ['MONKEY', 'GARDEN', 'FLOWER', 'ROCKET', 'BRIDGE']
    }
  ];

  // Friendly, same-length backup words used automatically if a configured
  // word ever fails the unique-letter rule (see validateLevelWords below).
  const BACKUP_WORDS_BY_LENGTH = {
    4: ['BIRD', 'LEAF', 'KITE', 'DUCK', 'GATE', 'WIND', 'CORN', 'RAIN'],
    5: ['BRAVE', 'CHAIR', 'SMILE', 'DANCE', 'MUSIC', 'GHOST', 'LIGHT'],
    6: ['ISLAND', 'PENCIL', 'YELLOW', 'ORANGE', 'CASTLE', 'DRAGON']
  };

  /* =========================================================
     SECTION: Word validation
     ========================================================= */

  // Returns true only if `word` is made of A-Z letters with no repeats.
  function isValidWord(word) {
    if (typeof word !== 'string' || word.length === 0) return false;
    if (!/^[A-Z]+$/.test(word)) return false;
    const seen = new Set();
    for (const ch of word) {
      if (seen.has(ch)) return false;
      seen.add(ch);
    }
    return true;
  }

  // Walks every configured level/word, replacing any invalid word with a
  // same-length backup and logging a clear console error so the problem
  // is visible during development.
  function validateLevelWords(levels) {
    levels.forEach((level) => {
      const usedBackups = new Set();
      level.words = level.words.map((word) => {
        if (isValidWord(word) && word.length === level.wordLength) {
          return word;
        }
        console.error(
          `[WordSnake] Invalid word "${word}" in ${level.name} ` +
          '(letters must be unique A-Z). Replacing with a backup word.'
        );
        const candidates = BACKUP_WORDS_BY_LENGTH[level.wordLength] || [];
        const replacement = candidates.find(
          (c) => isValidWord(c) && !level.words.includes(c) && !usedBackups.has(c)
        );
        if (replacement) {
          usedBackups.add(replacement);
          return replacement;
        }
        console.error(`[WordSnake] No backup word available for length ${level.wordLength}.`);
        return word; // last resort, keep as-is
      });
    });
    return levels;
  }

  const LEVELS = validateLevelWords(RAW_LEVELS);

  /* =========================================================
     SECTION: localStorage persistence
     ========================================================= */
  const STORAGE_KEY = 'wordsnake_progress_v1';

  function isStorageAvailable() {
    try {
      const testKey = '__wordsnake_test__';
      window.localStorage.setItem(testKey, '1');
      window.localStorage.removeItem(testKey);
      return true;
    } catch (e) {
      return false;
    }
  }

  const storageAvailable = isStorageAvailable();

  function saveProgress() {
    if (!storageAvailable) return;
    try {
      const data = {
        highestUnlockedLevel: state.highestUnlockedLevel,
        bestScore: state.bestScore,
        soundOn: state.soundOn,
        mode: state.mode
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      // Storage failed (quota, private mode, etc). Game continues without it.
    }
  }

  function loadProgress() {
    const defaults = { highestUnlockedLevel: 1, bestScore: 0, soundOn: true, mode: 'practice' };
    if (!storageAvailable) return defaults;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return {
        highestUnlockedLevel: Number(parsed.highestUnlockedLevel) || 1,
        bestScore: Number(parsed.bestScore) || 0,
        soundOn: parsed.soundOn !== false,
        mode: parsed.mode === 'challenge' ? 'challenge' : 'practice'
      };
    } catch (e) {
      return defaults;
    }
  }

  /* =========================================================
     SECTION: Game state
     ========================================================= */
  const state = {
    screen: 'welcome-screen',
    mode: 'practice',
    soundOn: true,
    highestUnlockedLevel: 1,
    bestScore: 0,

    currentLevelIndex: 0,
    currentWordIndex: 0,
    score: 0,
    lives: 3,
    sessionWordsCompleted: [],

    letters: [],
    nextLetterIndex: 0,
    obstacles: [],

    snake: null,
    running: false,
    paused: false,
    tickHandle: null,
    renderLoopActive: false
  };

  /* =========================================================
     SECTION: Small DOM helpers
     ========================================================= */
  const $ = (id) => document.getElementById(id);

  let toastTimeoutId = null;
  function showToast(message, duration) {
    const el = $('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.remove('hidden-toast');
    if (toastTimeoutId) clearTimeout(toastTimeoutId);
    toastTimeoutId = setTimeout(() => {
      el.classList.add('hidden-toast');
    }, duration || 2000);
  }

  function showOverlay(id) {
    const el = $(id);
    if (el) el.classList.remove('hidden');
  }
  function hideOverlay(id) {
    const el = $(id);
    if (el) el.classList.add('hidden');
  }
  function hideAllOverlays() {
    ['pause-overlay', 'success-overlay', 'gameover-overlay', 'levelcomplete-overlay', 'final-overlay']
      .forEach(hideOverlay);
  }

  /* =========================================================
     SECTION: Screen management
     ========================================================= */
  function showScreen(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    const el = $(id);
    if (el) el.classList.add('active');
    state.screen = id;
    if (id !== 'game-screen') {
      stopTicking();
      state.renderLoopActive = false;
    }
  }

  /* =========================================================
     SECTION: Sound effects (Web Audio API, no audio files)
     ========================================================= */
  let audioCtx = null;
  function ensureAudioContext() {
    if (!state.soundOn) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function playTone(freq, duration, type, delay, peakGain) {
    if (!state.soundOn) return;
    const ctx = ensureAudioContext();
    if (!ctx) return;
    const startAt = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, startAt);
    gain.gain.setValueAtTime(0, startAt);
    gain.gain.linearRampToValueAtTime(peakGain || 0.2, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + (duration || 0.15));
    osc.connect(gain).connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + (duration || 0.15) + 0.05);
  }

  const sound = {
    correct() {
      playTone(880, 0.1, 'triangle', 0, 0.18);
      playTone(1180, 0.12, 'triangle', 0.08, 0.16);
    },
    wordComplete() {
      [660, 830, 990, 1320].forEach((f, i) => playTone(f, 0.16, 'triangle', i * 0.1, 0.18));
    },
    buttonClick() {
      playTone(520, 0.05, 'square', 0, 0.08);
    },
    error() {
      playTone(260, 0.18, 'sine', 0, 0.14);
      playTone(190, 0.22, 'sine', 0.1, 0.12);
    },
    hint() {
      playTone(360, 0.09, 'sine', 0, 0.1);
      playTone(300, 0.09, 'sine', 0.09, 0.08);
    },
    levelComplete() {
      [523, 659, 784, 1046].forEach((f, i) => playTone(f, 0.18, 'triangle', i * 0.12, 0.2));
    }
  };

  function setSoundOn(on) {
    state.soundOn = on;
    document.querySelectorAll('.sound-toggle').forEach((btn) => {
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    saveProgress();
  }

  /* =========================================================
     SECTION: Level management
     ========================================================= */
  function renderLevelCards() {
    const container = $('level-cards');
    if (!container) return;
    container.innerHTML = '';
    LEVELS.forEach((level, index) => {
      const unlocked = level.id <= state.highestUnlockedLevel;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `level-card level-${level.id}${unlocked ? '' : ' locked'}`;
      card.disabled = !unlocked;
      card.setAttribute('aria-label', `${level.name}${unlocked ? '' : ' (locked)'}`);
      card.innerHTML = `
        ${unlocked ? '' : '<span class="lock-icon">🔒</span>'}
        <h3>${level.name}</h3>
        <p>${level.wordLength}-letter words</p>
        <p>${level.speedLabel}</p>
        <p class="lc-words-list">${level.words.join(' · ')}</p>
      `;
      if (unlocked) {
        card.addEventListener('click', () => {
          sound.buttonClick();
          startLevel(index);
        });
      }
      container.appendChild(card);
    });
  }

  function startLevel(levelIndex) {
    state.currentLevelIndex = levelIndex;
    state.currentWordIndex = 0;
    state.score = 0;
    state.lives = 3;
    state.sessionWordsCompleted = [];
    showScreen('game-screen');
    loadNextWord();
    startRenderLoopIfNeeded();
  }

  /* =========================================================
     SECTION: Snake helpers
     ========================================================= */
  function createSnake() {
    const midRow = Math.floor(GRID.rows / 2);
    return {
      body: [
        { x: 3, y: midRow },
        { x: 2, y: midRow },
        { x: 1, y: midRow }
      ],
      dir: { x: 1, y: 0 },
      pendingDir: null
    };
  }

  function cellsEqual(a, b) {
    return a.x === b.x && a.y === b.y;
  }

  function isOppositeDir(a, b) {
    return a.x === -b.x && a.y === -b.y;
  }

  function changeDirection(newDir) {
    if (!state.running || state.paused || !state.snake) return;
    const activeDir = state.snake.pendingDir || state.snake.dir;
    if (isOppositeDir(newDir, activeDir) && state.snake.body.length > 1) {
      return; // block reversing into itself
    }
    state.snake.pendingDir = newDir;
  }

  /* =========================================================
     SECTION: Letter generation
     ========================================================= */
  function createLetters(word) {
    const occupied = new Set(state.snake.body.map((c) => `${c.x},${c.y}`));
    const letters = [];
    const minX = GRID.wallMargin;
    const maxX = GRID.cols - 1 - GRID.wallMargin;
    const minY = GRID.wallMargin;
    const maxY = GRID.rows - 1 - GRID.wallMargin;

    for (const char of word) {
      let placed = false;
      let attempts = 0;
      while (!placed && attempts < 500) {
        attempts++;
        const x = minX + Math.floor(Math.random() * (maxX - minX + 1));
        const y = minY + Math.floor(Math.random() * (maxY - minY + 1));
        const key = `${x},${y}`;
        if (!occupied.has(key)) {
          occupied.add(key);
          letters.push({ char, x, y, collected: false });
          placed = true;
        }
      }
      if (!placed) {
        console.error(`[WordSnake] Could not place letter "${char}" without overlap.`);
      }
    }
    return letters;
  }

  /* =========================================================
     SECTION: Obstacles
     ========================================================= */

  // Places a handful of fixed rocks the snake must steer around. They stay
  // clear of the snake's starting body and every letter for this word.
  function createObstacles(count) {
    const occupied = new Set(state.snake.body.map((c) => `${c.x},${c.y}`));
    state.letters.forEach((l) => occupied.add(`${l.x},${l.y}`));
    const obstacles = [];
    const minX = GRID.wallMargin;
    const maxX = GRID.cols - 1 - GRID.wallMargin;
    const minY = GRID.wallMargin;
    const maxY = GRID.rows - 1 - GRID.wallMargin;

    for (let n = 0; n < count; n++) {
      let placed = false;
      let attempts = 0;
      while (!placed && attempts < 500) {
        attempts++;
        const x = minX + Math.floor(Math.random() * (maxX - minX + 1));
        const y = minY + Math.floor(Math.random() * (maxY - minY + 1));
        const key = `${x},${y}`;
        if (!occupied.has(key)) {
          occupied.add(key);
          obstacles.push({ x, y });
          placed = true;
        }
      }
    }
    return obstacles;
  }

  /* =========================================================
     SECTION: Word / round flow
     ========================================================= */
  function currentLevel() {
    return LEVELS[state.currentLevelIndex];
  }
  function currentWord() {
    return currentLevel().words[state.currentWordIndex];
  }

  function loadNextWord() {
    state.snake = createSnake();
    state.letters = createLetters(currentWord());
    state.obstacles = createObstacles(currentLevel().obstacleCount);
    state.nextLetterIndex = 0;
    hideAllOverlays();
    updateUI();
    showToast(`Guide the snake to ${currentWord()[0]}`, 2200);
    startTicking();
  }

  function restartRound() {
    sound.buttonClick();
    state.snake = createSnake();
    state.letters = createLetters(currentWord());
    state.obstacles = createObstacles(currentLevel().obstacleCount);
    state.nextLetterIndex = 0;
    hideAllOverlays();
    state.paused = false;
    updateUI();
    startTicking();
  }

  function restartLevel() {
    state.currentWordIndex = 0;
    state.lives = 3;
    state.sessionWordsCompleted = [];
    restartRound();
  }

  /* =========================================================
     SECTION: Game loop (fixed-step ticking)
     ========================================================= */
  function startTicking() {
    stopTicking();
    state.running = true;
    state.paused = false;
    state.tickHandle = setInterval(gameTick, currentLevel().speedMs);
  }

  function stopTicking() {
    if (state.tickHandle) {
      clearInterval(state.tickHandle);
      state.tickHandle = null;
    }
    state.running = false;
  }

  function pauseGame() {
    if (!state.running) return;
    sound.buttonClick();
    state.paused = true;
    stopTicking();
    showOverlay('pause-overlay');
  }

  function resumeGame() {
    sound.buttonClick();
    hideOverlay('pause-overlay');
    state.paused = false;
    startTicking();
  }

  function gameTick() {
    moveSnake();
  }

  /* =========================================================
     SECTION: Snake movement + collision detection
     ========================================================= */
  function moveSnake() {
    const snake = state.snake;
    if (snake.pendingDir) {
      snake.dir = snake.pendingDir;
      snake.pendingDir = null;
    }
    const head = snake.body[0];
    const newHead = { x: head.x + snake.dir.x, y: head.y + snake.dir.y };

    // Wall collision
    if (newHead.x < 0 || newHead.x >= GRID.cols || newHead.y < 0 || newHead.y >= GRID.rows) {
      handleWallOrSelfCollision('Oops! The snake reached the edge.');
      return;
    }

    // Obstacle collision always ends the round, in both modes.
    if (state.obstacles.some((o) => o.x === newHead.x && o.y === newHead.y)) {
      loseLife('Oops!', 'Oops! The snake bumped into a rock.');
      return;
    }

    const touchedLetter = state.letters.find(
      (l) => !l.collected && l.x === newHead.x && l.y === newHead.y
    );
    const willGrow = !!(touchedLetter && state.letters.indexOf(touchedLetter) === state.nextLetterIndex);

    // Self collision (tail cell is free unless the snake is growing this move)
    const bodyToCheck = willGrow ? snake.body : snake.body.slice(0, -1);
    if (bodyToCheck.some((c) => cellsEqual(c, newHead))) {
      handleWallOrSelfCollision('The snake bumped into itself.');
      return;
    }

    // Advance the body
    snake.body.unshift(newHead);
    if (!willGrow) {
      snake.body.pop();
    }

    if (touchedLetter) {
      collectLetter(touchedLetter);
    }

    renderNeeded = true;
  }

  function handleWallOrSelfCollision(message) {
    if (state.mode === 'practice') {
      // Gentle: no life lost, just reset the snake and keep playing.
      showToast('Oops! Let\'s try that again.', 1800);
      sound.hint();
      state.snake = createSnake();
      // Re-place letters so the fresh snake body cannot start on one.
      const collectedChars = state.letters.filter((l) => l.collected);
      const freshLetters = createLetters(currentWord());
      freshLetters.forEach((l, i) => {
        if (collectedChars[i]) l.collected = true;
      });
      state.letters = freshLetters;
    } else {
      loseLife('Oops!', message);
    }
  }

  function collectLetter(letterObj) {
    const idx = state.letters.indexOf(letterObj);
    const isCorrect = idx === state.nextLetterIndex;

    if (isCorrect) {
      letterObj.collected = true;
      state.score += 10;
      state.nextLetterIndex++;
      sound.correct();
      updateUI();

      if (state.nextLetterIndex >= state.letters.length) {
        completeWord();
      } else {
        const nextChar = state.letters[state.nextLetterIndex].char;
        showToast(`Great! Now find ${nextChar}.`, 1800);
      }
    } else {
      const expectedChar = state.letters[state.nextLetterIndex].char;
      if (state.mode === 'challenge') {
        loseLife('Almost!', `Almost! The next letter was ${expectedChar}.`);
      } else {
        showToast(`Not quite! Find the letter ${expectedChar}.`, 1800);
        sound.hint();
        flashRequiredLetter();
      }
    }
  }

  let flashHandle = null;
  function flashRequiredLetter() {
    const tile = document.querySelector('.word-letter-tile.next');
    if (!tile) return;
    tile.classList.add('flash-hint');
    if (flashHandle) clearTimeout(flashHandle);
    flashHandle = setTimeout(() => tile.classList.remove('flash-hint'), 600);
  }

  function loseLife(title, message) {
    stopTicking();
    sound.error();
    state.lives--;
    updateUI();

    $('gameover-title').textContent = title;
    $('gameover-message').textContent = message;
    if (state.lives > 0) {
      $('gameover-lives').textContent = `${state.lives} ${state.lives === 1 ? 'life' : 'lives'} left. You can do it!`;
    } else {
      $('gameover-lives').textContent = 'No lives left. Let\'s restart the level!';
    }
    showOverlay('gameover-overlay');
  }

  /* =========================================================
     SECTION: Word / level / game completion
     ========================================================= */
  function completeWord() {
    stopTicking();
    const wordBonus = 50;
    const pointsEarned = currentWord().length * 10 + wordBonus;
    state.score += wordBonus;
    state.sessionWordsCompleted.push(currentWord());
    sound.wordComplete();
    if (state.score > state.bestScore) {
      state.bestScore = state.score;
      saveProgress();
    }
    $('success-word').textContent = currentWord();
    $('success-score').textContent = `+${pointsEarned} points! Total: ${state.score}`;
    updateUI();
    showOverlay('success-overlay');
  }

  function goToNextWordOrLevel() {
    hideOverlay('success-overlay');
    const level = currentLevel();
    if (state.currentWordIndex + 1 >= level.words.length) {
      completeLevel();
    } else {
      state.currentWordIndex++;
      loadNextWord();
    }
  }

  function completeLevel() {
    state.score += 100;
    if (state.score > state.bestScore) {
      state.bestScore = state.score;
    }
    const isLastLevel = state.currentLevelIndex >= LEVELS.length - 1;
    state.highestUnlockedLevel = Math.max(
      state.highestUnlockedLevel,
      Math.min(LEVELS.length, currentLevel().id + 1)
    );
    saveProgress();
    updateUI();

    if (isLastLevel) {
      $('final-score').textContent = `Total Score: ${state.score}`;
      $('final-words').textContent = `Words spelled: ${state.sessionWordsCompleted.join(', ')}`;
      showOverlay('final-overlay');
    } else {
      $('lc-score').textContent = `Score: ${state.score}`;
      $('lc-words').textContent = `Words completed: ${state.sessionWordsCompleted.length} / ${currentLevel().words.length}`;
      const nextBtn = $('next-level-btn');
      if (nextBtn) nextBtn.classList.remove('hidden');
      showOverlay('levelcomplete-overlay');
    }
  }

  function goToNextLevel() {
    hideOverlay('levelcomplete-overlay');
    const nextIndex = state.currentLevelIndex + 1;
    if (nextIndex < LEVELS.length) {
      startLevel(nextIndex);
    }
  }

  /* =========================================================
     SECTION: UI updates (text/DOM, not canvas)
     ========================================================= */
  function updateUI() {
    const level = currentLevel();
    const word = currentWord();

    $('level-display').textContent = level.name;
    $('score-display').textContent = `⭐ ${state.score}`;
    $('lives-display').textContent = '❤️'.repeat(Math.max(state.lives, 0)) + '🤍'.repeat(Math.max(3 - state.lives, 0));
    $('progress-display').textContent = `Word ${state.currentWordIndex + 1} / ${level.words.length}`;

    // Word letter tiles
    const lettersWrap = $('word-letters');
    const statusWrap = $('word-status');
    lettersWrap.innerHTML = '';
    statusWrap.innerHTML = '';
    word.split('').forEach((ch, i) => {
      const tile = document.createElement('div');
      let cls = 'word-letter-tile';
      let statusChar = '○';
      if (i < state.nextLetterIndex) {
        cls += ' done';
        statusChar = '✓';
      } else if (i === state.nextLetterIndex) {
        cls += ' next';
        statusChar = '?';
      } else {
        cls += ' upcoming';
      }
      tile.className = cls;
      tile.textContent = ch;
      lettersWrap.appendChild(tile);

      const statusEl = document.createElement('span');
      statusEl.textContent = statusChar;
      statusWrap.appendChild(statusEl);
    });

    const instruction = $('word-instruction');
    if (state.nextLetterIndex < word.length) {
      instruction.textContent = `Guide the snake to ${word[state.nextLetterIndex]}`;
    } else {
      instruction.textContent = 'Word complete!';
    }
  }

  /* =========================================================
     SECTION: Canvas rendering
     ========================================================= */
  const canvas = $('game-canvas');
  const ctx = canvas ? canvas.getContext('2d') : null;
  let cellSize = 20;
  let renderNeeded = true;

  const decor = Array.from({ length: 10 }, (_, i) => ({
    fx: 0.08 + ((i * 0.13) % 0.9),
    fy: 0.12 + ((i * 0.27) % 0.8),
    r: 10 + (i % 3) * 6,
    kind: i % 2 === 0 ? 'circle' : 'star'
  }));

  function resizeCanvas() {
    if (!canvas) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = rect.width;
    const height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cellSize = Math.min(width / GRID.cols, height / GRID.rows);
  }

  function drawStar(cx, cy, r, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const radius = i % 2 === 0 ? r : r / 2.2;
      const angle = (Math.PI / 5) * i - Math.PI / 2;
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawBackground(w, h, t) {
    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#eaf7ff');
    grad.addColorStop(1, '#fef8e7');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    decor.forEach((d, i) => {
      const bob = Math.sin(t / 900 + i) * 4;
      const cx = d.fx * w;
      const cy = d.fy * h + bob;
      if (d.kind === 'circle') {
        ctx.save();
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx, cy, d.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        drawStar(cx, cy, d.r * 0.6, '#ffe27a', 0.5);
      }
    });
  }

  function drawLetters(t) {
    if (!state.letters) return;
    state.letters.forEach((letter, i) => {
      if (letter.collected) return;
      const px = letter.x * cellSize;
      const py = letter.y * cellSize;
      const pad = cellSize * 0.08;
      const size = cellSize - pad * 2;
      const isNext = i === state.nextLetterIndex;

      if (isNext) {
        const pulse = 1 + Math.sin(t / 220) * 0.12;
        ctx.save();
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = '#ff9f45';
        roundRect(
          px + pad - size * (pulse - 1) / 2,
          py + pad - size * (pulse - 1) / 2,
          size * pulse,
          size * pulse,
          8
        );
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = isNext ? '#ff9f45' : LETTER_COLORS[i % LETTER_COLORS.length];
      roundRect(px + pad, py + pad, size, size, 8);
      ctx.fill();
      if (isNext) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(2, cellSize * 0.08);
        ctx.stroke();
      }

      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.floor(size * 0.55)}px Trebuchet MS, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(letter.char, px + cellSize / 2, py + cellSize / 2 + 1);
    });
  }

  function drawObstacles() {
    if (!state.obstacles) return;
    state.obstacles.forEach((rock) => {
      const px = rock.x * cellSize;
      const py = rock.y * cellSize;
      const cx = px + cellSize / 2;
      const cy = py + cellSize / 2;
      const r = cellSize * 0.42;

      ctx.save();
      ctx.shadowColor = 'rgba(60, 50, 40, 0.35)';
      ctx.shadowBlur = cellSize * 0.15;
      ctx.shadowOffsetY = cellSize * 0.06;

      const grad = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
      grad.addColorStop(0, '#9a8d80');
      grad.addColorStop(1, '#6b5f56');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx - r, cy + r * 0.5);
      ctx.quadraticCurveTo(cx - r * 1.05, cy - r * 0.6, cx - r * 0.2, cy - r);
      ctx.quadraticCurveTo(cx + r * 0.7, cy - r * 1.05, cx + r, cy - r * 0.1);
      ctx.quadraticCurveTo(cx + r * 1.05, cy + r * 0.8, cx + r * 0.2, cy + r * 0.95);
      ctx.quadraticCurveTo(cx - r * 0.6, cy + r * 1.05, cx - r, cy + r * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = '#c8bdb0';
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.25, cy - r * 0.3, r * 0.35, r * 0.2, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  function drawSnake(t) {
    const snake = state.snake;
    if (!snake) return;
    const total = snake.body.length;

    // Body first (tail to just behind the head), so each segment can slightly
    // overlap the next for a smoother, less "boxy" look.
    for (let i = total - 1; i >= 1; i--) {
      const seg = snake.body[i];
      const px = seg.x * cellSize;
      const py = seg.y * cellSize;
      const cx = px + cellSize / 2;
      const cy = py + cellSize / 2;

      // Taper the last couple of segments down toward a point, like a real tail.
      const distFromTail = total - 1 - i;
      const taper = distFromTail < 2 ? 0.6 + distFromTail * 0.2 : 1;
      const size = (cellSize - cellSize * 0.16) * taper;

      const shade = i % 2 === 0 ? '#5fc46b' : '#79d685';
      ctx.save();
      ctx.shadowColor = 'rgba(40, 90, 50, 0.25)';
      ctx.shadowBlur = cellSize * 0.08;
      ctx.fillStyle = shade;
      roundRect(cx - size / 2, cy - size / 2, size, size, size * 0.4);
      ctx.fill();
      ctx.restore();

      // A small lighter "belly scale" highlight for texture.
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#eafff0';
      ctx.beginPath();
      ctx.ellipse(cx, cy + size * 0.12, size * 0.22, size * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Head, drawn last so it's always on top.
    const head = snake.body[0];
    const dir = snake.dir;
    const px = head.x * cellSize;
    const py = head.y * cellSize;
    const cx = px + cellSize / 2;
    const cy = py + cellSize / 2;
    const size = cellSize - cellSize * 0.1;

    ctx.save();
    ctx.shadowColor = 'rgba(30, 70, 40, 0.35)';
    ctx.shadowBlur = cellSize * 0.14;
    const headGrad = ctx.createRadialGradient(cx, cy, size * 0.1, cx, cy, size * 0.7);
    headGrad.addColorStop(0, '#4fc060');
    headGrad.addColorStop(1, '#2f9a42');
    ctx.fillStyle = headGrad;
    roundRect(cx - size / 2, cy - size / 2, size, size, size * 0.45);
    ctx.fill();
    ctx.restore();

    // Draw the face (tongue, eyes, smile) in a local "facing right" space,
    // then rotate the whole thing to match the snake's actual heading — this
    // keeps every feature correctly oriented for all four directions.
    const angle = Math.atan2(dir.y, dir.x);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    // Tongue: a little flicking fork just ahead of the head.
    const flick = 0.5 + Math.sin((t || 0) / 140) * 0.5;
    const tongueLen = size * (0.32 + flick * 0.22);
    const forkSpread = size * 0.1;
    ctx.strokeStyle = '#ff5b7f';
    ctx.lineWidth = Math.max(1.4, size * 0.05);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(size / 2 - 1, 0);
    ctx.lineTo(size / 2 + tongueLen, 0);
    ctx.moveTo(size / 2 + tongueLen, 0);
    ctx.lineTo(size / 2 + tongueLen + forkSpread * 0.6, forkSpread);
    ctx.moveTo(size / 2 + tongueLen, 0);
    ctx.lineTo(size / 2 + tongueLen + forkSpread * 0.6, -forkSpread);
    ctx.stroke();

    // Eyes
    const eyeR = Math.max(2.2, size * 0.13);
    [-1, 1].forEach((side) => {
      const ex = size * 0.16;
      const ey = size * 0.22 * side;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex, ey, eyeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2c2c54';
      ctx.beginPath();
      ctx.arc(ex + eyeR * 0.4, ey, eyeR * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(ex + eyeR * 0.1, ey - eyeR * 0.3, eyeR * 0.18, 0, Math.PI * 2);
      ctx.fill();
    });

    // A gentle smile under the eyes.
    ctx.strokeStyle = 'rgba(30, 60, 35, 0.55)';
    ctx.lineWidth = Math.max(1, size * 0.045);
    ctx.beginPath();
    ctx.arc(size * 0.02, size * 0.1, size * 0.16, -0.35 * Math.PI, 0.35 * Math.PI);
    ctx.stroke();

    ctx.restore();
  }

  function render(t) {
    if (!ctx || !canvas) return;
    const w = canvas.width / (window.devicePixelRatio || 1);
    const h = canvas.height / (window.devicePixelRatio || 1);
    drawBackground(w, h, t);
    drawObstacles();
    drawLetters(t);
    drawSnake(t);
  }

  function renderLoop(t) {
    if (!state.renderLoopActive) return;
    render(t);
    requestAnimationFrame(renderLoop);
  }

  function startRenderLoopIfNeeded() {
    resizeCanvas();
    if (!state.renderLoopActive) {
      state.renderLoopActive = true;
      requestAnimationFrame(renderLoop);
    }
  }

  /* =========================================================
     SECTION: Keyboard controls
     ========================================================= */
  const KEY_DIRS = {
    ArrowUp: { x: 0, y: -1 },
    ArrowDown: { x: 0, y: 1 },
    ArrowLeft: { x: -1, y: 0 },
    ArrowRight: { x: 1, y: 0 }
  };

  function setupKeyboardControls() {
    window.addEventListener('keydown', (e) => {
      const dir = KEY_DIRS[e.key];
      if (dir) {
        e.preventDefault();
        changeDirection(dir);
      } else if (e.key === ' ' && state.screen === 'game-screen') {
        e.preventDefault();
        state.paused ? resumeGame() : pauseGame();
      }
    });
  }

  /* =========================================================
     SECTION: On-screen + touch controls
     ========================================================= */
  function setupOnScreenControls() {
    $('btn-up').addEventListener('click', () => changeDirection({ x: 0, y: -1 }));
    $('btn-down').addEventListener('click', () => changeDirection({ x: 0, y: 1 }));
    $('btn-left').addEventListener('click', () => changeDirection({ x: -1, y: 0 }));
    $('btn-right').addEventListener('click', () => changeDirection({ x: 1, y: 0 }));
  }

  function setupSwipeControls() {
    const wrap = $('game-canvas');
    if (!wrap) return;
    let startX = 0;
    let startY = 0;
    let tracking = false;

    wrap.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      tracking = true;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    }, { passive: true });

    wrap.addEventListener('touchmove', (e) => {
      if (tracking) e.preventDefault();
    }, { passive: false });

    wrap.addEventListener('touchend', (e) => {
      if (!tracking) return;
      tracking = false;
      const touch = e.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      const threshold = 18;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        changeDirection({ x: dx > 0 ? 1 : -1, y: 0 });
      } else {
        changeDirection({ x: 0, y: dy > 0 ? 1 : -1 });
      }
    });
  }

  /* =========================================================
     SECTION: Mode selector wiring
     ========================================================= */
  function setMode(mode) {
    state.mode = mode;
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    $('mode-desc').textContent = mode === 'practice'
      ? 'Gentle hints, no losing a life. Great for beginners!'
      : 'Wrong letters and crashes cost a life. For confident spellers!';
    saveProgress();
  }

  /* =========================================================
     SECTION: Wiring all buttons / event listeners
     ========================================================= */
  function wireEvents() {
    // Welcome screen
    $('start-game-btn').addEventListener('click', () => {
      sound.buttonClick();
      startLevel(Math.max(0, state.highestUnlockedLevel - 1));
    });
    $('level-select-btn-welcome').addEventListener('click', () => {
      sound.buttonClick();
      renderLevelCards();
      showScreen('level-select-screen');
    });
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.buttonClick();
        setMode(btn.dataset.mode);
      });
    });

    // Level select
    $('back-to-welcome-btn').addEventListener('click', () => {
      sound.buttonClick();
      showScreen('welcome-screen');
    });

    // Sound toggles (welcome + in-game)
    ['sound-toggle-welcome', 'sound-toggle-game'].forEach((id) => {
      $(id).addEventListener('click', () => {
        setSoundOn(!state.soundOn);
        sound.buttonClick();
      });
    });

    // Game action row
    $('pause-btn').addEventListener('click', pauseGame);
    $('restart-btn').addEventListener('click', restartRound);
    $('home-btn').addEventListener('click', () => {
      sound.buttonClick();
      stopTicking();
      showScreen('welcome-screen');
    });

    // Pause overlay
    $('resume-btn').addEventListener('click', resumeGame);
    $('restart-from-pause-btn').addEventListener('click', restartRound);
    $('exit-to-levels-btn').addEventListener('click', () => {
      sound.buttonClick();
      stopTicking();
      hideOverlay('pause-overlay');
      renderLevelCards();
      showScreen('level-select-screen');
    });

    // Success overlay
    $('continue-btn').addEventListener('click', () => {
      sound.buttonClick();
      goToNextWordOrLevel();
    });

    // Game over overlay
    $('tryagain-btn').addEventListener('click', () => {
      sound.buttonClick();
      hideOverlay('gameover-overlay');
      if (state.lives > 0) {
        restartRound();
      } else {
        restartLevel();
      }
    });
    $('gameover-levels-btn').addEventListener('click', () => {
      sound.buttonClick();
      stopTicking();
      hideOverlay('gameover-overlay');
      renderLevelCards();
      showScreen('level-select-screen');
    });

    // Level complete overlay
    $('next-level-btn').addEventListener('click', () => {
      sound.buttonClick();
      goToNextLevel();
    });
    $('play-again-btn').addEventListener('click', () => {
      sound.buttonClick();
      hideOverlay('levelcomplete-overlay');
      startLevel(state.currentLevelIndex);
    });
    $('lc-levels-btn').addEventListener('click', () => {
      sound.buttonClick();
      hideOverlay('levelcomplete-overlay');
      renderLevelCards();
      showScreen('level-select-screen');
    });

    // Final overlay
    $('final-play-again-btn').addEventListener('click', () => {
      sound.buttonClick();
      hideOverlay('final-overlay');
      startLevel(0);
    });
    $('final-levels-btn').addEventListener('click', () => {
      sound.buttonClick();
      hideOverlay('final-overlay');
      renderLevelCards();
      showScreen('level-select-screen');
    });

    setupOnScreenControls();
    setupSwipeControls();
    setupKeyboardControls();

    window.addEventListener('resize', () => {
      if (state.screen === 'game-screen') resizeCanvas();
    });
  }

  /* =========================================================
     SECTION: Init
     ========================================================= */
  function initGame() {
    const saved = loadProgress();
    state.highestUnlockedLevel = saved.highestUnlockedLevel;
    state.bestScore = saved.bestScore;
    setSoundOn(saved.soundOn);
    setMode(saved.mode);

    renderLevelCards();
    wireEvents();
    showScreen('welcome-screen');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGame);
  } else {
    initGame();
  }

  // Minimal read/inspect hook used by automated tests. Does not expose any
  // mutation beyond the same changeDirection() the on-screen buttons use.
  window.WordSnakeDebug = { state, GRID, LEVELS, changeDirection, isValidWord };
})();
