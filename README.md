# Sonar Link (offline-games)

Offline PWA for playing a multiplayer submarine strategy game with no internet. Phones talk to each other over an **acoustic modem**: a smooth, ham-radio-style QPSK warble played through the speaker and picked up by the other phones' microphones.

Live: https://kennethmitra.github.io/offline-games/

## Modem
- QPSK, 300 baud, 1500 Hz carrier (configurable), root-raised-cosine shaped, with soft fades
- 63-symbol m-sequence preamble; LS-trained fractionally spaced equaliser, DD-NLMS, PLL, Gardner timing
- K=7 r=1/2 convolutional code (soft Viterbi), block interleaver, PN9 whitening, CRC-16
- About 37 B/s net; a 40-byte message takes about 1.6 s on air

## Dev
```
npm install
npm test          # modem DSP tests against a simulated acoustic channel
npm run dev       # local dev server
npm run build
```
Pushing to `main` deploys to GitHub Pages.
