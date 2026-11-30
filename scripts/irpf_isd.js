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
  internationalDeduction, withholding, instalments, workDeduction = 0n, regionalAutomatic = 0n }) {
  const stateDed = toCents(stateDeductions || "0");
  const regionalDed = toCents(regionalDeductions || "0");
  if (stateDed > state || regionalDed > regional) {
    throw new Error("Comprueba las deducciones. No pueden superar la cuota íntegra de su tramo.");
  }
  const regionalAvailable = regional - regionalDed;
  const appliedRegional = regionalAutomatic < regionalAvailable ? regionalAutomatic : regionalAvailable;
  const net = state - stateDed + regionalAvailable - appliedRegional;
  const international = toCents(internationalDeduction || "0");
  if (international > net) throw new Error("La deducción por doble imposición supera la cuota líquida.");
  const available = net - international;
  const appliedWorkDeduction = workDeduction < available ? workDeduction : available;
  const payments = toCents(withholding || "0") + toCents(instalments || "0");
  return { net, payments, appliedWorkDeduction, appliedRegional, differential: available - appliedWorkDeduction - payments };
}

function calculateCanaryIrpfDeductions({ year, territory, canaryFiling, canaryTaxBase, canaryDeductionAge, canaryDegree,
  canaryMedicalCosts, canaryRentPaid, canarySecondAge, canarySecondDegree, canarySecondMedical, canarySecondRent }) {
  if (territory !== "canarias" || !["2025", "2026"].includes(year)) {
    throw new Error("Estas deducciones se calculan para Canarias en los ejercicios 2025 y 2026.");
  }
  const taxable = toCents(canaryTaxBase);
  const joint = canaryFiling === "joint-single" || canaryFiling === "joint-couple";
  const eligibleIncome = taxable <= (joint ? 6177000n : 4645500n);
  const taxpayers = [[canaryDeductionAge, canaryDegree, canaryMedicalCosts, canaryRentPaid]];
  if (canaryFiling === "joint-couple") {
    taxpayers.push([canarySecondAge, canarySecondDegree, canarySecondMedical, canarySecondRent]);
  }
  let personal = 0n;
  let medical = 0n;
  let totalMedicalCosts = 0n;
  let rent = 0n;
  let jointRent = 0n;
  let lowShare = false;
  for (const [ageValue, disability, expenses, paid] of taxpayers) {
    const age = Number(ageValue);
    const degree = Number(disability);
    if (!ageValue || !Number.isInteger(age) || age < 0 || age > 130
        || disability === "" || !Number.isInteger(degree) || degree < 0 || degree > 100) {
      throw new Error("Introduce la edad y el grado de discapacidad reconocido de cada declarante al devengo.");
    }
    if (eligibleIncome) personal += (age > 65 ? 16000n : 0n) + (degree >= 33 ? 40000n : 0n);
    const medicalCosts = toCents(expenses || "0");
    totalMedicalCosts += medicalCosts;
    const medicalLimit = eligibleIncome ? (age > 65 || degree >= 65 ? 60000n : 50000n) : 15000n;
    const medicalPotential = rateQuota(medicalCosts, 1200);
    medical += medicalPotential < medicalLimit ? medicalPotential : medicalLimit;
    const rentPaid = toCents(paid || "0");
    jointRent += rentPaid;
    if (rentPaid > 0n && rentPaid * 10n <= taxable) lowShare = true;
    if (eligibleIncome && rentPaid * 10n > taxable) {
      const rentLimit = age < 40 || age >= 75 ? 76000n : 74000n;
      const rentPotential = rateQuota(rentPaid, 2400);
      rent += rentPotential < rentLimit ? rentPotential : rentLimit;
    }
  }
  if (joint && eligibleIncome) {
    const potential = rateQuota(totalMedicalCosts, 1200);
    medical = potential < 70000n ? potential : 70000n;
  }
  if (canaryFiling === "joint-couple" && eligibleIncome && lowShare && jointRent * 10n > taxable) {
    throw new Error("El alquiler conjunto supera el 10 %, pero algún firmante no lo supera con su parte. Introduce la deducción por alquiler ya comprobada en Otras deducciones y deja aquí los importes de alquiler en blanco.");
  }
  return { personal, medical, rent, total: personal + medical + rent };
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
  const workAllowance = { "2025": [1657600n, 1827600n, 34000n], "2026": [1709400n, 2004845n, 59089n] }[year];
  let deduction = 0n;
  if (workAllowance) {
    const [fullLimit, upperLimit, maximum] = workAllowance;
    if (gross < upperLimit) deduction = gross <= fullLimit ? maximum : maximum - rateQuota(gross - fullLimit, 2000);
  }
  return { expense, reduction, taxable: net - reduction, deduction };
}

