function tripStayPhoto(stay, index) {
  const photo = stay.photos[index];
  if (typeof photo === "object") return photo;
  const cover = (stay.coverPhoto || 1) - 1;
  return {
    file: `assets/stays/${stay.id}/${index + 1}.jpg`,
    alt: (index === cover && stay.coverAlt) || photo || `${stay.title}, photo ${index + 1}`
  };
}

(() => {
  const guests = 8;
  const totalPrice = new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", maximumFractionDigits: 0
  });
  const guestPrice = new Intl.NumberFormat("en-US", {style: "currency", currency: "USD"});

  function createPicker(picker, period, chooseStay) {
    const group = picker.closest(".step").id + "-lodging";
    const duration = period.nights === 1 ? "one night" : "two nights";
    picker.innerHTML = `
      <fieldset class="stay-options">
        <legend class="sr-only">Choose a stay for ${duration}</legend>
        <div class="stay-list-heading" aria-hidden="true">
          <span>Saved on Airbnb</span><span>${period.nights === 1 ? "One-night" : "Two-night"} total</span>
        </div>
      </fieldset>
      ${period.priceNote ? `<p class="stay-review">${period.priceNote}</p>` : ""}
      <div class="stay-actions">
        <button type="button" class="stay-photos" aria-haspopup="dialog" aria-controls="photo-viewer"></button>
        <a class="action stay-link" target="_blank" rel="noopener">View on Airbnb <span aria-hidden="true">↗</span></a>
      </div>
      <button type="button" class="stay-details-toggle" aria-expanded="false" aria-controls="${group}-details">Stay details</button>
      <div class="stay-details" id="${group}-details" hidden>
        <h3></h3>
        <p class="stay-review"></p>
        <p class="stay-rooms"></p>
        <p class="stay-description"></p>
        <p class="stay-description stay-drive" hidden></p>
        <p class="stay-original" hidden></p>
        <details class="sleeping"><summary>Sleeping arrangements</summary><dl></dl></details>
        <details class="amenities"><summary>Amenities</summary><ul></ul></details>
      </div>`;

    const options = picker.querySelector("fieldset");
    for (const stay of period.stays) {
      const label = document.createElement("label");
      label.className = "stay-option";
      label.innerHTML = `
        <span class="stay-thumb"><img alt="" loading="lazy"><input type="radio"></span>
        <span class="stay-name"><strong></strong><small></small></span>
        <span class="stay-cost"><strong></strong><small></small></span>`;
      const radio = label.querySelector("input");
      const total = (Number.isInteger(stay.price) ? totalPrice : guestPrice).format(stay.price);
      const perGuest = guestPrice.format(stay.price / guests);
      radio.name = group;
      radio.value = stay.id;
      radio.setAttribute("aria-label", `${stay.title}, ${stay.area}, ${total} for ${duration}, ${perGuest} per guest`);
      radio.addEventListener("change", () => chooseStay(stay));
      label.querySelector("img").src = tripStayPhoto(stay, (stay.coverPhoto || 1) - 1).file;
      label.querySelector(".stay-name strong").textContent = stay.title;
      label.querySelector(".stay-name small").textContent = stay.area;
      label.querySelector(".stay-cost strong").textContent = total;
      label.querySelector(".stay-cost small").textContent = perGuest + " each";
      options.append(label);
    }

    const panel = picker.querySelector(".stay-details");
    const toggle = picker.querySelector(".stay-details-toggle");
    const link = picker.querySelector(".stay-link");
    const photos = picker.querySelector(".stay-photos");
    photos.addEventListener("click", () => photos.dispatchEvent(new Event("stayphotos", {bubbles: true})));
    toggle.addEventListener("click", () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute("aria-expanded", String(!panel.hidden));
    });

    return function showStay(stay) {
      for (const radio of options.querySelectorAll("input")) radio.checked = radio.value === stay.id;
      toggle.setAttribute("aria-label", "Stay details for " + stay.title);
      link.href = `https://www.airbnb.com/rooms/${stay.id}?adults=${guests}&check_in=${period.checkIn}&check_out=${period.checkOut}&currency=USD`;
      link.setAttribute("aria-label", `View ${stay.title} on Airbnb (opens in a new tab)`);
      panel.querySelector("h3").textContent = stay.title;
      panel.querySelector(".stay-review").textContent = `★ ${stay.rating} (${stay.reviews} reviews)` + (stay.host ? " · Hosted by " + stay.host : "");
      panel.querySelector(".stay-rooms").textContent = stay.rooms;
      panel.querySelector(".stay-description").textContent = stay.description;
      const drive = panel.querySelector(".stay-drive");
      drive.hidden = !stay.drive;
      drive.textContent = stay.drive || "";
      photos.textContent = `View all ${stay.photos.length} photos`;
      photos.setAttribute("aria-label", `View all ${stay.photos.length} photos of ${stay.title}`);
      const original = panel.querySelector(".stay-original");
      original.hidden = !stay.original;
      original.textContent = stay.original ? `Originally ${totalPrice.format(stay.original)} for ${duration}.` : "";

      const rooms = panel.querySelector(".sleeping dl");
      rooms.replaceChildren();
      const arrangements = Array.isArray(stay.sleep) ? stay.sleep : [["Listing summary", stay.sleep || stay.rooms]];
      for (const [room, beds] of arrangements) {
        const label = document.createElement("dt");
        label.textContent = room;
        const value = document.createElement("dd");
        value.textContent = beds;
        rooms.append(label, value);
      }
      panel.querySelector(".amenities ul").replaceChildren(...stay.amenities.map(amenity => {
        const item = document.createElement("li");
        item.textContent = amenity;
        return item;
      }));
    };
  }

  for (const [key, period] of Object.entries(window.tripStayGroups)) {
    const elements = document.querySelectorAll(`[data-stay-group="${key}"] .stay-picker`);
    const pickers = Array.from(elements, picker => createPicker(picker, period, chooseStay));
    function chooseStay(stay) {
      for (const showStay of pickers) showStay(stay);
      document.dispatchEvent(new CustomEvent("staychange", {detail: {group: key, stay}}));
    }
    chooseStay(period.stays[0]);
  }
})();
