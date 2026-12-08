for (const picker of document.querySelectorAll(".stay-picker")) {
  const stays = window.tripStays;
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Choose a saved apartment");
  for (const stay of stays) select.add(new Option(stay.area + " · " + stay.title + " · $" + stay.price.toLocaleString("en-US"), stay.id));
  const listing = document.createElement("div");
  listing.innerHTML = '<div class="stay-frame"><img loading="lazy" alt=""><button type="button" class="gallery-arrow prev" aria-label="Previous apartment photo">‹</button><button type="button" class="gallery-arrow next" aria-label="Next apartment photo">›</button><span class="photo-count"></span></div><h3></h3><p class="stay-rooms"></p><p class="stay-description"></p><p class="stay-price"></p><details class="sleeping"><summary>Sleeping arrangements</summary><p></p></details><details class="amenities"><summary>Amenities</summary><p></p></details><a class="stay-link" target="_blank" rel="noopener">View dates, policies and reviews on Airbnb</a>';
  picker.append(select, listing);
  let stay, index;
  function showPhoto() {
    const img = listing.querySelector("img");
    img.src = "assets/stays/" + stay.id + "/" + (index + 1) + ".jpg";
    img.alt = stay.title + " · " + (stay.photos[index] || "listing photo " + (index + 1));
    listing.querySelector(".photo-count").textContent = (index + 1) + " / " + stay.photos.length;
  }
  function showStay() {
    stay = stays[select.selectedIndex];
    index = 0;
    listing.querySelector("h3").textContent = stay.title;
    listing.querySelector(".stay-rooms").textContent = stay.rooms + " · ★ " + stay.rating + " (" + stay.reviews + " reviews)";
    listing.querySelector(".stay-description").textContent = stay.description + (stay.host ? " Hosted by " + stay.host + "." : "");
    listing.querySelector(".stay-price").textContent = "$" + stay.price.toLocaleString("en-US") + " for two nights · $" + (stay.price / 8).toFixed(2) + " per person" + (stay.original ? " (originally $" + stay.original.toLocaleString("en-US") + " total)" : "");
    listing.querySelectorAll("details").forEach(detail => detail.open = false);
    listing.querySelector(".sleeping p").textContent = stay.sleep || stay.rooms;
    listing.querySelector(".amenities p").textContent = stay.amenities.join(" · ");
    listing.querySelector("a").href = "https://www.airbnb.com/rooms/" + stay.id + "?adults=8&check_in=2027-01-15&check_out=2027-01-17";
    showPhoto();
  }
  select.addEventListener("change", () => {
    showStay();
    document.querySelectorAll(".map-pin[data-id^=stay-]").forEach(pin => pin.classList.toggle("chosen-stay",pin.dataset.id === "stay-"+stay.id));
  });
  for (const [direction, delta] of [["prev",-1],["next",1]]) {
    listing.querySelector("." + direction).addEventListener("click", () => {
      index = (index + delta + stay.photos.length) % stay.photos.length;
      showPhoto();
    });
  }
  showStay();
}
