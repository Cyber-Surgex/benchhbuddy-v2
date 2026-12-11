import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import { demoAnalysis } from "@/lib/demoEngine";
import { sampleExists } from "@/lib/demoEngine";
import { resolveAnalysisSource, validateImageDataUrl } from "@/lib/analysisContract.mjs";
import type { AnalysisResponse, DetectedComponent, DiagnosticItem, PinInfo } from "@/types/bench";

export const runtime = "nodejs";
const MAX_IMAGE_BASE64 = 6 * 1024 * 1024;
const MAX_REQUEST_BYTES = 12 * 1024 * 1024 + 16 * 1024;
const windows = new Map<string, { start: number; count: number }>();
const enums = {
  status: ["ok", "warning", "error"],
  category: ["ic", "resistor", "capacitor", "led", "microcontroller", "sensor", "wire"],
  rail: ["power", "ground", "signal", "passive"],
  severity: ["critical", "warning", "tip"],
  overall: ["healthy", "fault_detected", "needs_closer_view"],
} as const;
const schemaHint = `Return only JSON matching this shape: {"overall_status":"healthy|fault_detected|needs_closer_view","summary_speech":"...","components":[{"id":"...","name":"...","part_number_ocr":"...","category":"ic|resistor|capacitor|led|microcontroller|sensor|wire","box_2d":[ymin,xmin,ymax,xmax],"confidence":0.0,"status":"ok|warning|error","note":"...","pins":[{"pin_number":"...","label":"...","rail_type":"power|ground|signal|passive","description":"..."}]}],"diagnostics":[{"severity":"critical|warning|tip","title":"...","explanation":"...","suggested_fix":"...","probe_instruction":"..."}],"iteration_diff":{"v1_limitations":["..."],"v2_improvements":["..."]}}. Coordinates use 0-1000 normalized on both axes of the full overview image. Be cautious: report only visible evidence and request a closer view when needed.`;

