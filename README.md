# BenchBuddy

## Project overview

Electronics debugging often starts with a photo, an unclear pinout, and uncertainty about what is safe to probe. BenchBuddy gives students and hobbyists a single workbench for inspecting common circuits, understanding visible components, and following cautious diagnostic steps.

The deterministic circuit engine works immediately without API keys, a database, or network access after dependencies are installed. Live camera and uploaded-photo vision requires a configured Gemini or OpenAI key; the application labels keyless image scans as unavailable live vision rather than presenting preset output as image analysis.

BenchBuddy is a browser-based circuit-debugging copilot for breadboards and common microcontroller projects. It identifies visible parts, surfaces wiring and polarity issues, shows pinouts and meter-probe instructions, and lets builders compare a raw camera pass with an enhanced image pipeline. Three built-in benches make the prototype usable without hardware, credentials, or a database.

## Features

- Interactive 555 timer, ESP32 ultrasonic, and LM358 amplifier benches with selectable component overlays and pinouts.
- Optional webcam capture and JPEG/PNG/WebP upload, including drag-and-drop.
- Local V1 raw capture and V2 contrast normalization, unsharp masking, and a higher-resolution detail crop.
- Deterministic sample diagnostics with formula-backed 555 timing, voltage-divider, and amplifier-gain answers.
- Optional Gemini 2.5 Flash or GPT-4o vision analysis, with Gemini preferred and OpenAI fallback when both keys are set.
- Spoken summaries, browser speech recognition when available, synthesized audio cues, and Markdown debug-report export.
- Responsive dark workbench, live detection overlays, comparison inspector, and keyboard shortcuts.

## Circuit demonstrations

- **555 Timer Blinker:** a deliberately reversed LED polarity fault and timing component explanations.
- **ESP32 + HC-SR04:** a 5 V echo voltage divider for 3.3 V GPIO protection.
- **LM358 Non-Inverting Amplifier:** feedback, gain, and headroom guidance.

Preset illustrations and diagnoses are curated examples, not measurements. Visual proximity alone is not proof of electrical connectivity. Confirm wiring against the actual board and component datasheets before powering a circuit.

## Architecture

```text
Browser workbench
  ├─ SVG sample bench ──> deterministic local diagnostics and Q&A
  ├─ camera / photo ────> Canvas V1 or V2 processing ────┐
  ├─ voice / typed Q&A ───────────────────────────────────┤
  └─ overlay + inspector + report                         │
                                                          v
                                             POST /api/analyze
                                               ├─ Gemini 2.5 Flash
                                               ├─ OpenAI GPT-4o fallback
                                               └─ simulation response
```

The client owns image capture and enhancement. The API validates requests, rate-limits by IP, normalizes provider output, and keeps API credentials on the server. Sample circuits and their demo results are source-controlled; no database or external image assets are required.

## Run locally

Requirements: Node.js 22 or newer.

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Choose one of the sample benches or select the camera/upload button. API keys are optional for the presets.

For live vision, copy `.env.example` to `.env.local`, add one or both provider keys, and restart the server. Keys remain server-side.

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `GOOGLE_API_KEY` | empty | Gemini vision; preferred if both provider keys are present |
| `OPENAI_API_KEY` | empty | GPT-4o vision and Gemini failure fallback |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini model name |
| `OPENAI_MODEL` | `gpt-4o` | OpenAI model name |
| `RATE_LIMIT_MAX` | `20` | Requests allowed per client IP in a rate window |
| `RATE_LIMIT_WINDOW_SEC` | `600` | Rate-limit window length in seconds |

Live frames are limited to 6 MB of base64 image data per image. The in-memory IP limiter resets when the server restarts and is intended for this prototype, not a multi-instance deployment.

## Testing and iteration

V1 keeps a quick, full-frame capture with a maximum dimension of 640 px and JPEG quality 65%. Small text, LED orientation marks, and shadowed breadboard rows can be difficult to read at that size. V2 captures with a maximum dimension of 1280 px, applies luminance normalization, a blended 3×3 unsharp mask, 1.22× contrast stretching, and sends a higher-resolution center crop for detail inspection. Both paths now report measured resolution, edge score, contrast ranges, image bytes, and per-pipeline API latency when available.

