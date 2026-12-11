import type { AnalysisResponse, DetectedComponent, DiagnosticItem } from "@/types/bench";
import { samples } from "@/lib/sampleCircuits";

const pin = (pin_number: string, label: string, rail_type: "power"|"ground"|"signal"|"passive", description: string) => ({ pin_number, label, rail_type, description });
function parts(id: string): DetectedComponent[] {
  if (id === "timer") return [
    { id:"u1", name:"555 timer IC", part_number_ocr:"NE555P", category:"ic", box_2d:[501,360,710,644], confidence:.98, status:"ok", note:"DIP-8 package; notch faces left.", pins:[pin("1","GND","ground","Ground reference"),pin("2","TRIG","signal","Trigger input"),pin("3","OUT","signal","Square wave output"),pin("4","RESET","signal","Active low reset"),pin("5","CTRL","passive","Control voltage"),pin("6","THR","signal","Threshold input"),pin("7","DIS","signal","Discharge transistor"),pin("8","VCC","power","Supply voltage")] },
    { id:"r1",name:"Timing resistor",part_number_ocr:"10 kΩ",category:"resistor",box_2d:[350,268,381,348],confidence:.91,status:"ok",note:"Brown · black · orange · gold.",pins:[] },
    { id:"r2",name:"Timing resistor",part_number_ocr:"47 kΩ",category:"resistor",box_2d:[411,268,444,348],confidence:.89,status:"ok",note:"Yellow · violet · orange · gold.",pins:[] },
    { id:"c1",name:"Electrolytic capacitor",part_number_ocr:"10 µF",category:"capacitor",box_2d:[570,733,710,790],confidence:.94,status:"ok",note:"Stripe marks the negative lead.",pins:[pin("−","GND","ground","Negative lead"),pin("+","TIMING","signal","Positive lead")]},
    { id:"led1",name:"Red LED",part_number_ocr:"LED · red",category:"led",box_2d:[583,803,700,865],confidence:.97,status:"error",note:"Polarity reversed: flat cathode is on output, anode returns to ground.",pins:[pin("K","OUT","signal","Cathode at pin 3"),pin("A","GND","ground","Anode to ground")]},
  ];
  if (id === "esp32") return [
    {id:"mcu1",name:"ESP32 DevKit",part_number_ocr:"ESP32-WROOM-32",category:"microcontroller",box_2d:[397,223,860,442],confidence:.96,status:"ok",note:"3.3 V logic; GPIO 18/19 used here.",pins:[pin("5V","VIN","power","USB supply input"),pin("GND","GND","ground","Common reference"),pin("18","TRIG","signal","Sensor trigger"),pin("19","ECHO","signal","Protected echo input")]},
    {id:"sensor1",name:"Ultrasonic sensor",part_number_ocr:"HC-SR04",category:"sensor",box_2d:[210,626,533,901],confidence:.97,status:"ok",note:"Echo output is 5 V; divider brings it to 3.3 V.",pins:[pin("1","VCC","power","5 V supply"),pin("2","TRIG","signal","Trigger input"),pin("3","ECHO","signal","5 V output"),pin("4","GND","ground","Ground")]},
    {id:"r3",name:"Echo divider · top",part_number_ocr:"1 kΩ",category:"resistor",box_2d:[579,570,619,700],confidence:.9,status:"ok",note:"Series resistor from ECHO to GPIO node.",pins:[]},
    {id:"r4",name:"Echo divider · bottom",part_number_ocr:"2 kΩ",category:"resistor",box_2d:[672,570,713,700],confidence:.9,status:"ok",note:"Pull down from GPIO node to ground.",pins:[]},
  ];
  return [
    {id:"u2",name:"Dual op amp",part_number_ocr:"LM358",category:"ic",box_2d:[467,357,679,643],confidence:.96,status:"ok",note:"Non-inverting configuration; gain ≈ 11×.",pins:[pin("1","OUT A","signal","Amplified output"),pin("2","−IN A","signal","Feedback node"),pin("3","+IN A","signal","Input signal"),pin("4","V−","ground","Negative supply"),pin("8","V+","power","Positive supply")]},
    {id:"r5",name:"Feedback resistor",part_number_ocr:"100 kΩ",category:"resistor",box_2d:[357,697,401,821],confidence:.9,status:"ok",note:"Feedback from output to inverting input.",pins:[]},
    {id:"r6",name:"Gain resistor",part_number_ocr:"10 kΩ",category:"resistor",box_2d:[781,697,826,821],confidence:.9,status:"ok",note:"Sets closed loop gain with feedback resistor.",pins:[]},
    {id:"c2",name:"Decoupling capacitor",part_number_ocr:"100 nF",category:"capacitor",box_2d:[318,213,429,264],confidence:.93,status:"ok",note:"Place close to the supply pins.",pins:[]},
  ];
}
export function demoAnalysis(id: string, version: "v1"|"v2"): AnalysisResponse {
  const components = parts(id), hasFault = id === "timer", limitations = ["Small markings soften at the 640 px capture size.", "Flat lighting obscures breadboard row boundaries.", ...(hasFault ? ["LED cathode stripe is easy to miss in the full-frame capture."] : [])];
  const diagnostics: DiagnosticItem[] = id === "timer" ? [
    {severity:"critical",title:"LED polarity is reversed",explanation:"The LED cathode (flat side) connects to pin 3 while its anode returns to ground. The output cannot source current through a reversed LED.",suggested_fix:"Disconnect power, then rotate the LED 180°: anode toward pin 3 through its series resistor, cathode toward GND.",probe_instruction:"With circuit power disconnected, set the meter to diode mode. Red probe on the LED anode, black probe on the cathode; a red LED typically reads about 1.6–2.2 V. Never use diode mode on a powered circuit."},
    {severity:"tip",title:"Protect the output with a resistor",explanation:"The LED path should include a current limiting resistor between pin 3 and the LED.",suggested_fix:"Add 330 Ω to 1 kΩ in series with the LED."},
    {severity:"tip",title:"555 astable timing",explanation:"With R1 = 10 kΩ, R2 = 47 kΩ and C = 10 µF, f = 1.44/((R1 + 2R2)C) ≈ 1.38 Hz (about 1.4 Hz). Duty cycle = (R1 + R2)/(R1 + 2R2) = 57/104 ≈ 55%. The reversed LED will not light regardless of the oscillator output.",suggested_fix:"Correct the LED polarity, then observe pin 3 for an approximately 1.4 Hz square wave."}
  ] : id === "esp32" ? [
    {severity:"warning",title:"Confirm the echo divider ratio",explanation:"The HC-SR04 ECHO pin rises to 5 V. The 1 kΩ / 2 kΩ divider gives about 3.3 V (3.33 V), within ESP32 GPIO tolerance. The drawing suggests this topology; verify the actual nodes before powering.",suggested_fix:"Keep the 1 kΩ resistor on the 5 V side and the 2 kΩ resistor from GPIO node to ground. Verify the shared ground.",probe_instruction:"Only if you are equipped for powered measurements: select DC volts, use insulated probes, and avoid bridging adjacent pins. Black probe on common GND, red on the divider midpoint; the shown values predict about 3.33 V during ECHO. Otherwise disconnect power and check the divider wiring with continuity mode."}
  ] : [
    {severity:"tip",title:"Check amplifier headroom",explanation:"An LM358 output typically cannot swing all the way to its positive supply rail.",suggested_fix:"Leave at least 1–1.5 V of headroom from the positive rail and confirm the supply polarity."},
    {severity:"tip",title:"Probe both sides of the gain stage",explanation:"The drawing labels TP1 as input and TP2 as amplified output; confirm the physical test points and wiring before relying on this interpretation.",suggested_fix:"Compare the AC amplitude at TP1 and TP2; the expected closed loop gain is approximately 11× when the amplifier is within its input/output range.",probe_instruction:"For powered AC measurements, use a correctly rated meter and insulated probes, keep tips from shorting neighboring pins, and secure the circuit first. If unsure, power down and ask an experienced supervisor."}
  ];
  return {pipeline_version:version,provider:"simulation",latency_ms:0,overall_status:hasFault?"fault_detected":"healthy",summary_speech:hasFault?"Critical fault found. The red LED is reversed; rotate it so the anode faces the output through a resistor.":id==="esp32"?"Circuit looks healthy. Verify the echo divider midpoint stays below 3.3 volts.":"Circuit looks healthy. The amplifier gain is about eleven times; compare TP1 and TP2.",components,diagnostics,iteration_diff:{v1_limitations:limitations,v2_improvements:["Two-stage crop preserves fine lead and band detail.","Contrast stretching restores shadowed row boundaries.","Unsharp masking makes LED cathode marks and IC text clearer."]}};
}
export function sampleExists(id: string) { return samples.some(s => s.id === id); }
