export function resolveAnalysisSource(source, image, focusImage) {
  if (source !== undefined && source !== "preset" && source !== "image") throw new Error("source must be preset or image");
  if (image !== undefined && typeof image !== "string") throw new Error("image must be a data URL string");
  if (focusImage !== undefined && typeof focusImage !== "string") throw new Error("focusImage must be a data URL string");
  const resolved = source ?? (image ? "image" : "preset");
  if (resolved === "preset" && (image !== undefined || focusImage !== undefined)) throw new Error("Preset analysis must not include image data");
  if (resolved === "image" && !image) throw new Error("Image analysis requires a valid image data URL");
  return resolved;
}

export function validateImageDataUrl(dataUrl, maxBase64Length) {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) throw new Error("Expected a valid JPEG, PNG, or WebP base64 data URL");
  if (match[2].length > maxBase64Length) throw new Error("Image exceeds the 6 MB base64 limit");
  return { mimeType: match[1], data: match[2] };
}
