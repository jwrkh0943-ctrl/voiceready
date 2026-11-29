# VoiceReady — TTS Script Doctor

Free, static, client-side script checker for AI voiceovers.
**Live:** https://jwrkh0943-ctrl.github.io/voiceready/

Paste a script and it finds the things text-to-speech reads badly (numbers with units,
acronyms, camel-case brand names, sentences over 25 words, punctuation that gets spoken,
emoji and links), then returns:

- a corrected script written the way it is spoken
- model-aware pause markers — audio tags for Eleven v3/v4, `<break>` tags for v2 models
- runtime, characters and ElevenLabs credits, plus the cheapest plan that covers it
- a beat sheet (Markdown / CSV), caption cards (2 × 18 chars), and a pronunciation list (CSV / PLS)

Nothing is uploaded: no server, no accounts, no analytics, no third-party scripts.

## Structure

| Path | What it is |
|---|---|
| `index.html` | The script doctor |
| `script-length.html` | Length & ElevenLabs cost calculator |
| `elevenlabs-pauses.html` | Guide: break tags vs audio tags |
| `tts-sound-human.html` | Guide: 7 causes of a robotic voice, ranked |
| `ai-voiceover-script.html` | Guide: the 6 script-format rules |
| `ssml-break-generator.html` | Tool: insert break tags / audio tags |
| `pronunciation-dictionary.html` | Guide + generator: alias and PLS workflow |
| `about.html` | About, privacy, affiliate disclosure |
| `assets/css/styles.css` | All styles (no external fonts) |
| `assets/js/engine.js` | Analysis engine, pure functions, no DOM |
| `assets/js/app.js` | Main tool UI |
| `assets/js/quick.js` | Quick-scan widget on the guide pages |
| `dev-tests.html` | Engine test harness (noindex, not linked) |

## Updating prices

Plan allowances and prices live in `PLANS` at the top of `assets/js/engine.js`, with
`PRICE_CHECKED` showing the date on the page. Change those two and every calculator follows.

## Deploying

Upload the folder contents to the `voiceready` repository (branch `main`), with Pages set to
“Deploy from a branch → main → / (root)”. No build step.

## Tests

Open `/voiceready/dev-tests.html` — it runs ~60 assertions against `engine.js` and prints
pass/fail plus the summary in the page title.
