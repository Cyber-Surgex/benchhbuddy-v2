import test from "node:test";
import assert from "node:assert/strict";
import { resolveAnalysisSource, validateImageDataUrl } from "../lib/analysisContract.mjs";

test("preset simulations resolve without image data or credentials", () => {
  assert.equal(resolveAnalysisSource("preset", undefined, undefined), "preset");
});
test("legacy requests without image data remain preset simulations", () => {
  assert.equal(resolveAnalysisSource(undefined, undefined, undefined), "preset");
});
test("empty image strings are rejected instead of decoded", () => {
  assert.throws(() => resolveAnalysisSource("image", "", undefined), /requires a valid image/);
});
test("preset requests reject empty image properties", () => {
  assert.throws(() => resolveAnalysisSource("preset", "", ""), /must not include image data/);
});
test("image source rejects a missing image", () => {
  assert.throws(() => resolveAnalysisSource("image", undefined, undefined), /requires a valid image/);
});
test("valid JPEG data URLs decode", () => {
  assert.deepEqual(validateImageDataUrl("data:image/jpeg;base64,YWJj", 100), { mimeType: "image/jpeg", data: "YWJj" });
});
test("valid PNG and WebP data URLs decode", () => {
  assert.equal(validateImageDataUrl("data:image/png;base64,YQ==", 100).mimeType, "image/png");
  assert.equal(validateImageDataUrl("data:image/webp;base64,YQ==", 100).mimeType, "image/webp");
});
test("malformed and unsupported image URLs are rejected", () => {
  for (const value of ["", "data:image/gif;base64,YQ==", "https://example.test/photo.jpg", "data:image/png;base64,!bad"]) {
    assert.throws(() => validateImageDataUrl(value, 100), /valid JPEG, PNG, or WebP/);
  }
});
test("image payload size is capped", () => {
  assert.throws(() => validateImageDataUrl("data:image/png;base64,YWJj", 2), /6 MB base64 limit/);
});
test("invalid source and non-string payloads are rejected", () => {
  assert.throws(() => resolveAnalysisSource("other", undefined, undefined), /source must be preset or image/);
  assert.throws(() => resolveAnalysisSource("image", 42, undefined), /image must be a data URL string/);
  assert.throws(() => resolveAnalysisSource("image", "data:image/png;base64,YQ==", 42), /focusImage must be a data URL string/);
});
