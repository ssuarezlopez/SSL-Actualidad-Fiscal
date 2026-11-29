function toCents(value) {
  if (!/^\d{1,12}(?:[.,]\d{1,2})?$/.test(value)) {
    throw new Error("Introduce los importes sin separador de miles y con un máximo de dos decimales.");
  }
  const [euros, cents = ""] = value.replace(",", ".").split(".");
  return BigInt(euros) * 100n + BigInt(cents.padEnd(2, "0"));
}

function calculateTpo(data, { territory, date, price, declared, valuation, habitual }) {
  const rule = data.reglas.find(item => item.territorio === territory
    && item.desde <= date && date <= item.hasta);
  if (!rule) throw new Error("La fecha o la comunidad seleccionada queda fuera de la cobertura verificada.");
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
  const quota = (base * BigInt(rate) + 5000n) / 10000n;
  return { rule, base, quota, rate };
}

if (typeof document !== "undefined") {
  const form = document.querySelector("#tpo-form");
  const data = JSON.parse(document.querySelector("#tpo-data").textContent);
  const output = document.querySelector("#tpo-result");
  const territory = form.elements.territory;
  const scenario = form.elements.scenario;
  const valuationLabel = document.querySelector("#valuation-label");
  const euros = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
  const percent = new Intl.NumberFormat("es-ES", { style: "percent", maximumFractionDigits: 2 });
  const money = cents => euros.format(Number(cents) / 100);

  function refresh() {
    const canaryOption = scenario.options[1];
    canaryOption.disabled = territory.value !== "canarias";
    if (canaryOption.disabled) scenario.value = "general";
    valuationLabel.textContent = form.elements.valuationKind.value === "reference"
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
      const date = form.elements.devengo.value;
      const result = calculateTpo(data, {
        territory: territory.value, date,
        price: form.elements.price.value.trim(), declared: form.elements.declared.value.trim(),
        valuation: form.elements.valuation.value.trim(), habitual: scenario.value === "habitual"
      });
      const summary = document.createElement("strong");
      summary.textContent = `Cuota estimada · ${money(result.quota)}`;
      const calculation = document.createElement("p");
      const dateText = date.split("-").reverse().join("/");
      const basis = form.elements.valuationKind.value === "reference" ? "valor de referencia" : "valor de mercado";
      calculation.textContent = `${data.territorios[territory.value]} · Devengo ${dateText}. Base de ${money(result.base)} × ${percent.format(result.rate / 10000)}. La base es el mayor del precio, el valor declarado y el ${basis}.`;
      output.append(summary, calculation);
      if (scenario.value === "habitual") {
        const limit = document.createElement("p");
        limit.textContent = `Límite de base del 5 % para esta fecha: ${euros.format(result.rule.habitual.limite_euros)}.`;
        output.append(limit);
      }
      const sources = document.createElement("ul");
      for (const source of [...result.rule.fuentes, ...data.fuentes_comunes]) {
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

if (typeof module !== "undefined") module.exports = { calculateTpo };
