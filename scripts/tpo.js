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

function calculateIgic(data, { date, amount }) {
  const rule = data.reglas.find(item => item.desde <= date && date <= item.hasta);
  if (!rule) throw new Error("La fecha queda fuera de la cobertura verificada del IGIC.");
  const base = toCents(amount);
  const quota = rateQuota(base, rule.tipo);
  return { rule, base, quota, total: base + quota };
}

function calculateTpo(data, { territory, date, price, declared, valuation, habitual, operation = "inmuebles" }) {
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
  const reduced = habitual && rule.habitual;
  if (habitual && !rule.habitual) {
    throw new Error("Este supuesto de vivienda habitual solo está disponible para Canarias.");
  }
  const rate = reduced && base <= BigInt(reduced.limite_euros) * 100n ? reduced.tipo : rule.general;
  const quota = rateQuota(base, rate);
  return { rule, base, quota, rate };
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

  for (const field of [...amounts, document.querySelector("#igic-form").elements.amount]) {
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
    const isMovable = territory.value === "catalunya";
    const canaryOption = scenario.options[1];
    canaryOption.disabled = territory.value !== "canarias";
    scenario.options[0].disabled = isMovable;
    scenario.options[2].disabled = !isMovable;
    if (scenario.selectedOptions[0].disabled) scenario.value = isMovable ? "muebles" : "general";
    form.elements.valuationKind.disabled = isMovable;
    document.querySelector("#habitual-note").hidden = territory.value !== "canarias";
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
    if ([territory, form.elements.valuationKind].includes(event.target)) refresh();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    output.replaceChildren();
    try {
      amounts.forEach(finishAmount);
      const date = form.elements.devengo.value;
      const isMovable = scenario.value === "muebles";
      const result = calculateTpo(data, {
        territory: territory.value, date,
        price: form.elements.price.value.trim(), declared: form.elements.declared.value.trim(),
        valuation: form.elements.valuation.value.trim(), habitual: scenario.value === "habitual",
        operation: isMovable ? "muebles" : "inmuebles"
      });
      const summary = document.createElement("strong");
      summary.textContent = `Cuota estimada · ${money(result.quota)}`;
      const calculation = document.createElement("p");
      const dateText = date.split("-").reverse().join("/");
      const basis = !isMovable && form.elements.valuationKind.value === "reference" ? "valor de referencia" : "valor de mercado";
      calculation.textContent = `${data.territorios[territory.value]} · Devengo ${dateText}. Base de ${money(result.base)} × ${percent.format(result.rate / 10000)}. La base es el mayor del precio, el valor declarado y el ${basis}.`;
      output.append(summary, calculation);
      if (scenario.value === "habitual") {
        const limit = document.createElement("p");
        limit.textContent = `Límite de base del 5 % para esta fecha: ${money(BigInt(result.rule.habitual.limite_euros) * 100n)}.`;
        output.append(limit);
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

  const igicForm = document.querySelector("#igic-form");
  const igicData = JSON.parse(document.querySelector("#igic-data").textContent);
  const igicOutput = document.querySelector("#igic-result");
  igicForm.addEventListener("input", () => igicOutput.replaceChildren());
  igicForm.addEventListener("submit", event => {
    event.preventDefault();
    igicOutput.replaceChildren();
    try {
      finishAmount(igicForm.elements.amount);
      const date = igicForm.elements.devengo.value;
      const { rule, base, quota, total } = calculateIgic(igicData, {
        date,
        amount: igicForm.elements.amount.value.trim()
      });
      const summary = document.createElement("p");
      summary.textContent = `Canarias · ${date.split("-").reverse().join("/")} · Base ${money(base)} × ${percent.format(rule.tipo / 10000)} = ${money(quota)} de IGIC. Total ${money(total)}.`;
      const source = document.createElement("a");
      source.href = rule.url;
      source.textContent = rule.norma;
      igicOutput.append(summary, source);
    } catch (error) {
      igicOutput.textContent = error.message;
    }
  });
  igicForm.hidden = false;
}

if (typeof module !== "undefined") module.exports = { calculateTpo, calculateIgic, formatCents, groupWhileEditing, toCents };
