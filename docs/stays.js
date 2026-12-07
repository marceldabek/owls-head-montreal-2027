(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const money = new Intl.NumberFormat("en-US", {style: "currency", currency: "USD", maximumFractionDigits: 0});
  const shortDate = new Intl.DateTimeFormat("en-US", {month: "short", day: "numeric", timeZone: "UTC"});
  const picked = new Set();

  function element(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  }

  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS(svg.namespaceURI, "use");
    use.setAttribute("href", "#i-" + name);
    svg.append(use);
    return svg;
  }

  function button(label, className, onClick) {
    const node = element("button", className, label);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  }

  function galleryFor(stay) {
    const figure = element("figure");
    const track = element("div", "gallery");
    track.id = "gallery-" + stay.id;
    track.tabIndex = 0;
    track.setAttribute("role", "group");
    track.setAttribute("aria-label", stay.name + " listing photos. Swipe or use the left and right arrow keys.");
    for (const photo of stay.photos) {
      const img = new Image();
      img.alt = stay.name + " — " + photo.alt;
      img.width = photo.width;
      img.height = photo.height;
      img.loading = "lazy";
      img.decoding = "async";
      img.src = photo.src;
      track.append(img);
    }
    const bar = element("figcaption", "gallery-bar");
    const count = element("output");
    count.setAttribute("aria-live", "off");
    const previous = button("Prev", "", () => move(-1));
    const next = button("Next", "", () => move(1));
    previous.setAttribute("aria-label", "Previous photo of " + stay.name);
    next.setAttribute("aria-label", "Next photo of " + stay.name);
    for (const control of [previous, next]) control.setAttribute("aria-controls", track.id);
    const current = () => Math.round(track.scrollLeft / (track.clientWidth || 1));
    function move(direction) {
      const position = Math.max(0, Math.min(stay.photos.length - 1, current() + direction));
      const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
      track.scrollTo({left: position * track.clientWidth, behavior});
    }
    function update() {
      const index = Math.min(stay.photos.length - 1, Math.max(0, current()));
      count.textContent = (index + 1) + " / " + stay.photos.length + " · " + stay.photos[index].alt;
      previous.disabled = index === 0;
      next.disabled = index === stay.photos.length - 1;
    }
    track.addEventListener("scroll", update, {passive:true});
    track.addEventListener("keydown", event => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        move(event.key === "ArrowLeft" ? -1 : 1);
      }
    });
    bar.append(count, previous, next);
    figure.append(track, bar);
    update();
    return figure;
  }

  function dateRange(quote) {
    return shortDate.format(new Date(quote.checkIn)) + "–" + Number(quote.checkOut.slice(-2));
  }

  function listing(stay, syncPicks) {
    const card = element("article", "stay-card");
    const body = element("div", "stay-body");
    const meta = element("p", "stay-date", stay.locality + " · " + dateRange(stay));
    const title = element("h3", "", stay.name);
    const amenities = element("p", "amenities", stay.bedrooms + " bedrooms · " + stay.beds + " beds · " + stay.baths + " baths");
    const price = element("div", "stay-price");
    price.append(element("b", "", money.format(stay.totalUsd)), " for " + (stay.nights === 1 ? "one night" : "two nights") + " · " + money.format(stay.perPersonUsd) + " each");
    const actions = element("div", "stay-actions");
    const link = element("a", "", "View on Airbnb");
    link.href = stay.listingUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label", "View " + stay.name + " on Airbnb for eight adults");
    const pick = button("", "pick-stay", () => {
      if (picked.has(stay.id)) picked.delete(stay.id); else picked.add(stay.id);
      syncPicks();
    });
    pick.dataset.stay = stay.id;
    pick.append(icon("bookmark"), element("span", "", "Pick stay"));
    actions.append(link, pick);
    body.append(meta, title, amenities, element("p", "", stay.feature + "."), element("p", "stay-note", stay.note), price, actions);
    card.append(galleryFor(stay), body);
    return card;
  }

  function buildPicks(data) {
    const panel = byId("pick-controls");
    function fieldset(label, className) {
      const field = element("fieldset");
      field.append(element("legend", "", label));
      const group = element("div", className);
      field.append(group);
      panel.append(field);
      return group;
    }
    const selectedStays = fieldset("Stays", "picked-stays");
    const groups = [["Availability", "availability", "radio"], ["Thursday afternoon", "skiDays", "radio"], ["Activities", "activities", "checkbox"]];
    for (const [label, id, type] of groups) {
      const choices = fieldset(label, "choices");
      for (const option of data.picks[id]) {
        const wrapper = element("label", "choice");
        const input = element("input");
        input.type = type;
        input.name = id;
        input.value = option;
        wrapper.append(input, option);
        choices.append(wrapper);
      }
    }
    const actions = element("div", "pick-actions");
    const status = element("p", "pick-status");
    status.setAttribute("role", "status");
    const text = element("textarea", "copy-field");
    text.hidden = true;
    text.readOnly = true;
    text.rows = 4;
    text.setAttribute("aria-label", "Group chat text to copy");

    function resetMessage() {
      status.textContent = "";
      text.hidden = true;
    }
    function sync() {
      resetMessage();
      selectedStays.replaceChildren();
      if (!picked.size) {
        const prompt = element("p");
        const link = element("a", "", "Choose a stay");
        link.href = "#stays";
        prompt.append(link, " from the lodging cards.");
        selectedStays.append(prompt);
      }
      for (const stay of data.stays) {
        const selected = picked.has(stay.id);
        const control = document.querySelector('[data-stay="' + stay.id + '"]');
        control.setAttribute("aria-pressed", String(selected));
        control.setAttribute("aria-label", (selected ? "Remove " : "Pick ") + stay.name);
        control.querySelector("span").textContent = selected ? "Picked" : "Pick stay";
        if (!selected) continue;
        const remove = button(stay.name + " ×", "", () => {
          picked.delete(stay.id);
          sync();
          (selectedStays.querySelector("button, a") || control).focus();
        });
        remove.setAttribute("aria-label", "Remove " + stay.name);
        selectedStays.append(remove);
      }
    }
    const copy = button("Copy my picks", "action", async () => {
      resetMessage();
      const availability = panel.querySelector('input[name="availability"]:checked')?.value;
      const skiDays = panel.querySelector('input[name="skiDays"]:checked')?.value;
      const activities = Array.from(panel.querySelectorAll('input[name="activities"]:checked'), input => input.value);
      const names = data.stays.filter(stay => picked.has(stay.id)).map(stay => stay.name);
      if (!availability && !skiDays && !activities.length && !names.length) {
        status.textContent = "Choose a stay, activity or availability first.";
        return;
      }
      const lines = ["Owl’s Head & Montréal"];
      if (availability) lines.push("Availability — " + availability);
      if (skiDays) lines.push("Thursday — " + skiDays);
      if (names.length) lines.push("Stays — " + names.join(", "));
      if (activities.length) lines.push("Activities — " + activities.join(", "));
      const message = lines.join("\n");
      try {
        await navigator.clipboard.writeText(message);
        status.textContent = "Copied. Paste your picks into the group chat.";
      } catch {
        text.value = message;
        text.hidden = false;
        text.focus();
        text.select();
        status.textContent = "Copy the selected text for your group chat.";
      }
    });
    copy.prepend(icon("copy"));
    const clear = button("Clear", "plain", () => {
      picked.clear();
      panel.querySelectorAll("input").forEach(input => {input.checked = false;});
      sync();
      status.textContent = "Picks cleared.";
    });
    panel.addEventListener("change", resetMessage);
    actions.append(copy, clear);
    panel.append(actions, status, text);
    return sync;
  }

  async function loadStays() {
    const response = await fetch("data/stays.json");
    if (!response.ok) throw Error("Listing data unavailable");
    const data = await response.json();
    const sync = buildPicks(data);
    byId("stay-cards").append(...data.stays.map(stay => listing(stay, sync)));
    sync();
    const costs = byId("trip-costs");
    costs.append(element("h3", "", "All three nights per person"));
    for (const combo of data.combinations) {
      const first = data.stays.find(stay => stay.id === combo.stayIds[0]);
      const price = element("div", "price");
      price.append(element("strong", "", money.format(combo.perPersonUsd)), "with " + first.locality,
        element("small", "", money.format(combo.totalUsd) + " for eight, including Le Moyne"));
      costs.append(price);
    }
  }
  loadStays().catch(() => {
    byId("stay-cards").textContent = "The listing cards could not load. Reload this page to try again.";
  });
})();
