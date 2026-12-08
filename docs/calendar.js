(() => {
  const calendar = document.querySelector(".calendar");
  const firstHour = 4;
  const hoursShown = 24 - firstHour;
  const minutesShown = hoursShown * 60;

  function minutesAfterMidnight(time) {
    const [, hour, minute, period] = /^(\d+)(?::(\d+))?([ap])$/.exec(time);
    return ((Number(hour) % 12) + (period === "p" ? 12 : 0)) * 60 + Number(minute || 0);
  }

  const axis = document.createElement("div");
  axis.className = "calendar-axis";
  axis.setAttribute("aria-hidden", "true");
  const ticks = document.createElement("div");
  ticks.className = "hours";
  axis.append(ticks);
  for (let hour = firstHour; hour <= 24; hour += 2) {
    const tick = document.createElement("span");
    tick.style.top = (hour - firstHour) / hoursShown * 100 + "%";
    tick.textContent = (hour % 12 || 12) + (hour >= 12 && hour < 24 ? " PM" : " AM");
    ticks.append(tick);
  }
  calendar.prepend(axis);

  const dialog = document.getElementById("calendar-event");
  for (const event of calendar.querySelectorAll("article")) {
    const time = event.querySelector("time");
    const title = event.querySelector("strong");
    const note = event.querySelector("small")?.textContent || "";
    const day = event.closest("section").querySelector(".head").textContent;
    const [start, end] = time.textContent.split("–").map(minutesAfterMidnight);
    const duration = (end || 24 * 60) - start;
    event.classList.toggle("multi-line", duration >= 90);
    event.style.top = (start - firstHour * 60) / minutesShown * 100 + "%";
    event.style.height = duration / minutesShown * 100 + "%";

    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-label", day + ", " + time.textContent + ", " + title.textContent);
    const label = document.createElement("b");
    label.textContent = title.dataset.label || title.textContent;
    button.append(label);
    if (duration >= 90) button.append(time);
    if (duration >= 240 && note) button.append(event.querySelector("small"));
    button.title = title.textContent + " · " + time.textContent;
    button.addEventListener("click", () => {
      dialog.querySelector("h2").textContent = title.textContent;
      dialog.querySelector(".event-time").textContent = day + " · " + time.textContent + " Eastern";
      dialog.querySelector(".event-note").textContent = note;
      dialog.showModal();
    });
    event.replaceChildren(button);
  }
  calendar.classList.add("time-grid");
})();
