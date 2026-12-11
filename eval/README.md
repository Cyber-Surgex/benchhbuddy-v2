# Evaluation photo set

Place 10–15 real breadboard photos in `eval/photos/` as JPEG, PNG, or WebP. Use sharp, well-lit photos from a consistent angle and include a useful spread: IC markings, resistor bands, polarity errors, floating inputs, divider circuits, and at least a few known faults. Do not include people, private documents, or unrelated identifying details.

For each image, add one entry to `eval/truth.json`:

```json
{
  "photos": [
    {
      "photo": "bench-01.jpg",
      "parts": ["NE555P", "10 kΩ resistor", "10 µF capacitor"],
      "faults": ["red LED polarity reversed"]
    }
  ]
}
```

Use concise part names and fault descriptions visible or verifiable in the image. The evaluator uses a simple normalized fuzzy name match, so include the part number or common name and describe each known fault in a short phrase.

Start BenchBuddy with a configured `GOOGLE_API_KEY` or `OPENAI_API_KEY`. For a 10–15 photo run (20–30 API requests), start the server with `RATE_LIMIT_MAX=40` and a suitable `RATE_LIMIT_WINDOW_SEC` such as `3600`, then run `npm run eval`. The script sends each photo once as V1 and once as V2, reports detected part/fault matches and response latencies, and writes `eval/results.md`.

The evaluation output is a small hackathon comparison, not a statistically validated benchmark. For repeatable comparisons, record camera, lighting, distance, model/provider, and the photo-set revision.
