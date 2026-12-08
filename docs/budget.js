(() => {
  "use strict";
  const extras = document.getElementById("budget-extras");
  const inputs = Array.from(extras.querySelectorAll("input"));
  const taxis = document.getElementById("budget-taxis");
  const museumTicket = document.getElementById("budget-museum-ticket");
  const museumParking = document.getElementById("budget-museum-parking");
  const basis = document.getElementById("budget-basis");
  const defaultBasis = basis.textContent;
  const people = 8;
  const usdPerCanadianDollar = 0.75;
  const cityLodging = 1200;
  let mountainStay = window.tripStayGroups.mountain.stays[0];
  const passes = 77 * people;
  const dollars = new Intl.NumberFormat("en-US", {style:"currency", currency:"USD", minimumFractionDigits:0, maximumFractionDigits:2});
  function showExpense(id, total, valid) {
    document.getElementById(id + "-each").textContent = valid ? dollars.format(total / people) : "—";
    document.getElementById(id + "-all").textContent = valid ? dollars.format(total) : "—";
  }
  function update() {
    const invalid = inputs.find(input => !input.validity.valid);
    const each = document.getElementById("budget-each");
    const all = document.getElementById("budget-all");
    const taxiTotal = Number(taxis.value);
    const museumTotal = (Number(museumTicket.value) * people + Number(museumParking.value)) * usdPerCanadianDollar;
    const lodging = mountainStay.price + cityLodging;
    document.getElementById("mountain-name").textContent = mountainStay.title;
    showExpense("mountain", mountainStay.price, true);
    showExpense("lodging", lodging, true);
    showExpense("taxi", taxiTotal, taxis.validity.valid);
    showExpense("museum", museumTotal, museumTicket.validity.valid && museumParking.validity.valid);
    if (invalid) {
      each.textContent = all.textContent = "—";
      basis.textContent = "Enter a nonnegative amount with up to two decimal places.";
      return;
    }
    const amount = id => Number(document.getElementById("budget-" + id).value);
    const personal = amount("tickets") + amount("food");
    const added = personal * people + amount("driving");
    const total = lodging + passes + taxiTotal + museumTotal + added;
    each.textContent = dollars.format(total / people);
    all.textContent = dollars.format(total);
    basis.textContent = added ? "Includes the expenses above and "+dollars.format(added)+" in other trip costs." : defaultBasis;
  }
  extras.hidden = false;
  extras.addEventListener("input",update);
  extras.addEventListener("change",update);
  document.addEventListener("staychange", event => {
    if (event.detail.group === "mountain") {
      mountainStay = event.detail.stay;
      update();
    }
  });
  window.addEventListener("pageshow",update);
  update();
})();
