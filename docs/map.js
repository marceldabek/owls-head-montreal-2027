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
  const color = {outbound:"#126581", return:"#90405f", outline:"#fffff7"};
  const steps = Array.from(document.querySelectorAll(".step"));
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
  async function read(path) {
    const response = await fetch(path);
    if (!response.ok) throw Error(path);
    return response.json();
  }
  const miles = meters => Math.round(meters / 1609.344);
  function duration(seconds) {
    const minutes = Math.round(seconds / 60);
    return Math.floor(minutes / 60) + " hr " + (minutes % 60) + " min";
  }

  function showComparisons(info) {
    const target = $("crossing-guide");
    const routes = [
      {key:"outbound", title:"Berlin to Owl’s Head", line:"north"},
      {key:"return", title:"Old Montréal to Berlin", line:"south"}
    ];
    for (const route of routes) {
      const group = document.createElement("div");
      group.className = "crossing-group";
      const header = document.createElement("h3");
      const swatch = document.createElement("i");
      swatch.className = "line " + route.line;
      header.append(swatch, route.title);
      group.append(header);
      const comparison = info.comparisons[route.key];
      for (const choice of comparison) {
        const row = document.createElement("div");
        row.className = "crossing-row";
        const role = document.createElement("p");
        role.className = "road-type";
        role.textContent = choice.planned ? "On the map" : "Alternative crossing";
        const crossing = document.createElement("strong");
        crossing.textContent = choice.crossing;
        const time = document.createElement("p");
        time.className = "road-measures";
        time.textContent = miles(choice.distance_m) + " mi · " + duration(choice.duration_s);
        const explanation = document.createElement("p");
        explanation.textContent = choice.note;
        row.append(role, crossing, time, explanation);
        if (!choice.planned) {
          const delta = document.createElement("p");
          delta.className = "road-delta";
          delta.textContent = miles(choice.distance_m - comparison[0].distance_m) + " mi and " +
            Math.round((choice.duration_s - comparison[0].duration_s) / 60) + " min longer.";
          row.append(delta);
        }
        const details = document.createElement("details");
        const summary = document.createElement("summary");
        summary.textContent = "Highways on this drive";
        const roads = document.createElement("p");
        roads.textContent = choice.roads.join(" · ");
        details.append(summary, roads);
        row.append(details);
        group.append(row);
      }
      target.append(group);
    }
  }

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

  function createPins(info) {
    const stops = info.stops;
    const border = info.comparisons;
    const definitions = [
      ["berlin","Berlin, CT",stops.berlin.coordinates,"regional","place","right",true],
      ["city","Old Montréal",stops.montreal.coordinates,"regional","place","left",true],
      ["mountain","Owl’s Head",stops.ski.coordinates,"regional","place","right",true],
      ["chalet","Mansonville chalet area",stops.chalet.coordinates,"local","place","right",true],
      ["ski","Owl’s Head ski base",stops.ski.coordinates,"local","place","right",true],
      ["quay","Grand Quay",stops.quay.coordinates,"local","place","left",true],
      ["saintPaul","Rue Saint-Paul",stops.saintPaul.coordinates,"local","place","left",true],
      ["loft","Le Moyne area",stops.montreal.coordinates,"local","place","left",true],
      ["basilica","Notre-Dame Basilica",stops.basilica.coordinates,"local","place","left",true],
      ["port","Old Port · Igloofest",stops.port.coordinates,"local","place","right",true],
      ["north-border","North Troy / Highwater",border.outbound[0].coordinates,"all","border","right",false],
      ["south-border","Philipsburg / Highgate Springs",border.return[0].coordinates,"all","border","left",false],
      ["lunch","Fairlee · breakfast & fuel",stops.lunch.coordinates,"all","north","right",false],
      ["i91","I-91",[-72.473251,43.018827],"regional","highway","right",false],
      ["i89","I-89",[-72.589975,44.247466],"regional","highway","left",false]
    ];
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
    const occupied = [];
    const regional = camera.zoom < 8.9;
    for (const pin of [pins.find(p => p.id === camera.anchor), ...pins.filter(p => p.id !== camera.anchor)]) {
      const x = (pin.pos.x - camera.x) * camera.world + dims.cx;
      const y = (pin.pos.y - camera.y) * camera.world + dims.cy;
      const visible = camera.pins.includes(pin.id) && x > dims.left + 5 && x < dims.width - 5 && y > 5 && y < dims.height - 42 &&
        (pin.level === "all" || pin.level === (regional ? "regional" : "local"));
      pin.node.hidden = !visible;
      pin.node.classList.toggle("selected-pin",pin.id === camera.anchor);
      if (!visible) continue;
      pin.node.style.transform = "translate(" + x + "px," + y + "px)";
      const w = pin.width, h = pin.height;
      const right = 13, left = -w - right;
      const first = pin.preferred === "left" ? left : right;
      const second = first === left ? right : left;
      const placements = [
        [first,-h/2], [first,-h-8], [first,9], [second,-h/2], [second,9], [second,-h-8],
        [first,20], [first,-h-22], [-w/2,-h-13], [-w/2,14], [second,26], [second,-h-28]
      ];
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
    const top = compact.matches ? 30 : Math.min(100, height*.115);
    const bottom = compact.matches ? 63 : Math.min(112,height*.14);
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
  function area(coords) {
    const pts = coords.map(mercator);
    return {left:Math.min(...pts.map(p=>p.x)), right:Math.max(...pts.map(p=>p.x)),
      top:Math.min(...pts.map(p=>p.y)), bottom:Math.max(...pts.map(p=>p.y))};
  }
  function stopViews(info, bounds, returnBounds, dims) {
    const stop = id => info.stops[id].coordinates;
    const close = (id, zoom) => ({...mercator(stop(id)), zoom});
    const region = fit(bounds,dims);
    const home = fit(returnBounds,dims);
    const regionalPins = ["berlin","city","mountain","north-border","south-border","i91","i89","lunch"];
    const homePins = ["berlin","city","south-border","i89","i91"];
    const town = fit(area(["montreal","basilica","port"].map(stop)),dims,14.85);
    const view = (camera,id,anchor,label,pins,photos) => ({...camera,id,anchor,label,pins,photos});
    return {
      overview:view(region,"region","berlin","Planned route",regionalPins,["berlin-station"]),
      start:view(region,"region","berlin","Berlin station",regionalPins,["berlin-station"]),
      ski:view(close("ski",15),"ski","ski","Owl’s Head ski base",["ski"],["owls-head-slopes","owls-head-winter"]),
      festival:view(close("port",15.65),"port","port","Igloofest · Old Port",["port"],["igloofest-crowd","igloofest-dj"]),
      basilica:view(town,"montreal","basilica","Place d’Armes",["basilica","port","loft"],["place-armes"]),
      saintPaul:view(close("saintPaul",15.4),"street","saintPaul","Rue Saint-Paul",["saintPaul","basilica"],["saint-paul"]),
      quay:view(close("quay",15),"waterfront","quay","Grand Quay",["quay","loft"],["grand-quay"]),
      return:view(home,"return","south-border","Montréal to Berlin",homePins,["highgate"]),
      finish:view(home,"return","berlin","Berlin station",homePins,["berlin-station"])
    };
  }

  function itinerarySelection(onSelect) {
    const cards = steps.map(step => step.querySelector("[data-card]"));
    const marked = cards.map(card => [...card.querySelectorAll(".stop-link")]);
    const choices = marked.map(buttons => buttons.find(button => button.hasAttribute("data-default")));
    let selected = -1, selectedButton, manual = -1;
    function select(index) {
      const button = choices[index];
      if (index === selected && selectedButton === button) return;
      if (selected >= 0) cards[selected].classList.remove("is-current");
      selectedButton?.setAttribute("aria-pressed","false");
      selected = index;
      selectedButton = button;
      cards[index].classList.add("is-current");
      button?.setAttribute("aria-pressed","true");
      onSelect(button?.dataset.stop || "overview");
    }
    marked.forEach((buttons,index) => buttons.forEach(button => {
      button.addEventListener("click", () => {
        manual = index;
        choices[index] = button;
        select(index);
      });
    }));
    return function sync(dims) {
      const top = compact.matches ? dims.height : 0;
      const coverage = cards.map(card => {
        const box = card.getBoundingClientRect();
        return Math.max(0,Math.min(innerHeight,box.bottom)-Math.max(top,box.top));
      });
      if (manual >= 0 && coverage[manual] > 0) return;
      manual = -1;
      const best = coverage.indexOf(Math.max(...coverage));
      if (coverage[best] > 0 && (selected < 0 || coverage[best] > coverage[selected]+8)) select(best);
      if (selected < 0) select(scrollY === 0 ? 0 : cards.length-1);
    };
  }

  const photoCaptions = {
    "berlin-station":"Berlin station", "owls-head-slopes":"Owl’s Head", "owls-head-winter":"Lake Memphremagog from Owl’s Head", "igloofest-dj":"Igloofest DJ booth", "igloofest-crowd":"Igloofest Montréal · 2014",
    "place-armes":"Place d’Armes", "saint-paul":"Rue Saint-Paul", "grand-quay":"Grand Quay", highgate:"Highgate Springs"
  };
  function draggablePhoto() {
    const box = $("map-photo"), line = $("photo-line");
    const images = box.querySelector(".map-photo-images"), caption = box.querySelector(".photo-caption");
    const viewer = $("photo-viewer"), fullSize = viewer.querySelector(".viewer-images");
    let key, drag, position, moved = false;
    const offsets = new Map();
    box.addEventListener("click", event => {
      if (moved && event.detail) return;
      $("viewer-title").textContent = caption.textContent;
      fullSize.replaceChildren(...Array.from(images.children, image => image.cloneNode()));
      viewer.showModal();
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
      let baseX = px < (dims.left+dims.width)/2 ? px+34 : px-w-34;
      if ((key === "ski" || key === "port") && compact.matches && innerHeight >= dims.width) baseX = px - w/2;
      const baseY = py > dims.height*.4 ? py-h-22 : py+32;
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
      if (event.button !== 0 || !event.isPrimary) return;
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
      const dir = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
      if (dir) {event.preventDefault();move(dir[0]*12,dir[1]*12);}
      if (event.key === "Home") {event.preventDefault();offsets.delete(key);paint();}
    });
    return (cam, dims, anchor) => {
      const px = (anchor.pos.x-cam.x)*cam.world+dims.cx, py=(anchor.pos.y-cam.y)*cam.world+dims.cy;
      const visible = px>=dims.left && px<=dims.width && py>=0 && py<=dims.height-30;
      box.hidden=!visible;
      line.style.visibility=visible ? "visible" : "hidden";
      if (!visible) return;
      if (key !== cam.anchor) {
        key=cam.anchor;
        const title=photoCaptions[cam.photos[0]];
        caption.textContent=title;
        box.setAttribute("aria-label","Enlarge photo · "+title);
        images.replaceChildren(...cam.photos.map(photo => {
          const img = new Image();
          img.src="assets/"+photo+".webp"; img.alt=photoCaptions[photo] || title; img.draggable=false;
          return img;
        }));
      }
      position={px,py,dims};
      paint();
    };
  }

  function showRoadLayers(map, returning) {
    map.setFilter("trip-road-casing", returning ? ["==",["get","id"],"return"] : null);
    map.setLayoutProperty("trip-outbound", "visibility", returning ? "none" : "visible");
  }

  function drawBackup(cam, dims, plates, paths) {
    if (!ctx) return;
    ctx.setTransform(dims.ratio,0,0,dims.ratio,0,0);
    ctx.fillStyle = "#e1e8df";
    ctx.fillRect(0,0,dims.width,dims.height);
    for (const plate of plates) {
      if (!plate.image.complete || !plate.image.naturalWidth) continue;
      const scale = 2 ** (cam.zoom - plate.zoom);
      if (plate.id !== "region" && scale < .46) continue;
      const w = plate.width*scale, h = plate.height*scale;
      const x = (plate.pos.x - cam.x)*cam.world + dims.cx-w/2;
      const y = (plate.pos.y - cam.y)*cam.world + dims.cy-h/2;
      if (x < dims.width && y < dims.height && x+w > 0 && y+h > 0) ctx.drawImage(plate.image,x,y,w,h);
    }
    const magnification = cam.world/pathUnits;
    ctx.translate((origin.x-cam.x)*cam.world+dims.cx,(origin.y-cam.y)*cam.world+dims.cy);
    ctx.scale(magnification,magnification);
    ctx.lineCap = ctx.lineJoin = "round";
    const stroke = clamp(2.8 + (cam.zoom-4)*.24,2.8,5.5);
    ctx.setLineDash([]);
    ctx.lineWidth = (stroke+2.6)/magnification;
    ctx.strokeStyle = color.outline;
    for (const leg of paths) if (cam.id !== "return" || leg.returning) ctx.stroke(leg.path);
    ctx.lineWidth = stroke/magnification;
    ctx.strokeStyle = color.outbound;
    for (const leg of paths) if (cam.id !== "return" && !leg.returning) ctx.stroke(leg.path);
    ctx.setLineDash([stroke*2.25/magnification,stroke*1.65/magnification]);
    ctx.strokeStyle = color.return;
    for (const leg of paths) if (leg.returning) ctx.stroke(leg.path);
    ctx.setLineDash([]);
  }

  async function start() {
    const [info, collection, atlas] = await Promise.all([read("data/route-info.json"),read("data/route.geojson"),read("data/map-plates.json")]);
    showComparisons(info);
    const {bounds,paths} = prepareRoute(collection);
    const returnBounds = area(collection.features.find(f => f.properties.id === "return").geometry.coordinates);
    const pins = createPins(info);
    const plates = atlas.plates.map(plate => {
      const image = new Image();
      image.decoding = "async";
      image.onload = () => schedule(true);
      image.src = plate.src;
      return {...plate,image,pos:mercator(plate.center)};
    });
    const points = ["ski","chalet","montreal"].map(id => info.stops[id].coordinates.slice().reverse().join(","));
    const directions = new URL("https://www.google.com/maps/dir/");
    directions.search = new URLSearchParams({api:"1", travelmode:"driving",waypoints:points.join("|"),destination:"Berlin Train Station, Berlin, CT"});
    $("device-directions").href = directions.href;
    let map, vectorReady = false, vectorFailed = false;
    let dims, views, lastView, selectedStop, zoomStart, zoomTime;
    const updatePhoto = draggablePhoto();
    const selectCard = itinerarySelection(stop => {
      selectedStop = stop;
      zoomStart = lastView?.zoom;
      zoomTime = performance.now();
      schedule(true);
    });
    let queued = false, forcePaint = true;

    function measure() {
      dims = getDimensions();
      lastView = null;
      views = stopViews(info,bounds,returnBounds,dims);
      backup.width = Math.round(dims.width*dims.ratio);
      backup.height = Math.round(dims.height*dims.ratio);
      pins.forEach(pin => {
        pin.node.hidden = pin.label.hidden = false;
        const borderNames = {"north-border":"North Troy","south-border":"Highgate Springs"};
        pin.label.textContent = compact.matches && borderNames[pin.id] ? borderNames[pin.id] : pin.text;
        pin.width = pin.label.offsetWidth;
        pin.height = pin.label.offsetHeight;
      });
      if (map) map.resize();
      schedule(true);
    }
    function schedule(force = false) {
      forcePaint ||= force === true;
      if (!queued) {queued = true; requestAnimationFrame(render);}
    }
    function render() {
      queued = false;
      selectCard(dims);
      const selected = views[selectedStop];
      const t = reduced.matches || zoomStart === undefined ? 1 : clamp((performance.now()-zoomTime)/200,0,1);
      const delta = clamp((zoomStart ?? selected.zoom)-selected.zoom,-.65,.65);
      const zoom = selected.zoom + delta*(1-t)**3;
      const cam = {...selected, zoom, world:tileSize*2**zoom};
      if ((selectedStop === "ski" || selectedStop === "festival") && compact.matches && innerHeight >= dims.width) {
        // Leave space above the pin for the paired photos on a portrait screen.
        cam.y -= (dims.height*.67 - dims.cy)/cam.world;
      }
      if (t < 1 && delta) schedule();
      const previous = lastView;
      const same = previous && cam.anchor === previous.anchor && cam.label === previous.label && cam.x === previous.x && cam.y === previous.y && cam.zoom === previous.zoom;
      if (same && !forcePaint) return;
      forcePaint = false;
      lastView = cam;
      stage.dataset.scene = cam.id;
      stage.dataset.stop = selectedStop;
      $("map-caption").textContent = cam.label;
      if (cam.id !== previous?.id) {
        if (map && !vectorFailed && map.getLayer("trip-return")) showRoadLayers(map,cam.id === "return");
      }
      stage.dataset.zoom = cam.zoom.toFixed(3);
      if (map && !vectorFailed && !same) {
        const center = geographic({x:cam.x-(dims.cx-dims.width/2)/cam.world, y:cam.y-(dims.cy-dims.height/2)/cam.world});
        map.jumpTo({center,zoom:cam.zoom});
        if (vectorReady && previous && cam.id !== previous.id && !map.areTilesLoaded()) {
          vectorReady = false;
          stage.classList.remove("vector-ready");
        }
      }
      if (!vectorReady) drawBackup(cam,dims,plates,paths);
      placePins(pins,cam,dims);
      updatePhoto(cam,dims,pins.find(pin => pin.id === cam.anchor));
      const metersPerPx = 40075016.686 * Math.cos(geographic(cam)[1]*radians) / cam.world;
      const maxMiles = metersPerPx * (compact.matches ? 42 : 74)/1609.344;
      const milesLabel = [100,50,25,10,5,2,1,.5,.25].find(value=>value<=maxMiles);
      const feet = [1000,500,200,100,50,20,10].find(value=>value<=maxMiles*5280) || 10;
      const distance = milesLabel || feet/5280;
      scaleLabel.data = milesLabel ? milesLabel+" mi" : feet+" ft";
      scaleEl.style.width = (distance*1609.344/metersPerPx)+"px";
    }
    function fallback() {
      vectorFailed = true;
      vectorReady = false;
      stage.classList.remove("vector-ready");
      schedule(true);
    }
    measure();
    render();
    window.addEventListener("scroll", () => schedule(), {passive:true});
    window.addEventListener("resize", measure, {passive:true});
    reduced.addEventListener("change", () => schedule(true));
    new ResizeObserver(measure).observe(document.querySelector(".steps"));
    document.fonts.ready.then(measure);

    if (!window.maplibregl || !navigator.onLine) return;
    try {
      const initialCenter = geographic({x:lastView.x-(dims.cx-dims.width/2)/lastView.world,y:lastView.y-(dims.cy-dims.height/2)/lastView.world});
      map = new maplibregl.Map({container:"map",style:"data/basemap.json",center:initialCenter,zoom:lastView.zoom,
        interactive:false,attributionControl:false,maplibreLogo:false,renderWorldCopies:false,
        fadeDuration:0,refreshExpiredTiles:false,canvasContextAttributes:{antialias:true}});
      map.on("load", () => {
        if (vectorFailed) return;
        try {addRouteLayers(map,collection); showRoadLayers(map,lastView.id === "return");} catch {fallback();}
      });
      map.on("idle", () => {
        if (vectorFailed || !map.getLayer("trip-return")) return;
        vectorReady = true;
        stage.classList.add("vector-ready");
      });
      map.on("error", fallback);
      map.getCanvas().addEventListener("webglcontextlost", fallback);
    } catch {
      fallback();
    }
  }
  start().catch(() => {
    const note = document.createElement("p");
    note.className = "map-error";
    note.textContent = "The map could not load. The daily itinerary is below.";
    stage.append(note);
  });
})();
