function toCents(value) {
  const amount = value.trim().replace(/\s*€$/, "");
  const spanish = /^(\d{1,12}|\d{1,3}(?:\.\d{3}){1,3})(?:,(\d{0,2}))?$/;
  const decimalPoint = /^(\d{1,12})\.(\d{1,2})$/;
  const parts = amount.match(spanish) ?? amount.match(decimalPoint);
  if (!parts) {
    throw new Error("Introduce los importes con un máximo de dos decimales. Por ejemplo, 180.000,50.");
  }
  const [, euros, cents = ""] = parts;
  return BigInt(euros.replaceAll(".", "")) * 100n + BigInt(cents.padEnd(2, "0"));
}

function groupDigits(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function formatCents(cents) {
  return `${groupDigits(String(cents / 100n))},${String(cents % 100n).padStart(2, "0")}`;
}

function groupWhileEditing(value, caret) {
  const plain = value.replaceAll(".", "");
  if (!/^\d{1,12}(?:,\d{0,2})?$/.test(plain)) return { value, caret };
  const [euros, cents] = plain.split(",");
  const grouped = groupDigits(euros);
  const formatted = cents === undefined ? grouped : `${grouped},${cents}`;
  const beforeCaret = value.slice(0, caret).replaceAll(".", "").length;
  let position = 0;
  let characters = 0;
  while (characters < beforeCaret) {
    if (formatted[position] !== ".") characters += 1;
    position += 1;
  }
  return { value: formatted, caret: position };
}

function rateQuota(base, rate) {
  return (base * BigInt(rate) + 5000n) / 10000n;
}

function applyScale(amount, scale) {
  const [threshold, fixed, rate] = scale.findLast(([threshold]) => BigInt(threshold) <= amount);
  return BigInt(fixed) + rateQuota(amount - BigInt(threshold), rate);
}

function calculateTpo(data, { territory, date, price, declared, valuation, habitual, operation = "inmuebles",
  young = false, displacement, olderVehicle, historicVehicle }) {
  const rule = data.reglas.find(item => item.territorio === territory
    && (item.operacion ?? "inmuebles") === operation
    && item.desde <= date && date <= item.hasta);
  if (!rule) throw new Error("La operación, el territorio o la fecha seleccionados quedan fuera de la cobertura verificada.");
  const priceCents = toCents(price);
  const declaredCents = declared === "" ? priceCents : toCents(declared);
  const valuationCents = toCents(valuation);
  if (priceCents === 0n || valuationCents === 0n) {
    throw new Error("El precio y la valoración deben ser superiores a cero.");
  }
  const base = [priceCents, declaredCents, valuationCents].reduce((a, b) => a > b ? a : b);
  if (operation === "turismos") {
    const capacity = Number(displacement);
    if (!Number.isSafeInteger(capacity) || capacity < 1) {
      throw new Error("Introduce una cilindrada superior a cero en centímetros cúbicos.");
    }
    const bracket = olderVehicle && !historicVehicle
      ? rule.cuotas_por_cilindrada.find(([limit]) => capacity <= limit)
      : null;
    if (bracket) return { rule, base, quota: BigInt(bracket[1]), fixedQuota: true };
  }
  if (rule.cobertura_maxima_euros && base > BigInt(rule.cobertura_maxima_euros) * 100n) {
    throw new Error("La vivienda supera 1.000.000 €. Esta simulación no cubre ese supuesto.");
  }
  const benefit = young ? rule.joven : habitual ? rule.habitual : null;
  if ((young || habitual) && !benefit) {
    throw new Error("Este supuesto de vivienda habitual no está disponible para el territorio y la fecha indicados.");
  }
  if (rule.tramos) return { rule, base, quota: applyScale(base, rule.tramos) };
  const qualifies = benefit && base <= BigInt(benefit.limite_euros) * 100n;
  const rate = qualifies && benefit.tipo !== undefined ? benefit.tipo : rule.general;
  const gross = rateQuota(base, rate);
  const movableBonus = valuationCents < BigInt(rule.bonificacion_valor_mercado_inferior_centimos ?? 0);
  const bonus = movableBonus ? gross : qualifies && benefit.bonificacion ? rateQuota(gross, benefit.bonificacion) : 0n;
  return { rule, base, quota: gross - bonus, rate, benefit, bonus, movableBonus };
}

if (typeof document !== "undefined") {
  const form = document.querySelector("#tpo-form");
  const data = JSON.parse(document.querySelector("#tpo-data").textContent);
  const output = document.querySelector("#tpo-result");
  const territory = form.elements.territory;
  const scenario = form.elements.scenario;
  const amounts = [form.elements.price, form.elements.declared, form.elements.valuation];
  const valuationLabel = document.querySelector("#valuation-label");
  const percent = new Intl.NumberFormat("es-ES", { style: "percent", maximumFractionDigits: 2 });
  const money = cents => `${formatCents(cents)}\u00a0€`;

  function finishAmount(field) {
    const value = field.value.trim();
    if (value === "") return;
    field.value = formatCents(toCents(value));
  }

  for (const field of document.querySelectorAll("[inputmode=decimal]")) {
    field.addEventListener("input", event => {
      field.setCustomValidity("");
      if (/^insertFrom/.test(event.inputType ?? "")) {
        try {
          finishAmount(field);
        } catch (error) {
          field.setCustomValidity(error.message);
        }
        return;
      }
      if (event.data === "." && !field.value.includes(",")) {
        const index = field.selectionStart - 1;
        field.setRangeText(",", index, index + 1, "end");
      }
      const result = groupWhileEditing(field.value, field.selectionStart);
      if (field.value !== result.value) {
        field.value = result.value;
        const skippedSeparator = event.inputType === "deleteContentForward" && result.value[result.caret] === ".";
        const caret = result.caret + Number(skippedSeparator);
        field.setSelectionRange(caret, caret);
      }
    });
    field.addEventListener("blur", () => {
      try {
        finishAmount(field);
        field.setCustomValidity("");
      } catch (error) {
        field.setCustomValidity(error.message);
      }
    });
  }

  function refresh() {
    const habitualOption = scenario.options[1];
    habitualOption.disabled = !["canarias", "andalucia", "madrid"].includes(territory.value);
    habitualOption.textContent = {
      andalucia: "Andalucía · Vivienda habitual, supuesto general del 6 %",
      canarias: "Canarias · Vivienda habitual sin otra vivienda",
      madrid: "Madrid · Vivienda habitual, bonificación general del 10 %"
    }[territory.value] ?? "Vivienda habitual";
    scenario.options[2].disabled = !data.reglas.some(rule => rule.territorio === territory.value && rule.operacion === "muebles");
    scenario.options[3].disabled = territory.value !== "andalucia";
    scenario.options[4].disabled = !data.reglas.some(rule => rule.territorio === territory.value && rule.operacion === "turismos");
    if (scenario.selectedOptions[0].disabled) scenario.value = "general";
    const vehicle = scenario.value === "turismos";
    const isMovable = scenario.value === "muebles" || vehicle;
    form.elements.valuationKind.disabled = isMovable;
    document.querySelector("#vehicle-fields").hidden = !vehicle;
    document.querySelector("#vehicle-fields").disabled = !vehicle;
    document.querySelector("#habitual-note").hidden = territory.value !== "canarias" || isMovable;
    document.querySelector("#andalucia-note").hidden = territory.value !== "andalucia";
    document.querySelector("#madrid-note").hidden = territory.value !== "madrid" || !["general", "habitual"].includes(scenario.value);
    document.querySelector("#madrid-movable-note").hidden = territory.value !== "madrid" || scenario.value !== "muebles";
    document.querySelector("#catalunya-note").hidden = territory.value !== "catalunya" || isMovable;
    document.querySelector("#valuation-kind").hidden = isMovable;
    document.querySelector("#territory-label").textContent = isMovable
      ? "Comunidad de residencia habitual del comprador"
      : "Comunidad donde está la vivienda";
    valuationLabel.textContent = !isMovable && form.elements.valuationKind.value === "reference"
      ? "Valor de referencia catastral en la fecha de devengo"
      : "Valor de mercado en la fecha de devengo";
    output.replaceChildren();
  }

  form.addEventListener("input", event => {
    output.replaceChildren();
    if ([territory, scenario, form.elements.valuationKind].includes(event.target)) refresh();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    output.replaceChildren();
    try {
      amounts.forEach(finishAmount);
      const date = form.elements.devengo.value;
      const isMovable = ["muebles", "turismos"].includes(scenario.value);
      const result = calculateTpo(data, {
        territory: territory.value, date,
        price: form.elements.price.value.trim(), declared: form.elements.declared.value.trim(),
        valuation: form.elements.valuation.value.trim(), habitual: scenario.value === "habitual",
        young: scenario.value === "joven",
        operation: isMovable ? scenario.value : "inmuebles",
        displacement: form.elements.displacement.value,
        olderVehicle: form.elements.olderVehicle.checked,
        historicVehicle: form.elements.historicVehicle.checked
      });
      const summary = document.createElement("strong");
      summary.textContent = `Cuota estimada · ${money(result.quota)}`;
      const calculation = document.createElement("p");
      const dateText = date.split("-").reverse().join("/");
      const basis = !isMovable && form.elements.valuationKind.value === "reference" ? "valor de referencia" : "valor de mercado";
      const basisDetail = `La base es el mayor del precio, el valor declarado y el ${basis}.`;
      let ruleDetail = "Cuota fija según la antigüedad y cilindrada del turismo.";
      if (result.rule.tramos) {
        ruleDetail = `Tarifa general progresiva TUB aplicada a ${money(result.base)}. ${basisDetail}`;
      } else if (!result.fixedQuota) {
        ruleDetail = `Base de ${money(result.base)} × ${percent.format(result.rate / 10000)}. ${basisDetail}`;
      }
      calculation.textContent = `${data.territorios[territory.value]} · Devengo ${dateText}. ${ruleDetail}`;
      output.append(summary, calculation);
      if (result.benefit) {
        const limit = document.createElement("p");
        limit.textContent = `Límite de valor del beneficio: ${money(BigInt(result.benefit.limite_euros) * 100n)}.`;
        if (result.benefit.bonificacion) {
          limit.textContent += ` Bonificación aplicada: ${money(result.bonus)}.`;
        }
        output.append(limit);
      }
      if (result.movableBonus) {
        const discount = document.createElement("p");
        discount.textContent = `Bonificación del 100 % por valor de mercado inferior a 500 € · ${money(result.bonus)}.`;
        output.append(discount);
      }
      const sources = document.createElement("ul");
      for (const source of [...result.rule.fuentes, ...(isMovable ? data.fuentes_muebles : data.fuentes_comunes)]) {
        const item = document.createElement("li");
        const link = document.createElement("a");
        link.href = source.url;
        link.textContent = source.nombre;
        item.append(link);
        sources.append(item);
      }
      output.append(sources);
    } catch (error) {
      output.textContent = error.message;
    }
  });
  refresh();
  form.hidden = false;

}

if (typeof module !== "undefined") module.exports = { calculateTpo, formatCents, groupWhileEditing, toCents };
