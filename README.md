# AirTheremin

Turn your hand movements into music using only a webcam. AirTheremin runs hand
tracking and audio synthesis directly in the browser: no account, paid API,
backend, or database is required.

## Features

- Real-time hand tracking with MediaPipe Hand Landmarker
- Continuous theremin mode with smooth pitch glides
- Pentatonic note mode for easier melodic playing
- Two-hand control: the right hand controls pitch and the left controls volume
- Independent horizontal pitch and vertical volume movement
- Three oscillator characters: pure, soft, and bright
- Adjustable motion response and instant mute
- Responsive Turkish interface
- Camera frames remain on the user's device

## Local development

Requirements: Node.js 22.13 or newer.

```bash
npm install
npm run dev
```

Open the local address shown in the terminal, press **Kamerayı aç ve çal**, and
grant camera permission. Use a well-lit room and keep your index finger visible.

## How it works

1. The browser requests a camera stream through `getUserMedia`.
2. MediaPipe detects 21 hand landmarks in each frame.
3. The right and left index fingertips are tracked independently and smoothed.
4. The right-hand x-coordinate maps to frequency; the left-hand y-coordinate maps to gain.
5. Web Audio API generates and shapes the sound locally.

The app does not upload, record, or store camera images.

## Build and quality checks

```bash
npm run lint
npm run build
```

## Technology

- React / Next.js-compatible Vinext runtime
- TypeScript
- MediaPipe Tasks Vision
- Web Audio API
- CSS

MediaPipe is an external dependency distributed under its own applicable
license. The hand-landmarker model is loaded from Google's official model
storage when the instrument starts.

## Roadmap

- Gesture-controlled note gate
- Major, minor, blues, and Turkish-inspired scales
- Loop recording and WAV export
- MIDI output
- Offline/PWA mode
- English interface

## Contributing

Bug reports, accessibility improvements, new instruments, and performance work
are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull
request.

## License

AirTheremin is available under the [MIT License](LICENSE).