function calculateRentalIncome({ year, rentalContractDate, rentalGross, rentalLimitedCosts, rentalOtherCosts,
  rentalQualifies, rentalScenario, rentalOldRent, rentalNewRent }) {
  if (!rentalContractDate || rentalContractDate > `${year}-12-31`) {
    throw new Error("Revisa la fecha del contrato. Debe ser anterior o igual al último día del ejercicio.");
  }
  const gross = toCents(rentalGross);
  const limited = toCents(rentalLimitedCosts || "0");
  const other = toCents(rentalOtherCosts || "0");
  const deductible = limited < gross ? limited : gross;
  const net = gross - deductible - other;
  let rate = 0;
  if (rentalQualifies && net > 0n) {
    if (rentalContractDate < "2023-05-26") {
      rate = 6000;
    } else {
      rate = { general: 5000, rehabilitacion: 6000, social: 7000, joven: 7000, rebaja: 9000 }[rentalScenario];
      if (!rate) throw new Error("Selecciona el supuesto de reducción aplicable al alquiler.");
      if (rentalScenario === "rebaja") {
        const oldRent = toCents(rentalOldRent || "0");
        const newRent = toCents(rentalNewRent || "0");
        if (oldRent === 0n || newRent === 0n || newRent * 100n >= oldRent * 95n) {
          throw new Error("La renta inicial debe ser más de un 5 % inferior a la renta anterior actualizada.");
        }
      }
    }
  }
  const reduction = rateQuota(net > 0n ? net : 0n, rate);
  return { net, deductible, carry: limited - deductible, reduction, rate, taxable: net > 0n ? net - reduction : 0n };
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

function calculateBusinessValuation({ businessMode, businessFiscalAssets, businessFiscalDebts,
  shareMarket, shareDeclared, companyNetEquity, companyOperatingAssets, companyOperatingDebt }) {
  if (businessMode === "direct") {
    const assets = toCents(businessFiscalAssets);
    const debt = toCents(businessFiscalDebts || "0");
    if (assets === 0n || debt > assets) throw new Error("Revisa el valor fiscal de los activos y sus cargas y deudas deducibles.");
    const net = assets - debt;
    return { net, eligible: net };
  }
  const market = toCents(shareMarket);
  const declared = toCents(shareDeclared || "0");
  const net = market > declared ? market : declared;
  const equity = toCents(companyNetEquity);
  const assets = toCents(companyOperatingAssets);
  const debt = toCents(companyOperatingDebt || "0");
  if (net === 0n || equity === 0n) throw new Error("Introduce un valor de las participaciones y un patrimonio neto positivos.");
  const operatingNet = assets > debt ? assets - debt : 0n;
  const eligibleNet = operatingNet < equity ? operatingNet : equity;
  const eligible = (net * eligibleNet + equity / 2n) / equity;
  return { net, eligible };
}

function calculateIsdReductions({ operation, group, relation, age, disability, grossBase, date,
  otherReductions, housingDonation, publicDocument, inheritedHome, totalHome, lifeInsurance,
  businessBase, businessSecondary, businessEmployee, protectedContribution }) {
  const base = toCents(grossBase);
  const other = toCents(otherReductions || "0");
  const years = Number(age);
  let kinship = 0n;
  let personal = 0n;
  let housing = 0n;
  let homeInheritance = 0n;
  let insurance = 0n;
  let business = 0n;
  let protectedAssets = 0n;
  const businessAmount = toCents(businessBase || "0");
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
      if (!eligibleHome || homePart > total || homePart > base) {
        throw new Error("Comprueba el parentesco y que el valor individual no supere el valor conjunto de la vivienda ni tu base imponible.");
      }
      const cappedTotal = total > 20000000n ? 20000000n : total;
      homeInheritance = (homePart * cappedTotal * 9900n + total * 5000n) / (total * 10000n);
    }
    const insuranceAmount = toCents(lifeInsurance || "0");
    if (insuranceAmount > 0n) {
      if (!["I","II"].includes(group) || homePart + insuranceAmount > base) {
        throw new Error("Comprueba el parentesco y los importes de vivienda y seguro incluidos en tu base imponible.");
      }
      insurance = insuranceAmount > 2315000n ? 2315000n : insuranceAmount;
    }
    if (businessAmount > 0n) {
      const firstGroup = group === "I" || (group === "II" && ["spouse", "child", "descendant"].includes(relation));
      const secondaryGroup = (group === "III" || (group === "II" && relation === "ascendant")) && businessSecondary;
      if (!date || date < "2024-01-01" || (!firstGroup && !secondaryGroup)
          || homePart + insuranceAmount + businessAmount > base) {
        throw new Error("Revisa el parentesco, la fecha y el valor empresarial elegible incluido en la base. Cada bien solo se incluye una vez.");
      }
      business = rateQuota(businessAmount, firstGroup ? 9900 : 9500);
    }
  } else {
    const contribution = toCents(protectedContribution || "0");
    if (housingDonation) {
      const degree = Number(disability ?? "0");
      if (!age || !Number.isInteger(years) || years < 0 || years >= 35 || !Number.isInteger(degree)
          || degree < 0 || degree > 100 || !["I","II"].includes(group) || !publicDocument
          || businessAmount > 0n || contribution > 0n) {
        throw new Error("La simulación de primera vivienda exige una donación dineraria única a un descendiente o adoptado menor de 35 años formalizada en escritura pública.");
      }
      const [cap, rate] = degree >= 65 ? [2644400n, 9500] : degree >= 33 ? [2524200n, 9000] : [2404000n, 8500];
      housing = rateQuota(base < cap ? base : cap, rate);
    }
    const qualifiedBusinessGift = businessEmployee ? group !== "I" : ["I", "II"].includes(group);
    if (businessAmount + contribution > base || (businessAmount > 0n && (!publicDocument || !qualifiedBusinessGift))) {
      throw new Error("Comprueba la escritura, el parentesco y los valores elegibles incluidos en la base imponible.");
    }
    business = rateQuota(businessAmount, businessEmployee ? 5000 : 9500);
    protectedAssets = rateQuota(contribution, 9500);
  }

  const deductions = kinship + personal + housing + homeInheritance + insurance + business + protectedAssets + other;
  const liquid = deductions >= base ? 0n : base - deductions;
  return { kinship, personal, housing, homeInheritance, insurance, other, business, protectedAssets, liquid };
}

