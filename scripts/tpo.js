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

function setFieldAvailable(field, available) {
  field.disabled = !available;
  field.closest("label").hidden = !available;
}

function calculateTpo(data, { territory, date, price, declared, valuation, habitual, operation = "inmuebles",
  young = false, displacement, olderVehicle, historicVehicle, taxBase }) {
  const extraOperation = data.otras_operaciones?.[operation];
  if (extraOperation) {
    const rule = extraOperation.rules.find(item => (!item.territorio || item.territorio === territory)
      && item.desde <= date && date <= item.hasta);
    if (!Object.hasOwn(data.territorios, territory) || !rule) {
      throw new Error("La operación, el territorio o la fecha seleccionados quedan fuera de la cobertura verificada.");
    }
    if (rule.exento) return { rule, quota: 0n, exempt: true };
    const base = toCents(taxBase);
    if (base === 0n) throw new Error("Introduce una base liquidable superior a cero.");
    if (rule.cuotas_por_base) {
      const bracket = rule.cuotas_por_base.find(([ceiling]) => base <= BigInt(ceiling));
      if (bracket) return { rule, base, quota: BigInt(bracket[1]) };
      const step = BigInt(rule.fraccion_base_centimos);
      const fractions = (base + step - 1n) / step;
      const quota = (fractions * BigInt(rule.cuota_fraccion_milesimas_centimo) + 500n) / 1000n;
      return { rule, base, quota };
    }
    return { rule, base, rate: rule.tipo, quota: rateQuota(base, rule.tipo) };
  }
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
  const benefit = young ? rule.joven : habitual ? rule.habitual : null;
  if ((young || habitual) && !benefit) {
    throw new Error("Este supuesto de vivienda habitual no está disponible para el territorio y la fecha indicados.");
  }
  if (rule.tramos) return { rule, base, quota: applyScale(base, rule.tramos) };
  const qualifies = benefit && base <= BigInt(benefit.limite_euros) * 100n;
  const bracket = rule.tipo_segun_valor?.find(([ceiling]) => ceiling === null || base <= BigInt(ceiling));
  const rate = qualifies && benefit.tipo !== undefined ? benefit.tipo : bracket?.[1] ?? rule.general;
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
  const taxBase = form.elements.taxBase;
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
    const regionalRules = data.reglas.filter(rule => rule.territorio === territory.value);
    const habitualOption = scenario.options[1];
    habitualOption.disabled = !["canarias", "andalucia", "madrid"].includes(territory.value);
    habitualOption.textContent = {
      andalucia: "Andalucía · Vivienda habitual, supuesto general del 6 %",
      canarias: "Canarias · Vivienda habitual sin otra vivienda",
      madrid: "Madrid · Vivienda habitual, bonificación general del 10 %"
    }[territory.value] ?? "Vivienda habitual";
    scenario.options[0].disabled = !regionalRules.some(rule => !rule.operacion || rule.operacion === "inmuebles");
    scenario.options[2].disabled = !regionalRules.some(rule => rule.operacion === "muebles");
    scenario.options[3].disabled = territory.value !== "andalucia";
    scenario.options[4].disabled = !regionalRules.some(rule => rule.operacion === "turismos");
    for (const [operation, configured] of Object.entries(data.otras_operaciones)) {
      scenario.querySelector(`option[value="${operation}"]`).disabled = !configured.rules.some(rule => !rule.territorio || rule.territorio === territory.value);
    }
    if (scenario.selectedOptions[0]?.disabled) scenario.value = [...scenario.options].find(option => !option.disabled).value;
    const extraOperation = data.otras_operaciones[scenario.value];
    const extraRules = extraOperation?.rules.filter(rule => !rule.territorio || rule.territorio === territory.value);
    const purchase = !extraOperation;
    const vehicle = scenario.value === "turismos";
    const isMovable = scenario.value === "muebles" || vehicle;
    form.elements.valuationKind.disabled = !purchase || isMovable;
    for (const field of amounts) setFieldAvailable(field, purchase);
    setFieldAvailable(taxBase, Boolean(extraRules?.some(rule => !rule.exento)));
    document.querySelector("#vehicle-fields").hidden = !vehicle;
    document.querySelector("#vehicle-fields").disabled = !vehicle;
    document.querySelector("#habitual-note").hidden = !purchase || territory.value !== "canarias" || isMovable;
    document.querySelector("#andalucia-note").hidden = !purchase || territory.value !== "andalucia";
    document.querySelector("#madrid-note").hidden = territory.value !== "madrid" || !["general", "habitual"].includes(scenario.value);
    document.querySelector("#madrid-movable-note").hidden = territory.value !== "madrid" || scenario.value !== "muebles";
    document.querySelector("#catalunya-note").hidden = !purchase || territory.value !== "catalunya" || isMovable;
    document.querySelector("#valuation-kind").hidden = !purchase || isMovable;
    const operationNote = document.querySelector("#tpo-operation-note");
    operationNote.hidden = purchase;
    operationNote.textContent = extraOperation?.note ?? "";
    const purchaseConnection = isMovable
      ? "Comunidad de residencia habitual del comprador"
      : "Comunidad donde está la vivienda";
    document.querySelector("#territory-label").textContent = extraOperation?.connection ?? purchaseConnection;
    const rules = extraRules ?? regionalRules.filter(rule => (rule.operacion ?? "inmuebles") === (isMovable ? scenario.value : "inmuebles"));
    const date = form.elements.devengo;
    date.min = rules.map(rule => rule.desde).sort()[0] ?? "";
    date.max = rules.map(rule => rule.hasta).sort().at(-1) ?? "";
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
      [...amounts, taxBase].filter(field => !field.disabled).forEach(finishAmount);
      const date = form.elements.devengo.value;
      const isMovable = ["muebles", "turismos"].includes(scenario.value);
      const extraOperation = data.otras_operaciones[scenario.value];
      const result = calculateTpo(data, {
        territory: territory.value, date,
        price: form.elements.price.value.trim(), declared: form.elements.declared.value.trim(),
        valuation: form.elements.valuation.value.trim(), habitual: scenario.value === "habitual",
        young: scenario.value === "joven",
        operation: isMovable || extraOperation ? scenario.value : "inmuebles",
        taxBase: taxBase.value.trim(),
        displacement: form.elements.displacement.value,
        olderVehicle: form.elements.olderVehicle.checked,
        historicVehicle: form.elements.historicVehicle.checked
      });
      const summary = document.createElement("strong");
      summary.textContent = result.exempt ? `Operación exenta · ${money(result.quota)}` : `Cuota estimada · ${money(result.quota)}`;
      const calculation = document.createElement("p");
      const dateText = date.split("-").reverse().join("/");
      const basis = !isMovable && form.elements.valuationKind.value === "reference" ? "valor de referencia" : "valor de mercado";
      const basisDetail = `La base es el mayor del precio, el valor declarado y el ${basis}.`;
      let ruleDetail = "Cuota fija según la antigüedad y cilindrada del turismo.";
      if (result.exempt) {
        ruleDetail = extraOperation.note;
      } else if (result.rule.cuotas_por_base) {
        ruleDetail = `Escala supletoria de arrendamientos aplicada a una base liquidable de ${money(result.base)}.`;
      } else if (extraOperation) {
        ruleDetail = `Base liquidable de ${money(result.base)} × ${percent.format(result.rate / 10000)}.`;
      } else if (result.rule.tramos) {
        ruleDetail = `Tarifa general progresiva aplicada a ${money(result.base)}. ${basisDetail}`;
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
      const baseSources = extraOperation ? [] : isMovable ? data.fuentes_muebles : data.fuentes_comunes;
      for (const source of [...result.rule.fuentes, ...baseSources]) {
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
