# Football coaching puzzle game

A story-led puzzle game teaching young footballers where to stand at restarts. See `CLAUDE.md` for how the project works and `docs/` for the research and coaching content.

## Try it on your computer

```
npm install
npm run dev
```

Open the address it prints. To test offline, run `npm run build` then `npm run preview`, open the game once, then switch the browser to offline.

## Publishing on GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds and publishes the game each time `main` changes.

1. On GitHub, open the repository's Settings, then Pages.
2. Under "Build and deployment", set Source to "GitHub Actions".
3. Merge the pull request into `main`. Watch the Actions tab until "Deploy to GitHub Pages" goes green.
4. The game is at https://richjannetts.github.io/football-coaching-game/

## The recorded voice

Every spoken line is in `src/data/script.json`. `npm run voices` turns them into recordings with ElevenLabs, and only makes the ones that are missing or have changed.

- `npm run voices` shows what is missing and roughly what it costs in credits. It spends nothing.
- `npm run voices -- list` shows the voices saved in the account.
- `npm run voices -- sample "Voice name"` makes a short test, to compare voices.
- `npm run voices -- make "Voice name"` makes the missing clips and switches the game to them.

Making clips needs ffmpeg, a free sound tool, which evens out the volume and trims the gaps. The originals are kept in `.voice-raw/`, outside the repository, and `npm run voices -- tidy` uses them to redo the volume and gaps for free.

A name recorded on its own sounds forced when it is dropped into a line. So each name is recorded inside a real sentence, three ways: said to her ("Well done, Olivia!"), starting a sentence ("Olivia takes it.") and ending one ("A pass to Olivia."). The script then cuts out just the name, right at the edge of the word. The words that go next to a name are made the same way. Where each one is cut is kept in `cuts.json`, beside the originals.

It needs an ElevenLabs key. Never put the key in this repository. Save it as a network secret for `api.elevenlabs.io` in the Claude Code environment, or as `ELEVENLABS_API_KEY` on your own computer.

The voice can say the names in `src/data/voice-names.json`, which come from a public list. Any other name still shows on screen, and the voice says "a friend". Lines without a recording use the phone's own voice.

## Phone testing

See `docs/phone-test-checklist.md`.