const isdCoverageStart = { canarias: "2023-09-06", madrid: "2025-01-01", andalucia: "2025-01-01",
  "castilla-y-leon": "2025-01-01", galicia: "2025-01-01" };

function calculateGaliciaReductions({ group, age, disability, grossBase, assets, otherReductions }) {
  const base = toCents(grossBase);
  const other = toCents(otherReductions || "0");
  const degree = Number(disability);
  if (disability === "" || !Number.isInteger(degree) || degree < 0 || degree > 100) {
    throw new Error("Revisa el grado de discapacidad.");
  }
  let kinship = { II: 100000000n, III: 2500000n, IV: 0n }[group];
  if (group === "I") {
    const years = Number(age);
    if (!age || !Number.isInteger(years) || years < 0 || years >= 21) {
      throw new Error("En el grupo I, indica la edad del descendiente o adoptado menor de 21 años.");
    }
    kinship = BigInt(1000000 + Math.min(5, 21 - years) * 100000) * 100n;
  }
  if (kinship === undefined) throw new Error("Selecciona un grupo de parentesco válido.");
  let personal = 0n;
  if (degree >= 65) {
    personal = ["I", "II"].includes(group) && toCents(assets) <= 300000000n ? base : 30000000n;
  } else if (degree >= 33) {
    personal = 15000000n;
  }
  const deductions = kinship + personal + other;
  return { kinship, personal, other, housing: 0n, homeInheritance: 0n, insurance: 0n,
    liquid: deductions >= base ? 0n : base - deductions };
}