class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
type Body = { source?: "preset"|"image"; image?: string; focusImage?: string; sampleId?: string; pipelineVersion?: "v1"|"v2"; prompt?: string };
function stringValue(value: unknown, fallback = "") { return typeof value === "string" ? value : fallback; }
function arrayOfStrings(value: unknown): string[] { return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []; }
function enumValue<T extends readonly string[]>(value: unknown, allowed: T, fallback: T[number]): T[number] { return typeof value === "string" && (allowed as readonly string[]).includes(value) ? value as T[number] : fallback; }
function clamp(value: number, low = 0, high = 1000) { return Math.max(low, Math.min(high, value)); }
function normalizedBox(value: unknown): [number,number,number,number] | null {
  if (!Array.isArray(value) || value.length !== 4 || value.some(v => typeof v !== "number" || !Number.isFinite(v))) return null;
  let [ymin,xmin,ymax,xmax] = value.map(v => clamp(v as number));
  if (ymax <= ymin) { if (ymin >= 1000) ymin = 999; ymax = Math.max(ymin + 1, ymax); }
  if (xmax <= xmin) { if (xmin >= 1000) xmin = 999; xmax = Math.max(xmin + 1, xmax); }
  return [ymin,xmin,ymax,xmax];
}
function normalizePin(value: unknown): PinInfo | null {
  if (!value || typeof value !== "object") return null;
  const p = value as Record<string, unknown>;
  return { pin_number:stringValue(p.pin_number), label:stringValue(p.label,"Pin"), rail_type:enumValue(p.rail_type,enums.rail,"passive"), description:stringValue(p.description) };
}
function normalizeComponent(value: unknown): DetectedComponent | null {
  if (!value || typeof value !== "object") return null;
  const c = value as Record<string, unknown>, box = normalizedBox(c.box_2d);
  if (!box || !stringValue(c.id) || !stringValue(c.name)) return null;
  const pins = Array.isArray(c.pins) ? c.pins.map(normalizePin).filter((p): p is PinInfo => p !== null) : [];
  const confidence = typeof c.confidence === "number" && Number.isFinite(c.confidence) ? clamp(c.confidence,0,1) : 0.5;
  return { id:stringValue(c.id), name:stringValue(c.name), part_number_ocr:stringValue(c.part_number_ocr), category:enumValue(c.category,enums.category,"wire"), box_2d:box, confidence, status:enumValue(c.status,enums.status,"warning"), note:stringValue(c.note), pins };
}
function normalizeDiagnostic(value: unknown): DiagnosticItem | null {
  if (!value || typeof value !== "object") return null;
  const d = value as Record<string, unknown>;
  if (!stringValue(d.title) && !stringValue(d.explanation)) return null;
  return { severity:enumValue(d.severity,enums.severity,"tip"), title:stringValue(d.title,"Circuit note"), explanation:stringValue(d.explanation), suggested_fix:stringValue(d.suggested_fix,"Inspect the circuit closely and verify against the part datasheet."), ...(typeof d.probe_instruction === "string" ? { probe_instruction:d.probe_instruction } : {}) };
}
function normalizeAnalysis(value: unknown): Omit<AnalysisResponse,"pipeline_version"|"provider"|"latency_ms"> {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const iteration = raw.iteration_diff && typeof raw.iteration_diff === "object" ? raw.iteration_diff as Record<string, unknown> : {};
  return {
    overall_status:enumValue(raw.overall_status,enums.overall,"needs_closer_view"),
    summary_speech:stringValue(raw.summary_speech,"Analysis complete. Review the visible detections and verify connections before powering the circuit."),
    components:Array.isArray(raw.components) ? raw.components.map(normalizeComponent).filter((c): c is DetectedComponent => c !== null) : [],
    diagnostics:Array.isArray(raw.diagnostics) ? raw.diagnostics.map(normalizeDiagnostic).filter((d): d is DiagnosticItem => d !== null) : [],
    iteration_diff:{v1_limitations:arrayOfStrings(iteration.v1_limitations),v2_improvements:arrayOfStrings(iteration.v2_improvements)},
  };
}
function decodeImage(dataUrl: string) {
  try { return validateImageDataUrl(dataUrl,MAX_IMAGE_BASE64); }
  catch(error) { throw new HttpError(400,error instanceof Error?error.message:"Invalid image"); }
}
function rateLimit(request: NextRequest) {
  const max = Math.max(1,Number.parseInt(process.env.RATE_LIMIT_MAX ?? "20",10) || 20);
  const seconds = Math.max(1,Number.parseInt(process.env.RATE_LIMIT_WINDOW_SEC ?? "600",10) || 600);
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || request.headers.get("x-real-ip") || "local";
  const now = Date.now(), state = windows.get(ip);
  if (!state || now - state.start >= seconds * 1000) { windows.set(ip,{start:now,count:1}); return; }
  if (state.count >= max) throw new HttpError(429,"Rate limit exceeded. Try again after the current window.");
  state.count++;
}
function providerError(error: unknown) {
  if (error instanceof HttpError) return error;
  const e = error as { status?: number; statusCode?: number; message?: string; code?: string };
  const status = e?.status ?? e?.statusCode;
  if (status === 429 || e?.code === "rate_limit_exceeded") return new HttpError(429,"Vision provider rate limit reached. Try again shortly.");
  return new HttpError(502,"Vision provider failed. Check server configuration or try again shortly.");
}
function validateBody(value: unknown): Required<Pick<Body,"sampleId"|"pipelineVersion">> & Body {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400,"Request body must be a JSON object");
  const body = value as Body;
  if (body.image !== undefined && typeof body.image !== "string") throw new HttpError(400,"image must be a data URL string");
  if (body.focusImage !== undefined && typeof body.focusImage !== "string") throw new HttpError(400,"focusImage must be a data URL string");
  if (body.prompt !== undefined && typeof body.prompt !== "string") throw new HttpError(400,"prompt must be a string");
  if (body.pipelineVersion !== undefined && body.pipelineVersion !== "v1" && body.pipelineVersion !== "v2") throw new HttpError(400,"pipelineVersion must be v1 or v2");
  const sampleId = body.sampleId ?? "timer";
  if (typeof sampleId !== "string" || !sampleExists(sampleId)) throw new HttpError(400,`Unknown sampleId: ${String(sampleId)}`);
  if ((body.image?.length ?? 0) > MAX_IMAGE_BASE64 + 64 || (body.focusImage?.length ?? 0) > MAX_IMAGE_BASE64 + 64) throw new HttpError(400,"Image exceeds the 6 MB base64 limit");
  let source: "preset"|"image";
  try { source=resolveAnalysisSource(body.source,body.image,body.focusImage); }
  catch(error) { throw new HttpError(400,error instanceof Error?error.message:"Invalid analysis source"); }
  return { ...body, source, sampleId, pipelineVersion:body.pipelineVersion ?? "v2" };
}
async function analyzeWithOpenAI(apiKey: string, model: string, imageUrl: string, focusImage: string | undefined, version: "v1"|"v2", instruction: string) {
  const client = new OpenAI({ apiKey, timeout:45_000, maxRetries:0 });
  const content: OpenAI.Chat.Completions.ChatCompletionContentPart[] = [{type:"text",text:`${instruction}\nThe first image is the full frame used for coordinate mapping. Any following image is a higher-resolution center crop for detail.`},{type:"image_url",image_url:{url:imageUrl}}];
  if (version === "v2" && focusImage) content.push({type:"image_url",image_url:{url:focusImage}});
  const response = await client.chat.completions.create({model,response_format:{type:"json_object"},messages:[{role:"user",content}]});
  const text=response.choices[0]?.message.content;
  if (!text) throw new Error("OpenAI returned an empty response");
  return normalizeAnalysis(JSON.parse(text));
}
export async function POST(request: NextRequest) {
  try {
    rateLimit(request);
    const declaredLength=Number(request.headers.get("content-length")||0);
    if(declaredLength>MAX_REQUEST_BYTES)throw new HttpError(413,"Request exceeds the 12 MB image-pair limit");
    let parsed: unknown;
    try { parsed=await request.json(); } catch { throw new HttpError(400,"Request body must contain valid JSON"); }
    const body=validateBody(parsed), version=body.pipelineVersion;
    if (body.source === "preset") {
      const result=demoAnalysis(body.sampleId,version);
      return NextResponse.json({...result,latency_ms:result.latency_ms});
    }
    const imageUrl=body.image;
    if (typeof imageUrl !== "string") throw new HttpError(400,"Image analysis requires a valid image data URL");
    const image=decodeImage(imageUrl);
    const focus=body.focusImage ? decodeImage(body.focusImage) : undefined;
    const googleKey=process.env.GOOGLE_API_KEY, openaiKey=process.env.OPENAI_API_KEY;
    if (!googleKey && !openaiKey) {
      const demo=demoAnalysis(body.sampleId,version);
      return NextResponse.json({pipeline_version:version,provider:"simulation",latency_ms:0,overall_status:"needs_closer_view",summary_speech:"Live frame received. Add an API key for image analysis, or select a sample circuit for the full deterministic demo.",components:[],diagnostics:[{severity:"tip",title:"Live vision needs an API key",explanation:"The browser camera and image enhancement are working, but no vision provider is configured.",suggested_fix:"Set GOOGLE_API_KEY or OPENAI_API_KEY in .env.local, then restart the dev server."}],iteration_diff:demo.iteration_diff} satisfies AnalysisResponse);
    }
    const started=Date.now(), instruction=`${schemaHint}\nUser request: ${body.prompt || "Identify components, check visible wiring and polarity, and suggest safe meter probes."}`;
    try {
      let result: Omit<AnalysisResponse,"pipeline_version"|"provider"|"latency_ms">, provider:"gemini"|"openai";
      if (googleKey) {
        try {
          const client=new GoogleGenAI({apiKey:googleKey,httpOptions:{timeout:45_000}}), parts=[{text:`${instruction}\nThe first image is the full frame used for coordinate mapping. Any following image is a higher-resolution center crop for detail.`},{inlineData:{mimeType:image.mimeType,data:image.data}}];
          if(version==="v2"&&focus)parts.push({inlineData:{mimeType:focus.mimeType,data:focus.data}});
          const response=await client.models.generateContent({model:process.env.GEMINI_MODEL||"gemini-2.5-flash",contents:[{role:"user",parts}],config:{responseMimeType:"application/json",temperature:0.2}});
          if(!response.text)throw new Error("Gemini returned an empty response");
          result=normalizeAnalysis(JSON.parse(response.text));provider="gemini";
        } catch(error) { if(!openaiKey)throw error; result=await analyzeWithOpenAI(openaiKey,process.env.OPENAI_MODEL||"gpt-4o",imageUrl,body.focusImage,version,instruction);provider="openai"; }
      } else { result=await analyzeWithOpenAI(openaiKey!,process.env.OPENAI_MODEL||"gpt-4o",imageUrl,body.focusImage,version,instruction);provider="openai"; }
      return NextResponse.json({...result,pipeline_version:version,provider,latency_ms:Date.now()-started} satisfies AnalysisResponse);
    } catch(error) { throw providerError(error); }
  } catch(error) {
    const e=error instanceof HttpError?error:new HttpError(400,error instanceof Error?error.message:"Analysis failed");
    return NextResponse.json({error:e.message},{status:e.status});
  }
}
