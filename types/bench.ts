export interface PinInfo {
  pin_number: string; label: string; rail_type: "power" | "ground" | "signal" | "passive"; description: string;
}
export interface DetectedComponent {
  id: string; name: string; part_number_ocr: string;
  category: "ic" | "resistor" | "capacitor" | "led" | "microcontroller" | "sensor" | "wire";
  box_2d: [number, number, number, number]; confidence: number;
  status: "ok" | "warning" | "error"; note: string; pins: PinInfo[];
}
export interface DiagnosticItem {
  severity: "critical" | "warning" | "tip"; title: string; explanation: string; suggested_fix: string; probe_instruction?: string;
}
export interface AnalysisResponse {
  pipeline_version: "v1" | "v2"; provider: "gemini" | "openai" | "simulation"; latency_ms: number;
  overall_status: "healthy" | "fault_detected" | "needs_closer_view"; summary_speech: string;
  components: DetectedComponent[]; diagnostics: DiagnosticItem[];
  iteration_diff: { v1_limitations: string[]; v2_improvements: string[] };
}