function calculateIsdFromBase(data, inputs) {
  const base = toCents(inputs.liquidBase);
  if (["madrid", "andalucia"].includes(inputs.territory) && inputs.operation === "donacion" && base > toCents(inputs.taxableGift)) {
    throw new Error("La base liquidable de la donación no puede superar su base imponible.");
  }
  const assets = data.coeficientes.length > 1 ? toCents(inputs.assets) : 0n;
  const column = { I: 1, II: 1, III: 2, IV: 3 }[inputs.group];
  if (!column) throw new Error("Selecciona un grupo de parentesco válido.");
  let scale = data.tarifa;
  if (data.tarifa_grupos_i_ii && column === 1) {
    scale = inputs.operation === "donacion" && inputs.publicDocument
      ? data.tarifa_donacion_escritura : data.tarifa_grupos_i_ii;
  }
  const gross = applyScale(base, scale);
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

function calculateIrpfGeneral(data, { territory, year, base, stateMinimum, regionalMinimum, annualities }) {
  const regional = data.autonomicas[territory]?.[year];
  if (!regional) throw new Error("Ejercicio y comunidad fuera de la cobertura verificada.");
  const taxable = toCents(base);
  const stateMin = toCents(stateMinimum);
  const regionalMin = toCents(regionalMinimum);
  if (stateMin > taxable || regionalMin > taxable) {
    throw new Error("La parte del mínimo imputable a la base general no puede superar dicha base.");
  }


  const paid = toCents(annualities || "0");
  const annualityApplied = paid > 0n && paid < taxable;
  const calculate = (scale, minimum) => {
    if (!annualityApplied) return applyScale(taxable, scale) - applyScale(minimum, scale);
    const split = applyScale(paid, scale) + applyScale(taxable - paid, scale);
    const result = split - applyScale(minimum + 198000n, scale);
    return result > 0n ? result : 0n;
  };
  return { state: calculate(data.estatal, stateMin), regional: calculate(regional, regionalMin), annualityApplied };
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
  "castilla-y-leon": calculateCastileLeonIsdBonusRate,
  galicia: ({ operation, group }) => operation === "herencia" && group === "I" ? 9900 : 0 };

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
    if (inputs.canaryFiling?.startsWith("joint-") && (inputs.incomeMode !== "bases" || inputs.minimumMode !== "manual")) {
      throw new Error("Para tributación conjunta, selecciona las bases liquidables e introduce los mínimos que correspondan a la declaración conjunta.");
    }
    const employment = inputs.incomeMode === "employment" ? calculateEmploymentIncome(inputs) : null;
    const rental = inputs.incomeMode === "rental"
      ? calculateRentalIncome({ ...inputs, rentalQualifies: fields.has("rentalQualifies") }) : null;
    if (employment) inputs.base = formatCents(employment.taxable);
    if (rental) inputs.base = formatCents(rental.taxable);
    const automatic = inputs.minimumMode === "individual";
    if (automatic) Object.assign(inputs, calculateIndividualMinimum(irpfData, inputs));
    const general = calculateIrpfGeneral(irpfData, inputs);
    const savings = calculateIrpfSavings(irpfData, inputs);
    const total = general.state + general.regional + savings.state + savings.regional;
    const minimum = automatic ? `Mínimo aplicado · General estatal ${inputs.stateMinimum} € y autonómico ${inputs.regionalMinimum} € · Ahorro estatal ${inputs.stateSavingsMinimum} € y autonómico ${inputs.regionalSavingsMinimum} € | ` : "";
    let income = "";
    if (employment) {
      income = `Salario · Otros gastos ${euros(employment.expense)} · Reducción por trabajo ${euros(employment.reduction)} · Base liquidable general ${euros(employment.taxable)} | `;
    } else if (rental) {
      const signedNet = rental.net < 0n ? `−${euros(-rental.net)}` : euros(rental.net);
      income = `Alquiler · Gastos sujetos a límite deducidos ${euros(rental.deductible)} · Exceso pendiente ${euros(rental.carry)} · Rendimiento neto ${signedNet} · Reducción ${rental.rate / 100} % (${euros(rental.reduction)}) · Base liquidable general ${euros(rental.taxable)} | `;
    }
    const annualities = !inputs.annualities || toCents(inputs.annualities) === 0n ? "" : general.annualityApplied
      ? "Anualidades por alimentos · Base general gravada por separado según los arts. 64 y 75 | "
      : "Anualidades por alimentos · Se aplica la escala ordinaria porque el importe alcanza o supera la base liquidable general | ";
    const result = `${income}${minimum}${annualities}Base general · Estatal ${euros(general.state)} · Autonómica ${euros(general.regional)} | Ahorro · Estatal ${euros(savings.state)} · Autonómica ${euros(savings.regional)} | Cuota íntegra total ${euros(total)}`;
    const canaryDeductions = fields.has("useCanaryDeductions") ? calculateCanaryIrpfDeductions(inputs) : null;
    if (!fields.has("estimateDifferential") && !fields.has("estimateMaternity") && !canaryDeductions) return result;
    const { net, payments, differential, appliedWorkDeduction, appliedRegional } = calculateIrpfDifferential({
      ...inputs, state: general.state + savings.state, regional: general.regional + savings.regional,
      workDeduction: employment?.deduction ?? 0n, regionalAutomatic: canaryDeductions?.total ?? 0n
    });
    const balance = differential === 0n ? "Sin diferencia" : differential < 0n
      ? `A devolver ${euros(-differential)}` : `A ingresar ${euros(differential)}`;
    const workEstimate = appliedWorkDeduction ? ` · Deducción por trabajo ${euros(appliedWorkDeduction)}` : "";
    const canaryDetail = canaryDeductions ? ` | Deducciones canarias · Edad y discapacidad ${euros(canaryDeductions.personal)} · Gastos sanitarios ${euros(canaryDeductions.medical)} · Alquiler ${euros(canaryDeductions.rent)} · Total aplicado ${euros(appliedRegional)}` : "";
    const estimate = `${result}${canaryDetail} | Cuota líquida ${euros(net)}${workEstimate} · Pagos a cuenta ${euros(payments)} · Cuota diferencial estimada: ${balance}`;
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
    const estimate = years.value === "2026";
    document.getElementById("irpf-catalunya-source").hidden = irpf.elements.territory.value !== "catalunya";
    document.getElementById("irpf-2026-note").hidden = !estimate;
    const canaryLaw = "https://www.boe.es/buscar/act.php?id=BOC-j-2009-90008";
    const taxLaw = "https://www.boe.es/buscar/act.php?id=BOE-A-2006-20764";
    document.getElementById("irpf-minimum-aeat").href = estimate ? canaryLaw : `https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/irpf-${years.value}/c14-adecuacion-impuesto-circunstancias-personales/minimo-autonomico-personal-familiar/cuadro-minimos-personales-familiares-estatal-autonomicos.html`;
    document.getElementById("irpf-ahorro-aeat").href = estimate ? `${taxLaw}#a66` : `https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-ayuda-presentacion/irpf-${years.value}/8-cumplimentacion-irpf/8_4-cuota-integra/8_4_4-gravamen-base-liquidable-ahorro.html`;
    document.getElementById("irpf-aeat").href = estimate ? canaryLaw : `https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-ayuda-presentacion/irpf-${years.value}/8-cumplimentacion-irpf/8_4-cuota-integra/8_4_3-gravamen-base-liquidable-general/8_4_3_2-cuota-integra-autonomica.html`;
    irpf.elements.rentalContractDate.max = `${years.value}-12-31`;
  }
  irpf.elements.territory.addEventListener("change", updateYears);
  irpf.elements.year.addEventListener("change", updateYears);
  updateYears();
  function updateIrpfFields() {
    const automatic = irpf.elements.minimumMode.value === "individual";
    const employment = irpf.elements.incomeMode.value === "employment";
    const rental = irpf.elements.incomeMode.value === "rental";
    setFieldAvailable(irpf.elements.base, !employment && !rental);
    setFieldAvailable(irpf.elements.workGross, employment);
    setFieldAvailable(irpf.elements.workContributions, employment);
    irpf.querySelector("#irpf-employment-note").hidden = !employment;
    const rentalFields = irpf.querySelector("#irpf-rental");
    rentalFields.hidden = !rental;
    rentalFields.disabled = !rental;
    const { rentalContractDate, rentalQualifies, rentalScenario, rentalOldRent, rentalNewRent } = irpf.elements;
    const newContract = rental && rentalQualifies.checked && rentalContractDate.value >= "2023-05-26";
    setFieldAvailable(rentalScenario, newContract);
    const reducedRent = newContract && rentalScenario.value === "rebaja";
    setFieldAvailable(rentalOldRent, reducedRent);
    setFieldAvailable(rentalNewRent, reducedRent);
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
    setFieldAvailable(irpf.elements.annualities, irpf.elements.useAnnualities.checked);
    const canary = irpf.elements.territory.value === "canarias" && ["2025", "2026"].includes(irpf.elements.year.value);
    const canaryToggle = irpf.elements.useCanaryDeductions;
    const canaryFields = irpf.querySelector("#canary-deduction-fields");
    irpf.querySelector("#canary-irpf-deductions").hidden = !canary;
    canaryToggle.disabled = !canary;
    canaryFields.hidden = !canary || !canaryToggle.checked;
    canaryFields.disabled = canaryFields.hidden;
    const filing = irpf.elements.canaryFiling.value;
    irpf.querySelector("#canary-joint-note").hidden = canaryFields.hidden || !filing.startsWith("joint-");
    const spouse = irpf.querySelector("#canary-spouse-deductions");
    spouse.hidden = canaryFields.hidden || filing !== "joint-couple";
    spouse.disabled = spouse.hidden;
  }
  irpf.elements.minimumMode.addEventListener("change", updateIrpfFields);
  irpf.elements.incomeMode.addEventListener("change", updateIrpfFields);
  for (const name of ["territory", "year", "rentalContractDate", "rentalQualifies", "rentalScenario", "useAnnualities", "useCanaryDeductions", "canaryFiling"]) {
    irpf.elements[name].addEventListener("change", updateIrpfFields);
  }
  updateIrpfFields();

  const isdData = JSON.parse(document.getElementById("isd-data").textContent);
  for (const form of document.querySelectorAll(".isd-form")) {
    const isd = bindCalculation(form, fields => {
      const inputs = {
        ...Object.fromEntries(fields),
        operation: form.dataset.operation,
        publicDocument: fields.has("publicDocument"),
        businessSecondary: fields.has("businessSecondary"),
        businessEmployee: fields.has("businessEmployee"),
        previousBonus: fields.has("previousBonus"),
        housingDonation: fields.has("housingDonation"),
        consanguineous: fields.has("consanguineous"),
        privateDocumentAllowed: fields.has("privateDocumentAllowed"),
        fundsJustified: fields.has("fundsJustified")
      };
      const fromBase = inputs.mode !== "quota";
      const galicia = inputs.territory === "galicia";
      const detailedBusiness = inputs.businessMode === "direct" || inputs.businessMode === "shares";
      const businessValuation = detailedBusiness ? calculateBusinessValuation(inputs) : null;
      if (businessValuation) {
        if (!fields.has("businessEligibility") || (inputs.operation !== "herencia" && !inputs.publicDocument)) {
          throw new Error("Confirma los requisitos de la reducción empresarial y, para una donación, su formalización en escritura pública.");
        }
        const remainingBase = toCents(inputs.grossBase);
        const specifiedOtherAssets = toCents(inputs.inheritedHome || "0") + toCents(inputs.lifeInsurance || "0")
          + toCents(inputs.protectedContribution || "0");
        if (specifiedOtherAssets > remainingBase) {
          throw new Error("La vivienda, el seguro o la aportación al patrimonio protegido deben estar incluidos en la base imponible del resto de los bienes.");
        }
        inputs.grossBase = formatCents(remainingBase + businessValuation.net);
        inputs.businessBase = formatCents(businessValuation.eligible);
      }
      const reductions = inputs.mode === "gross"
        ? (galicia ? calculateGaliciaReductions(inputs) : calculateIsdReductions(inputs)) : null;
      if (reductions) inputs.liquidBase = formatCents(reductions.liquid);
      const result = fromBase ? calculateIsdFromBase(isdData[inputs.territory], inputs) : calculateIsdBonus(inputs);
      const { eligible, rate, bonus, after } = result;
      const benefit = galicia ? "Deducción" : "Bonificación";
      const label = eligible ? `${benefit} del ${(rate / 100).toLocaleString("es-ES")} %` : `Sin ${benefit.toLowerCase()} en cuota con los datos indicados`;
      const detail = fromBase
        ? `Cuota íntegra ${euros(result.gross)} · Coeficiente ${(result.coefficient / 10000).toLocaleString("es-ES", {minimumFractionDigits: 4})} · Corrección por salto ${euros(result.edgeAdjustment)} · Cuota tributaria ${euros(result.tax)} | `
        : "";
      const assetReductions = `${reductions?.business ? ` · Empresa o participaciones ${euros(reductions.business)}` : ""}${reductions?.protectedAssets ? ` · Patrimonio protegido ${euros(reductions.protectedAssets)}` : ""}`;
      const valuation = businessValuation
        ? `Valor neto transmitido ${euros(businessValuation.net)} · Parte elegible para la reducción ${euros(businessValuation.eligible)} · Base imponible total ${euros(toCents(inputs.grossBase))} | `
        : "";
      const breakdown = reductions
        ? `Reducciones teóricas · Parentesco ${euros(reductions.kinship)} · Edad o discapacidad ${euros(reductions.personal)} · Donación para vivienda ${euros(reductions.housing)} · Vivienda heredada ${euros(reductions.homeInheritance)} · Seguro de vida ${euros(reductions.insurance)}${assetReductions} · Otras ${euros(reductions.other)} | Base liquidable ${euros(reductions.liquid)} | `
        : "";
      return `${valuation}${breakdown}${detail}${label} · ${benefit} aplicada ${euros(bonus)} · Cuota restante ${euros(after)}`;
    });
    function updateIsdMode() {
      const { mode, group, housingDonation, territory, date } = isd.elements;
      const madrid = territory.value === "madrid";
      const andalucia = territory.value === "andalucia";
      const canarias = territory.value === "canarias";
      const castillaLeon = territory.value === "castilla-y-leon";
      const galicia = territory.value === "galicia";
      const inheritance = form.dataset.operation === "herencia";
      const newMadridRules = madrid && date.value >= "2025-07-01";
      const newAndalusiaRules = andalucia && date.value >= "2026-01-01";
      const grossOption = mode.querySelector('option[value="gross"]');
      grossOption.disabled = !(canarias || (galicia && inheritance));
      if (grossOption.disabled && mode.value === "gross") mode.value = "base";
      const gross = mode.value === "gross";
      const showBusiness = canarias && gross && (inheritance ? date.value >= "2024-01-01" : !housingDonation.checked);
      const businessMode = showBusiness ? isd.elements.businessMode.value : "manual";
      const directBusiness = businessMode === "direct";
      const companyShares = businessMode === "shares";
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
      form.querySelector("[data-public-document-label]").textContent = galicia || directBusiness || companyShares
        ? "La donación se formalizó en escritura pública."
        : "La donación se formalizó en documento público y cumple los requisitos de formalización aplicables.";
      form.querySelector("[data-gross-base-label]").textContent = directBusiness || companyShares
        ? "Base imponible individual del resto de los bienes y derechos (0,00 € si solo se transmite la empresa o las participaciones)"
        : "Base imponible individual antes de reducciones";
      form.querySelector("[data-business-note]").textContent = inheritance
        ? "Introduce el valor neto de la empresa o la parte de las participaciones no cotizadas que corresponde a activos afectos, si cumple los artículos 22 o 22 bis. Incluye solo el importe que ya figura en la base imponible y cuya elegibilidad has comprobado."
        : "Introduce el valor neto empresarial o la parte elegible de las participaciones no cotizadas. Comprueba los requisitos de los artículos 26 o 26 bis para la reducción familiar del 95 % o la reducción del 50 % por vinculación laboral o profesional.";
      const availability = {
        liquidBase: mode.value === "base",
        assets: mode.value !== "quota" && !andalucia,
        quota: mode.value === "quota",
        grossBase: gross,
        age: gross && (galicia ? group.value === "I" : inheritance || housingDonation.checked),
        disability: gross && (inheritance || (canarias && housingDonation.checked)),
        relation: canarias && gross && inheritance && group.value === "II",
        otherReductions: gross,
        inheritedHome: canarias && gross && inheritance,
        totalHome: canarias && gross && inheritance,
        lifeInsurance: canarias && gross && inheritance,
        businessMode: showBusiness,
        businessBase: showBusiness && businessMode === "manual",
        businessFiscalAssets: directBusiness,
        businessFiscalDebts: directBusiness,
        shareMarket: companyShares,
        shareDeclared: companyShares,
        companyNetEquity: companyShares,
        companyOperatingAssets: companyShares,
        companyOperatingDebt: companyShares,
        businessEligibility: directBusiness || companyShares,
        businessEmployee: showBusiness && !inheritance && group.value !== "I",
        businessSecondary: showBusiness && inheritance && (group.value === "III" || (group.value === "II" && isd.elements.relation.value === "ascendant")),
        protectedContribution: canarias && gross && !inheritance && !housingDonation.checked,
        housingDonation: gross && !inheritance,
        previousBonus: canarias && !inheritance,
        publicDocument: !inheritance,
        consanguineous: madrid && !newMadridRules && group.value === "III",
        taxableGift: (madrid || andalucia) && !inheritance,
        privateDocumentAllowed: (newMadridRules || newAndalusiaRules) && !inheritance,
        fundsJustified: (madrid || andalucia || castillaLeon) && !inheritance,
        giftedAsset: (andalucia || castillaLeon) && !inheritance
      };
      for (const [name, enabled] of Object.entries(availability)) {
        setFieldAvailable(isd.elements[name], enabled);
      }
    }
    for (const name of ["mode", "group", "housingDonation", "territory", "date", "relation", "businessMode"]) {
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
