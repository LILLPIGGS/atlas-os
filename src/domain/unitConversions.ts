/** Conversões acadêmicas / engenharia (Atlas 0.4.5). */

export type UnitCategory =
  | "length"
  | "area"
  | "volume"
  | "mass"
  | "time"
  | "speed"
  | "temperature"
  | "pressure"
  | "energy"
  | "power"
  | "frequency"
  | "voltage"
  | "current"
  | "resistance"
  | "capacitance"
  | "inductance"
  | "angle";

export interface UnitDef {
  id: string;
  label: string;
  /** Fator para a unidade base da categoria (exceto temperatura) */
  toBase: number;
}

export const CATEGORY_LABELS: Record<UnitCategory, string> = {
  length: "Comprimento",
  area: "Área",
  volume: "Volume",
  mass: "Massa",
  time: "Tempo",
  speed: "Velocidade",
  temperature: "Temperatura",
  pressure: "Pressão",
  energy: "Energia",
  power: "Potência",
  frequency: "Frequência",
  voltage: "Tensão",
  current: "Corrente",
  resistance: "Resistência",
  capacitance: "Capacitância",
  inductance: "Indutância",
  angle: "Ângulos",
};

const PREFIX: Record<string, number> = {
  p: 1e-12,
  n: 1e-9,
  u: 1e-6,
  µ: 1e-6,
  m: 1e-3,
  "": 1,
  k: 1e3,
  M: 1e6,
  G: 1e9,
};

function scaled(base: string, labelBase: string, factor = 1): UnitDef[] {
  const prefs: [string, string][] = [
    ["p", "p"],
    ["n", "n"],
    ["u", "µ"],
    ["m", "m"],
    ["", ""],
    ["k", "k"],
    ["M", "M"],
    ["G", "G"],
  ];
  return prefs.map(([p, pl]) => ({
    id: `${p}${base}`,
    label: `${pl}${labelBase}`,
    toBase: (PREFIX[p] ?? 1) * factor,
  }));
}

export const UNITS: Record<UnitCategory, UnitDef[]> = {
  length: [
    ...scaled("m", "m"),
    { id: "in", label: "in", toBase: 0.0254 },
    { id: "ft", label: "ft", toBase: 0.3048 },
  ],
  area: [
    { id: "m2", label: "m²", toBase: 1 },
    { id: "cm2", label: "cm²", toBase: 1e-4 },
    { id: "mm2", label: "mm²", toBase: 1e-6 },
    { id: "km2", label: "km²", toBase: 1e6 },
    { id: "ha", label: "ha", toBase: 1e4 },
  ],
  volume: [
    { id: "m3", label: "m³", toBase: 1 },
    { id: "L", label: "L", toBase: 0.001 },
    { id: "mL", label: "mL", toBase: 1e-6 },
    { id: "cm3", label: "cm³", toBase: 1e-6 },
  ],
  mass: [
    { id: "kg", label: "kg", toBase: 1 },
    { id: "g", label: "g", toBase: 0.001 },
    { id: "mg", label: "mg", toBase: 1e-6 },
    { id: "ug", label: "µg", toBase: 1e-9 },
    { id: "t", label: "t", toBase: 1000 },
  ],
  time: [
    { id: "s", label: "s", toBase: 1 },
    { id: "ms", label: "ms", toBase: 1e-3 },
    { id: "us", label: "µs", toBase: 1e-6 },
    { id: "min", label: "min", toBase: 60 },
    { id: "h", label: "h", toBase: 3600 },
    { id: "d", label: "d", toBase: 86400 },
  ],
  speed: [
    { id: "m/s", label: "m/s", toBase: 1 },
    { id: "km/h", label: "km/h", toBase: 1000 / 3600 },
    { id: "cm/s", label: "cm/s", toBase: 0.01 },
  ],
  temperature: [
    { id: "C", label: "°C", toBase: 1 },
    { id: "F", label: "°F", toBase: 1 },
    { id: "K", label: "K", toBase: 1 },
  ],
  pressure: [
    { id: "Pa", label: "Pa", toBase: 1 },
    { id: "kPa", label: "kPa", toBase: 1e3 },
    { id: "MPa", label: "MPa", toBase: 1e6 },
    { id: "bar", label: "bar", toBase: 1e5 },
    { id: "atm", label: "atm", toBase: 101325 },
  ],
  energy: [
    { id: "J", label: "J", toBase: 1 },
    { id: "kJ", label: "kJ", toBase: 1e3 },
    { id: "cal", label: "cal", toBase: 4.184 },
    { id: "kcal", label: "kcal", toBase: 4184 },
    { id: "Wh", label: "Wh", toBase: 3600 },
    { id: "kWh", label: "kWh", toBase: 3.6e6 },
  ],
  power: [
    { id: "W", label: "W", toBase: 1 },
    { id: "mW", label: "mW", toBase: 1e-3 },
    { id: "kW", label: "kW", toBase: 1e3 },
    { id: "MW", label: "MW", toBase: 1e6 },
    { id: "hp", label: "hp", toBase: 745.7 },
  ],
  frequency: [
    { id: "Hz", label: "Hz", toBase: 1 },
    { id: "kHz", label: "kHz", toBase: 1e3 },
    { id: "MHz", label: "MHz", toBase: 1e6 },
    { id: "GHz", label: "GHz", toBase: 1e9 },
  ],
  voltage: scaled("V", "V"),
  current: scaled("A", "A"),
  resistance: scaled("ohm", "Ω"),
  capacitance: scaled("F", "F"),
  inductance: scaled("H", "H"),
  angle: [
    { id: "deg", label: "°", toBase: 1 },
    { id: "rad", label: "rad", toBase: 180 / Math.PI },
    { id: "grad", label: "gon", toBase: 0.9 },
  ],
};

function tempToKelvin(value: number, from: string): number {
  if (from === "C") return value + 273.15;
  if (from === "F") return ((value - 32) * 5) / 9 + 273.15;
  if (from === "K") return value;
  throw new Error("Unidade de temperatura inválida");
}

function tempFromKelvin(kelvin: number, to: string): number {
  if (to === "C") return kelvin - 273.15;
  if (to === "F") return ((kelvin - 273.15) * 9) / 5 + 32;
  if (to === "K") return kelvin;
  throw new Error("Unidade de temperatura inválida");
}

export function convert(
  category: UnitCategory,
  value: number,
  fromId: string,
  toId: string,
): number {
  if (!Number.isFinite(value)) throw new Error("Valor inválido");
  if (category === "temperature") {
    return tempFromKelvin(tempToKelvin(value, fromId), toId);
  }
  const units = UNITS[category];
  const from = units.find((u) => u.id === fromId);
  const to = units.find((u) => u.id === toId);
  if (!from || !to) throw new Error("Unidade desconhecida");
  const base = value * from.toBase;
  return base / to.toBase;
}
