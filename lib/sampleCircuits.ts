export type SampleCircuit = { id: string; title: string; subtitle: string; file: string; components: string[] };
export const samples: SampleCircuit[] = [
  { id: "timer", title: "555 timer blinker", subtitle: "Intentional polarity fault", file: "/samples/555-astable-fault.svg", components: ["u1", "r1", "r2", "c1", "led1"] },
  { id: "esp32", title: "ESP32 + HC-SR04", subtitle: "Echo voltage divider", file: "/samples/esp32-ultrasonic.svg", components: ["mcu1", "sensor1", "r3", "r4"] },
  { id: "opamp", title: "LM358 amplifier", subtitle: "Non-inverting · gain 11×", file: "/samples/opamp-noninverting.svg", components: ["u2", "r5", "r6", "c2"] },
];
