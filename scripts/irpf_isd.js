function applyScale(amount, scale) {
  const [threshold, fixed, rate] = scale.findLast(([threshold]) => BigInt(threshold) <= amount);
  return BigInt(fixed) + rateQuota(amount - BigInt(threshold), rate);
}

function calculateIrpfSavings(data, { year, savingsBase, stateSavingsMinimum, regionalSavingsMinimum }) {
  const taxable = toCents(savingsBase || "0");
  const stateMin = toCents(stateSavingsMinimum || "0");
  const regionalMin = toCents(regionalSavingsMinimum || "0");
  if (stateMin > taxable || regionalMin > taxable) {
    throw new Error("El mínimo imputable al ahorro no puede superar su base liquidable.");
  }
  const scale = [...data.ahorro.tramos, data.ahorro.ultimo[year]];
  const gross = applyScale(taxable, scale);
  return { state: gross - applyScale(stateMin, scale), regional: gross - applyScale(regionalMin, scale) };
}

function calculateIsdFromBase(data, inputs) {
  const base = toCents(inputs.liquidBase);
  const assets = toCents(inputs.assets);
  const gross = applyScale(base, data.tarifa);
  const column = { I: 1, II: 1, III: 2, IV: 3 }[inputs.group];
  if (!column) throw new Error("Selecciona un grupo de parentesco válido.");
  const band = data.coeficientes.findIndex(([ceiling]) => ceiling === null || assets <= BigInt(ceiling));
  const coefficient = data.coeficientes[band][column];
  const multiplied = rateQuota(gross, coefficient);
  let tax = multiplied;
  if (band > 0) {
    const previous = data.coeficientes[band - 1];
    const previousTax = rateQuota(gross, previous[column]);
    const limit = previousTax + assets - BigInt(previous[0]);
    if (limit < tax) tax = limit;
  }
  return { gross, coefficient, multiplied, edgeAdjustment: multiplied - tax, tax,
    ...calculateIsdBonus({ ...inputs, quota: formatCents(tax) }) };
}

function calculateIrpfGeneral(data, { territory, year, base, stateMinimum, regionalMinimum }) {
  const regional = data.autonomicas[territory]?.[year];
  if (!regional) throw new Error("Ejercicio y comunidad fuera de la cobertura verificada.");
  const taxable = toCents(base);
  const stateMin = toCents(stateMinimum);
  const regionalMin = toCents(regionalMinimum);
  if (stateMin > taxable || regionalMin > taxable) {
    throw new Error("La parte del mínimo imputable a la base general no puede superar dicha base.");
  }


  return {
    state: applyScale(taxable, data.estatal) - applyScale(stateMin, data.estatal),
    regional: applyScale(taxable, regional) - applyScale(regionalMin, regional)
  };
}

function calculateIsdBonus({ operation, date, group, quota, publicDocument, previousBonus }) {
  if (date < "2023-09-06" || date > "2026-11-29") {
    throw new Error("Fecha de devengo fuera de la cobertura verificada.");
  }
  const before = toCents(quota);
  const eligible = operation === "herencia" ? ["I", "II", "III"].includes(group)
    : ["I", "II"].includes(group) && publicDocument && !previousBonus;
  const bonus = eligible ? rateQuota(before, 9990) : 0n;
  return { eligible, bonus, after: before - bonus };
}

function bindCalculation(formId, calculate) {
  const form = document.getElementById(formId);
  const result = form.querySelector("output");
  form.addEventListener("input", () => { result.textContent = ""; });
  form.addEventListener("submit", event => {
    event.preventDefault();
    try {
      result.textContent = calculate(new FormData(form));
    } catch (error) {
      result.textContent = error.message;
    }
  });
  form.hidden = false;
  return form;
}

if (typeof document !== "undefined") {
  const euros = cents => `${formatCents(cents)} €`;
  const irpfData = JSON.parse(document.getElementById("irpf-data").textContent);
  const irpf = bindCalculation("irpf-form", fields => {
    const inputs = Object.fromEntries(fields);
    const general = calculateIrpfGeneral(irpfData, inputs);
    const savings = calculateIrpfSavings(irpfData, inputs);
    const total = general.state + general.regional + savings.state + savings.regional;
    return `Base general · Estatal ${euros(general.state)} · Autonómica ${euros(general.regional)} | Ahorro · Estatal ${euros(savings.state)} · Autonómica ${euros(savings.regional)} | Cuota íntegra total ${euros(total)}`;
  });
  function updateYears() {
    const years = irpf.elements.year;
    const previous = years.value;
    const available = Object.keys(irpfData.autonomicas[irpf.elements.territory.value]).reverse();
    years.replaceChildren(...available.map(year => new Option(year, year)));
    if (available.includes(previous)) years.value = previous;
    document.getElementById("irpf-ahorro-aeat").href = `https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-ayuda-presentacion/irpf-${years.value}/8-cumplimentacion-irpf/8_4-cuota-integra/8_4_4-gravamen-base-liquidable-ahorro.html`;
    document.getElementById("irpf-aeat").href = `https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-ayuda-presentacion/irpf-${years.value}/8-cumplimentacion-irpf/8_4-cuota-integra/8_4_3-gravamen-base-liquidable-general/8_4_3_2-cuota-integra-autonomica.html`;
  }
  irpf.elements.territory.addEventListener("change", updateYears);
  irpf.elements.year.addEventListener("change", updateYears);
  updateYears();

  const isdData = JSON.parse(document.getElementById("isd-data").textContent);
  const isd = bindCalculation("isd-form", fields => {
    const inputs = {
      ...Object.fromEntries(fields),
      publicDocument: fields.has("publicDocument"),
      previousBonus: fields.has("previousBonus")
    };
    const fromBase = inputs.mode === "base";
    const result = fromBase ? calculateIsdFromBase(isdData, inputs) : calculateIsdBonus(inputs);
    const { eligible, bonus, after } = result;
    const label = eligible ? "Bonificación del 99,9 %" : "Bonificación por parentesco no aplicable con los datos indicados";
    const detail = fromBase
      ? `Cuota íntegra ${euros(result.gross)} · Coeficiente ${(result.coefficient / 10000).toLocaleString("es-ES", {minimumFractionDigits: 4})} · Corrección por salto ${euros(result.edgeAdjustment)} · Cuota tributaria ${euros(result.tax)} | `
      : "";
    return `${detail}${label} · Importe bonificado ${euros(bonus)} · Cuota restante ${euros(after)}`;
  });
  function updateIsdMode() {
    const fromBase = isd.elements.mode.value === "base";
    for (const field of [isd.elements.liquidBase, isd.elements.assets, isd.elements.quota]) {
      const enabled = field.name === "quota" ? !fromBase : fromBase;
      field.disabled = !enabled;
      field.closest("label").hidden = !enabled;
    }
  }
  isd.elements.mode.addEventListener("change", updateIsdMode);
  updateIsdMode();
  const toggleDonation = () => { isd.querySelector("fieldset").hidden = isd.elements.operation.value !== "donacion"; };
  isd.elements.operation.addEventListener("change", toggleDonation);
  toggleDonation();
}

if (typeof module !== "undefined") {
  module.exports = { calculateIrpfGeneral, calculateIrpfSavings, calculateIsdBonus, calculateIsdFromBase };
}
