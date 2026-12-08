(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const stage = $("map-stage");
  const backup = $("atlas-backup");
  const ctx = backup.getContext("2d");
  const compact = matchMedia("(max-width: 840px), (max-width: 1024px) and (max-height: 500px)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const radians = Math.PI / 180;
  const tileSize = 512;
  const pathUnits = 2 ** 20;
  const color = {outbound:"#126581", walk:"#176c75", return:"#90405f", outline:"#fffff7"};
  const steps = Array.from(document.querySelectorAll(".step"));
  const stayGroupsByScene = Object.fromEntries(steps.filter(step => step.dataset.stayGroup)
    .map(step => [step.dataset.scene, step.dataset.stayGroup]));
  const scaleEl = stage.querySelector(".map-scale");
  const scaleLabel = document.createTextNode("");
  scaleEl.prepend(scaleLabel);

  function mercator([lng, lat]) {
    const sin = Math.sin(lat * radians);
    return {x:(lng + 180) / 360, y:.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)};
  }
  function geographic({x, y}) {
    return [x * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / radians];
  }
  const origin = mercator([-73, 44]);
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

  function prepareRoute(collection) {
    const bounds = {left:1, right:0, top:1, bottom:0};
    const paths = collection.features.map(feature => {
      const path = new Path2D();
      const coordinates = feature.geometry.coordinates;
      coordinates.forEach((point, i) => {
        const {x,y} = mercator(point);
        bounds.left = Math.min(x, bounds.left);
        bounds.right = Math.max(x, bounds.right);
        bounds.top = Math.min(y, bounds.top);
        bounds.bottom = Math.max(y, bounds.bottom);
        const px = (x - origin.x) * pathUnits;
        const py = (y - origin.y) * pathUnits;
        if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
      });
      return {path, returning:feature.properties.id === "return"};
    });
    return {bounds, paths};
  }

  function addRouteLayers(map, collection) {
    map.addSource("planned-road-trip", {type:"geojson", data:collection, tolerance:0, maxzoom:18});
    const before = map.getStyle().layers.find(layer => layer.type === "symbol")?.id;
    const width = ["interpolate", ["linear"], ["zoom"], 4, 2.8, 7, 3.8, 13, 4.2, 16, 5.5];
    const paint = (lineColor, lineWidth) => ({"line-color":lineColor, "line-width":lineWidth});
    function layer(id, linePaint, filter) {
      const definition = {id, type:"line", source:"planned-road-trip", paint:linePaint,
        layout:{"line-cap":"round", "line-join":"round"}};
      if (filter) definition.filter = filter;
      map.addLayer(definition, before);
    }
    layer("trip-road-casing", paint(color.outline, ["interpolate",["linear"],["zoom"],4,5.4,7,6.8,16,8]));
    layer("trip-outbound", paint(color.outbound, width), ["!=",["get","id"],"return"]);
    layer("trip-return", {...paint(color.return, width), "line-dasharray":[2.25,1.65]}, ["==",["get","id"],"return"]);
  }

  function createPins(info, city) {
    const stops = info.stops;
    const border = info.comparisons;
    const definitions = [
      ["berlin","Berlin, CT",stops.berlin.coordinates,"regional","place","right",true],
      ["berlinTown","Berlin, Connecticut",stops.berlinTown.coordinates,"local","place","right",true],
      ["city","Old Montréal",stops.montreal.coordinates,"regional","place","left",true],
      ["mountain","Owl’s Head",stops.ski.coordinates,"regional","place","right",true],
      ["chalet","Le Chamalow Grillé area",stops.chalet.coordinates,"local","place","right",true],
      ["ski","Owl’s Head ski base",stops.ski.coordinates,"local","place","right",true],
      ["quay","Grand Quay",stops.quay.coordinates,"local","place","left",true],
      ["saintPaul","Rue Saint-Paul",stops.saintPaul.coordinates,"local","place","left",true],
      ["loft","Le Moyne area",stops.montreal.coordinates,"local","place","left",true],
      ["basilica","Notre-Dame Basilica",stops.basilica.coordinates,"local","place","left",true],
      ["port","Old Port · Igloofest",stops.port.coordinates,"local","place","right",true],
      ["lights","The Ring · Place Ville Marie",stops.lights.coordinates,"local","place","right",true],
      ["casino","Casino de Montréal",stops.casino.coordinates,"local","place","right",true],
      ["biodome","Montréal Biodôme",stops.biodome.coordinates,"local","place","right",true],
      ["biodomeParking","P6 visitor parking",stops.biodomeParking.coordinates,"local","parking","right",false],
      ["etsParking","ÉTS visitor parking",stops.etsParking.coordinates,"local","parking","right",false],
      ["north-border","North Troy / Highwater",border.outbound[0].coordinates,"all","border","right",false],
      ["south-border","Philipsburg / Highgate Springs",border.return[0].coordinates,"all","border","left",false],
      ["lunch","Fairlee · breakfast & fuel",stops.lunch.coordinates,"all","north","right",false],
      ["i91","I-91",[-72.473251,43.018827],"regional","highway","right",false],
      ["i89","I-89",[-72.589975,44.247466],"regional","highway","left",false]
    ];
    for (const stay of Object.values(window.tripStayGroups).flatMap(group => group.stays)) {
      definitions.push(["stay-"+stay.id, "$"+stay.price.toLocaleString("en-US"), stay.xy,"local","place","right",false]);
    }
    for (const [key, leg] of Object.entries(city)) {
      const [id, label] = sceneInfo[key];
      if (!definitions.some(pin => pin[0] === id)) {
        const arrival = leg.parts?.at(-1) || leg;
        definitions.push([id,label,arrival.coordinates.at(-1),"local","place","right",true]);
      }
      for (const landmark of leg.landmarks || []) {
        definitions.push([landmark.id,landmark.label,landmark.coordinates,"local","place","left",true]);
      }
    }
    return definitions.map(([id, text, location, level, type, preferred, primary]) => {
      const node = document.createElement("div");
      node.className = "map-pin";
      node.dataset.id = id;
      node.dataset.type = type;
      const dot = document.createElement("i");
      dot.className = "pin-dot";
      const leader = document.createElement("i");
      leader.className = "pin-leader";
      const label = document.createElement("span");
      label.className = primary ? "pin-label primary" : "pin-label";
      label.textContent = text;
      node.append(leader, dot, label);
      $("map-pins").append(node);
      return {node, leader, label, text, id, level, preferred, pos:mercator(location), width:0, height:0};
    });
  }

  function placePins(pins, camera, dims) {
    const onScreen = pin => ({
      x:(pin.pos.x-camera.x)*camera.world+dims.cx,
      y:(pin.pos.y-camera.y)*camera.world+dims.cy
    });
    // Keep labels clear of the other dots in a group of nearby sights.
    const occupied = camera.pins.length > 1 ? pins.filter(p => camera.pins.includes(p.id)).map(pin => {
      const {x,y} = onScreen(pin);
      return {l:x-4,r:x+4,t:y-4,b:y+4};
    }) : [];
    const regional = camera.zoom < 8.9;
    const citywide = camera.id === "loft" && camera.cityScope === "all";
    const priority = citywide ? citywideLabels : [camera.anchor];
    const ordered = [...priority.map(id => pins.find(p => p.id === id)), ...pins.filter(p => !priority.includes(p.id))];
    for (const pin of ordered) {
      const {x,y} = onScreen(pin);
      const visible = camera.pins.includes(pin.id) && x > dims.left + 5 && x < dims.width - 5 && y > 5 && y < dims.height - 42 &&
        (camera.cityScope || pin.id === camera.anchor || pin.level === "all" || pin.level === (regional ? "regional" : "local"));
      pin.node.hidden = !visible;
      pin.node.classList.toggle("selected-pin",pin.id === camera.anchor && camera.id !== "loft");
      if (!visible) continue;
      pin.node.style.transform = "translate(" + x + "px," + y + "px)";
      if (citywide && !priority.slice(0,compact.matches ? 10 : priority.length).includes(pin.id)) {
        pin.label.hidden = pin.leader.hidden = true;
        continue;
      }
      const w = pin.width, h = pin.height;
      const right = 13, left = -w - right;
      const first = pin.preferred === "left" ? left : right;
      const second = first === left ? right : left;
      const placements = [
        [first,-h/2], [first,-h-8], [first,9], [second,-h/2], [second,9], [second,-h-8],
        [first,20], [first,-h-22], [-w/2,-h-13], [-w/2,14], [second,26], [second,-h-28]
      ];
      if (camera.id === "loft") {
        for (const offset of [38,62,86]) placements.push([first,offset],[second,offset],[first,-h-offset],[second,-h-offset]);
      }
      const selected = placements.find(([dx,dy]) => {
        const l = x+dx, t = y+dy, r = l+w, b = t+h;
        return l > dims.left + 3 && r < dims.width - 4 && t > 4 && b < dims.height - 44 &&
          !occupied.some(box => l < box.r+3 && r > box.l-3 && t < box.b+3 && b > box.t-3);
      });
      pin.label.hidden = pin.leader.hidden = !selected;
      if (!selected) continue;
      const [dx,dy] = selected;
      occupied.push({l:x+dx, t:y+dy, r:x+dx+w, b:y+dy+h});
      pin.label.style.transform = "translate(" + dx + "px," + dy + "px)";
      const endX = clamp(0, dx, dx+w);
      const endY = clamp(0, dy, dy+h);
      pin.leader.style.width = Math.hypot(endX,endY) + "px";
      pin.leader.style.transform = "rotate(" + Math.atan2(endY,endX) + "rad)";
    }
  }

  function getDimensions() {
    const width = stage.clientWidth, height = stage.clientHeight;
    const rightEdge = document.querySelector(".cover").getBoundingClientRect().right;
    const left = compact.matches ? 0 : rightEdge + 18;
    const shortMap = compact.matches && height < 220;
    const top = compact.matches ? (shortMap ? 10 : 30) : Math.min(100,height*.115);
    const bottom = compact.matches ? (shortMap ? 46 : 63) : Math.min(112,height*.14);
    const side = compact.matches ? 26 : Math.max(35,(width-left)*.08);
    return {width, height, left, top, bottom, side,
      cx:(left+width)/2, cy:(top+height-bottom)/2, ratio:Math.min(devicePixelRatio || 1, 2)};
  }

  function fit(bounds, dims, maxZoom = 17) {
    const w = Math.max(50, dims.width-dims.left-dims.side*2);
    const h = Math.max(50, dims.height-dims.top-dims.bottom);
    const scale = Math.min(w / Math.max(.000001,bounds.right-bounds.left), h / Math.max(.000001,bounds.bottom-bounds.top));
    return {x:(bounds.left+bounds.right)/2, y:(bounds.top+bounds.bottom)/2, zoom:Math.min(maxZoom,Math.log2(scale/tileSize))};
  }
  // Distances in projected map space let the vehicle travel the drawn road at
  // a steady visual speed even where the source geometry has dense vertices.
  function journeyLegs(collection, info, city) {
    const roads = Object.fromEntries(collection.features.map(f => [f.properties.id, f.geometry.coordinates]));
    function split(points, target) {
      let nearest = 0, best = Infinity;
      points.forEach(([lng, lat], i) => {
        const distance = Math.hypot((lng-target[0])*Math.cos(target[1]*radians), lat-target[1]);
        if (distance < best) { nearest = i; best = distance; }
      });
      return [points.slice(0, nearest+1), points.slice(nearest)];
    }
    const [breakfast, mountain] = split(roads.outbound, info.stops.lunch.coordinates);
    const [border, home] = split(roads.return, info.comparisons.return[0].coordinates);
    const legs = {...city};
    for (const [name, coordinates] of Object.entries({lunch:breakfast, ski:mountain,
      chalet:roads["to-chalet"], loft:roads["to-montreal"], return:border, finish:home})) {
      legs[name] = {coordinates, mode:"car"};
    }
    function walkBackToParking(stop) {
      return {mode:"walk", coordinates:city[stop].parts.at(-1).coordinates.slice().reverse()};
    }
    legs.biodome = {...city.biodome, parts:[walkBackToParking("ets"), ...city.biodome.parts]};
    legs.return.parts = [walkBackToParking("biodome"), {mode:"car", coordinates:border}];
    for (const [key, leg] of Object.entries(legs)) {
      let total = 0;
      const parts = (leg.parts || [leg]).map(part => ({
        mode:part.mode, points:(part.road ? roads[part.road] : part.coordinates).map(coordinate => ({...mercator(coordinate), mode:part.mode}))
      }));
      const points = parts.flatMap(part => part.points).filter((p,i,points) =>
        !i || p.x !== points[i-1].x || p.y !== points[i-1].y);
      points.forEach((p,i) => {
        if (i) total += Math.hypot(p.x-points[i-1].x, p.y-points[i-1].y);
        p.distance = total;
      });
      legs[key] = {mode:leg.mode, parts, points, length:total};
    }
    return legs;
  }

  function along(leg, fraction) {
    const distance = fraction * leg.length;
    let lo = 1, hi = leg.points.length-1;
    while (lo < hi) {
      const mid = (lo+hi) >>> 1;
      if (leg.points[mid].distance < distance) lo = mid+1; else hi = mid;
    }
    const end = leg.points[lo], start = leg.points[lo-1];
    const t = (distance-start.distance)/(end.distance-start.distance);
    return {x:start.x+(end.x-start.x)*t, y:start.y+(end.y-start.y)*t,
      index:lo, mode:end.mode, angle:Math.atan2(end.y-start.y,end.x-start.x)};
  }

  const sceneInfo = {
    overview:["berlin","Full trip",null], start:["berlin","Berlin station","berlin-station",12],
    lunch:["lunch","Fairlee · breakfast and fuel",null,12], ski:["ski","Owl’s Head","owls-head-winter",14],
    chalet:["chalet","Lodging near Owl’s Head",null,12], loft:["loft","Montréal sightseeing",null,15],
    saintPaul:["saintPaul","Rue Saint-Paul","saint-paul",16], square:["square","Place Jacques-Cartier",null,16],
    market:["market","Marché Bonsecours","bonsecours-market",16], festival:["port","Igloofest · Jacques-Cartier Pier","festival-loop",16],
    crew:["crew","Crew Collective & Café","crew-cafe",16], basilica:["basilica","Place d’Armes","place-armes",16],
    metro:["metro","Métro Mont-Royal",null,15], bus:["bus","Bus 11 · Parc du Mont-Royal",null,15],
    lake:["lake","Beaver Lake","beaver-lake",15], lookout:["lookout","Kondiaronk lookout","mount-royal-lookout",15],
    oasis:["oasis","OASIS immersion",null,16], oratory:["oratory","Saint Joseph’s Oratory",null,15],
    jeanTalon:["jeanTalon","Jean-Talon Market",null,16], transfer:["transfer","Beaver Lake drop-off",null,15],
    lights:["lights","The Ring to Square des Frères-Charon",null,16], dinner:["loft","Dinner near rue Le Moyne",null,15],
    casino:["casino","Casino de Montréal",null,15],
    biodome:["biodome","Biodôme & Olympic Park",null,15],
    ets:["ets","ÉTS · Pavilion A",null,16],
    "friday-stays":["loft","Montréal lodging options",null,12], "saturday-stays":["loft","Montréal lodging options",null,12],
    quay:["quay","Grand Quay","grand-quay",15], return:["south-border","Highgate Springs","highgate",10],
    finish:["berlinTown","Berlin, Connecticut","berlin-town",12], recap:["berlin","The complete trip",null]
  };

  const cityDays = {
    friday:["oasis","quay","saintPaul","square","market","festival","friday-stays"],
    saturday:["crew","oratory","jeanTalon","transfer","lake","lookout","lights","dinner","casino","saturday-stays"],
    sunday:["ets","biodome"]
  };
  // At island scale the Old Montréal stops share a few pixels on a phone.
  // Keep their dots in place; the day views have room for the individual names.
  const citywideLabels = ["oratory","biodome","casino","lookout","jeanTalon","ets","port","lake","oasis","stadium","quay",
    "crew","lights","market","square","saintPaul","tower","loft","victoriaSquare","freresCharon"];
  const dayForScene = Object.fromEntries(Object.entries(cityDays).flatMap(([day, scenes]) => scenes.map(scene => [scene,day])));
  const cityCaptions = {all:"Montréal sightseeing",friday:"Friday · Old Montréal",saturday:"Saturday in Montréal",sunday:"Sunday · ÉTS & Olympic Park"};

  const galleries = {
  "start": [
    "berlin-station",
    "berlin-5"
  ],
  "lunch": [
    "lunch-0",
    "lunch-1"
  ],
  "ski": [
    "owls-head-winter",
    "owls-head-slopes"
  ],
  "quay": [
    "grand-quay-promenade",
    "grand-quay-tower"
  ],
  "saintPaul": [
    "saint-paul",
    "saintPaul-0"
  ],
  "square": [
    "square-0",
    "square-5"
  ],
  "market": [
    "bonsecours-market",
    "market-0"
  ],
  "crew": [
    "crew-cafe",
    "crew-0"
  ],
  "oratory": [
    "oratory-0",
    "oratory-2"
  ],
  "jeanTalon": [
    "jean-talon-entrance",
    "jean-talon-hall"
  ],
  "oasis": [
    "oasis-0",
    "oasis-1",
    "oasis-2",
    "oasis-3"
  ],
  "lake": [
    "beaver-lake",
    "lake-0"
  ],
  "lookout": [
    "mount-royal-lookout",
    "lookout-2"
  ],
  "lights": [
    "lights-ring",
    "lights-victoria",
    "lights-freres-charon"
  ],
  "casino": [
    "casino-night",
    "casino-island"
  ],
  "ets": [
    "ets-pavilion-a",
    "ets-student-house"
  ],
  "biodome": [
    "olympic-park-aerial",
    "biodome-exterior",
    "olympic-stadium-grounds",
    "olympic-park-rings",
    "biodome-maple-forest",
    "biodome-penguins"
  ],
  "return": [
    "highgate",
    "return-0"
  ]
};

  function lodgingView(stay) {
    const cover = (stay.coverPhoto || 1) - 1;
    const photos = stay.photos.map((_, index) => ({...tripStayPhoto(stay, index), sheetIndex:index}));
    // Match the picker thumbnail, then follow the listing's original photo order.
    const lead = photos.splice(cover, 1);
    return {anchor:"stay-" + stay.id, label:stay.area, photoTitle:stay.title, photoSheet:stay.photoSheet, photos:lead.concat(photos)};
  }

  function boundsOf(points) {
    const bounds = {left:Infinity,right:-Infinity,top:Infinity,bottom:-Infinity};
    for (const {x,y} of points) {
      bounds.left = Math.min(bounds.left,x);
      bounds.right = Math.max(bounds.right,x);
      bounds.top = Math.min(bounds.top,y);
      bounds.bottom = Math.max(bounds.bottom,y);
    }
    return bounds;
  }

  function sightseeingMaps(legs, pins, city) {
    const lightStops = city.lights.landmarks.map(p => p.id);
    const marketStops = city.jeanTalon.landmarks.map(p => p.id);
    const extra = {friday:[], saturday:[...marketStops,...lightStops], sunday:["etsParking","biodomeParking",...city.biodome.landmarks.map(p => p.id)]};
    function group(ids, parts) {
      const pinIds = [...new Set(ids)];
      const points = pins.filter(p => pinIds.includes(p.id)).map(p => p.pos);
      const paths = {};
      for (const part of parts) {
        const path = paths[part.mode] ||= new Path2D();
        part.points.forEach((point, index) => {
          points.push(point);
          const x = (point.x-origin.x)*pathUnits, y = (point.y-origin.y)*pathUnits;
          if (index === 0) path.moveTo(x,y); else path.lineTo(x,y);
        });
      }
      return {pins:pinIds, bounds:boundsOf(points), paths};
    }
    const maps = {};
    for (const scope of ["all", ...Object.keys(cityDays)]) {
      const days = scope === "all" ? Object.keys(cityDays) : [scope];
      const scenes = days.flatMap(day => cityDays[day]);
      const ids = ["loft", ...scenes.map(key => sceneInfo[key][0]), ...days.flatMap(day => extra[day])];
      maps[scope] = group(ids, scenes.flatMap(key => legs[key].parts));
    }
    maps.jeanTalon = group(["jeanTalon",...marketStops], [legs.jeanTalon.parts.at(-1)]);
    maps.lights = group(["lights",...lightStops], [legs.lights.parts.at(-1)]);
    // Sunday stop photos accompany the visit at each parking area.
    maps.ets = group(["ets","etsParking"], [legs.ets.parts.at(-1)]);
    maps.biodome = group(["biodome","biodomeParking",...city.biodome.landmarks.map(p => p.id)], [legs.biodome.parts.at(-1)]);
    return maps;
  }

  function stopViews(bounds, dims, pins, selectedLodging, cityMaps, scope) {
    const region = fit(bounds,dims);
    const regionalPins = ["berlin","city","mountain","north-border","south-border","i91","i89","lunch"];
    return Object.fromEntries(Object.entries(sceneInfo).map(([key,[anchor,label,photo,zoom]]) => {
      const pin = pins.find(p => p.id === anchor);
      const stayGroup = stayGroupsByScene[key];
      if (key === "loft") {
        const group = cityMaps[scope];
        return [key,{...fit(group.bounds,dims,16),id:key,anchor,pins:group.pins,cityScope:scope,label:cityCaptions[scope],photos:[]}];
      }
      const cityScope = dayForScene[key];
      if (stayGroup) {
        const lodging = window.tripStayGroups[stayGroup].stays.map(stay => pins.find(p => p.id === "stay-" + stay.id));
        return [key,{...fit(boundsOf(lodging.map(p => p.pos)),dims,12.5),pins:lodging.map(p => p.id),id:key,stayGroup,cityScope,...selectedLodging[stayGroup]}];
      }
      const site = cityMaps[key];
      const camera = site ? fit(site.bounds,dims,zoom) : zoom ? {...pin.pos, zoom} : region;
      return [key,{...camera,id:key,anchor,label,cityScope,photos:galleries[key] || (photo ? [photo] : []),
        pins:site ? site.pins : zoom ? [anchor] : regionalPins}];
    }));
  }

  function itinerarySelection() {
    let anchors = [], current;
    const drive = document.querySelector(".montreal-drive");
    const driveProgress = drive.querySelector("progress");
    drive.hidden = false;
    function measure(dims) {
      const focus = compact.matches ? (dims.height+innerHeight)/2 : innerHeight/2;
      anchors = steps.map(step => {
        const box = step.getBoundingClientRect();
        const key = step.dataset.scene || "overview";
        // The lodging gallery stays put while the reader moves through the choices and details.
        const readingHeight = compact.matches ? innerHeight-dims.height : innerHeight;
        const hold = step.dataset.stayGroup ? box.height/2 : key === "loft" ? Math.max(box.height*.2,(box.height-readingHeight)/2+32) : 0;
        return {key, at:scrollY+box.top+box.height/2-focus, hold};
      });
      anchors[0].at = 0;
    }
    document.querySelectorAll(".stop-link").forEach(button => button.addEventListener("click", () => {
      const anchor = anchors.find(a => a.key === button.dataset.stop);
      if (anchor) window.scrollTo({top:anchor.at,behavior:reduced.matches ? "instant" : "smooth"});
    }));
    function frame() {
      let index = anchors.findIndex(a => a.at > scrollY);
      if (index < 0) index = anchors.length-1;
      index = Math.max(1,index);
      const from = anchors[index-1], to = anchors[index];
      // A still interval either side of each stop leaves time to read its card.
      const departure = from.at + from.hold, arrival = to.at - to.hold;
      const progress = (scrollY-departure)/Math.max(1,arrival-departure);
      // The Montréal drive has its own stretch of scroll between the two cards.
      const t = clamp(to.key === "loft" ? progress : (progress-.17)/.64,0,1);
      if (to.key === "loft") driveProgress.value = t;
      const active = t < .5 ? index-1 : index;
      if (current !== active) {
        if (current !== undefined) steps[current].querySelector("[data-card]").classList.remove("is-current");
        steps[active].querySelector("[data-card]").classList.add("is-current");
        document.querySelectorAll(".stop-link").forEach(b => b.setAttribute("aria-pressed",String(b.dataset.stop === anchors[active].key)));
        current = active;
      }
      return {from:from.key,to:to.key,t:reduced.matches ? Math.round(t) : t};
    }
    return {measure,frame};
  }
  const photoCaptions = {
    "berlin-station":"Berlin station", "owls-head-slopes":"Owl’s Head", "owls-head-winter":"Lake Memphremagog from Owl’s Head", "igloofest-dj":"Igloofest DJ booth", "igloofest-crowd":"Igloofest Montréal · 2014",
    "place-armes":"Place d’Armes", "saint-paul":"Rue Saint-Paul", "grand-quay":"Grand Quay", highgate:"Highgate Springs"
  };
  function draggablePhoto(credits, pins) {
    const box = $("map-photo"), line = $("photo-line");
    const images = box.querySelector(".map-photo-images"), caption = box.querySelector(".photo-caption");
    const viewer = $("photo-viewer"), fullSize = viewer.querySelector(".viewer-images");
    const thumbnails = viewer.querySelector(".viewer-thumbnails");
    let key, drag, position, moved = false;
    const offsets = new Map();
    let slide = 0, currentCam, currentDims;
    function changeSlide(delta) {
      if (!currentCam || currentCam.photos.length < 2) return;
      slide = (slide + delta + currentCam.photos.length) % currentCam.photos.length;
      images.dataset.slide = "";
      update(currentCam,currentDims);
      if (viewer.open) renderViewer();
    }
    for (const container of [box,viewer]) {
      for (const [dir,delta] of [["prev",-1],["next",1]]) {
        container.querySelector("."+dir).addEventListener("click", e => {e.stopPropagation();changeSlide(delta);});
      }
    }
    box.addEventListener("click", event => {
      if (moved && event.detail) return;
      openViewer();
    });
    function renderViewer() {
      const title = $("viewer-title");
      if (currentCam.stayGroup) {
        const count = document.createElement("span");
        count.className = "viewer-count";
        count.textContent = `${slide+1} / ${currentCam.photos.length}`;
        title.replaceChildren(currentCam.photoTitle+" ", count);
      } else {
        title.textContent = caption.textContent;
      }
      fullSize.replaceChildren(...Array.from(images.children, image => image.cloneNode()));
      if (thumbnails.hidden) return;
      const previous = thumbnails.querySelector('[aria-current="true"]');
      if (previous) {
        previous.removeAttribute("aria-current");
        previous.tabIndex = -1;
      }
      const active = thumbnails.children[slide];
      active.setAttribute("aria-current","true");
      active.tabIndex = 0;
      const left = active.offsetLeft, right = left + active.offsetWidth;
      if (left < thumbnails.scrollLeft) thumbnails.scrollLeft = left;
      if (right > thumbnails.scrollLeft + thumbnails.clientWidth) thumbnails.scrollLeft = right - thumbnails.clientWidth;
    }
    function openViewer() {
      if (!currentCam) return;
      thumbnails.replaceChildren();
      thumbnails.hidden = !currentCam.photoSheet;
      if (!thumbnails.hidden) {
        // Each sheet packs ten thumbnails per row, in the listing's original photo order.
        const columns = 10, rows = Math.ceil(currentCam.photos.length / columns);
        thumbnails.style.setProperty("--photo-sheet",`url("${currentCam.photoSheet}")`);
        thumbnails.style.setProperty("--sheet-size",`${columns * 100}% ${rows * 100}%`);
        for (const [index, photo] of currentCam.photos.entries()) {
          const button = document.createElement("button");
          button.type = "button";
          button.tabIndex = -1;
          button.setAttribute("aria-label",`Photo ${index+1} of ${currentCam.photos.length}`);
          const x = photo.sheetIndex % columns, y = Math.floor(photo.sheetIndex / columns);
          button.style.backgroundPosition = `${100*x/(columns-1)}% ${100*y/Math.max(rows-1,1)}%`;
          button.addEventListener("click", () => changeSlide(index-slide));
          thumbnails.append(button);
        }
      }
      viewer.showModal();
      renderViewer();
    }
    viewer.addEventListener("keydown", event => {
      if (!currentCam || event.altKey || event.ctrlKey || event.metaKey) return;
      const delta = {ArrowLeft:-1, ArrowRight:1, Home:-slide, End:currentCam.photos.length-1-slide}[event.key];
      if (delta === undefined) return;
      event.preventDefault();
      changeSlide(delta);
      if (thumbnails.contains(event.target)) thumbnails.children[slide].focus({preventScroll:true});
    });
    $("close-viewer").addEventListener("click", () => viewer.close());
    viewer.addEventListener("click", event => {
      if (event.target === viewer) {
        const rect = viewer.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) viewer.close();
      }
    });
    function paint() {
      if (!position) return;
      const {px,py,dims} = position, w = box.offsetWidth, h = box.offsetHeight;
      const minX = dims.left+8, maxX = dims.width-w-8;
      const maxY = dims.height-h-(compact.matches ? 54 : 46);
      // For a group of apartments, put the photo toward the outer edge to leave the other prices visible.
      const leftOfCenter = px < dims.cx;
      const lodging = currentCam.stayGroup;
      const placeRight = lodging ? !leftOfCenter : leftOfCenter;
      let baseX = placeRight ? px+34 : px-w-34;
      if ((key === "ski" || key === "port") && compact.matches && innerHeight >= dims.width) baseX = px - w/2;
      const baseY = py > dims.height*.4 ? py-h-22 : py+32;
      if (lodging) {
        const x = clamp(baseX,minX,maxX), y = clamp(baseY,8,maxY);
        if (px >= x-8 && px <= x+w+8 && py >= y-8 && py <= y+h+8) {
          baseX = leftOfCenter ? px+16 : px-w-16;
        }
      }
      const offset = offsets.get(key) || [0,0];
      const x = clamp(clamp(baseX,minX,maxX)+offset[0],minX,maxX);
      const y = clamp(clamp(baseY,8,maxY)+offset[1],8,maxY);
      box.style.transform = "translate("+x+"px,"+y+"px)";
      line.setAttribute("x1",px); line.setAttribute("y1",py);
      line.setAttribute("x2",clamp(px,x+2,x+w-2)); line.setAttribute("y2",clamp(py,y+2,y+h-2));
      return [x-clamp(baseX,minX,maxX),y-clamp(baseY,8,maxY)];
    }
    function move(dx,dy) {
      const offset = offsets.get(key) || [0,0];
      offsets.set(key,[offset[0]+dx,offset[1]+dy]);
      offsets.set(key,paint());
    }
    box.addEventListener("pointerdown", event => {
      if (event.button !== 0 || !event.isPrimary || event.target.closest(".gallery-arrow")) return;
      moved = false;
      drag = {id:event.pointerId,x:event.clientX,y:event.clientY};
      box.setPointerCapture(event.pointerId);
      box.classList.add("dragging");
    });
    box.addEventListener("pointermove", event => {
      if (drag?.id !== event.pointerId) return;
      if (!moved && Math.hypot(event.clientX-drag.x,event.clientY-drag.y) < 5) return;
      moved = true;
      move(event.clientX-drag.x,event.clientY-drag.y);
      drag.x=event.clientX; drag.y=event.clientY;
    });
    box.addEventListener("lostpointercapture", () => {drag=null;box.classList.remove("dragging");});
    box.addEventListener("keydown", event => {
      if (event.target.closest(".gallery-arrow")) return;
      const dir = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
      if (dir) {event.preventDefault();move(dir[0]*12,dir[1]*12);}
      if (event.key === "Home") {event.preventDefault();offsets.delete(key);paint();}
    });
    return {update(cam, dims) { if (!viewer.open) update(cam,dims); }, openViewer};
    function update(cam, dims) {
      const galleryKey = cam.stayGroup ? cam.anchor : cam.id;
      if (key !== galleryKey) slide=0;
      let photo = cam.photos[slide];
      if (photo === "festival-loop" && reduced.matches) photo = "igloofest-montreal";
      const source = typeof photo === "string" ? credits[photo] : photo;
      const anchor = pins.find(pin => pin.id === (source?.mapPin || cam.anchor));
      const px = (anchor.pos.x-cam.x)*cam.world+dims.cx, py=(anchor.pos.y-cam.y)*cam.world+dims.cy;
      const visible = cam.photos.length > 0 && px>=dims.left && px<=dims.width && py>=0 && py<=dims.height-30;
      box.hidden=false;
      box.classList.toggle("show-photo",visible);
      box.inert = !visible;
      line.style.visibility=visible ? "visible" : "hidden";
      if (!visible) {
        images.querySelector("video")?.pause();
        return;
      }
      currentCam=cam; currentDims=dims;
      if (key !== galleryKey || images.dataset.slide !== String(slide) || images.dataset.reduced !== String(reduced.matches)) {
        images.dataset.slide=String(slide);
        for (const container of [box,viewer]) container.querySelectorAll(".gallery-arrow").forEach(button => button.hidden = cam.photos.length < 2);
        key=galleryKey;
        images.dataset.reduced = String(reduced.matches);
        const title=(source?.caption || cam.photoTitle || cam.label) + (cam.photos.length > 1 ? " · "+(slide+1)+" / "+cam.photos.length : "");
        caption.textContent=title;
        box.querySelector(".photo-open").setAttribute("aria-label","Enlarge photo · "+title);
        if (photo === "festival-loop") {
          const video = document.createElement("video");
          video.muted = video.defaultMuted = video.loop = video.autoplay = video.playsInline = true;
          video.disablePictureInPicture = true;
          video.controls = false;
          video.addEventListener("error", () => {
            const fallback = new Image();
            fallback.src = video.poster;
            fallback.alt = title;
            video.replaceWith(fallback);
          }, {once:true});
          video.poster = "assets/igloofest-montreal.webp";
          video.src = "https://customer-pgde60wufrmuwi28.cloudflarestream.com/81c189b3252734d22acfe86073f2d831/downloads/default.mp4";
          video.setAttribute("aria-label",title);
          images.replaceChildren(video);
        } else {
          const img = new Image();
          img.src = source?.file || "assets/"+photo+".webp";
          img.alt = source?.alt || photoCaptions[photo] || title;
          img.draggable = false;
          images.replaceChildren(img);
        }
      }
      const clip = images.querySelector("video");
      if (clip?.paused) clip.play().catch(() => {});
      position={px,py,dims};
      paint();
    };
  }

  function showRoadLayers(map, cam) {
    const returning = ["return","finish"].includes(cam.id);
    const visible = cam.cityScope ? "none" : "visible";
    map.setLayoutProperty("trip-road-casing", "visibility", visible);
    map.setLayoutProperty("trip-return", "visibility", visible);
    map.setFilter("trip-road-casing", returning ? ["==",["get","id"],"return"] : null);
    map.setLayoutProperty("trip-outbound", "visibility", returning ? "none" : visible);
  }

  function drawCityRoutes(ink, cam, dims, paths) {
    const unit = cam.world/pathUnits;
    ink.save();
    ink.translate((origin.x-cam.x)*cam.world+dims.cx,(origin.y-cam.y)*cam.world+dims.cy);
    ink.scale(unit,unit);
    ink.lineJoin = ink.lineCap = "round";
    // The same canvas sits above the live basemap and the offline atlas.
    for (const mode of ["car","walk"]) {
      const path = paths[mode];
      if (!path) continue;
      ink.setLineDash([]);
      ink.strokeStyle = color.outline;
      ink.lineWidth = (mode === "walk" ? 5.8 : 5.2)/unit;
      ink.stroke(path);
      ink.strokeStyle = mode === "walk" ? color.walk : color.outbound;
      ink.lineWidth = (mode === "walk" ? 3.4 : 3)/unit;
      if (mode === "walk") ink.setLineDash([1/unit,5.3/unit]);
      ink.stroke(path);
    }
    ink.restore();
  }

  function visibleAtlasTiles(atlas, cam, dims) {
    // Use a single generalization level across the screen so forests and roads join at tile edges.
    const west=cam.x-dims.cx/cam.world, north=cam.y-dims.cy/cam.world;
    const east=west+dims.width/cam.world, south=north+dims.height/cam.world;
    const levels=atlas.levels ||= [...new Set(atlas.tiles.map(tile=>tile.z))].sort((a,b)=>b-a);
    for (const zoom of levels) {
      if (zoom > cam.zoom+1 && zoom !== levels.at(-1)) continue;
      const count=2**zoom, left=Math.floor(west*count), right=Math.ceil(east*count)-1;
      const top=Math.floor(north*count), bottom=Math.ceil(south*count)-1;
      const tiles=atlas.tiles.filter(t=>t.z===zoom && t.x>=left && t.x<=right && t.y>=top && t.y<=bottom);
      if (tiles.length === (right-left+1)*(bottom-top+1) || zoom === levels.at(-1)) return tiles;
    }
    return [];
  }

  // Screen-space type and line weights stay legible between the raster atlas scales.
  function drawLocalGeography(cam, dims) {
    const atlas = window.tripMapContext;
    if (!atlas) return;
    const labels = [];
    const fills = {forest:"#c8d8c7",urban:"#e1e3d9",water:"#a7cad5"};
    const roadWidth = clamp(1.1 + (cam.zoom-6)*.45,1.1,5.8);
    const lines = [
      ["river","#a0c4d0",roadWidth*.58], ["street","#c7c7ba",roadWidth*.82+.8], ["street","#fcfaf3",roadWidth*.82],
      ["road","#b5b09c",roadWidth+.9], ["road","#f6edcf",roadWidth],
      ["highway","#a69f89",roadWidth+1.9], ["highway","#f3dfb6",roadWidth+.65],
      ["state","#9b9d92",1,[4,3]], ["border","#797e74",1.65,[7,4]]
    ];
    for (const tile of visibleAtlasTiles(atlas,cam,dims)) {
      const count=2**tile.z, size=cam.world/count, scale=size/atlas.extent;
      const x=dims.cx+(tile.x/count-cam.x)*cam.world, y=dims.cy+(tile.y/count-cam.y)*cam.world;
      if (!tile.geometry) tile.geometry = Object.fromEntries(Object.entries(tile.paths).map(([name,path])=>[name,new Path2D(path)]));
      ctx.save();
      ctx.translate(x,y);
      ctx.scale(scale,scale);
      ctx.fillStyle="#f1f1e9";
      ctx.fillRect(0,0,atlas.extent+.5/scale,atlas.extent+.5/scale);
      for (const [name,fill] of Object.entries(fills)) {
        if (tile.geometry[name]) {ctx.fillStyle=fill;ctx.fill(tile.geometry[name]);}
      }
      ctx.lineJoin=ctx.lineCap="round";
      for (const [name,stroke,width,dash] of lines) {
        if (!tile.geometry[name]) continue;
        ctx.strokeStyle=stroke;
        ctx.lineWidth=width/scale;
        ctx.setLineDash(dash ? dash.map(length=>length/scale) : []);
        ctx.stroke(tile.geometry[name]);
      }
      ctx.restore();
      for (const [tx,ty,rank,name,angle] of tile.labels) {
        const px=x+tx*scale, py=y+ty*scale;
        if (px>0 && px<dims.width && py>4 && py<dims.height-4) labels.push({px,py,rank,name,angle});
      }
    }
    drawAtlasLabels(labels,cam.zoom);
  }

  function drawAtlasLabels(labels, zoom) {
    const boxes=[], names=new Set();
    ctx.save();
    ctx.textAlign="center";
    ctx.textBaseline="middle";
    ctx.lineJoin="round";
    labels.sort((a,b)=>a.rank-b.rank);
    for (const {px,py,rank,name,angle} of labels) {
      if (names.has(name) || (rank===14 && zoom<13) || (rank>=11 && zoom<8)) continue;
      const road=rank===14, water=rank===15, major=rank<=5;
      const size=major ? 16 : rank<11 ? 13 : 11.5;
      ctx.font=(water ? "italic " : "")+(major ? "600 " : "400 ")+size+'px "DM Sans",sans-serif';
      const width=ctx.measureText(name).width, rotation=(angle || 0)*radians;
      const halfW=(Math.abs(Math.cos(rotation))*width+Math.abs(Math.sin(rotation))*size)/2+6;
      const halfH=(Math.abs(Math.sin(rotation))*width+Math.abs(Math.cos(rotation))*size)/2+4;
      if (boxes.some(b=>Math.abs(b.x-px)<b.w+halfW && Math.abs(b.y-py)<b.h+halfH)) continue;
      names.add(name);
      boxes.push({x:px,y:py,w:halfW,h:halfH});
      ctx.save();
      ctx.translate(px,py);
      ctx.rotate(rotation);
      ctx.strokeStyle="#f5f5ee";
      ctx.lineWidth=3;
      ctx.strokeText(name,0,0);
      ctx.fillStyle=water ? "#3c7080" : road ? "#686d65" : "#40534c";
      ctx.fillText(name,0,0);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawBackup(cam, dims, plates, paths) {
    if (!ctx) return;
    ctx.setTransform(dims.ratio,0,0,dims.ratio,0,0);
    ctx.fillStyle = "#f1f1e9";
    ctx.fillRect(0,0,dims.width,dims.height);
    const images=[];
    for (const plate of plates) {
      const scale = 2 ** (cam.zoom - plate.zoom);
      const w = plate.width*scale, h = plate.height*scale;
      const density = plate.image.naturalWidth/plate.width || plate.pixelRatio || 1;
      const pixelScale = scale*dims.ratio/density;
      if (pixelScale > 1.45 || (plate.id !== "region" && scale < .65)) continue;
      const x = (plate.pos.x - cam.x)*cam.world + dims.cx-w/2;
      const y = (plate.pos.y - cam.y)*cam.world + dims.cy-h/2;
      if (x>=dims.width || y>=dims.height || x+w<=0 || y+h<=0) continue;
      if (!plate.image.src) plate.image.src=plate.src;
      if (plate.image.complete && plate.image.naturalWidth) images.push({image:plate.image,x,y,w,h,pixelScale});
    }
    if (!images.some(({x,y,w,h})=>x<=0 && y<=0 && x+w>=dims.width && y+h>=dims.height)) drawLocalGeography(cam,dims);
    images.sort((a,b)=>b.pixelScale-a.pixelScale);
    for (const {image,x,y,w,h} of images) ctx.drawImage(image,x,y,w,h);
    if (cam.cityScope) return;
    const magnification = cam.world/pathUnits;
    ctx.translate((origin.x-cam.x)*cam.world+dims.cx,(origin.y-cam.y)*cam.world+dims.cy);
    ctx.scale(magnification,magnification);
    ctx.lineCap = ctx.lineJoin = "round";
    const stroke = clamp(2.8 + (cam.zoom-4)*.24,2.8,5.5);
    ctx.setLineDash([]);
    ctx.lineWidth = (stroke+2.6)/magnification;
    ctx.strokeStyle = color.outline;
    for (const leg of paths) if (!["return","finish"].includes(cam.id) || leg.returning) ctx.stroke(leg.path);
    ctx.lineWidth = stroke/magnification;
    ctx.strokeStyle = color.outbound;
    for (const leg of paths) if (!["return","finish"].includes(cam.id) && !leg.returning) ctx.stroke(leg.path);
    ctx.setLineDash([stroke*2.25/magnification,stroke*1.65/magnification]);
    ctx.strokeStyle = color.return;
    for (const leg of paths) if (leg.returning) ctx.stroke(leg.path);
    ctx.setLineDash([]);
  }

  async function start() {
    const [info, collection, atlas, city, credits] = window.tripMapData;

    let roadTrip = collection;
    let {bounds,paths} = prepareRoute(roadTrip);
    let legs = journeyLegs(roadTrip,info,city);
    const pins = createPins(info,city);
    const cityMaps = sightseeingMaps(legs,pins,city);
    let scope = "all";
    const overlay = document.createElement("canvas");
    overlay.className = "journey-overlay";
    overlay.setAttribute("aria-hidden","true");
    $("map-pins").before(overlay);
    const marker = document.createElement("div");
    marker.className = "journey-marker";
    marker.setAttribute("aria-hidden","true");
    $("map-pins").after(marker);
    const ink = overlay.getContext("2d");
    const plates = atlas.plates.map(plate => {
      const image = new Image();
      image.decoding = "async";
      image.onload = () => schedule(true);
      return {...plate,image,pos:mercator(plate.center)};
    });
    function setDirections(lodging) {
      const directions = new URL("https://www.google.com/maps/dir/");
      const latLng = ([lng,lat]) => [lat,lng].join(",");
      const {berlin,lunch,ski,montreal} = info.stops;
      directions.search = new URLSearchParams({api:"1", travelmode:"driving", origin:latLng(berlin.coordinates),
        waypoints:[lunch.coordinates,ski.coordinates,lodging].map(latLng).join("|"), destination:latLng(montreal.coordinates)});
      $("device-directions").href = directions.href;
    }
    setDirections(info.stops.chalet.coordinates);
    let downloadUrl;
    let map, vectorReady = false;
    const loadedVectorTiles = new Set();
    let dims, views, lastView, lastFrame;
    const selectedLodging = Object.fromEntries(Object.entries(window.tripStayGroups)
      .map(([key, group]) => [key, lodgingView(group.stays[0])]));
    const photoGallery = draggablePhoto(credits,pins);
    const itinerary = itinerarySelection();
    let queued = false, forcePaint = true;

    function measure() {
      dims = getDimensions();
      lastView = null;
      views = stopViews(bounds,dims,pins,selectedLodging,cityMaps,scope);
      itinerary.measure(dims);
      overlay.width = Math.round(dims.width*dims.ratio);
      overlay.height = Math.round(dims.height*dims.ratio);
      backup.width = Math.round(dims.width*dims.ratio);
      backup.height = Math.round(dims.height*dims.ratio);
      const compactLabels = {"north-border":"North Troy","south-border":"Highgate Springs"};
      if (dims.width <= 360) compactLabels.fromagerieHamel = "Hamel";
      pins.forEach(pin => {
        pin.node.hidden = pin.label.hidden = false;
        pin.label.textContent = compact.matches && compactLabels[pin.id] ? compactLabels[pin.id] : pin.text;
        pin.width = pin.label.offsetWidth;
        pin.height = pin.label.offsetHeight;
      });
      if (map) {
        if (map.getPixelRatio() !== dims.ratio) map.setPixelRatio(dims.ratio);
        map.resize();
      }
      schedule(true);
    }
    function schedule(force = false) {
      forcePaint ||= force === true;
      if (!queued) {queued = true; requestAnimationFrame(render);}
    }
    function render() {
      queued = false;
      const {from,to,t} = itinerary.frame();
      const frameKey = from+"-"+to+"-"+t;
      if (lastFrame === frameKey && !forcePaint) return;
      lastFrame = frameKey;
      forcePaint = false;
      const source = views[from], destination = views[to];
      const leg = legs[to];
      const mix = (a,b,f) => a+(b-a)*f;
      const ease = f => f*f*(3-2*f);
      const moving = t > 0 && t < 1;
      const cam = {...(t < .5 ? source : destination)};
      let vehicle;
      if (leg && t > 0) {
        // Pan from the previous frame to the actual boarding point, travel
        // along the route, then settle on the pin (which can be off-road).
        const fraction = clamp((t-.12)/.76,0,1);
        const location = along(leg,fraction);
        const departure = ease(clamp(t/.12,0,1));
        const arrival = ease(clamp((t-.88)/.12,0,1));
        const followZoom = Math.min(source.zoom,destination.zoom,
          Math.log2(Math.max(120,Math.min(dims.width-dims.left,dims.height)) / (tileSize*leg.length))+2.3);
        // One zoom level shows twice the road distance across the viewport.
        const cruiseZoom = leg.mode === "car" ? followZoom - 1 : followZoom;
        cam.x = mix(mix(source.x,location.x,departure),destination.x,arrival);
        cam.y = mix(mix(source.y,location.y,departure),destination.y,arrival);
        cam.zoom = mix(mix(source.zoom,cruiseZoom,ease(clamp(t/.22,0,1))),destination.zoom,ease(clamp((t-.78)/.22,0,1)));
        vehicle = location;
      } else {
        const f = ease(t);
        cam.x = mix(source.x,destination.x,f);
        cam.y = mix(source.y,destination.y,f);
        cam.zoom = mix(source.zoom,destination.zoom,f);
      }
      cam.world = tileSize*2**cam.zoom;
      if (moving) {
        cam.photos = [];
        cam.label = source.label+" → "+destination.label;
        cam.pins = [...new Set([...source.pins,...destination.pins])];
      }
      if (compact.matches && innerHeight >= dims.width) {
        // Leave room above the market stalls and individual stops for their photo.
        const liftPin = view => view.photos.length && (view.pins.length === 1 || view.id === "jeanTalon") ? 1 : 0;
        const lift = mix(liftPin(source),liftPin(destination),ease(t));
        cam.y -= lift*(dims.height*.67-dims.cy)/cam.world;
      }
      const previous = lastView;
      const same = previous && cam.x === previous.x && cam.y === previous.y && cam.zoom === previous.zoom;
      lastView = cam;
      stage.dataset.scene = cam.id;
      stage.toggleAttribute("data-lodging", Boolean(cam.stayGroup));
      stage.dataset.stop = cam.id;
      if (ink) {
        ink.setTransform(dims.ratio,0,0,dims.ratio,0,0);
        ink.clearRect(0,0,dims.width,dims.height);
        if (cam.cityScope) {
          const routeScope = !moving && ["jeanTalon","lights"].includes(cam.id) ? cam.id : cam.cityScope;
          drawCityRoutes(ink,cam,dims,cityMaps[routeScope].paths);
        }
        if (vehicle?.mode === "car" && moving) {
          // Keep a visible trail through turns even where the return road overlaps I-91.
          ink.beginPath();
          const trailLength = Math.min(dims.width-dims.left,dims.height)*.42;
          const end = leg.points[vehicle.index];
          let first = vehicle.index-1;
          while (first > 0 && leg.points[first].mode === "car" && (end.distance-leg.points[first].distance)*cam.world < trailLength) first--;
          for (let i = first; i < vehicle.index; i++) {
            const p = leg.points[i];
            const x = dims.cx+(p.x-cam.x)*cam.world, y = dims.cy+(p.y-cam.y)*cam.world;
            if (i === first) ink.moveTo(x,y); else ink.lineTo(x,y);
          }
          ink.lineTo(dims.cx+(vehicle.x-cam.x)*cam.world,dims.cy+(vehicle.y-cam.y)*cam.world);
          ink.setLineDash([]);
          ink.lineCap = ink.lineJoin = "round";
          ink.strokeStyle = "#e99546";
          ink.lineWidth = 3;
          ink.stroke();
        }
      }
      marker.hidden = !vehicle || !moving;
      if (!marker.hidden) {
        marker.dataset.mode = vehicle.mode;
        const x = dims.cx+(vehicle.x-cam.x)*cam.world, y = dims.cy+(vehicle.y-cam.y)*cam.world;
        marker.style.transform = "translate("+x+"px,"+y+"px) translate(-50%,-50%) rotate("+
          (vehicle.mode === "walk" ? 0 : vehicle.angle)+"rad)";
      }
      $("map-caption").textContent = cam.label;
      if (cam.id !== previous?.id) {
        if (map?.getLayer("trip-return")) showRoadLayers(map,cam);
      }
      stage.dataset.zoom = cam.zoom.toFixed(3);
      if (map && !same) {
        const center = geographic({x:cam.x-(dims.cx-dims.width/2)/cam.world, y:cam.y-(dims.cy-dims.height/2)/cam.world});
        map.jumpTo({center,zoom:cam.zoom});
        if (vectorReady && !hasVectorCoverage()) setVectorReady(false);
      }
      if (!vectorReady) drawBackup(cam,dims,plates,paths);
      placePins(pins,cam,dims);
      photoGallery.update(cam,dims);
      const metersPerPx = 40075016.686 * Math.cos(geographic(cam)[1]*radians) / cam.world;
      const maxMiles = metersPerPx * (compact.matches ? 42 : 74)/1609.344;
      const milesLabel = [100,50,25,10,5,2,1,.5,.25].find(value=>value<=maxMiles);
      const feet = [1000,500,200,100,50,20,10].find(value=>value<=maxMiles*5280) || 10;
      const distance = milesLabel || feet/5280;
      scaleLabel.data = milesLabel ? milesLabel+" mi" : feet+" ft";
      scaleEl.style.width = (distance*1609.344/metersPerPx)+"px";
    }
    function hasVectorCoverage() {
      if (!map?.getLayer("trip-return") || !map.isSourceLoaded("openmaptiles")) return false;
      const source = map.getSource("openmaptiles");
      const visible = map.coveringTiles({tileSize,minzoom:source.minzoom,maxzoom:source.maxzoom});
      return visible.length > 0 && visible.every(({canonical})=>loadedVectorTiles.has(canonical.key));
    }
    function setVectorReady(ready) {
      if (ready === vectorReady) return;
      if (!ready && lastView) drawBackup(lastView,dims,plates,paths);
      vectorReady = ready;
      stage.classList.toggle("vector-ready",ready);
    }
    const cityPicker = document.querySelector(".city-map-views");
    for (const button of cityPicker.querySelectorAll("[data-city-view]")) {
      button.addEventListener("click", () => {
        scope = button.dataset.cityView;
        for (const choice of cityPicker.querySelectorAll("[data-city-view]")) {
          choice.setAttribute("aria-pressed",String(choice === button));
        }
        views = stopViews(bounds,dims,pins,selectedLodging,cityMaps,scope);
        schedule(true);
      });
    }
    cityPicker.hidden = false;
    measure();
    render();
    window.addEventListener("scroll", () => schedule(), {passive:true});
    window.addEventListener("resize", measure, {passive:true});
    document.addEventListener("staychange", event => {
      const {group, stay} = event.detail;
      selectedLodging[group] = lodgingView(stay);
      if (group === "mountain") {
        const alternate = info.mountain_routes[stay.id];
        roadTrip = collection;
        if (alternate) {
          const replacements = {"to-chalet":"toLodging","to-montreal":"toMontreal"};
          const description = "Berlin station to Owl’s Head and Old Montréal via the selected Mansonville stay ("+stay.title+"). Sunday drives connect ÉTS, Olympic Park and Berlin town center.";
          roadTrip = {...collection, description, features:collection.features.map(feature => {
            const key = replacements[feature.properties.id];
            return key ? {...feature,properties:alternate[key+"Properties"],geometry:{type:"LineString",coordinates:alternate[key]}} : feature;
          })};
        }
        ({bounds,paths} = prepareRoute(roadTrip));
        legs = journeyLegs(roadTrip,info,city);
        map?.getSource("planned-road-trip")?.setData(roadTrip);
        setDirections(alternate?.roadPoint || info.stops.chalet.coordinates);
        if (downloadUrl) URL.revokeObjectURL(downloadUrl);
        downloadUrl = alternate && URL.createObjectURL(new Blob([JSON.stringify(roadTrip)],{type:"application/geo+json"}));
        const download = $("download-route");
        download.href = downloadUrl || "data/route.geojson";
        download.download = alternate ? "route-duo-owls-head.geojson" : "route.geojson";
      }
      views = stopViews(bounds,dims,pins,selectedLodging,cityMaps,scope);
      schedule(true);
    });
    document.addEventListener("stayphotos", event => {
      const view = views[event.target.closest(".step").dataset.scene];
      const cam = {...view, world:tileSize * 2**view.zoom};
      photoGallery.update(cam,dims);
      photoGallery.openViewer();
    });
    $("photo-viewer").addEventListener("close", () => schedule(true));
    reduced.addEventListener("change", () => schedule(true));
    new ResizeObserver(measure).observe(document.querySelector(".steps"));
    document.fonts.ready.then(measure);

    if (location.protocol === "file:" || !window.maplibregl) return;
    function startLiveMap() {
      try {
        const initialCenter = geographic({x:lastView.x-(dims.cx-dims.width/2)/lastView.world,y:lastView.y-(dims.cy-dims.height/2)/lastView.world});
        map = new maplibregl.Map({container:"map",style:"data/basemap.json",center:initialCenter,zoom:lastView.zoom,
          interactive:false,attributionControl:false,maplibreLogo:false,renderWorldCopies:false,
          pixelRatio:dims.ratio,maxCanvasSize:[8192,8192],fadeDuration:0,refreshExpiredTiles:false,canvasContextAttributes:{antialias:true}});
        map.on("style.load", () => {
          if (!map.getLayer("trip-return")) addRouteLayers(map,roadTrip);
          showRoadLayers(map,lastView);
        });
        map.on("sourcedata", ({sourceId,coord,tile}) => {
          if (sourceId === "openmaptiles" && coord && tile?.state === "loaded") loadedVectorTiles.add(coord.canonical.key);
        });
        map.on("render", () => setVectorReady(hasVectorCoverage()));
        // An optional shaded-relief tile or sprite can fail independently of the roads.
        map.on("error", ({sourceId,tile}) => {
          if (sourceId === "openmaptiles" && tile) loadedVectorTiles.delete(tile.tileID.canonical.key);
        });
        map.on("webglcontextlost", () => { loadedVectorTiles.clear(); setVectorReady(false); });
      } catch {
        setVectorReady(false);
      }
    }
    if (navigator.onLine) startLiveMap();
    window.addEventListener("online", () => {
      setVectorReady(false);
      map?.remove();
      map=null;
      loadedVectorTiles.clear();
      startLiveMap();
    });
  }
  start().catch(() => {
    const note = document.createElement("p");
    note.className = "map-error";
    note.textContent = "The map could not load. The daily itinerary is below.";
    stage.append(note);
  });
})();
