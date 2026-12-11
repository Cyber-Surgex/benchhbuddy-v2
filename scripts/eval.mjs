import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const photosDir = path.join(root, "eval", "photos");
const truthPath = path.join(root, "eval", "truth.json");
const outputPath = path.join(root, "eval", "results.md");
const baseUrl = (process.env.BENCHBUDDY_URL || "http://localhost:3000").replace(/\/$/, "");

try {
  const envFile = await readFile(path.join(root,".env.local"),"utf8");
  for (const line of envFile.split(/\r?\n/)) {
    const match=line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if(match&&!match[1].startsWith("#")&&process.env[match[1]]===undefined)process.env[match[1]]=match[2].replace(/^(?:"(.*)"|'(.*)')$/,"$1$2");
  }
} catch { /* Environment may be supplied by the shell instead. */ }

function fail(message) { console.error(`BenchBuddy eval: ${message}`); process.exit(1); }
if (!process.env.GOOGLE_API_KEY && !process.env.OPENAI_API_KEY) {
  const cases = ["timer", "esp32", "opamp"];
  for (const sampleId of cases) {
    let response;
    try { response = await fetch(`${baseUrl}/api/analyze`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ source:"preset", sampleId, pipelineVersion:"v2" }) }); }
    catch { fail(`Could not reach ${baseUrl}. Start the app with npm run dev, then rerun npm run eval.`); }
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.provider !== "simulation" || !Array.isArray(body.components)) fail(`Preset smoke check failed for ${sampleId}: HTTP ${response.status} ${body.error || "unexpected response"}`);
    console.log(`Preset ${sampleId}: ${body.components.length} components · ${body.overall_status} · simulation`);
  }
  const invalid = await fetch(`${baseUrl}/api/analyze`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ source:"image", image:"", sampleId:"timer" }) });
  if (invalid.status !== 400) fail(`Invalid-image regression check expected HTTP 400, got ${invalid.status}.`);
  console.log("Invalid-image regression: HTTP 400 · PASS");
  const unknown = await fetch(`${baseUrl}/api/analyze`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ source:"preset", sampleId:"unknown", pipelineVersion:"v1" }) });
  if (unknown.status !== 400) fail(`Unknown-circuit regression check expected HTTP 400, got ${unknown.status}.`);
  const live = await fetch(`${baseUrl}/api/analyze`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ source:"image", image:"data:image/png;base64,YQ==", sampleId:"timer", pipelineVersion:"v2" }) });
  const liveBody = await live.json().catch(() => ({}));
  if (!live.ok || liveBody.provider !== "simulation" || liveBody.pipeline_version !== "v2" || liveBody.overall_status !== "needs_closer_view") fail(`Keyless image request check failed: HTTP ${live.status} ${liveBody.error || "unexpected response"}`);
  console.log("Unknown-circuit rejection: HTTP 400 · PASS");
  console.log("Valid keyless image request: explicit simulation fallback · PASS");
  console.log("No provider keys configured; completed local API smoke evaluation. Add ground-truth photos and a provider key for photo-set evaluation.");
  process.exit(0);
}
let truth;
try { truth = JSON.parse(await readFile(truthPath, "utf8")); }
catch { fail("Could not read eval/truth.json. Start with the example in eval/README.md."); }
if (!Array.isArray(truth.photos) || truth.photos.length === 0) fail("Add ground-truth entries to eval/truth.json and place matching images in eval/photos/.");
let files;
try { files = await readdir(photosDir); }
catch { fail("Create eval/photos/ and add 10–15 JPEG, PNG, or WebP photos."); }
const allowed = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const photos = files.filter(file => allowed.has(path.extname(file).toLowerCase()));
if (!photos.length) fail("No supported photos found in eval/photos/ (expected JPEG, PNG, or WebP).");
const byName = new Map(truth.photos.map(item => [item.photo, item]));
const missingTruth = photos.filter(name => !byName.has(name));
if (missingTruth.length) fail(`Missing truth.json entries for: ${missingTruth.join(", ")}`);

const mime = { ".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".png":"image/png", ".webp":"image/webp" };
function normalized(value) { return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
function similarity(a, b) {
  const aa = normalized(a), bb = normalized(b);
  if (!aa || !bb) return 0;
  if (aa.includes(bb) || bb.includes(aa)) return 1;
  const left = new Set(aa.split(/\s+/)), right = new Set(bb.split(/\s+/));
  const overlap = [...left].filter(token => right.has(token)).length;
  return overlap / Math.max(left.size, right.size);
}
function matchCount(expected, found) {
  if (!expected.length) return "—";
  const count = expected.filter(item => found.some(candidate => similarity(item, candidate) >= 0.5)).length;
  return `${count}/${expected.length}`;
}
async function analyze(name, version) {
  const bytes = await readFile(path.join(photosDir, name));
  const dataUrl = `data:${mime[path.extname(name).toLowerCase()]};base64,${bytes.toString("base64")}`;
  const response = await fetch(`${baseUrl}/api/analyze`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image: dataUrl, sampleId: "timer", pipelineVersion: version, prompt: "Identify visible parts and report only faults supported by this photo." }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${name} ${version}: HTTP ${response.status} ${body.error || response.statusText}`);
  const parts = (body.components || []).flatMap(c => [c.part_number_ocr, c.name].filter(Boolean));
  const faults = (body.diagnostics || []).flatMap(d => [d.title, d.explanation].filter(Boolean));
  return { parts, faults, latency: Number(body.latency_ms) || 0 };
}

const rows = [];
for (const photo of photos.sort()) {
  const expected = byName.get(photo);
  try {
    const v1 = await analyze(photo, "v1");
    const v2 = await analyze(photo, "v2");
    rows.push(`| ${photo} | ${matchCount(expected.parts || [],v1.parts)} | ${matchCount(expected.parts || [],v2.parts)} | ${matchCount(expected.faults || [],v1.faults)} | ${matchCount(expected.faults || [],v2.faults)} | ${v1.latency} / ${v2.latency} ms |`);
    console.log(`Evaluated ${photo}: V1 ${v1.latency} ms, V2 ${v2.latency} ms`);
  } catch (error) { fail(error instanceof Error ? error.message : String(error)); }
}
const markdown = `# BenchBuddy evaluation results\n\nGenerated: ${new Date().toISOString()}\n\nProvider: ${process.env.GOOGLE_API_KEY ? "Gemini (preferred)" : "OpenAI"}\n\nMatched components and faults are counted as found / ground-truth total using normalized token overlap (threshold 0.5). Latency is the API response value in milliseconds.\n\n| Photo | V1 parts found | V2 parts found | V1 fault caught | V2 fault caught | Latency V1 / V2 |\n|---|---:|---:|---:|---:|---:|\n${rows.join("\n")}\n`;
await writeFile(outputPath, markdown, "utf8");
console.log(`Wrote ${path.relative(root, outputPath)} for ${rows.length} photos.`);