Use **Compare same frame** in the Vision Inspector to snapshot one source frame, run the V1 and V2 image paths separately, and display each provider response with detection count, V2-only detections, confidence changes, image metrics, processing time, and API round-trip time. This measures output differences for that frame; it does not establish which pipeline is more accurate. The photo-set evaluator submits its source photos with each pipeline label and does not reproduce browser Canvas processing.

The built-in circuit results are deterministic simulation data. They demonstrate the interface and diagnostics, not measured model accuracy. No real-hardware photo dataset is included in this checkout. For a photo-set evaluation, follow [eval/README.md](eval/README.md), populate `eval/photos/` and `eval/truth.json`, configure a vision key, then run:

```bash
npm run eval
```

The script records V1/V2 API responses and match counts in [eval/results.md](eval/results.md). No accuracy results are claimed until real photos and ground truth are supplied.

Run the production checks with:

```bash
npx tsc --noEmit
npm run build
npm test
```

`npm run eval` without provider keys runs local API smoke checks for all three presets and invalid-image rejection. With a provider key, it runs the photo-set comparison described above. Start the server first with `npm run dev`.

## Two-minute demo flow

1. Explain the challenge: circuit photos make pinouts, polarity, and safe probing hard to reason about.
2. Select **555 timer blinker**. State clearly that this is a deterministic preset simulation; show the reversed LED diagnostic and NE555 pinout.
3. Show the probing guidance, including the power-off diode-mode instruction, and the other ESP32 and LM358 sample benches.
4. Select a real uploaded circuit photo or camera frame and choose **Compare same frame**. Explain that V1/V2 detection deltas describe this image only, not measured accuracy.
5. If a provider key is configured, run live vision and identify its provider badge. If not, use the deterministic demo only and say that real-photo analysis requires credentials.

## Manual verification checklist

- On HTTPS or localhost, grant camera access, freeze/resume, scan, then stop the camera; if denied, verify the fallback message.
- Upload a JPEG, PNG, or WebP; verify preview, V1/V2 capture and same-frame compare. Try an unsupported file and verify rejection.
- With `GOOGLE_API_KEY`, verify the provider badge and analysis on real circuit photographs. To test fallback, set both keys and deliberately provide an invalid Gemini key while using valid OpenAI credentials.
- Exercise push-to-talk in a supported browser, typed chat fallback, mute/unmute, and Space/Enter/V outside editable controls.
- Export the Markdown report and check status, component coordinates, diagnostics, probe cautions, metrics, and whether a paired comparison was recorded.
- Use a narrow viewport and inspect that the workbench and comparison drawer remain readable and scrollable.

## Keyboard shortcuts

- **Space** — freeze or resume a live camera view.
- **Enter** — run a scan when focus is outside an input, button, or link.
- **Hold V** — push-to-talk where browser speech recognition is available.

## Known limitations

- Simulation results are pre-baked for the three sample benches. Simulation Q&A uses component, pin, and diagnostic data from those presets.
- Live vision needs `GOOGLE_API_KEY` or `OPENAI_API_KEY`. Without a key, uploaded/camera images still show real V1/V2 previews and image metrics, while the API clearly reports that live vision is unavailable.
- Speech recognition depends on browser support and may require a secure context (HTTPS or localhost). Text input remains available.
- The API rate limiter is in-memory and not shared across server instances.
- V2's detail crop is centered; it is not an object-tracking or OCR detector. Provider detections should be checked against the image before changing a powered circuit.
- A saved Markdown report embeds the image data URL and can be large for high-resolution photos.

## Screenshots

Add current application screenshots here before public release. No screenshots are included in this source checkout yet.

## Future improvements

- Add a verified, labeled circuit-photo dataset and report measured precision/recall for each pipeline.
- Add persisted, shared rate limiting for multi-instance deployments and a deployment-specific security review.

## Deploy to Vercel

1. Push this project to a Git provider and import it in Vercel.
2. Set `GOOGLE_API_KEY` and/or `OPENAI_API_KEY` in the Vercel project environment settings. Add model or rate-limit overrides only if needed.
3. Deploy with the default Next.js build settings. No database or external image-storage service is required.
4. Test camera access over the deployed HTTPS URL and verify the chosen model keys and usage limits.

## Credits

Built with Next.js 15, React 19, TypeScript, Lucide, the Google Gemini API, and the OpenAI API. The three circuit-bench SVG illustrations are original project assets.
