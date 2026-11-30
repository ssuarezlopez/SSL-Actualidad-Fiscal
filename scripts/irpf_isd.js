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

function calculateIrpfDifferential({ state, regional, stateDeductions, regionalDeductions,
  internationalDeduction, withholding, instalments, workDeduction = 0n }) {
  const stateDed = toCents(stateDeductions || "0");
  const regionalDed = toCents(regionalDeductions || "0");
  if (stateDed > state || regionalDed > regional) {
    throw new Error("Comprueba las deducciones. No pueden superar la cuota íntegra de su tramo.");
  }
  const net = state - stateDed + regional - regionalDed;
  const international = toCents(internationalDeduction || "0");
  if (international > net) throw new Error("La deducción por doble imposición supera la cuota líquida.");
  const available = net - international;
  const appliedWorkDeduction = workDeduction < available ? workDeduction : available;
  const payments = toCents(withholding || "0") + toCents(instalments || "0");
  return { net, payments, appliedWorkDeduction, differential: available - appliedWorkDeduction - payments };
}

function calculateEmploymentIncome({ year, workGross, workContributions }) {
  const gross = toCents(workGross);
  const contributions = toCents(workContributions || "0");
  if (contributions > gross) throw new Error("Las cotizaciones superan el salario íntegro declarado.");
  const beforeExpenses = gross - contributions;
  const expense = beforeExpenses < 200000n ? beforeExpenses : 200000n;
  const net = beforeExpenses - expense;
  let reduction = 0n;
  if (beforeExpenses <= 1485200n) {
    reduction = 730200n;
  } else if (beforeExpenses <= 1767352n) {
    reduction = (730200n * 10000n - (beforeExpenses - 1485200n) * 17500n + 5000n) / 10000n;
  } else if (beforeExpenses < 1974750n) {
    reduction = (236434n * 10000n - (beforeExpenses - 1767352n) * 11400n + 5000n) / 10000n;
  }
  if (reduction > net) reduction = net;
  let deduction = 0n;
  if (year === "2025" && gross < 1827600n) {
    deduction = gross <= 1657600n ? 34000n : 34000n - rateQuota(gross - 1657600n, 2000);
  }
  return { expense, reduction, taxable: net - reduction, deduction };
}

function calculateMaternity({ maternityMonths, maternityIncrease, maternityAdvance }) {
  const months = Number(maternityMonths || "0");
  if (!Number.isInteger(months) || months < 0 || months > 12 || (maternityIncrease && months === 0)) {
    throw new Error("Introduce entre 0 y 12 meses con derecho. El incremento exige al menos un mes.");
  }
  const gross = BigInt(months) * 10000n + (maternityIncrease ? 15000n : 0n);
  const advance = toCents(maternityAdvance || "0");
  return { gross, advance, difference: gross - advance };
}

function calculateIsdReductions({ operation, group, relation, age, disability, grossBase,
  otherReductions, housingDonation, publicDocument, inheritedHome, totalHome, lifeInsurance }) {
  const base = toCents(grossBase);
  const other = toCents(otherReductions || "0");
  const years = Number(age);
  let kinship = 0n;
  let personal = 0n;
  let housing = 0n;
  let homeInheritance = 0n;
  let insurance = 0n;
  if (operation === "herencia") {
    const degree = Number(disability);
    if (!age || !Number.isInteger(years) || years < 0 || years > 130
        || !Number.isInteger(degree) || degree < 0 || degree > 100
        || (group === "I" && years >= 21)) {
      throw new Error("Comprueba la edad, el parentesco y el grado de discapacidad.");
    }
    const relatives = { spouse: 4040000n, child: 2312500n, descendant: 1850000n, ascendant: 1850000n };
    if (group === "II" && (!Object.hasOwn(relatives, relation)
        || (["child", "descendant"].includes(relation) && years < 21))) {
      throw new Error("Selecciona el parentesco concreto del grupo II y comprueba la edad.");
    }
    if (group === "I") {
      kinship = years < 10 ? 13865000n : years < 15 ? 9215000n : years < 18 ? 5765000n : 4040000n;
    } else if (group === "II") {
      kinship = relatives[relation];
    } else if (group === "III") {
      kinship = 930000n;
    }
    const disabilityReduction = degree >= 65 ? 40000000n : degree >= 33 ? 7200000n : 0n;
    const ageReduction = years >= 75 ? 12500000n : 0n;
    personal = disabilityReduction > ageReduction ? disabilityReduction : ageReduction;
    const homePart = toCents(inheritedHome || "0");
    if (homePart > 0n) {
      const total = toCents(totalHome || "0");
      const eligibleHome = group === "I" || (group === "II" && relation !== "ascendant")
        || (group === "III" && years > 65);
      if (!eligibleHome || homePart > total || total > 20000000n || homePart > base) {
        throw new Error("Comprueba el parentesco, el valor individual incluido en la base y el valor conjunto de la vivienda, hasta 200.000 € en este caso.");
      }
      homeInheritance = rateQuota(homePart, 9900);
    }
    const insuranceAmount = toCents(lifeInsurance || "0");
    if (insuranceAmount > 0n) {
      if (!["I","II"].includes(group) || homePart + insuranceAmount > base) {
        throw new Error("Comprueba el parentesco y los importes de vivienda y seguro incluidos en tu base imponible.");
      }
      insurance = insuranceAmount > 2315000n ? 2315000n : insuranceAmount;
    }
  } else if (housingDonation) {
    if (!age || !Number.isInteger(years) || years < 0 || years >= 35
        || !["I","II"].includes(group) || !publicDocument || base > 2404000n) {
      throw new Error("Este supuesto exige un descendiente o adoptado menor de 35 años, escritura pública y una donación dineraria de hasta 24.040 €.");
    }
    housing = rateQuota(base, 8500);
  }

  const deductions = kinship + personal + housing + homeInheritance + insurance + other;
  const liquid = deductions >= base ? 0n : base - deductions;
  return { kinship, personal, housing, homeInheritance, insurance, other, liquid };
}

