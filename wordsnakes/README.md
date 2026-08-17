# WordSnake 🐍🔤

A colorful, friendly spelling game for children aged 4–8, inspired by the
classic Snake game. Guide your snake around the arena to collect the
letters of a target word **in the correct order** and spell it out!

WordSnake is a fully static site — plain HTML, CSS, and vanilla
JavaScript. No frameworks, no build tools, no backend, no database, no
external libraries, and no network requests. Everything (including sound
effects) is generated in the browser.

## How to run it locally

Because it's 100% static, you can either:

1. **Open the file directly** — double-click `index.html` (or open it
   from your browser with `File → Open`).
2. **Serve it with any simple static server** (recommended, avoids any
   browser file:// restrictions), for example:

   ```bash
   cd wordsnakes
   python3 -m http.server 8000
   # then visit http://localhost:8000 in your browser
   ```

   or

   ```bash
   npx serve .
   ```

No installation, build step, or dependencies are required either way.

## Controls

- **Keyboard:** Arrow Up / Down / Left / Right to steer the snake.
  Spacebar pauses/resumes during play.
- **On-screen buttons:** Large ⬆️ ⬇️ ⬅️ ➡️ buttons below the arena — easy
  to tap on phones and tablets, and keyboard-focusable.
- **Swipe:** On touch devices you can also swipe up/down/left/right
  anywhere on the game arena.
- The snake can never reverse directly into itself — an accidental
  opposite-direction tap or swipe is simply ignored.

## Game modes

- **Practice Mode** (default): touching the wrong letter or hitting a
  wall/your own body just gives a gentle hint and resets the snake — no
  life is lost. Great for first-time spellers.
- **Challenge Mode**: mistakes cost one of your three lives. Miss all
  three and you restart the level.

## Levels & words

Every word was checked with `isValidWord()`, which rejects any word
containing a repeated letter (so children never need to place the same
letter twice). If a configured word were ever invalid, the game logs a
clear console error and automatically swaps in a same-length backup word.

| Level | Word length | Speed         | Words |
|-------|-------------|---------------|-------|
| 1     | 4 letters   | Slow & Steady | FISH, BIRD, LEAF, KITE, STAR |
| 2     | 5 letters   | Medium Speed  | TIGER, HOUSE, CLOUD, PLANT, WATER |
| 3     | 6 letters   | Faster Fun    | MONKEY, GARDEN, FLOWER, ROCKET, BRIDGE |

(Note: the original Level 1 word list in the spec included BOOK, TREE,
and MOON, which all contain a repeated letter. `isValidWord()` catches
this automatically and substitutes BIRD, LEAF, and KITE instead — all
child-friendly, four-letter, unique-letter words.)

## Scoring

- Correct letter: **10 points**
- Completing a word: **+50 bonus**
- Completing a level: **+100 bonus**

Your best score, highest unlocked level, sound preference, and chosen
mode are saved in `localStorage` so progress carries over between visits.
If `localStorage` is unavailable (private browsing, disabled storage,
etc.) the game detects this and simply plays on without persistence.

## File structure

```
wordsnakes/
├── index.html   # Markup for every screen (welcome, level select, game, overlays)
├── style.css    # All visual styling, animations, and responsive layout
├── script.js    # All game logic (grid movement, collisions, sound, storage, UI)
└── README.md    # This file
```

## Assumptions & limitations

- The snake arena uses grid-based movement (classic Snake style) rather
  than pixel-smooth motion — this keeps collision detection reliable and
  is easy for young children to predict and understand. The letter glow
  and background decorations still animate smoothly via
  `requestAnimationFrame`.
- All sound is generated with the Web Audio API (short oscillator tones)
  — there are no audio files to load, and no sound plays until the
  player interacts with the page, respecting browser autoplay rules.
- "Speed bonus" scoring for higher levels was left out intentionally to
  keep the scoring model simple and easy for a 4–8 year old to follow, as
  the spec allowed this to be optional.
- Losing all three lives in Challenge Mode restarts the current level
  from its first word (with lives reset to three) rather than sending the
  player all the way back to Level Select, so a tough level never feels
  like starting over from scratch.
