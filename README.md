<h1 align="center">Quintle</h1>

<p align="center">
  <b>Guess the hidden five-letter word in six tries.</b><br />
  A dependency-free word game in vanilla HTML, CSS and JavaScript.
</p>

<p align="center">
  <a href="https://isharmamudit.github.io/quintle/"><b>▶ Play it here</b></a>
</p>

<p align="center">
  <img alt="No dependencies" src="https://img.shields.io/badge/dependencies-none-1fb6a6" />
  <img alt="Vanilla JS" src="https://img.shields.io/badge/built%20with-vanilla%20JS-d9a441" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-blue" />
  <img alt="Day 1 of 365" src="https://img.shields.io/badge/365%20challenge-day%201-6f42c1" />
</p>

---

## A look at it

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/board-dark.png" alt="Quintle mid-game in dark mode: two guesses played, tiles coloured sage green and muted gold" />
      <br /><sub><b>Mid-game, dark</b></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/board-light.png" alt="The same board in light mode, on a warm paper background" />
      <br /><sub><b>Mid-game, light</b></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/stats.png" alt="The statistics panel showing games played, win rate, streaks and a guess distribution chart" />
      <br /><sub><b>Statistics, streaks and the countdown to the next puzzle</b></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/mobile.png" alt="Quintle on a phone-sized screen" />
      <br /><sub><b>On a phone</b></sub>
    </td>
  </tr>
</table>

## What it is

A five-letter word guessing game. You get six attempts. After each guess every
tile recolours to tell you how close you were:

| Tile | Meaning |
| :--: | :------ |
| 🟩 | Right letter, right position |
| 🟨 | Right letter, wrong position |
| ⬛ | Letter is not in the word |

Everybody gets the same puzzle on the same day, and a new one unlocks at
midnight UTC.

## Features

- **Daily puzzle** — the answer is derived from the date, so it is identical for
  every player without a server or an API.
- **Practice mode** — a random word whenever you want another round.
- **Progress survives a reload** — your grid, stats and streak live in
  `localStorage`.
- **Shareable results** — copies the emoji grid without spoiling the word.
- **Statistics** — games played, win rate, current and best streak, and a guess
  distribution chart.
- **Light and dark themes**, remembered between visits — warm neutrals and
  muted tile colours rather than hard black-and-white, with every combination
  checked against WCAG AA contrast.
- **Real keyboard and on-screen keyboard**, both with per-letter colour hints.
- **Plays on a phone** — responsive grid, no zoom-on-tap.
- **Accessible-ish** — ARIA roles on the grid and keys, `aria-live` messages,
  and animations that respect `prefers-reduced-motion`.
- **No build step, no npm, no framework.** Three files and a word list.

## Run it locally

Clone it and open the file — that genuinely is all:

```bash
git clone https://github.com/isharmamudit/quintle.git
cd quintle
open index.html          # macOS; use `xdg-open` on Linux or just double-click
```

If you would rather serve it over HTTP (closer to how it runs on Pages):

```bash
python3 -m http.server 8000
```

Then visit <http://localhost:8000>.

## How it works

### Picking the daily word

The day number is the count of whole UTC days since 1 January 2026, so every
player in every timezone shares a puzzle number. That number indexes into a
**seeded shuffle** of the answer list:

```js
const i = (puzzleNumber - 1) % ORDER.length;
return ORDER[i];
```

The shuffle uses a fixed seed and a small `mulberry32` generator, which buys
three things at once: the order is the same for everyone, it is not
alphabetical, and no word repeats until the whole list is exhausted — **909
puzzles, about two and a half years.**

### Scoring a guess

The interesting part of this game is duplicate letters. Guessing `ALLOT`
against `LOLLY` should not light up every `L`. The fix is two passes: mark the
exact positional matches first, pooling only the answer letters they did *not*
consume, then hand out "present" from that pool until it runs dry.

```js
function score(guess, answer) {
  const result = new Array(5).fill("absent");
  const pool = {};

  // Pass 1: exact matches. Unmatched answer letters go in the pool.
  for (let i = 0; i < 5; i++) {
    if (guess[i] === answer[i]) result[i] = "correct";
    else pool[answer[i]] = (pool[answer[i]] || 0) + 1;
  }

  // Pass 2: letters that exist elsewhere, limited by what the pool holds.
  for (let i = 0; i < 5; i++) {
    if (result[i] === "correct") continue;
    if (pool[guess[i]] > 0) {
      result[i] = "present";
      pool[guess[i]] -= 1;
    }
  }
  return result;
}
```

A single pass would mark a letter present even when the answer has none left to
spare, which quietly misleads the player. Worked example — guess `ARRAY`,
answer `RADAR`:

```
A R R A Y
🟨 🟨 🟨 🟩 ⬛
```

The `A` in position 4 matches exactly. The other `A` and both `R`s draw from a
pool of `{r: 2, a: 1, d: 1}`, and `Y` finds nothing.

### Keyboard colours

A key only ever gets *more* informative, never less. Each verdict has a rank
(`absent` 0, `present` 1, `correct` 2) and a repaint is skipped unless it beats
what the key already shows, so a later guess can't demote a green key to yellow.

## Project layout

```
quintle/
├── index.html    # markup, modals, the two script tags
├── style.css     # theme tokens, grid, keyboard, animations
├── script.js     # game loop, scoring, stats, persistence
├── words.js      # 909 answers + 1,056 extra accepted guesses
├── docs/         # screenshots used by this README
├── LICENSE
└── README.md
```

Roughly 900 lines all in, nothing minified, nothing generated.

## Word list

- **909 answers** — ordinary, fair, guessable words. Nothing obscure, no proper
  nouns, no plurals of three-letter words.
- **1,056 extra words** accepted as guesses but never chosen as an answer, so
  reasonable attempts aren't rejected as "not in word list".

Adding a word is a one-line change to [`words.js`](words.js) — pull requests
welcome, as long as it is five lowercase letters and a word people actually
know.

## Notes

This is an original implementation of a word-guessing game. It is not
affiliated with, derived from, or endorsed by any commercial word game. The
name, palette, word list and code are its own.

## About the 365-day challenge

Day **1** of shipping a new public repository every day for a year. The aim is
range and consistency rather than scale — games, tools, visualisations, small
libraries, CLIs. Follow along at
[@isharmamudit](https://github.com/isharmamudit).

## License

[MIT](LICENSE) — do whatever you like with it.