const isdCoverageStart = { canarias: "2023-09-06", madrid: "2025-01-01", andalucia: "2025-01-01",
  "castilla-y-leon": "2025-01-01" };

function calculateIsdFromBase(data, inputs) {
  const base = toCents(inputs.liquidBase);
  if (["madrid", "andalucia"].includes(inputs.territory) && inputs.operation === "donacion" && base > toCents(inputs.taxableGift)) {
    throw new Error("La base liquidable de la donación no puede superar su base imponible.");
  }
  const assets = data.coeficientes.length > 1 ? toCents(inputs.assets) : 0n;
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

function calculateIndividualMinimum(data, { territory, year, base, savingsBase, minimumAge }) {
  const age = Number(minimumAge);
  if (!minimumAge || !Number.isInteger(age) || age < 0 || age > 130) {
    throw new Error("Introduce la edad del contribuyente al devengo en años cumplidos.");
  }
  const general = toCents(base);
  const savings = toCents(savingsBase || "0");
  const minima = data.minimo_contribuyente;
  const state = minima.estatal;
  const regional = minima[territory]?.[year] ?? state;
  const allocate = ([standard, over65, over75]) => {
    const amount = BigInt(standard + (age > 65 ? over65 : 0) + (age > 75 ? over75 : 0));
    const generalPart = amount < general ? amount : general;
    const remainder = amount - generalPart;
    return [formatCents(generalPart), formatCents(remainder < savings ? remainder : savings)];
  };
  const [stateMinimum, stateSavingsMinimum] = allocate(state);
  const [regionalMinimum, regionalSavingsMinimum] = allocate(regional);
  return { stateMinimum, stateSavingsMinimum, regionalMinimum, regionalSavingsMinimum };
}

function calculateMadridIsdBonusRate({ operation, date, group, publicDocument, consanguineous,
  taxableGift, privateDocumentAllowed, fundsJustified }) {
  const newRules = date >= "2025-07-01";
  const kinshipRate = ["I", "II"].includes(group) ? 9900
    : group !== "III" ? 0 : newRules ? 5000 : consanguineous ? 2500 : 0;
  if (operation === "herencia") return kinshipRate;

  const taxable = toCents(taxableGift);
  if (newRules && taxable <= 100000n) return 10000;
  const validDocument = publicDocument || (newRules && taxable <= 1000000n && privateDocumentAllowed);
  return validDocument && fundsJustified ? kinshipRate : 0;
}

function calculateAndalusiaIsdBonusRate({ operation, date, group, publicDocument,
  taxableGift, privateDocumentAllowed, fundsJustified, giftedAsset, andalusianAsset = giftedAsset }) {
  if (!["I", "II"].includes(group)) return 0;
  if (operation === "herencia") return 9900;
  const smallGift = date >= "2026-01-01" && toCents(taxableGift) <= 500000n;
  const validDocument = publicDocument || (smallGift && privateDocumentAllowed);
  const validFunds = andalusianAsset !== "funds" || smallGift || fundsJustified;
  return validDocument && validFunds ? 9900 : 0;
}

function calculateCastileLeonIsdBonusRate({ operation, group, publicDocument, giftedAsset, fundsJustified }) {
  if (!["I", "II"].includes(group)) return 0;
  if (operation === "herencia") return 9900;
  return publicDocument && (giftedAsset === "other" || (giftedAsset === "funds" && fundsJustified)) ? 9900 : 0;
}

const regionalIsdBonusRates = { madrid: calculateMadridIsdBonusRate, andalucia: calculateAndalusiaIsdBonusRate,
  "castilla-y-leon": calculateCastileLeonIsdBonusRate };

function calculateIsdBonus(inputs) {
  const { territory = "canarias", operation, date, group, quota, publicDocument, previousBonus } = inputs;
  const startDate = isdCoverageStart[territory];
  if (!startDate || !date || date < startDate || date > "2026-11-29") {
    throw new Error("Fecha de devengo fuera de la cobertura verificada.");
  }
  const before = toCents(quota);
  const canaryEligible = operation === "herencia" ? ["I", "II", "III"].includes(group)
    : ["I", "II"].includes(group) && publicDocument && !previousBonus;
  const regionalRate = regionalIsdBonusRates[territory];
  const rate = regionalRate ? regionalRate(inputs) : (canaryEligible ? 9990 : 0);
  const bonus = rateQuota(before, rate);
  return { eligible: rate > 0, rate, bonus, after: before - bonus };
}

function calculateUsufruct({ value, kind, years }) {
  const total = toCents(value);
  const wholeYears = Number(years);
  if (total === 0n) throw new Error("El valor de la plena propiedad debe ser superior a cero.");
  if (years.trim() === "" || !Number.isSafeInteger(wholeYears) || wholeYears < 0) {
    throw new Error("Introduce la edad o la duración en años completos.");
  }
  const percentage = kind === "vitalicio"
    ? Math.max(10, Math.min(70, 89 - wholeYears))
    : Math.min(70, 2 * Math.max(1, wholeYears));
  const usufruct = rateQuota(total, percentage * 100);
  return { percentage, usufruct, bareOwnership: total - usufruct };
}

function bindCalculation(form, calculate) {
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
  const irpf = bindCalculation(document.getElementById("irpf-form"), fields => {
    const inputs = Object.fromEntries(fields);
    const employment = inputs.incomeMode === "employment" ? calculateEmploymentIncome(inputs) : null;
    if (employment) inputs.base = formatCents(employment.taxable);
    const automatic = inputs.minimumMode === "individual";
    if (automatic) Object.assign(inputs, calculateIndividualMinimum(irpfData, inputs));
    const general = calculateIrpfGeneral(irpfData, inputs);
    const savings = calculateIrpfSavings(irpfData, inputs);
    const total = general.state + general.regional + savings.state + savings.regional;
    const minimum = automatic ? `Mínimo aplicado · General estatal ${inputs.stateMinimum} € y autonómico ${inputs.regionalMinimum} € · Ahorro estatal ${inputs.stateSavingsMinimum} € y autonómico ${inputs.regionalSavingsMinimum} € | ` : "";
    const income = employment ? `Salario · Otros gastos ${euros(employment.expense)} · Reducción por trabajo ${euros(employment.reduction)} · Base liquidable general ${euros(employment.taxable)} | ` : "";
    const result = `${income}${minimum}Base general · Estatal ${euros(general.state)} · Autonómica ${euros(general.regional)} | Ahorro · Estatal ${euros(savings.state)} · Autonómica ${euros(savings.regional)} | Cuota íntegra total ${euros(total)}`;
    if (!fields.has("estimateDifferential") && !fields.has("estimateMaternity")) return result;
    const { net, payments, differential, appliedWorkDeduction } = calculateIrpfDifferential({
      ...inputs, state: general.state + savings.state, regional: general.regional + savings.regional,
      workDeduction: employment?.deduction ?? 0n
    });
    const balance = differential === 0n ? "Sin diferencia" : differential < 0n
      ? `A devolver ${euros(-differential)}` : `A ingresar ${euros(differential)}`;
    const workEstimate = appliedWorkDeduction ? ` · Deducción por trabajo ${euros(appliedWorkDeduction)}` : "";
    const estimate = `${result} | Cuota líquida ${euros(net)}${workEstimate} · Pagos a cuenta ${euros(payments)} · Cuota diferencial estimada: ${balance}`;
    if (!fields.has("estimateMaternity")) return estimate;
    const { gross, advance, difference } = calculateMaternity({
      ...inputs, maternityIncrease: fields.has("maternityIncrease")
    });
    const final = differential - difference;
    const adjusted = final === 0n ? "Sin diferencia" : final < 0n
      ? `A devolver ${euros(-final)}` : `A ingresar ${euros(final)}`;
    return `${estimate} | Maternidad ${euros(gross)} · Anticipos ${euros(advance)} · Resultado tras maternidad: ${adjusted}`;
  });
  function updateYears() {
    const years = irpf.elements.year;
    const previous = years.value;
    const available = Object.keys(irpfData.autonomicas[irpf.elements.territory.value]).reverse();
    years.replaceChildren(...available.map(year => new Option(year, year)));
    if (available.includes(previous)) years.value = previous;
    document.getElementById("irpf-catalunya-source").hidden = irpf.elements.territory.value !== "catalunya";
    document.getElementById("irpf-minimum-aeat").href = `https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/irpf-${years.value}/c14-adecuacion-impuesto-circunstancias-personales/minimo-autonomico-personal-familiar/cuadro-minimos-personales-familiares-estatal-autonomicos.html`;
    document.getElementById("irpf-ahorro-aeat").href = `https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-ayuda-presentacion/irpf-${years.value}/8-cumplimentacion-irpf/8_4-cuota-integra/8_4_4-gravamen-base-liquidable-ahorro.html`;
    document.getElementById("irpf-aeat").href = `https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-ayuda-presentacion/irpf-${years.value}/8-cumplimentacion-irpf/8_4-cuota-integra/8_4_3-gravamen-base-liquidable-general/8_4_3_2-cuota-integra-autonomica.html`;
  }
  irpf.elements.territory.addEventListener("change", updateYears);
  irpf.elements.year.addEventListener("change", updateYears);
  updateYears();
  function updateIrpfFields() {
    const automatic = irpf.elements.minimumMode.value === "individual";
    const employment = irpf.elements.incomeMode.value === "employment";
    setFieldAvailable(irpf.elements.base, !employment);
    setFieldAvailable(irpf.elements.workGross, employment);
    setFieldAvailable(irpf.elements.workContributions, employment);
    irpf.querySelector("#irpf-employment-note").hidden = !employment;
    irpf.querySelector("#irpf-savings").hidden = employment;
    setFieldAvailable(irpf.elements.savingsBase, !employment);
    setFieldAvailable(irpf.elements.internationalDeduction, !employment);
    setFieldAvailable(irpf.elements.instalments, !employment);
    setFieldAvailable(irpf.elements.minimumAge, automatic);
    for (const name of ["stateMinimum", "regionalMinimum"]) {
      setFieldAvailable(irpf.elements[name], !automatic);
    }
    for (const name of ["stateSavingsMinimum", "regionalSavingsMinimum"]) {
      setFieldAvailable(irpf.elements[name], !automatic && !employment);
    }
    document.getElementById("irpf-minimum-note").hidden = !automatic;
  }
  irpf.elements.minimumMode.addEventListener("change", updateIrpfFields);
  irpf.elements.incomeMode.addEventListener("change", updateIrpfFields);
  updateIrpfFields();

  const isdData = JSON.parse(document.getElementById("isd-data").textContent);
  for (const form of document.querySelectorAll(".isd-form")) {
    const isd = bindCalculation(form, fields => {
      const inputs = {
        ...Object.fromEntries(fields),
        operation: form.dataset.operation,
        publicDocument: fields.has("publicDocument"),
        previousBonus: fields.has("previousBonus"),
        housingDonation: fields.has("housingDonation"),
        consanguineous: fields.has("consanguineous"),
        privateDocumentAllowed: fields.has("privateDocumentAllowed"),
        fundsJustified: fields.has("fundsJustified")
      };
      const fromBase = inputs.mode !== "quota";
      const reductions = inputs.mode === "gross" ? calculateIsdReductions(inputs) : null;
      if (reductions) inputs.liquidBase = formatCents(reductions.liquid);
      const result = fromBase ? calculateIsdFromBase(isdData[inputs.territory], inputs) : calculateIsdBonus(inputs);
      const { eligible, rate, bonus, after } = result;
      const label = eligible ? `Bonificación del ${(rate / 100).toLocaleString("es-ES")} %` : "Sin bonificación con los datos indicados";
      const detail = fromBase
        ? `Cuota íntegra ${euros(result.gross)} · Coeficiente ${(result.coefficient / 10000).toLocaleString("es-ES", {minimumFractionDigits: 4})} · Corrección por salto ${euros(result.edgeAdjustment)} · Cuota tributaria ${euros(result.tax)} | `
        : "";
      const breakdown = reductions
        ? `Reducciones teóricas · Parentesco ${euros(reductions.kinship)} · Edad o discapacidad ${euros(reductions.personal)} · Donación para vivienda ${euros(reductions.housing)} · Vivienda heredada ${euros(reductions.homeInheritance)} · Seguro de vida ${euros(reductions.insurance)} · Otras ${euros(reductions.other)} | Base liquidable ${euros(reductions.liquid)} | `
        : "";
      return `${breakdown}${detail}${label} · Importe bonificado ${euros(bonus)} · Cuota restante ${euros(after)}`;
    });
    function updateIsdMode() {
      const { mode, group, housingDonation, territory, date } = isd.elements;
      const madrid = territory.value === "madrid";
      const andalucia = territory.value === "andalucia";
      const canarias = territory.value === "canarias";
      const castillaLeon = territory.value === "castilla-y-leon";
      const newMadridRules = madrid && date.value >= "2025-07-01";
      const newAndalusiaRules = andalucia && date.value >= "2026-01-01";
      const grossOption = mode.querySelector('option[value="gross"]');
      grossOption.disabled = !canarias;
      if (!canarias && mode.value === "gross") mode.value = "base";
      const gross = mode.value === "gross";
      const inheritance = form.dataset.operation === "herencia";
      date.min = isdCoverageStart[territory.value];
      const panel = form.closest("section");
      for (const note of panel.querySelectorAll("[data-note]")) {
        const visible = {
          [territory.value]: true,
          "madrid-document": madrid && !inheritance,
          "andalucia-document": newAndalusiaRules && !inheritance
        };
        note.hidden = !visible[note.dataset.note];
      }
      form.querySelector("[data-donation-conditions]").hidden = inheritance;
      const availability = {
        liquidBase: mode.value === "base",
        assets: mode.value !== "quota" && !andalucia,
        quota: mode.value === "quota",
        grossBase: gross,
        age: gross && (inheritance || housingDonation.checked),
        disability: gross && inheritance,
        relation: gross && inheritance && group.value === "II",
        otherReductions: gross,
        inheritedHome: gross && inheritance,
        totalHome: gross && inheritance,
        lifeInsurance: gross && inheritance,
        housingDonation: gross && !inheritance,
        previousBonus: canarias && !inheritance,
        publicDocument: !inheritance,
        consanguineous: madrid && !newMadridRules && group.value === "III",
        taxableGift: (madrid || andalucia) && !inheritance,
        privateDocumentAllowed: (newMadridRules || newAndalusiaRules) && !inheritance,
        fundsJustified: !canarias && !inheritance,
        giftedAsset: (andalucia || castillaLeon) && !inheritance
      };
      for (const [name, enabled] of Object.entries(availability)) {
        setFieldAvailable(isd.elements[name], enabled);
      }
    }
    for (const name of ["mode", "group", "housingDonation", "territory", "date"]) {
      isd.elements[name].addEventListener("change", updateIsdMode);
    }
    updateIsdMode();
  }

  for (const form of document.querySelectorAll(".usufruct-form")) {
    const usufruct = bindCalculation(form, fields => {
      const result = calculateUsufruct(Object.fromEntries(fields));
      return `Usufructo (${result.percentage} %) · ${euros(result.usufruct)} | Nuda propiedad (${100 - result.percentage} %) · ${euros(result.bareOwnership)}`;
    });
    const updateUsufructLabel = () => {
      form.querySelector("[data-usufruct-years]").textContent = usufruct.elements.kind.value === "vitalicio"
        ? "Edad del usufructuario al constituirse (años cumplidos)"
        : "Duración en años completos (0 si dura menos de un año)";
    };
    usufruct.elements.kind.addEventListener("change", updateUsufructLabel);
    updateUsufructLabel();
  }
}

if (typeof module !== "undefined") {
  module.exports = { calculateIndividualMinimum, calculateIrpfGeneral, calculateIrpfSavings, calculateIsdBonus, calculateIsdFromBase, calculateMaternity, calculateUsufruct };
}
