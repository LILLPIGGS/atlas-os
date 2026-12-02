/**
 * Grandezas e unidades das calculadoras. Cada unidade converte para a unidade SI da grandeza:
 * SI = valor × factor + offset (offset só em temperatura).
 */

export interface CalcUnit {
  id: string;
  label: string;
  factor: number;
  offset?: number;
}

export interface Quantity {
  label: string;
  units: CalcUnit[];
  /** Unidade mostrada por padrão. */
  default: string;
}

const u = (id: string, factor: number, label = id, offset?: number): CalcUnit => ({ id, label, factor, offset });

export const QUANTITIES = {
  none: { label: "", units: [u("", 1, "—")], default: "" },
  percent: { label: "Porcentagem", units: [u("%", 1)], default: "%" },
  length: { label: "Comprimento", units: [u("m", 1), u("km", 1e3), u("cm", 1e-2), u("mm", 1e-3), u("µm", 1e-6), u("nm", 1e-9)], default: "m" },
  area: { label: "Área", units: [u("m²", 1), u("cm²", 1e-4), u("mm²", 1e-6), u("km²", 1e6)], default: "m²" },
  volume: { label: "Volume", units: [u("L", 1e-3), u("mL", 1e-6), u("m³", 1), u("cm³", 1e-6), u("dm³", 1e-3)], default: "L" },
  mass: { label: "Massa", units: [u("kg", 1), u("g", 1e-3), u("mg", 1e-6), u("t", 1e3)], default: "kg" },
  time: { label: "Tempo", units: [u("s", 1), u("ms", 1e-3), u("µs", 1e-6), u("min", 60), u("h", 3600)], default: "s" },
  hours: { label: "Tempo", units: [u("h", 3600), u("min", 60), u("s", 1)], default: "h" },
  speed: { label: "Velocidade", units: [u("m/s", 1), u("km/h", 1 / 3.6), u("cm/s", 1e-2)], default: "m/s" },
  accel: { label: "Aceleração", units: [u("m/s²", 1), u("cm/s²", 1e-2)], default: "m/s²" },
  force: { label: "Força", units: [u("N", 1), u("kN", 1e3), u("mN", 1e-3)], default: "N" },
  pressure: { label: "Pressão", units: [u("Pa", 1), u("kPa", 1e3), u("atm", 101325), u("bar", 1e5), u("mmHg", 133.322)], default: "Pa" },
  energy: { label: "Energia", units: [u("J", 1), u("kJ", 1e3), u("Wh", 3600), u("kWh", 3.6e6), u("cal", 4.184), u("kcal", 4184)], default: "J" },
  power: { label: "Potência", units: [u("W", 1), u("mW", 1e-3), u("kW", 1e3), u("MW", 1e6)], default: "W" },
  powerVA: { label: "Potência aparente", units: [u("VA", 1), u("kVA", 1e3)], default: "VA" },
  powerVAr: { label: "Potência reativa", units: [u("var", 1), u("kvar", 1e3)], default: "var" },
  voltage: { label: "Tensão", units: [u("V", 1), u("mV", 1e-3), u("kV", 1e3)], default: "V" },
  current: { label: "Corrente", units: [u("A", 1), u("mA", 1e-3), u("µA", 1e-6)], default: "A" },
  resistance: { label: "Resistência", units: [u("Ω", 1), u("kΩ", 1e3), u("MΩ", 1e6)], default: "Ω" },
  capacitance: { label: "Capacitância", units: [u("F", 1), u("mF", 1e-3), u("µF", 1e-6), u("nF", 1e-9), u("pF", 1e-12)], default: "µF" },
  frequency: { label: "Frequência", units: [u("Hz", 1), u("kHz", 1e3), u("MHz", 1e6), u("GHz", 1e9)], default: "Hz" },
  density: { label: "Densidade", units: [u("kg/m³", 1), u("g/cm³", 1e3), u("g/mL", 1e3), u("g/L", 1)], default: "kg/m³" },
  amount: { label: "Quantidade de matéria", units: [u("mol", 1), u("mmol", 1e-3)], default: "mol" },
  molarMass: { label: "Massa molar", units: [u("g/mol", 1e-3), u("kg/mol", 1)], default: "g/mol" },
  massConc: { label: "Concentração comum", units: [u("g/L", 1), u("mg/L", 1e-3), u("kg/m³", 1)], default: "g/L" },
  molarity: { label: "Concentração molar", units: [u("mol/L", 1e3), u("mmol/L", 1)], default: "mol/L" },
  temperature: { label: "Temperatura", units: [u("K", 1), u("°C", 1, "°C", 273.15)], default: "K" },
  angle: { label: "Ângulo", units: [u("°", Math.PI / 180), u("rad", 1)], default: "°" },
  money: { label: "Valor", units: [u("R$", 1)], default: "R$" },
  tariff: { label: "Tarifa", units: [u("R$/kWh", 1)], default: "R$/kWh" },
} satisfies Record<string, Quantity>;

export type QuantityId = keyof typeof QUANTITIES;

export function unitOf(q: QuantityId, unitId?: string): CalcUnit {
  const quantity: Quantity = QUANTITIES[q];
  return quantity.units.find((x) => x.id === unitId) ?? quantity.units.find((x) => x.id === quantity.default) ?? quantity.units[0];
}

export function toSI(value: number, q: QuantityId, unitId?: string): number {
  const un = unitOf(q, unitId);
  return value * un.factor + (un.offset ?? 0);
}

export function fromSI(value: number, q: QuantityId, unitId?: string): number {
  const un = unitOf(q, unitId);
  return (value - (un.offset ?? 0)) / un.factor;
}

/** Unidade em TeX para substituições (ex.: "\\,\\mathrm{k\\Omega}"). */
export function texUnit(unitId: string): string {
  if (!unitId || unitId === "%") return unitId === "%" ? "\\%" : "";
  const t = unitId
    .replace(/Ω/g, "\\Omega ")
    .replace(/µ/g, "\\mu ")
    .replace(/°C/g, "{}^{\\circ}\\mathrm{C}")
    .replace(/°/g, "^{\\circ}")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/R\$/g, "\\text{R\\$}");
  return `\\,\\mathrm{${t.trim()}}`;
}
