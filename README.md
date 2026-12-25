# Rosette

A guitar practice site: Listen, Tuner, Chords, Strum, Songs, Tones and Extras.

**[Open Rosette](https://assilbelaiba.github.io/rosette-guitar/)** in Edge or Chrome, and allow the microphone when it asks.

![Rosette showing the note E on string 6](public/preview.png)

Built with React, TypeScript, Vite and the Web Audio API. There is no server: sound is analysed in your browser and never uploaded.

## Run it yourself
You need [Node.js](https://nodejs.org) installed. Open a terminal in this folder:

1. `npm install` (only the first time)
2. `npm run dev`
3. Open http://localhost:5173 in Edge or Chrome and allow the microphone.

To stop it, press Ctrl + C in the terminal.

## Where things are
- `src/views` has one file per page.
- `src/components` has the parts the pages share, such as the strings and the chord diagrams.
- `src/lib` has the sound and music code, and its tests.
- `src/styles.css` has all the colours and layout.
- `e2e` has tests that play computer-made guitar into the site.

Run the tests with `npm test`. Your saved songs, riffs and timings live in the browser, not in this folder.

## Using this code
© 2026 assilbelaiba. You are welcome to read the code to learn from it. Please ask before you copy or republish it.
