(() => {
  "use strict";
  const extras = document.getElementById("budget-extras");
  const inputs = Array.from(extras.querySelectorAll("input"));
  const people = 8;
  const lodging = 291 + 1200;
  const passes = 77 * people;
  const dollars = new Intl.NumberFormat("en-US", {style:"currency", currency:"USD", minimumFractionDigits:0, maximumFractionDigits:2});
  function update() {
    const invalid = inputs.find(input => !input.validity.valid);
    const basis = document.getElementById("budget-basis");
    const each = document.getElementById("budget-each");
    const all = document.getElementById("budget-all");
    if (invalid) {
      each.textContent = all.textContent = "—";
      basis.textContent = "Enter a nonnegative amount with up to two decimal places.";
      return;
    }
    const amount = id => Number(document.getElementById("budget-" + id).value);
    const personal = amount("tickets") + amount("food");
    const added = personal * people + amount("driving");
    const total = lodging + passes + added;
    each.textContent = dollars.format(total / people);
    all.textContent = dollars.format(total);
    basis.textContent = added ? "Lodging, eight day passes and "+dollars.format(added)+" in added group expenses." : "Lodging and eight day passes. Add tickets, meals and driving costs above.";
  }
  extras.hidden = false;
  extras.addEventListener("input",update);
  extras.addEventListener("change",update);
  window.addEventListener("pageshow",update);
  update();
})();
