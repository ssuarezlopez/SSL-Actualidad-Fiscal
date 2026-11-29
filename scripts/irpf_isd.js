function calculateIrpfGeneral(data, { territory, year, base, stateMinimum, regionalMinimum }) {
  const regional = data.autonomicas[territory]?.[year];
  if (!regional) throw new Error("Ejercicio y comunidad fuera de la cobertura verificada.");
  const taxable = toCents(base);
  const stateMin = toCents(stateMinimum);
  const regionalMin = toCents(regionalMinimum);
  if (stateMin > taxable || regionalMin > taxable) {
    throw new Error("La parte del mínimo imputable a la base general no puede superar dicha base.");
  }

  function applyScale(amount, scale) {
    const [threshold, fixed, rate] = scale.findLast(([threshold]) => BigInt(threshold) <= amount);
    return BigInt(fixed) + rateQuota(amount - BigInt(threshold), rate);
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
    const { state, regional } = calculateIrpfGeneral(irpfData, Object.fromEntries(fields));
    return `Cuota general estatal ${euros(state)} · Cuota general autonómica ${euros(regional)} · Total ${euros(state + regional)}`;
  });
  function updateYears() {
    const years = irpf.elements.year;
    const previous = years.value;
    const available = Object.keys(irpfData.autonomicas[irpf.elements.territory.value]).reverse();
    years.replaceChildren(...available.map(year => new Option(year, year)));
    if (available.includes(previous)) years.value = previous;
    document.getElementById("irpf-aeat").href = `https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-ayuda-presentacion/irpf-${years.value}/8-cumplimentacion-irpf/8_4-cuota-integra/8_4_3-gravamen-base-liquidable-general/8_4_3_2-cuota-integra-autonomica.html`;
  }
  irpf.elements.territory.addEventListener("change", updateYears);
  irpf.elements.year.addEventListener("change", updateYears);
  updateYears();

  const isd = bindCalculation("isd-form", fields => {
    const { eligible, bonus, after } = calculateIsdBonus({
      ...Object.fromEntries(fields),
      publicDocument: fields.has("publicDocument"),
      previousBonus: fields.has("previousBonus")
    });
    const label = eligible ? "Bonificación del 99,9 %" : "Bonificación por parentesco no aplicable con los datos indicados";
    return `${label} · Importe bonificado ${euros(bonus)} · Cuota restante tras esta bonificación ${euros(after)}`;
  });
  const toggleDonation = () => { isd.querySelector("fieldset").hidden = isd.elements.operation.value !== "donacion"; };
  isd.elements.operation.addEventListener("change", toggleDonation);
  toggleDonation();
}

if (typeof module !== "undefined") {
  module.exports = { calculateIrpfGeneral, calculateIsdBonus };
}
