/** Calculadoras de fórmula (escolha a incógnita). Eletricidade, eletrônica, física e química. */
import type { FormulaCalc, VarDef } from "../types";
import type { QuantityId } from "../units";

const v = (id: string, label: string, symbol: string, quantity: QuantityId, extra: Partial<VarDef> = {}): VarDef => ({
  id, label, symbol, quantity, ...extra,
});
const nz = (name: string) => (x: number) => (x === 0 ? `${name} não pode ser zero.` : null);
const C_LIGHT = 299_792_458;
const R_GAS = 8.314462618;

export const FORMULA_CALCS: FormulaCalc[] = [
  // ---- Eletricidade -----------------------------------------------------------------------
  {
    kind: "formula", id: "ohm", categories: ["eletricidade", "eletronica"], name: "Lei de Ohm",
    description: "Relaciona tensão, corrente e resistência num resistor ôhmico.",
    formula: "V = R \\cdot I", keywords: ["tensão", "corrente", "resistência", "V=RI", "ohm"],
    vars: [v("V", "tensão", "V", "voltage"), v("R", "resistência", "R", "resistance", { constraint: "positive" }), v("I", "corrente", "I", "current")],
    solvers: {
      V: { tex: "@R \\cdot @I", compute: ({ R, I }) => R * I },
      R: { tex: "\\frac{@V}{@I}", compute: ({ V, I }) => V / I, check: ({ I }) => nz("A corrente")(I) },
      I: { tex: "\\frac{@V}{@R}", compute: ({ V, R }) => V / R },
    },
    conditions: ["Válida para condutores ôhmicos (resistência constante)."],
  },
  {
    kind: "formula", id: "power-vi", categories: ["eletricidade"], name: "Potência elétrica (P = V·I)",
    description: "Potência em corrente contínua (ou valores instantâneos).",
    formula: "P = V \\cdot I", keywords: ["potência", "DC", "corrente contínua", "watt"],
    vars: [v("P", "potência", "P", "power"), v("V", "tensão", "V", "voltage"), v("I", "corrente", "I", "current")],
    solvers: {
      P: { tex: "@V \\cdot @I", compute: ({ V, I }) => V * I },
      V: { tex: "\\frac{@P}{@I}", compute: ({ P, I }) => P / I, check: ({ I }) => nz("A corrente")(I) },
      I: { tex: "\\frac{@P}{@V}", compute: ({ P, V }) => P / V, check: ({ V }) => nz("A tensão")(V) },
    },
    conditions: ["Corrente contínua. Em CA use a calculadora de potência CA (com fator de potência)."],
  },
  {
    kind: "formula", id: "power-ri2", categories: ["eletricidade"], name: "Potência dissipada (P = R·I²)",
    description: "Potência num resistor a partir da corrente (efeito Joule).",
    formula: "P = R \\cdot I^2", keywords: ["joule", "dissipação", "potência", "resistor"],
    vars: [v("P", "potência", "P", "power", { constraint: "nonnegative" }), v("R", "resistência", "R", "resistance", { constraint: "positive" }), v("I", "corrente", "I", "current")],
    solvers: {
      P: { tex: "@R \\cdot @I^2", compute: ({ R, I }) => R * I * I },
      R: { tex: "\\frac{@P}{@I^2}", compute: ({ P, I }) => P / (I * I), check: ({ I }) => nz("A corrente")(I) },
      I: { tex: "\\sqrt{\\frac{@P}{@R}}", compute: ({ P, R }) => Math.sqrt(P / R), irrational: true },
    },
    conditions: ["Resistor ôhmico. A corrente calculada é o módulo (o sentido não é determinado)."],
  },
  {
    kind: "formula", id: "power-v2r", categories: ["eletricidade"], name: "Potência dissipada (P = V²/R)",
    description: "Potência num resistor a partir da tensão.",
    formula: "P = \\frac{V^2}{R}", keywords: ["potência", "resistor", "tensão"],
    vars: [v("P", "potência", "P", "power", { constraint: "nonnegative" }), v("V", "tensão", "V", "voltage"), v("R", "resistência", "R", "resistance", { constraint: "positive" })],
    solvers: {
      P: { tex: "\\frac{@V^2}{@R}", compute: ({ V, R }) => (V * V) / R },
      V: { tex: "\\sqrt{@P \\cdot @R}", compute: ({ P, R }) => Math.sqrt(P * R), irrational: true },
      R: { tex: "\\frac{@V^2}{@P}", compute: ({ V, P }) => (V * V) / P, check: ({ P }) => (P === 0 ? "A potência não pode ser zero." : null) },
    },
    conditions: ["Resistor ôhmico. A tensão calculada é o módulo."],
  },
  {
    kind: "formula", id: "energy", categories: ["eletricidade"], name: "Energia elétrica (E = P·t)",
    description: "Energia consumida por um aparelho de potência constante.",
    formula: "E = P \\cdot \\Delta t", keywords: ["energia", "kWh", "consumo", "joule"],
    vars: [v("E", "energia", "E", "energy"), v("P", "potência", "P", "power"), v("t", "tempo", "\\Delta t", "hours", { constraint: "positive" })],
    solvers: {
      E: { tex: "@P \\cdot @t", compute: ({ P, t }) => P * t },
      P: { tex: "\\frac{@E}{@t}", compute: ({ E, t }) => E / t },
      t: { tex: "\\frac{@E}{@P}", compute: ({ E, P }) => E / P, check: ({ P }) => nz("A potência")(P) },
    },
    conditions: ["Potência constante durante todo o intervalo."],
  },
  // ---- Eletrônica -----------------------------------------------------------------------------
  {
    kind: "formula", id: "voltage-divider", categories: ["eletronica"], name: "Divisor de tensão",
    description: "Tensão de saída sobre R₂ num divisor resistivo.",
    formula: "V_{out} = V_{in} \\cdot \\frac{R_2}{R_1 + R_2}", keywords: ["divisor", "tensão", "resistores", "Vout"],
    vars: [
      v("Vout", "tensão de saída", "V_{out}", "voltage"), v("Vin", "tensão de entrada", "V_{in}", "voltage"),
      v("R1", "R₁", "R_1", "resistance", { constraint: "positive" }), v("R2", "R₂", "R_2", "resistance", { constraint: "positive" }),
    ],
    solvers: {
      Vout: { tex: "@Vin \\cdot \\frac{@R2}{@R1 + @R2}", compute: ({ Vin, R1, R2 }) => (Vin * R2) / (R1 + R2) },
      Vin: { tex: "@Vout \\cdot \\frac{@R1 + @R2}{@R2}", compute: ({ Vout, R1, R2 }) => (Vout * (R1 + R2)) / R2 },
      R1: {
        tex: "\\frac{@R2 \\cdot (@Vin - @Vout)}{@Vout}", compute: ({ R2, Vin, Vout }) => (R2 * (Vin - Vout)) / Vout,
        check: ({ Vin, Vout }) => (Vout === 0 || Math.abs(Vout) >= Math.abs(Vin) ? "A saída precisa ser menor que a entrada (e diferente de zero)." : null),
      },
      R2: {
        tex: "\\frac{@R1 \\cdot @Vout}{@Vin - @Vout}", compute: ({ R1, Vin, Vout }) => (R1 * Vout) / (Vin - Vout),
        check: ({ Vin, Vout }) => (Math.abs(Vout) >= Math.abs(Vin) ? "A saída precisa ser menor que a entrada." : null),
      },
    },
    conditions: ["Divisor sem carga: a corrente puxada pela saída é desprezível."],
  },
  {
    kind: "formula", id: "current-divider", categories: ["eletronica"], name: "Divisor de corrente",
    description: "Corrente em R₁ quando dois resistores estão em paralelo.",
    formula: "I_1 = I_T \\cdot \\frac{R_2}{R_1 + R_2}", keywords: ["divisor", "corrente", "paralelo"],
    vars: [
      v("I1", "corrente em R₁", "I_1", "current"), v("IT", "corrente total", "I_T", "current"),
      v("R1", "R₁", "R_1", "resistance", { constraint: "positive" }), v("R2", "R₂", "R_2", "resistance", { constraint: "positive" }),
    ],
    solvers: {
      I1: { tex: "@IT \\cdot \\frac{@R2}{@R1 + @R2}", compute: ({ IT, R1, R2 }) => (IT * R2) / (R1 + R2) },
      IT: { tex: "@I1 \\cdot \\frac{@R1 + @R2}{@R2}", compute: ({ I1, R1, R2 }) => (I1 * (R1 + R2)) / R2 },
    },
    conditions: ["Exatamente dois ramos resistivos em paralelo."],
  },
  {
    kind: "formula", id: "rc-tau", categories: ["eletronica"], name: "Constante de tempo RC",
    description: "Tempo característico de carga/descarga de um capacitor.",
    formula: "\\tau = R \\cdot C", keywords: ["tau", "RC", "carga", "capacitor", "constante de tempo"],
    vars: [v("tau", "constante de tempo", "\\tau", "time"), v("R", "resistência", "R", "resistance", { constraint: "positive" }), v("C", "capacitância", "C", "capacitance", { constraint: "positive" })],
    solvers: {
      tau: { tex: "@R \\cdot @C", compute: ({ R, C }) => R * C },
      R: { tex: "\\frac{@tau}{@C}", compute: ({ tau, C }) => tau / C },
      C: { tex: "\\frac{@tau}{@R}", compute: ({ tau, R }) => tau / R },
    },
    conditions: ["Circuito RC série de primeira ordem. Após 5τ a carga está acima de 99%."],
  },
  {
    kind: "formula", id: "rc-cutoff", categories: ["eletronica"], name: "Frequência de corte RC",
    description: "Frequência de −3 dB de um filtro RC passa-baixas ou passa-altas.",
    formula: "f_c = \\frac{1}{2\\pi R C}", keywords: ["corte", "filtro", "RC", "-3 dB", "frequência"],
    vars: [v("fc", "frequência de corte", "f_c", "frequency"), v("R", "resistência", "R", "resistance", { constraint: "positive" }), v("C", "capacitância", "C", "capacitance", { constraint: "positive" })],
    solvers: {
      fc: { tex: "\\frac{1}{2\\pi \\cdot @R \\cdot @C}", compute: ({ R, C }) => 1 / (2 * Math.PI * R * C), irrational: true },
      R: { tex: "\\frac{1}{2\\pi \\cdot @fc \\cdot @C}", compute: ({ fc, C }) => 1 / (2 * Math.PI * fc * C), irrational: true, check: ({ fc }) => nz("A frequência")(fc) },
      C: { tex: "\\frac{1}{2\\pi \\cdot @fc \\cdot @R}", compute: ({ fc, R }) => 1 / (2 * Math.PI * fc * R), irrational: true, check: ({ fc }) => nz("A frequência")(fc) },
    },
    conditions: ["Filtro RC de primeira ordem, sem carga na saída."],
  },
  {
    kind: "formula", id: "freq-period", categories: ["eletronica", "fisica"], name: "Frequência e período",
    description: "Frequência é o inverso do período.",
    formula: "f = \\frac{1}{T}", keywords: ["frequência", "período", "Hz", "ciclo"],
    vars: [v("f", "frequência", "f", "frequency", { constraint: "positive" }), v("T", "período", "T", "time", { constraint: "positive" })],
    solvers: {
      f: { tex: "\\frac{1}{@T}", compute: ({ T }) => 1 / T },
      T: { tex: "\\frac{1}{@f}", compute: ({ f }) => 1 / f },
    },
  },
  {
    kind: "formula", id: "duty-cycle", categories: ["eletronica"], name: "Ciclo de trabalho (duty cycle)",
    description: "Fração do período em que o sinal fica em nível alto.",
    formula: "D = \\frac{t_{on}}{T} \\cdot 100\\%", keywords: ["duty", "PWM", "ciclo de trabalho"],
    vars: [v("D", "ciclo de trabalho", "D", "percent"), v("ton", "tempo em nível alto", "t_{on}", "time", { constraint: "nonnegative" }), v("T", "período", "T", "time", { constraint: "positive" })],
    solvers: {
      D: { tex: "\\frac{@ton}{@T} \\cdot 100", compute: ({ ton, T }) => (ton / T) * 100, check: ({ ton, T }) => (ton > T ? "O tempo em nível alto não pode passar do período." : null) },
      ton: { tex: "\\frac{@D}{100} \\cdot @T", compute: ({ D, T }) => (D / 100) * T, check: ({ D }) => (D < 0 || D > 100 ? "O ciclo de trabalho vai de 0% a 100%." : null) },
      T: { tex: "\\frac{@ton \\cdot 100}{@D}", compute: ({ ton, D }) => (ton * 100) / D, check: ({ D }) => (D <= 0 || D > 100 ? "O ciclo de trabalho deve estar entre 0% (exclusive) e 100%." : null) },
    },
  },
  {
    kind: "formula", id: "peak-rms", categories: ["eletronica", "eletricidade"], name: "Pico ↔ RMS (senoide)",
    description: "Valor eficaz de uma tensão senoidal a partir do pico.",
    formula: "V_{rms} = \\frac{V_p}{\\sqrt{2}}", keywords: ["RMS", "eficaz", "pico", "senoide", "Vp"],
    vars: [v("Vrms", "tensão eficaz", "V_{rms}", "voltage", { constraint: "nonnegative" }), v("Vp", "tensão de pico", "V_p", "voltage", { constraint: "nonnegative" })],
    solvers: {
      Vrms: { tex: "\\frac{@Vp}{\\sqrt{2}}", compute: ({ Vp }) => Vp / Math.SQRT2, irrational: true },
      Vp: { tex: "@Vrms \\cdot \\sqrt{2}", compute: ({ Vrms }) => Vrms * Math.SQRT2, irrational: true },
    },
    conditions: ["Somente para senoide pura (sem componente contínua). Pico a pico = 2·Vp."],
  },
  // ---- Física ---------------------------------------------------------------------------------
  {
    kind: "formula", id: "avg-speed", categories: ["fisica"], name: "Velocidade média",
    description: "Deslocamento dividido pelo intervalo de tempo.",
    formula: "v_m = \\frac{\\Delta s}{\\Delta t}", keywords: ["velocidade", "média", "deslocamento"],
    vars: [v("vm", "velocidade média", "v_m", "speed"), v("ds", "deslocamento", "\\Delta s", "length"), v("dt", "intervalo de tempo", "\\Delta t", "time", { constraint: "positive" })],
    solvers: {
      vm: { tex: "\\frac{@ds}{@dt}", compute: ({ ds, dt }) => ds / dt },
      ds: { tex: "@vm \\cdot @dt", compute: ({ vm, dt }) => vm * dt },
      dt: { tex: "\\frac{@ds}{@vm}", compute: ({ ds, vm }) => ds / vm, check: ({ vm, ds }) => (vm === 0 ? "A velocidade não pode ser zero." : ds / vm <= 0 ? "Deslocamento e velocidade precisam ter o mesmo sentido." : null) },
    },
  },
  {
    kind: "formula", id: "acceleration", categories: ["fisica"], name: "Aceleração média",
    description: "Variação de velocidade dividida pelo tempo.",
    formula: "a = \\frac{\\Delta v}{\\Delta t}", keywords: ["aceleração", "variação de velocidade"],
    vars: [v("a", "aceleração", "a", "accel"), v("dv", "variação de velocidade", "\\Delta v", "speed"), v("dt", "intervalo de tempo", "\\Delta t", "time", { constraint: "positive" })],
    solvers: {
      a: { tex: "\\frac{@dv}{@dt}", compute: ({ dv, dt }) => dv / dt },
      dv: { tex: "@a \\cdot @dt", compute: ({ a, dt }) => a * dt },
      dt: { tex: "\\frac{@dv}{@a}", compute: ({ dv, a }) => dv / a, check: ({ a, dv }) => (a === 0 ? "A aceleração não pode ser zero." : dv / a <= 0 ? "Δv e a precisam ter o mesmo sinal." : null) },
    },
  },
  {
    kind: "formula", id: "mu", categories: ["fisica"], name: "Movimento uniforme (MU)",
    description: "Função horária da posição com velocidade constante.",
    formula: "s = s_0 + v \\cdot t", keywords: ["MU", "movimento uniforme", "função horária", "posição"],
    vars: [v("s", "posição final", "s", "length"), v("s0", "posição inicial", "s_0", "length", { default: "0" }), v("vel", "velocidade", "v", "speed"), v("t", "tempo", "t", "time")],
    solvers: {
      s: { tex: "@s0 + @vel \\cdot @t", compute: ({ s0, vel, t }) => s0 + vel * t },
      s0: { tex: "@s - @vel \\cdot @t", compute: ({ s, vel, t }) => s - vel * t },
      vel: { tex: "\\frac{@s - @s0}{@t}", compute: ({ s, s0, t }) => (s - s0) / t, check: ({ t }) => nz("O tempo")(t) },
      t: { tex: "\\frac{@s - @s0}{@vel}", compute: ({ s, s0, vel }) => (s - s0) / vel, check: ({ vel }) => nz("A velocidade")(vel) },
    },
    conditions: ["Velocidade constante (aceleração nula)."],
  },
  {
    kind: "formula", id: "muv-v", categories: ["fisica"], name: "MUV — velocidade",
    description: "Velocidade em função do tempo com aceleração constante.",
    formula: "v = v_0 + a \\cdot t", keywords: ["MUV", "uniformemente variado", "velocidade"],
    vars: [v("vel", "velocidade final", "v", "speed"), v("v0", "velocidade inicial", "v_0", "speed", { default: "0" }), v("a", "aceleração", "a", "accel"), v("t", "tempo", "t", "time")],
    solvers: {
      vel: { tex: "@v0 + @a \\cdot @t", compute: ({ v0, a, t }) => v0 + a * t },
      v0: { tex: "@vel - @a \\cdot @t", compute: ({ vel, a, t }) => vel - a * t },
      a: { tex: "\\frac{@vel - @v0}{@t}", compute: ({ vel, v0, t }) => (vel - v0) / t, check: ({ t }) => nz("O tempo")(t) },
      t: { tex: "\\frac{@vel - @v0}{@a}", compute: ({ vel, v0, a }) => (vel - v0) / a, check: ({ a }) => nz("A aceleração")(a) },
    },
    conditions: ["Aceleração constante."],
  },
  {
    kind: "formula", id: "muv-s", categories: ["fisica"], name: "MUV — posição",
    description: "Função horária da posição com aceleração constante.",
    formula: "s = s_0 + v_0 t + \\frac{a t^2}{2}", keywords: ["MUV", "posição", "função horária"],
    vars: [v("s", "posição final", "s", "length"), v("s0", "posição inicial", "s_0", "length", { default: "0" }), v("v0", "velocidade inicial", "v_0", "speed", { default: "0" }), v("a", "aceleração", "a", "accel"), v("t", "tempo", "t", "time")],
    solvers: {
      s: { tex: "@s0 + @v0 \\cdot @t + \\frac{@a \\cdot @t^2}{2}", compute: ({ s0, v0, a, t }) => s0 + v0 * t + (a * t * t) / 2 },
      s0: { tex: "@s - @v0 \\cdot @t - \\frac{@a \\cdot @t^2}{2}", compute: ({ s, v0, a, t }) => s - v0 * t - (a * t * t) / 2 },
      v0: { tex: "\\frac{@s - @s0 - \\frac{@a \\cdot @t^2}{2}}{@t}", compute: ({ s, s0, a, t }) => (s - s0 - (a * t * t) / 2) / t, check: ({ t }) => nz("O tempo")(t) },
      a: { tex: "\\frac{2(@s - @s0 - @v0 \\cdot @t)}{@t^2}", compute: ({ s, s0, v0, t }) => (2 * (s - s0 - v0 * t)) / (t * t), check: ({ t }) => nz("O tempo")(t) },
    },
    conditions: ["Aceleração constante. Para calcular o tempo use a equação de Torricelli ou a da velocidade."],
  },
  {
    kind: "formula", id: "torricelli", categories: ["fisica"], name: "Equação de Torricelli",
    description: "MUV sem o tempo.",
    formula: "v^2 = v_0^2 + 2 a \\Delta s", keywords: ["Torricelli", "MUV", "sem tempo"],
    vars: [v("vel", "velocidade final", "v", "speed"), v("v0", "velocidade inicial", "v_0", "speed", { default: "0" }), v("a", "aceleração", "a", "accel"), v("ds", "deslocamento", "\\Delta s", "length")],
    solvers: {
      vel: {
        tex: "\\sqrt{@v0^2 + 2 \\cdot @a \\cdot @ds}", compute: ({ v0, a, ds }) => Math.sqrt(v0 * v0 + 2 * a * ds), irrational: true,
        check: ({ v0, a, ds }) => (v0 * v0 + 2 * a * ds < 0 ? "Sem solução real: o móvel para antes de percorrer esse deslocamento." : null),
      },
      a: { tex: "\\frac{@vel^2 - @v0^2}{2 \\cdot @ds}", compute: ({ vel, v0, ds }) => (vel * vel - v0 * v0) / (2 * ds), check: ({ ds }) => nz("O deslocamento")(ds) },
      ds: { tex: "\\frac{@vel^2 - @v0^2}{2 \\cdot @a}", compute: ({ vel, v0, a }) => (vel * vel - v0 * v0) / (2 * a), check: ({ a }) => nz("A aceleração")(a) },
    },
    conditions: ["Aceleração constante. A velocidade calculada é o módulo."],
  },
  {
    kind: "formula", id: "newton2", categories: ["fisica"], name: "2ª lei de Newton",
    description: "Força resultante é massa vezes aceleração.",
    formula: "F = m \\cdot a", keywords: ["Newton", "força", "massa", "aceleração", "F=ma"],
    vars: [v("F", "força resultante", "F", "force"), v("m", "massa", "m", "mass", { constraint: "positive" }), v("a", "aceleração", "a", "accel")],
    solvers: {
      F: { tex: "@m \\cdot @a", compute: ({ m, a }) => m * a },
      m: { tex: "\\frac{@F}{@a}", compute: ({ F, a }) => F / a, check: ({ a }) => nz("A aceleração")(a) },
      a: { tex: "\\frac{@F}{@m}", compute: ({ F, m }) => F / m },
    },
    conditions: ["Referencial inercial; massa constante."],
  },
  {
    kind: "formula", id: "work", categories: ["fisica"], name: "Trabalho de uma força",
    description: "Trabalho de uma força constante ao longo de um deslocamento retilíneo.",
    formula: "W = F \\cdot d \\cdot \\cos\\theta", keywords: ["trabalho", "força", "deslocamento", "joule"],
    vars: [v("W", "trabalho", "W", "energy"), v("F", "força", "F", "force"), v("d", "deslocamento", "d", "length"), v("th", "ângulo entre F e d", "\\theta", "angle", { default: "0" })],
    solvers: {
      W: { tex: "@F \\cdot @d \\cdot \\cos(@th)", compute: ({ F, d, th }) => F * d * Math.cos(th), irrational: true },
      F: { tex: "\\frac{@W}{@d \\cdot \\cos(@th)}", compute: ({ W, d, th }) => W / (d * Math.cos(th)), irrational: true, check: ({ d, th }) => (Math.abs(d * Math.cos(th)) < 1e-12 ? "Com θ = 90° (ou d = 0) a força não realiza trabalho." : null) },
      d: { tex: "\\frac{@W}{@F \\cdot \\cos(@th)}", compute: ({ W, F, th }) => W / (F * Math.cos(th)), irrational: true, check: ({ F, th }) => (Math.abs(F * Math.cos(th)) < 1e-12 ? "Com θ = 90° (ou F = 0) não há trabalho." : null) },
    },
    conditions: ["Força constante e trajetória retilínea."],
  },
  {
    kind: "formula", id: "kinetic", categories: ["fisica"], name: "Energia cinética",
    description: "Energia associada ao movimento.",
    formula: "E_c = \\frac{m v^2}{2}", keywords: ["energia cinética", "Ec", "movimento"],
    vars: [v("Ec", "energia cinética", "E_c", "energy", { constraint: "nonnegative" }), v("m", "massa", "m", "mass", { constraint: "positive" }), v("vel", "velocidade", "v", "speed")],
    solvers: {
      Ec: { tex: "\\frac{@m \\cdot @vel^2}{2}", compute: ({ m, vel }) => (m * vel * vel) / 2 },
      m: { tex: "\\frac{2 \\cdot @Ec}{@vel^2}", compute: ({ Ec, vel }) => (2 * Ec) / (vel * vel), check: ({ vel }) => nz("A velocidade")(vel) },
      vel: { tex: "\\sqrt{\\frac{2 \\cdot @Ec}{@m}}", compute: ({ Ec, m }) => Math.sqrt((2 * Ec) / m), irrational: true },
    },
    conditions: ["Mecânica clássica (velocidades muito menores que a da luz). A velocidade calculada é o módulo."],
  },
  {
    kind: "formula", id: "potential", categories: ["fisica"], name: "Energia potencial gravitacional",
    description: "Energia associada à altura em relação a um nível de referência.",
    formula: "E_p = m \\cdot g \\cdot h", keywords: ["energia potencial", "Ep", "gravidade", "altura"],
    vars: [v("Ep", "energia potencial", "E_p", "energy"), v("m", "massa", "m", "mass", { constraint: "positive" }), v("g", "gravidade", "g", "accel", { default: "9,81", constraint: "positive" }), v("h", "altura", "h", "length")],
    solvers: {
      Ep: { tex: "@m \\cdot @g \\cdot @h", compute: ({ m, g, h }) => m * g * h },
      m: { tex: "\\frac{@Ep}{@g \\cdot @h}", compute: ({ Ep, g, h }) => Ep / (g * h), check: ({ h }) => nz("A altura")(h) },
      h: { tex: "\\frac{@Ep}{@m \\cdot @g}", compute: ({ Ep, m, g }) => Ep / (m * g) },
    },
    conditions: ["Campo gravitacional uniforme (perto da superfície). g ≈ 9,81 m/s² na Terra."],
  },
  {
    kind: "formula", id: "mech-power", categories: ["fisica"], name: "Potência mecânica",
    description: "Trabalho realizado por unidade de tempo.",
    formula: "P = \\frac{W}{\\Delta t}", keywords: ["potência", "trabalho", "watt", "mecânica"],
    vars: [v("P", "potência", "P", "power"), v("W", "trabalho", "W", "energy"), v("dt", "intervalo de tempo", "\\Delta t", "time", { constraint: "positive" })],
    solvers: {
      P: { tex: "\\frac{@W}{@dt}", compute: ({ W, dt }) => W / dt },
      W: { tex: "@P \\cdot @dt", compute: ({ P, dt }) => P * dt },
      dt: { tex: "\\frac{@W}{@P}", compute: ({ W, P }) => W / P, check: ({ P }) => nz("A potência")(P) },
    },
    conditions: ["Potência média no intervalo."],
  },
  {
    kind: "formula", id: "pressure", categories: ["fisica"], name: "Pressão",
    description: "Força perpendicular por unidade de área.",
    formula: "p = \\frac{F}{A}", keywords: ["pressão", "força", "área", "pascal"],
    vars: [v("p", "pressão", "p", "pressure"), v("F", "força", "F", "force"), v("A", "área", "A", "area", { constraint: "positive" })],
    solvers: {
      p: { tex: "\\frac{@F}{@A}", compute: ({ F, A }) => F / A },
      F: { tex: "@p \\cdot @A", compute: ({ p, A }) => p * A },
      A: { tex: "\\frac{@F}{@p}", compute: ({ F, p }) => F / p, check: ({ p }) => nz("A pressão")(p) },
    },
    conditions: ["Força perpendicular e distribuída uniformemente na área."],
  },
  {
    kind: "formula", id: "density", categories: ["fisica", "quimica"], name: "Densidade",
    description: "Massa por unidade de volume.",
    formula: "\\rho = \\frac{m}{V}", keywords: ["densidade", "massa específica", "rho", "volume"],
    vars: [v("rho", "densidade", "\\rho", "density", { constraint: "positive" }), v("m", "massa", "m", "mass", { constraint: "positive" }), v("V", "volume", "V", "volume", { constraint: "positive" })],
    solvers: {
      rho: { tex: "\\frac{@m}{@V}", compute: ({ m, V }) => m / V },
      m: { tex: "@rho \\cdot @V", compute: ({ rho, V }) => rho * V },
      V: { tex: "\\frac{@m}{@rho}", compute: ({ m, rho }) => m / rho },
    },
    conditions: ["Material homogêneo, na temperatura considerada."],
  },
  {
    kind: "formula", id: "thin-lens", categories: ["fisica"], name: "Lentes delgadas (Gauss)",
    description: "Relação entre foco, objeto e imagem.",
    formula: "\\frac{1}{f} = \\frac{1}{p} + \\frac{1}{p'}", keywords: ["lente", "Gauss", "foco", "imagem", "óptica"],
    vars: [v("f", "distância focal", "f", "length", { constraint: "nonzero" }), v("p", "distância do objeto", "p", "length", { constraint: "nonzero" }), v("pp", "distância da imagem", "p'", "length", { constraint: "nonzero" })],
    solvers: {
      f: { tex: "\\frac{@p \\cdot @pp}{@p + @pp}", compute: ({ p, pp }) => (p * pp) / (p + pp), check: ({ p, pp }) => (p + pp === 0 ? "p + p' = 0: sem foco finito." : null) },
      p: { tex: "\\frac{@f \\cdot @pp}{@pp - @f}", compute: ({ f, pp }) => (f * pp) / (pp - f), check: ({ f, pp }) => (pp === f ? "p' = f: objeto no infinito." : null) },
      pp: { tex: "\\frac{@f \\cdot @p}{@p - @f}", compute: ({ f, p }) => (f * p) / (p - f), check: ({ f, p }) => (p === f ? "Objeto no foco: a imagem se forma no infinito (imprópria)." : null) },
    },
    conditions: ["Lente delgada, raios paraxiais.", "Convenção de Gauss: f > 0 convergente, f < 0 divergente; p' < 0 indica imagem virtual."],
  },
  {
    kind: "formula", id: "refraction-index", categories: ["fisica"], name: "Índice de refração",
    description: "Razão entre a velocidade da luz no vácuo e no meio.",
    formula: "n = \\frac{c}{v}", keywords: ["refração", "índice", "luz", "óptica"],
    vars: [v("n", "índice de refração", "n", "none", { constraint: "positive" }), v("vel", "velocidade da luz no meio", "v", "speed", { constraint: "positive" })],
    solvers: {
      n: { tex: "\\frac{299\\,792\\,458\\,\\mathrm{m/s}}{@vel}", compute: ({ vel }) => C_LIGHT / vel, check: ({ vel }) => (vel > C_LIGHT ? "Nenhum meio material tem v maior que c." : null) },
      vel: { tex: "\\frac{299\\,792\\,458\\,\\mathrm{m/s}}{@n}", compute: ({ n }) => C_LIGHT / n, check: ({ n }) => (n < 1 ? "Em meios materiais comuns n ≥ 1." : null) },
    },
    conditions: ["c = 299 792 458 m/s (valor exato no SI)."],
  },
  {
    kind: "formula", id: "snell", categories: ["fisica"], name: "Lei de Snell",
    description: "Ângulo de refração ao passar de um meio para outro.",
    formula: "n_1 \\sin\\theta_1 = n_2 \\sin\\theta_2", keywords: ["Snell", "refração", "ângulo", "óptica"],
    vars: [v("t2", "ângulo de refração", "\\theta_2", "angle"), v("n1", "índice do meio 1", "n_1", "none", { constraint: "positive", default: "1" }), v("t1", "ângulo de incidência", "\\theta_1", "angle"), v("n2", "índice do meio 2", "n_2", "none", { constraint: "positive" })],
    solvers: {
      t2: {
        tex: "\\arcsin\\left(\\frac{@n1 \\cdot \\sin(@t1)}{@n2}\\right)", compute: ({ n1, t1, n2 }) => Math.asin((n1 * Math.sin(t1)) / n2), irrational: true,
        check: ({ n1, t1, n2 }) => (Math.abs((n1 * Math.sin(t1)) / n2) > 1 ? "Reflexão interna total: não há raio refratado." : null),
      },
      n2: { tex: "\\frac{@n1 \\cdot \\sin(@t1)}{\\sin(@t2)}", compute: ({ n1, t1, t2 }) => (n1 * Math.sin(t1)) / Math.sin(t2), irrational: true, check: ({ t2 }) => (Math.sin(t2) === 0 ? "θ₂ não pode ser 0." : null) },
    },
    conditions: ["Ângulos medidos em relação à normal."],
  },
  {
    kind: "formula", id: "wave", categories: ["fisica"], name: "Equação fundamental da onda",
    description: "Velocidade de propagação, comprimento de onda e frequência.",
    formula: "v = \\lambda \\cdot f", keywords: ["onda", "comprimento de onda", "lambda", "frequência"],
    vars: [v("vel", "velocidade de propagação", "v", "speed", { constraint: "positive" }), v("lambda", "comprimento de onda", "\\lambda", "length", { constraint: "positive" }), v("f", "frequência", "f", "frequency", { constraint: "positive" })],
    solvers: {
      vel: { tex: "@lambda \\cdot @f", compute: ({ lambda, f }) => lambda * f },
      lambda: { tex: "\\frac{@vel}{@f}", compute: ({ vel, f }) => vel / f },
      f: { tex: "\\frac{@vel}{@lambda}", compute: ({ vel, lambda }) => vel / lambda },
    },
  },
  // ---- Química --------------------------------------------------------------------------------
  {
    kind: "formula", id: "moles", categories: ["quimica"], name: "Quantidade de matéria (mol)",
    description: "Número de mols a partir da massa e da massa molar.",
    formula: "n = \\frac{m}{M}", keywords: ["mol", "quantidade de matéria", "massa molar"],
    vars: [v("n", "quantidade de matéria", "n", "amount", { constraint: "positive" }), v("m", "massa", "m", "mass", { constraint: "positive" }), v("M", "massa molar", "M", "molarMass", { constraint: "positive" })],
    solvers: {
      n: { tex: "\\frac{@m}{@M}", compute: ({ m, M }) => m / M },
      m: { tex: "@n \\cdot @M", compute: ({ n, M }) => n * M },
      M: { tex: "\\frac{@m}{@n}", compute: ({ m, n }) => m / n },
    },
    conditions: ["Calcule a massa molar com a calculadora de massa molar, se precisar."],
  },
  {
    kind: "formula", id: "mass-conc", categories: ["quimica"], name: "Concentração comum",
    description: "Massa de soluto por volume de solução.",
    formula: "C = \\frac{m_{soluto}}{V_{solução}}", keywords: ["concentração", "g/L", "soluto", "solução"],
    vars: [v("C", "concentração", "C", "massConc", { constraint: "nonnegative" }), v("m", "massa de soluto", "m", "mass", { constraint: "nonnegative" }), v("V", "volume da solução", "V", "volume", { constraint: "positive" })],
    solvers: {
      C: { tex: "\\frac{@m}{@V}", compute: ({ m, V }) => m / V },
      m: { tex: "@C \\cdot @V", compute: ({ C, V }) => C * V },
      V: { tex: "\\frac{@m}{@C}", compute: ({ m, C }) => m / C, check: ({ C }) => nz("A concentração")(C) },
    },
    conditions: ["Volume da solução (não do solvente)."],
  },
  {
    kind: "formula", id: "molarity", categories: ["quimica"], name: "Concentração molar (molaridade)",
    description: "Mols de soluto por litro de solução.",
    formula: "[X] = \\frac{n}{V}", keywords: ["molaridade", "mol/L", "concentração molar"],
    vars: [v("Cm", "concentração molar", "[X]", "molarity", { constraint: "nonnegative" }), v("n", "quantidade de soluto", "n", "amount", { constraint: "nonnegative" }), v("V", "volume da solução", "V", "volume", { constraint: "positive" })],
    solvers: {
      Cm: { tex: "\\frac{@n}{@V}", compute: ({ n, V }) => n / V },
      n: { tex: "@Cm \\cdot @V", compute: ({ Cm, V }) => Cm * V },
      V: { tex: "\\frac{@n}{@Cm}", compute: ({ n, Cm }) => n / Cm, check: ({ Cm }) => nz("A concentração")(Cm) },
    },
  },
  {
    kind: "formula", id: "dilution", categories: ["quimica"], name: "Diluição",
    description: "A quantidade de soluto se conserva ao adicionar solvente.",
    formula: "C_1 V_1 = C_2 V_2", keywords: ["diluição", "C1V1", "concentração", "volume"],
    vars: [v("C1", "concentração inicial", "C_1", "molarity", { constraint: "positive" }), v("V1", "volume inicial", "V_1", "volume", { constraint: "positive" }), v("C2", "concentração final", "C_2", "molarity", { constraint: "positive" }), v("V2", "volume final", "V_2", "volume", { constraint: "positive" })],
    solvers: {
      C2: { tex: "\\frac{@C1 \\cdot @V1}{@V2}", compute: ({ C1, V1, V2 }) => (C1 * V1) / V2 },
      V2: { tex: "\\frac{@C1 \\cdot @V1}{@C2}", compute: ({ C1, V1, C2 }) => (C1 * V1) / C2 },
      C1: { tex: "\\frac{@C2 \\cdot @V2}{@V1}", compute: ({ C2, V2, V1 }) => (C2 * V2) / V1 },
      V1: { tex: "\\frac{@C2 \\cdot @V2}{@C1}", compute: ({ C2, V2, C1 }) => (C2 * V2) / C1 },
    },
    conditions: ["Só se adiciona solvente (sem reação). Vale para qualquer unidade de concentração, desde que a mesma dos dois lados."],
  },
  {
    kind: "formula", id: "ideal-gas", categories: ["quimica", "fisica"], name: "Gases ideais (Clapeyron)",
    description: "Equação de estado do gás ideal.",
    formula: "p V = n R T", keywords: ["gás ideal", "Clapeyron", "PV=nRT", "pressão", "temperatura"],
    vars: [v("p", "pressão", "p", "pressure", { constraint: "positive" }), v("V", "volume", "V", "volume", { constraint: "positive" }), v("n", "quantidade de matéria", "n", "amount", { constraint: "positive" }), v("T", "temperatura", "T", "temperature")],
    solvers: {
      p: { tex: "\\frac{@n \\cdot R \\cdot @T}{@V}", compute: ({ n, T, V }) => (n * R_GAS * T) / V },
      V: { tex: "\\frac{@n \\cdot R \\cdot @T}{@p}", compute: ({ n, T, p }) => (n * R_GAS * T) / p },
      n: { tex: "\\frac{@p \\cdot @V}{R \\cdot @T}", compute: ({ p, V, T }) => (p * V) / (R_GAS * T) },
      T: { tex: "\\frac{@p \\cdot @V}{@n \\cdot R}", compute: ({ p, V, n }) => (p * V) / (n * R_GAS) },
    },
    conditions: ["Gás ideal (baixa pressão, temperatura não muito baixa).", "R = 8,314 J/(mol·K); temperatura sempre absoluta (K) — °C é convertido."],
  },
];
