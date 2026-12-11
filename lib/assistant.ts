import type { AnalysisResponse, DetectedComponent } from "@/types/bench";

function componentFor(prompt: string, components: DetectedComponent[]) {
  const q = prompt.toLowerCase();
  return components.find(c => [c.name, c.part_number_ocr, c.id].some(value => value && q.includes(value.toLowerCase())))
    ?? components.find(c => (c.category === "resistor" && /resistor|\b\d+\s*k/.test(q)) || (c.category === "capacitor" && /capacitor|\b\d+\s*(?:u|µ|n)f/.test(q)) || (c.category === "led" && /\bled\b/.test(q)) || (c.category === "sensor" && /sensor|hc-sr04/.test(q)));
}

function describePins(component: DetectedComponent) {
  return component.pins.length
    ? `${component.name} (${component.part_number_ocr}) pinout: ${component.pins.map(p => `pin ${p.pin_number} ${p.label}`).join("; ")}.`
    : `${component.name} (${component.part_number_ocr}) is identified in this bench. Its pins are not individually mapped in the preset.`;
}

export function answerLocal(sampleId: string, prompt: string, analysis: AnalysisResponse): string {
  const q = prompt.trim().toLowerCase();
  const component = componentFor(q, analysis.components);
  const pinMatch = q.match(/\bpin\s*(\d+)\b/);
  if (pinMatch) {
    const target = analysis.components.find(c => c.pins.some(p => p.pin_number === pinMatch[1]));
    const pin = target?.pins.find(p => p.pin_number === pinMatch[1]);
    if (pin && target) return `On ${target.part_number_ocr}, pin ${pin.pin_number} is ${pin.label}: ${pin.description}.`;
    if (sampleId === "timer") return `On a standard NE555, pin ${pinMatch[1]} is ${({"1":"GND","2":"TRIG","3":"OUT","4":"RESET","5":"CTRL","6":"THR","7":"DIS","8":"VCC"} as Record<string,string>)[pinMatch[1]] ?? "outside the DIP-8 pin range"}.`;
    return `I don't have a mapped pin ${pinMatch[1]} for that part in this bench. Ask for a listed component's pinout.`;
  }
  if (/\b(pinout|pins)\b/.test(q)) { const target = component ?? analysis.components.find(c => c.category === "ic" || c.category === "microcontroller"); return target ? describePins(target) : `Detected parts: ${analysis.components.map(c => `${c.part_number_ocr} (${c.name})`).join(", ")}. Ask for a specific part's pinout.`; }
  if (/\b(probe|measure|meter|multimeter|where to probe)\b/.test(q)) {
    const instructions = analysis.diagnostics.map(d => d.probe_instruction).filter(Boolean);
    if (instructions.length) return instructions.join(" ");
    if (sampleId === "opamp") return "Measure AC voltage with the black probe on circuit ground, then touch the red probe to TP1 and TP2. The output amplitude should be about 11 times the input while the amplifier stays within its supply headroom.";
    if (sampleId === "esp32") return "Measure the divider midpoint against common ground. The 1 kΩ over 2 kΩ divider turns a 5 V ECHO signal into about 3.33 V for GPIO 19.";
    return "Use DC volts with the black probe on GND and the red probe on pin 3 (OUT). Avoid shorting adjacent breadboard rows with the probe tip.";
  }
  if (/\b(fault|wrong|why (?:is|does|not)|not working|issue|problem|broken)\b/.test(q)) {
    if (!analysis.diagnostics.length) return "The preset reports no known wiring fault. Verify power and ground first, then compare the measured signal with the expected values.";
    return analysis.diagnostics.map(d => `${d.severity === "critical" ? "Critical" : d.severity === "warning" ? "Check" : "Tip"}: ${d.title}. ${d.explanation} ${d.suggested_fix}`).join(" ");
  }
  if (/\b(frequency|oscillat|duty|555|astable)\b/.test(q) && sampleId === "timer") {
    const r1=10_000,r2=47_000,c=10e-6,frequency=1.44/((r1+2*r2)*c),duty=(r1+r2)/(r1+2*r2)*100;
    return `For R1 = 10 kΩ, R2 = 47 kΩ and C = 10 µF, the 555 astable frequency is 1.44/((R1 + 2R2)C) ≈ ${frequency.toFixed(2)} Hz. Duty cycle is (R1 + R2)/(R1 + 2R2) = 57/104 ≈ ${Math.round(duty)}%. The LED polarity fault means it will not light until corrected.`;
  }
  if (/\b(divider|echo|voltage)\b/.test(q) && sampleId === "esp32") {
    const vout=5*2_000/(1_000+2_000);
    return `The 1 kΩ / 2 kΩ divider gives Vout = 5 × 2k/(1k + 2k) ≈ ${vout.toFixed(2)} V, suitable for the ESP32 GPIO input. Keep the divider midpoint on GPIO 19 and share ground.`;
  }
  if (/\b(gain|amplif|lm358|tp1|tp2)\b/.test(q) && sampleId === "opamp") {
    const gain=1+100_000/10_000;
    return `The LM358 is wired as a non-inverting amplifier. Gain = 1 + Rf/Rg = 1 + 100 kΩ/10 kΩ = ${gain.toFixed(0)}. Measure the input at TP1 and output at TP2; leave headroom below the positive rail.`;
  }
  if (/\b(what is|identify|part|component|value|resistor|capacitor|led|sensor|ic)\b/.test(q) && component) {
    return `${component.name}: ${component.part_number_ocr}. ${component.note}`;
  }
  const available = analysis.components.map(c => c.part_number_ocr).join(", ");
  return `I can help with pin numbers and pinouts, identified parts and values, known wiring faults, safe probe locations, and this circuit's expected gain, frequency, or divider voltage. Parts on this bench: ${available || "none scanned yet"}.`;
}
