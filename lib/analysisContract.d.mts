export type AnalysisSource = "preset" | "image";
export function resolveAnalysisSource(source: unknown, image: unknown, focusImage: unknown): AnalysisSource;
export function validateImageDataUrl(dataUrl: string, maxBase64Length: number): { mimeType: string; data: string };
