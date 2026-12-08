(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const overlay = document.getElementById("overlay");
  const panel = document.getElementById("panel");
  const hud = document.getElementById("hud");
  const footer = document.getElementById("game-footer");
  const toast = document.getElementById("toast");
  const ui = {
    level: document.getElementById("level-label"),
    progress: document.getElementById("progress-value"),
    capacity: document.getElementById("capacity-value"),
    timer: document.getElementById("timer-value"),
    failures: document.getElementById("failure-value"),
    inventory: document.getElementById("inventory-value"),
    score: document.getElementById("score-value"),
    sound: document.getElementById("sound-button"),
    objective: document.getElementById("objective-hint"),
    controlHint: document.getElementById("control-hint"),
    startShift: document.getElementById("start-shift-button"),
    removeRoute: document.getElementById("remove-route-button"),
    pause: document.getElementById("pause-button")
  };
  const COLORS = {
    amber: "#f5a64d", aqua: "#65d8c0", blue: "#75aaff", coral: "#f28a76",
    ink: "#eaf0ed", muted: "#879792", line: "#54716d", dark: "#172328"
  };
  const LEVELS = {
    1: {
      name: "The First Network", timer: 150, capacity: 4, maxFailures: 6,
      dispatchEvery: 1.32,
      factories: [
        { id: "copper", name: "COPPERWORKS", sub: "SMELTER  /  COPPER", resource: "Copper", color: COLORS.amber, interval: 2.3 },
        { id: "glass", name: "TIDEGLASS", sub: "FURNACE  /  GLASS", resource: "Glass", color: COLORS.blue, interval: 2.7 }
      ],
      warehouses: [
        { id: "east", name: "EAST DEPOT", sub: "ORDER  /  COPPER", orders: { Copper: 5 }, color: COLORS.amber, required: 5 },
        { id: "bay", name: "BAY DEPOT", sub: "ORDER  /  GLASS", orders: { Glass: 5 }, color: COLORS.blue, required: 5 }
      ],
      hint: "PAIR EACH FACTORY WITH ITS MATCHING ORDER"
    },
    2: {
      name: "The Shifting Network", timer: 90, capacity: 5, maxFailures: 6,
      dispatchEvery: 1.02,
      factories: [
        { id: "steel", name: "IRONCLAD", sub: "FOUNDRY  /  STEEL", resource: "Steel", color: COLORS.amber, interval: 2.15 },
        { id: "fiber", name: "MOSS & LOOM", sub: "MILL  /  FIBER", resource: "Fiber", color: COLORS.aqua, interval: 2.5 },
        { id: "cells", name: "EMBER CELL", sub: "PLANT  /  CELLS", resource: "Cells", color: COLORS.blue, interval: 2.35 }
      ],
      warehouses: [
        { id: "central", name: "CENTRAL HUB", sub: "STEEL + FIBER", orders: { Steel: 5, Fiber: 4 }, color: COLORS.amber, required: 9 },
        { id: "relay", name: "GREEN RELAY", sub: "FIBER + CELLS", orders: { Fiber: 5, Cells: 4 }, color: COLORS.aqua, required: 9 },
        { id: "north", name: "NORTH DEPOT", sub: "CELLS + STEEL", orders: { Cells: 5, Steel: 4 }, color: COLORS.blue, required: 9 }
      ],
      hint: "5 ROUTES READY · SWAP STEEL TO NORTH"
    }
  };

  let width = 0, height = 0, dpr = 1;
  let state = "title";
  let levelNumber = 1;
  let world = null;
  let pointer = { x: 0, y: 0, down: false, dragging: null };
  let particles = [];
  let toastTimer = 0;
  let toastPriority = 0;
  let toastUntil = 0;
  let setupStartTimer = 0;
  let lastFrame = 0;
  let audioContext = null;
  let muted = false;
  let howTab = "basics";
  let totalScore = 0;
  let animationId = 0;
  try {
    muted = window.localStorage.getItem("cargoweave-muted") === "true";
  } catch (error) {
    console.warn("Sound preference could not be loaded.", error);
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(320, rect.width);
    height = Math.max(420, rect.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (world) positionNodes();
  }
  window.addEventListener("resize", resize);

  function positionNodes() {
    const top = window.innerWidth <= 560 ? 145 : 124;
    const bottom = height - 90;
    const n = world.factories.length;
    world.factories.forEach((node, i) => {
      node.x = width * .245;
      node.y = top + (bottom - top) * ((i + 1) / (n + 1));
    });
    world.warehouses.forEach((node, i) => {
      node.x = width * .755;
      node.y = top + (bottom - top) * ((i + 1) / (n + 1));
    });
  }

  function newGame(level) {
    clearTimeout(setupStartTimer);
    setupStartTimer = 0;
    levelNumber = level;
    const config = LEVELS[level];
    panel.innerHTML = "";
    world = {
      config, timeLeft: config.timer, elapsed: 0, failures: 0, score: 0,
      factories: config.factories.map(f => ({ ...f, kind: "factory", inventory: 0, production: 0, pulse: 0, shake: 0 })),
      warehouses: config.warehouses.map(w => ({ ...w, kind: "warehouse", delivered: 0, deliveredByResource: {}, flash: 0 })),
      routes: [], packages: [], sparks: [], dispatchClock: 0, blockedRoute: -1,
      blockTime: 0, blockCycle: 0, nextBlock: level === 2 ? 8 : Infinity,
      totalDelivered: 0, selectedNode: null, selectedRoute: null
    };
    positionNodes();
    particles = [];
    pointer.down = false;
    pointer.dragging = null;
    state = level === 2 ? "setup" : "playing";
    overlay.hidden = true;
    hud.hidden = false;
    footer.hidden = false;
    updateHud();
    showToast(level === 1
      ? "Connect matching pairs: drag from factory to depot."
      : "Clock paused. Build five valid routes; the shift auto-starts after a short countdown.");
    if (level === 1) sound("start");
  }

  function showPanel(html) {
    panel.innerHTML = html;
    overlay.hidden = false;
    hud.hidden = true;
    footer.hidden = true;
  }
  function hidePanel() {
    overlay.hidden = true;
    if (world) { hud.hidden = false; footer.hidden = false; }
  }

  function showTitle() {
    state = "title";
    showPanel(`
      <div class="eyebrow">A MINIATURE LOGISTICS PUZZLE</div>
      <h1>CARGO<em>WEAVE</em></h1>
      <p class="hero-copy">A living industrial world is counting on you. Connect makers to the right depots, keep the freight moving, and weave a supply network that holds together.</p>
      <div class="micro-grid">
        <div class="micro-card"><b>01 / CONNECT</b><span>Draw a freight line between a factory and a depot.</span></div>
        <div class="micro-card"><b>02 / MATCH</b><span>Depots only count cargo shown on their manifest.</span></div>
        <div class="micro-card"><b>03 / DELIVER</b><span>Machines produce; your routes move real cargo.</span></div>
      </div>
      <div class="button-row">
        <button class="primary-button" data-action="levels">START NETWORK&nbsp; →</button>
        <button class="secondary-button" data-action="how">HOW TO PLAY</button>
      </div>
      <p class="panel-note">TWO SHIFTS · NO TWO NETWORKS ALIKE</p>
    `);
    draw();
  }

  function showLevels() {
    state = "levels";
    showPanel(`
      <div class="eyebrow">CHOOSE YOUR SHIFT</div>
      <h2>Network briefing</h2>
      <p>Build your first routes in a calm yard. The next shift has mixed depot orders, a five-line setup, one planned swap, and timed closures.</p>
      <div class="level-list">
        <button class="level-option" data-action="start" data-level="1"><b>01 — The First Network</b><span>Two factories · Two depots · Learn the flow</span></button>
        <button class="level-option" data-action="start" data-level="2" ${totalScore === 0 ? "disabled" : ""}><b>02 — The Shifting Network ${totalScore === 0 ? "· LOCKED" : ""}</b><span>Mixed manifests · Plan routes before the clock · One guided swap</span></button>
      </div>
      <div class="button-row"><button class="secondary-button" data-action="home">BACK</button><button class="secondary-button" data-action="how">HOW TO PLAY</button></div>
    `);
    draw();
  }

  function showShiftBriefing() {
    state = "briefing";
    showPanel(`
      <div class="eyebrow">SHIFT 02 / PLAN THE NETWORK BEFORE THE CLOCK STARTS</div>
      <h2>One careful hand-off.</h2>
      <p>Each depot needs two materials. Build five matching routes while the clock is paused. When all five valid lines are connected, the shift starts automatically after four seconds; you can start it immediately.</p>
      <div class="briefing-manifests">
        <div><b>CENTRAL HUB</b><span>Steel 0/5 &nbsp;·&nbsp; Fiber 0/4</span></div>
        <div><b>GREEN RELAY</b><span>Fiber 0/5 &nbsp;·&nbsp; Cells 0/4</span></div>
        <div><b>NORTH DEPOT</b><span>Cells 0/5 &nbsp;·&nbsp; Steel 0/4</span></div>
      </div>
      <div class="route-plan">
        <b>RECOMMENDED STARTING LINES</b>
        <span>Ironclad → Central Hub</span>
        <span>Moss &amp; Loom → Central Hub and Green Relay</span>
        <span>Ember Cell → Green Relay and North Depot</span>
      </div>
      <div class="briefing-alert"><b>YOUR REWIRE</b><span>When Central Hub shows Steel 5/5, its line turns coral and pauses. Remove it with the HUD button or right-click, then connect Ironclad → North Depot.</span></div>
      <p class="panel-note">Quota-full lines pause safely. The timer stays off while you build your network.</p>
      <div class="button-row"><button class="primary-button" data-action="configure-shift-2">SET UP NETWORK&nbsp; →</button><button class="secondary-button" data-action="levels">BACK</button></div>
    `);
  }

  function showHow() {
    state = "how";
    const content = {
      basics: ["Build the right connection", "Drag from a factory on the left to a depot on the right. The line carries that factory's actual stock. Depot labels show each resource quota as delivered / required."],
      controls: ["Plan with the whole network", "Mouse drag: connect factory → depot. Click a node then another: connect. Click a route, then choose Remove Selected Line, or right-click it. R: restart shift. P or Esc: pause."],
      strategy: levelNumber === 2
        ? ["Follow the route plan", "Build the five recommended links while the clock is paused. Start when ready. When Central Hub reaches Steel 5/5, remove that coral line and connect Ironclad to North Depot. Quota-full lines pause safely; amber closures pause one active route temporarily."]
        : ["Capacity is precious", "Each active line uses one capacity slot. You may remove a route and redraw it at any time. In the second shift, amber hazard markers mean a line is temporarily blocked—cargo waits safely until it reopens."]
    };
    const [heading, text] = content[howTab];
    showPanel(`
      <div class="eyebrow">FIELD GUIDE / ${levelNumber === 2 ? "SHIFT 02" : "SHIFT 01"}</div>
      <h2>How to play</h2>
      <div class="tab-row">
        <button class="tab-button ${howTab === "basics" ? "active" : ""}" data-tab="basics">THE BASICS</button>
        <button class="tab-button ${howTab === "controls" ? "active" : ""}" data-tab="controls">CONTROLS</button>
        <button class="tab-button ${howTab === "strategy" ? "active" : ""}" data-tab="strategy">STRATEGY</button>
      </div>
      <div class="how-content"><strong>${heading}</strong><p>${text}</p></div>
      <div class="button-row"><button class="primary-button" data-action="${world ? "resume" : "levels"}">${world ? "BACK TO SHIFT" : "CHOOSE A SHIFT"}</button>${world ? '<button class="secondary-button" data-action="resume">RESUME</button>' : '<button class="secondary-button" data-action="home">BACK</button>'}</div>
    `);
  }

  function showPause() {
    if (!world || state !== "playing") return;
    state = "paused";
    showPanel(`
      <div class="eyebrow">SHIFT ${String(levelNumber).padStart(2, "0")} / PAUSED</div>
      <h2>Take a breath.</h2>
      <p>Your production lines are safely on hold. The shift clock will resume when you do.</p>
      <div class="button-row">
        <button class="primary-button" data-action="resume">RESUME SHIFT</button>
        <button class="secondary-button" data-action="restart">RESTART LEVEL</button>
        <button class="secondary-button" data-action="levels">LEVEL SELECT</button>
      </div>
      <p class="panel-note">PRESS P OR ESC TO RESUME</p>
    `);
  }

  function showComplete() {
    state = "complete";
    totalScore += world.score;
    showPanel(`
      <div class="eyebrow">SHIFT COMPLETE / NETWORK STABLE</div>
      <h2>Every crate, <em>accounted for.</em></h2>
      <p>${levelNumber === 1 ? "Your first network is flowing. The next shift brings mixed depot manifests, a clock-paused setup, and one guided route swap." : "You balanced six material quotas with five live lines and one careful swap."}</p>
      <div class="result-score">SHIFT SCORE&nbsp;&nbsp; ${String(world.score).padStart(4, "0")} &nbsp;·&nbsp; ${world.totalDelivered} PERFECT DELIVERIES</div>
      <div class="button-row">
        ${levelNumber === 1 ? '<button class="primary-button" data-action="next">BEGIN SHIFT 02&nbsp; →</button>' : '<button class="primary-button" data-action="win">CLAIM NETWORK VICTORY</button>'}
        <button class="secondary-button" data-action="replay">REPLAY LEVEL</button>
      </div>
    `);
  }

  function showVictory() {
    state = "victory";
    showPanel(`
      <div class="eyebrow">CARGOWEAVE / ALL SHIFTS COMPLETE</div>
      <h2>The network <em>holds.</em></h2>
      <p>Every order delivered. Every route earned. You turned a scattered industrial yard into a supply network that works.</p>
      <div class="result-score">CAREER SCORE&nbsp;&nbsp; ${String(totalScore).padStart(4, "0")} &nbsp;·&nbsp; TWO SHIFTS CLEARED</div>
      <div class="button-row"><button class="primary-button" data-action="replay">PLAY AGAIN</button><button class="secondary-button" data-action="home">TITLE SCREEN</button></div>
    `);
  }

  function showDefeat(reason) {
    if (state !== "playing") return;
    state = "defeat";
    sound("error");
    showPanel(`
      <div class="eyebrow">SHIFT FAILED / NETWORK DISRUPTED</div>
      <h2>${reason === "time" ? "The clock ran out." : "Too many wrong turns."}</h2>
      <p>${reason === "time" ? "The shift ended before every order was filled. Rework the routes and keep the depots supplied." : "Repeated misdeliveries or over-capacity connections overwhelmed the yard. Reconnect the right lines and try again."}</p>
      <div class="result-score">DELIVERED&nbsp;&nbsp; ${world.totalDelivered} &nbsp;·&nbsp; SCORE&nbsp;&nbsp; ${String(world.score).padStart(4, "0")}</div>
      <div class="button-row"><button class="primary-button" data-action="replay">RESTART SHIFT</button><button class="secondary-button" data-action="levels">LEVEL SELECT</button></div>
    `);
  }

  overlay.addEventListener("click", event => {
    const tab = event.target.closest("[data-tab]");
    if (tab) { howTab = tab.dataset.tab; showHow(); return; }
    const button = event.target.closest("[data-action]");
    if (!button || button.disabled) return;
    const action = button.dataset.action;
    if (action === "levels") showLevels();
    else if (action === "how") showHow();
    else if (action === "home") showTitle();
    else if (action === "start") {
      if (Number(button.dataset.level) === 2) showShiftBriefing();
      else newGame(1);
    }
    else if (action === "configure-shift-2") newGame(2);
    else if (action === "resume") { state = "playing"; hidePanel(); }
    else if (action === "restart" || action === "replay") newGame(levelNumber);
    else if (action === "next") showShiftBriefing();
    else if (action === "win") showVictory();
  });

  function getNode(id) {
    return world.factories.concat(world.warehouses).find(n => n.id === id);
  }
  function remainingDemand(warehouse, resource) {
    return Math.max(0, (warehouse.orders[resource] || 0) - (warehouse.deliveredByResource[resource] || 0));
  }
  function shortResource(resource) {
    return ({ Copper: "COP", Glass: "GLS", Steel: "STL", Fiber: "FBR", Cells: "CEL" })[resource] || resource.slice(0, 3).toUpperCase();
  }
  function resourceColor(resource) {
    return ({ Copper: COLORS.amber, Glass: COLORS.blue, Steel: COLORS.amber, Fiber: COLORS.aqua, Cells: COLORS.blue })[resource] || COLORS.coral;
  }
  function demandSummary(warehouse) {
    return Object.entries(warehouse.orders)
      .map(([resource, required]) => `${shortResource(resource)} ${warehouse.deliveredByResource[resource] || 0}/${required}`)
      .join(" · ");
  }
  function openDemandLabel(warehouse) {
    const open = Object.keys(warehouse.orders)
      .filter(resource => remainingDemand(warehouse, resource) > 0)
      .map(resource => `${resource} ×${remainingDemand(warehouse, resource)}`);
    return open.length ? open.join(" + ") : "no open orders";
  }
  function hasReadySetup() {
    return world &&
      world.routes.length === world.config.capacity &&
      world.routes.every(route => {
        const factory = getNode(route.factoryId), warehouse = getNode(route.warehouseId);
        return factory && warehouse && remainingDemand(warehouse, factory.resource) > 0;
      });
  }
  function routeExists(factoryId, warehouseId) {
    return world.routes.some(r => r.factoryId === factoryId && r.warehouseId === warehouseId);
  }
  function connect(factory, warehouse) {
    if (routeExists(factory.id, warehouse.id)) {
      showToast("That freight line is already connected.");
      return;
    }
    if (world.routes.length >= world.config.capacity) {
      if (state === "playing") world.failures++;
      if (state === "playing") factory.shake = .35;
      sound("error");
      showToast(`Network full (${world.config.capacity}/${world.config.capacity}). Select a line and remove it before adding another.`);
      updateHud();
      if (state === "playing" && world.failures >= world.config.maxFailures) showDefeat("failures");
      return;
    }
    const route = { factoryId: factory.id, warehouseId: warehouse.id, age: 0, blocked: false };
    world.routes.push(route);
    world.selectedRoute = null;
    const remaining = remainingDemand(warehouse, factory.resource);
    if (remaining === 0) {
      showToast(warehouse.orders[factory.resource]
        ? `${factory.resource} quota at ${warehouse.name} is full. Disconnect this line to avoid misdeliveries.`
        : `${factory.resource} is not on ${warehouse.name}'s manifest. Cargo on this line will be a misdelivery.`);
      if (state === "playing") factory.shake = .35;
      sound("error");
    } else {
      showToast(`${factory.resource} → ${warehouse.name}. ${remaining} still needed for this quota.`);
      sound("connect");
    }
    updateHud();
    if (state === "setup" && hasReadySetup()) {
      clearTimeout(setupStartTimer);
      ui.startShift.textContent = "START SHIFT  ▶";
      showToast("Network ready. Shift starts in 4 seconds, or press START SHIFT now.", 4500, 1);
      setupStartTimer = setTimeout(startShift, 4000);
    }
  }

  function removeRoute(route) {
    const removedIndex = world.routes.indexOf(route);
    if (removedIndex < 0) return;
    if (state === "setup") {
      clearTimeout(setupStartTimer);
      setupStartTimer = 0;
    }
    if (world.blockedRoute === removedIndex) world.blockedRoute = -1;
    else if (world.blockedRoute > removedIndex) world.blockedRoute--;
    world.routes = world.routes.filter(r => r !== route);
    world.packages = world.packages.filter(p => p.route !== route);
    world.selectedRoute = null;
    sound("disconnect");
    showToast("Freight line disconnected.");
    updateHud();
  }

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  function hitNode(x, y) {
    return world && world.factories.concat(world.warehouses).find(n => Math.hypot(n.x - x, n.y - y) < 44);
  }
  function segmentDistance(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }
  function routeGeometry(route, index) {
    const a = getNode(route.factoryId), b = getNode(route.warehouseId);
    if (!a || !b) return null;
    return {
      sx: a.x + 31, sy: a.y, ex: b.x - 34, ey: b.y,
      cx: a.x + (b.x - a.x) * .5,
      cy: a.y + (b.y - a.y) * .5 + Math.sin(world.elapsed * .65 + index) * 12
    };
  }
  function routePoint(geometry, t) {
    const inverse = 1 - t;
    return {
      x: inverse * inverse * geometry.sx + 2 * inverse * t * geometry.cx + t * t * geometry.ex,
      y: inverse * inverse * geometry.sy + 2 * inverse * t * geometry.cy + t * t * geometry.ey
    };
  }
  function routeAt(x, y) {
    let nearest = null, nearestDistance = Infinity;
    world.routes.forEach((route, index) => {
      const geometry = routeGeometry(route, index);
      if (!geometry) return;
      let previous = routePoint(geometry, 0), distance = Infinity;
      for (let step = 1; step <= 16; step++) {
        const next = routePoint(geometry, step / 16);
        distance = Math.min(distance, segmentDistance(x, y, previous.x, previous.y, next.x, next.y));
        previous = next;
      }
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = route;
      }
    });
    return nearestDistance < 13 ? nearest : null;
  }
  function canEditRoutes() {
    return world && (state === "setup" || state === "playing");
  }
  canvas.addEventListener("pointerdown", event => {
    if (!canEditRoutes()) return;
    const p = canvasPoint(event);
    pointer = { ...p, down: true, dragging: null };
    const node = hitNode(p.x, p.y);
    if (node) {
      pointer.dragging = node;
      canvas.setPointerCapture(event.pointerId);
    }
  });
  canvas.addEventListener("pointermove", event => {
    const p = canvasPoint(event);
    pointer.x = p.x;
    pointer.y = p.y;
  });
  canvas.addEventListener("pointerup", event => {
    if (!canEditRoutes()) return;
    const p = canvasPoint(event);
    const start = pointer.dragging;
    pointer.down = false;
    pointer.dragging = null;
    const end = hitNode(p.x, p.y);
    if (start && end && start !== end && start.kind !== end.kind) {
      connect(start.kind === "factory" ? start : end, start.kind === "warehouse" ? start : end);
    } else if (start && end === start) {
      if (world.selectedNode && world.selectedNode !== start && world.selectedNode.kind !== start.kind) {
        connect(world.selectedNode.kind === "factory" ? world.selectedNode : start, world.selectedNode.kind === "warehouse" ? world.selectedNode : start);
        world.selectedNode = null;
      } else {
        world.selectedNode = start;
        showToast(start.kind === "factory"
          ? `${start.name} makes ${start.resource}. Drag to a depot with an open ${start.resource} quota.`
          : `${start.name} manifest: ${demandSummary(start)}.`);
      }
    } else if (!start && !end) {
      world.selectedRoute = routeAt(p.x, p.y);
      if (world.selectedRoute) showToast("Line selected. Use REMOVE SELECTED LINE or right-click to cut it.");
      updateHud();
    }
  });
  canvas.addEventListener("contextmenu", event => {
    event.preventDefault();
    if (!canEditRoutes()) return;
    const p = canvasPoint(event);
    const route = routeAt(p.x, p.y);
    if (route) removeRoute(route);
    else showToast("Right-click directly on a freight line to remove it.");
  });
  canvas.addEventListener("click", event => {
    if (!canEditRoutes() || event.detail !== 1) return;
    const p = canvasPoint(event);
    if (!hitNode(p.x, p.y)) world.selectedNode = null;
    if (!hitNode(p.x, p.y) && !routeAt(p.x, p.y) && world.selectedRoute) {
      world.selectedRoute = null;
      updateHud();
    }
  });

  document.getElementById("pause-button").addEventListener("click", showPause);
  function startShift() {
    if (!world || state !== "setup") return;
    if (!hasReadySetup()) {
      showToast(`Connect ${world.config.capacity} valid routes before starting the shift.`);
      return;
    }
    clearTimeout(setupStartTimer);
    setupStartTimer = 0;
    state = "playing";
    updateHud();
    showToast("Shift started. Watch the quotas and move Steel to North after Central reaches 5/5.");
    sound("start");
  }
  ui.startShift.addEventListener("click", startShift);
  ui.removeRoute.addEventListener("click", () => {
    if (world && world.selectedRoute && (state === "setup" || state === "playing")) {
      removeRoute(world.selectedRoute);
    }
  });
  document.getElementById("restart-button").addEventListener("click", () => {
    if (world && state !== "title") newGame(levelNumber);
  });
  ui.sound.addEventListener("click", toggleSound);

  window.addEventListener("keydown", event => {
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code) && state === "playing") event.preventDefault();
    if (event.repeat) return;
    if ((event.key === "p" || event.key === "P" || event.key === "Escape") && world && ["playing", "paused"].includes(state)) {
      event.preventDefault();
      if (state === "playing") showPause();
      else { state = "playing"; hidePanel(); }
    } else if ((event.key === "r" || event.key === "R") && world && (state === "playing" || state === "setup")) {
      newGame(levelNumber);
    }
  });

  function toggleSound() {
    muted = !muted;
    try {
      window.localStorage.setItem("cargoweave-muted", String(muted));
    } catch (error) {
      console.warn("Sound preference could not be saved.", error);
    }
    ui.sound.textContent = muted ? "◖×" : "◖))";
    ui.sound.setAttribute("aria-label", muted ? "Turn sound on" : "Turn sound off");
    showToast(muted ? "Sound muted." : "Sound on.");
    if (!muted) sound("connect");
  }
  ui.sound.textContent = muted ? "◖×" : "◖))";

  function sound(type) {
    if (muted) return;
    try {
      audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === "suspended") {
        audioContext.resume().catch(error => console.warn("Audio playback could not resume.", error));
      }
      const now = audioContext.currentTime;
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const notes = { connect: [570, 760], disconnect: [430, 280], deliver: [740, 980], error: [180, 125], start: [420, 620] };
      const pair = notes[type] || notes.connect;
      oscillator.type = type === "error" ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(pair[0], now);
      oscillator.frequency.exponentialRampToValueAtTime(pair[1], now + .11);
      gain.gain.setValueAtTime(.0001, now);
      gain.gain.exponentialRampToValueAtTime(.055, now + .015);
      gain.gain.exponentialRampToValueAtTime(.0001, now + .18);
      oscillator.connect(gain); gain.connect(audioContext.destination);
      oscillator.start(now); oscillator.stop(now + .19);
    } catch (error) {
      console.warn("Audio playback is unavailable.", error);
    }
  }

  function showToast(message, duration = 2300, priority = 0) {
    const now = performance.now();
    if (now < toastUntil && toastPriority > priority) return;
    toastPriority = priority;
    toastUntil = now + duration;
    toast.textContent = message;
    toast.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (performance.now() >= toastUntil) {
        toast.classList.remove("visible");
        toastPriority = 0;
      }
    }, duration);
  }

  function updateHud() {
    if (!world) return;
    const delivered = world.totalDelivered;
    const target = world.warehouses.reduce((sum, w) => sum + w.required, 0);
    ui.level.textContent = `NETWORK // 0${levelNumber}${state === "setup" ? " / SETUP" : ""}`;
    ui.progress.textContent = `${delivered} / ${target}`;
    ui.capacity.textContent = `${world.routes.length} / ${world.config.capacity}`;
    ui.timer.textContent = state === "setup" ? "--:--" : formatTime(world.timeLeft);
    ui.failures.textContent = `${world.failures} / ${world.config.maxFailures}`;
    ui.inventory.textContent = world.factories.map(f => `${shortResource(f.resource)} ${f.inventory}`).join("  ·  ");
    ui.score.textContent = String(world.score).padStart(4, "0");
    const setupReady = state === "setup" && hasReadySetup();
    ui.objective.textContent = state === "setup"
      ? setupReady ? "NETWORK READY · AUTO-START IN 4 SECONDS" : `CONNECT ${world.config.capacity} VALID ROUTES · ${world.routes.length}/${world.config.capacity}`
      : world.config.hint;
    ui.controlHint.textContent = state === "setup"
      ? "CLOCK PAUSED · DRAG TO CONNECT · SELECT LINE THEN REMOVE"
      : "DRAG TO CONNECT · SELECT LINE THEN REMOVE · RIGHT-CLICK CUT";
    ui.startShift.hidden = state !== "setup";
    ui.startShift.disabled = state === "setup" && !setupReady;
    ui.startShift.textContent = setupReady ? "START SHIFT  ▶" : `ADD ROUTES ${world.routes.length}/${world.config.capacity}`;
    ui.pause.hidden = state === "setup";
    ui.removeRoute.hidden = !world.selectedRoute || (state !== "setup" && state !== "playing");
    const boardLabel = `Supply network. ${world.warehouses.map(w => `${w.name}: ${demandSummary(w)}`).join(". ")}. ${world.routes.length} of ${world.config.capacity} route slots used.`;
    if (canvas.getAttribute("aria-label") !== boardLabel) canvas.setAttribute("aria-label", boardLabel);
  }
  function formatTime(time) {
    const total = Math.max(0, Math.ceil(time));
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  }

  function update(dt) {
    if (!world || state !== "playing") return;
    world.elapsed += dt;
    world.timeLeft -= dt;
    if (world.timeLeft <= 0) { world.timeLeft = 0; updateHud(); showDefeat("time"); return; }

    for (const f of world.factories) {
      f.production += dt;
      f.pulse += dt * 2;
      f.shake = Math.max(0, f.shake - dt);
      while (f.production >= f.interval) {
        f.production -= f.interval;
        if (f.inventory < 5) {
          f.inventory++;
          world.sparks.push({ x: f.x + 25, y: f.y - 20, life: .8, color: f.color });
        }
      }
    }
    for (const w of world.warehouses) w.flash = Math.max(0, w.flash - dt);
    for (const route of world.routes) route.age += dt;

    if (levelNumber === 2) {
      world.blockCycle += dt;
      if (world.blockedRoute < 0 && world.elapsed >= world.nextBlock) {
        const candidates = world.routes.filter(r => {
          const a = getNode(r.factoryId), b = getNode(r.warehouseId);
          return a && b && remainingDemand(b, a.resource) > 0;
        });
        if (candidates.length) {
          const route = candidates[Math.floor(world.elapsed / 8) % candidates.length];
          world.blockedRoute = world.routes.indexOf(route);
          world.blockTime = 4.2;
          showToast(`ROUTE CLOSED: ${getNode(route.factoryId).resource} line paused briefly.`, 3000, 1);
          world.nextBlock = world.elapsed + 11;
        } else world.nextBlock = world.elapsed + 4;
      }
      if (world.blockedRoute >= 0) {
        world.blockTime -= dt;
        if (world.blockTime <= 0) {
          world.blockedRoute = -1;
          showToast("Route reopened. Freight is moving again.");
        }
      }
    }

    world.dispatchClock += dt;
    if (world.dispatchClock >= world.config.dispatchEvery) {
      world.dispatchClock -= world.config.dispatchEvery;
      for (const route of world.routes) {
        const factory = getNode(route.factoryId), warehouse = getNode(route.warehouseId);
        if (!factory || !warehouse || factory.inventory <= 0 || warehouse.delivered >= warehouse.required) continue;
        const routeIndex = world.routes.indexOf(route);
        const blocked = routeIndex === world.blockedRoute;
        const inFlight = world.packages.filter(p => p.route === route).length;
        const matchedInFlight = world.packages.filter(p => p.route.warehouseId === warehouse.id && p.resource === factory.resource).length;
        const demandLeft = remainingDemand(warehouse, factory.resource);
        if (warehouse.orders[factory.resource] && demandLeft <= matchedInFlight) continue;
        if (!blocked && inFlight < (levelNumber === 2 ? 2 : 3)) {
          factory.inventory--;
          world.packages.push({ route, progress: 0, resource: factory.resource, color: factory.color });
          sound("connect");
        }
      }
    }

    for (const pack of world.packages) {
      const a = getNode(pack.route.factoryId), b = getNode(pack.route.warehouseId);
      if (!a || !b) continue;
      const routeBlocked = world.routes.indexOf(pack.route) === world.blockedRoute;
      if (!routeBlocked) pack.progress += dt / (levelNumber === 2 ? 2.35 : 2.0);
      if (pack.progress >= 1) {
        world.packages.splice(world.packages.indexOf(pack), 1);
        if (remainingDemand(b, pack.resource) > 0) {
          b.deliveredByResource[pack.resource] = (b.deliveredByResource[pack.resource] || 0) + 1;
          b.delivered++;
          world.totalDelivered++;
          world.score += 100 + Math.ceil(world.timeLeft);
          b.flash = .8;
          b.flashColor = pack.color;
          burst(b.x, b.y, b.color);
          sound("deliver");
          const quotaFilled = remainingDemand(b, pack.resource) === 0;
          if (quotaFilled) {
            const factory = getNode(pack.route.factoryId);
            const nextWarehouse = world.warehouses.find(w =>
              w.id !== b.id && remainingDemand(w, pack.resource) > 0 && !routeExists(factory.id, w.id));
            const nextStep = nextWarehouse
              ? ` Connect ${factory.name} → ${nextWarehouse.name} next.`
              : " Disconnect or redirect that line.";
            showToast(`${pack.resource} quota filled at ${b.name}.${nextStep}`, 4500, 1);
          } else {
            showToast(`${pack.resource} delivered at ${b.name}: ${demandSummary(b)}.`);
          }
          if (world.warehouses.every(w => w.delivered >= w.required)) {
            updateHud();
            world.score += Math.floor(world.timeLeft) * 5 + (world.config.maxFailures - world.failures) * 150;
            setTimeout(() => { if (state === "playing") showComplete(); }, 420);
          }
        } else {
          world.failures++;
          world.score = Math.max(0, world.score - 120);
          b.flash = .5;
          b.flashColor = COLORS.coral;
          burst(b.x, b.y, COLORS.coral);
          sound("error");
          showToast(`Wrong cargo! ${b.name} still needs ${openDemandLabel(b)}, not ${pack.resource}.`, 3000, 2);
          if (world.failures >= world.config.maxFailures) { updateHud(); showDefeat("failures"); }
        }
      }
    }

    world.sparks = world.sparks.filter(s => {
      s.life -= dt;
      s.y -= dt * 22;
      return s.life > 0;
    });
    particles = particles.filter(p => {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 45 * dt;
      return p.life > 0;
    });
    updateHud();
  }

  function burst(x, y, color) {
    for (let i = 0; i < 13; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 25 + Math.random() * 85;
      particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .45 + Math.random() * .45, max: .9, color });
    }
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    drawBackdrop();
    if (!world) return;
    drawRoutes();
    drawNodes();
    drawPackages();
    drawEffects();
    if (pointer.down && pointer.dragging) drawPreview();
    drawWorldCaption();
  }

  function drawBackdrop() {
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, "#1a292d"); gradient.addColorStop(.52, "#172429"); gradient.addColorStop(1, "#111d22");
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.strokeStyle = "rgba(147,184,174,.045)"; ctx.lineWidth = 1;
    const grid = 40, offset = (performance.now() * .006) % grid;
    for (let x = -grid + offset; x < width; x += grid) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke(); }
    for (let y = 0; y < height; y += grid) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke(); }
    ctx.fillStyle = "rgba(101,216,192,.035)";
    ctx.beginPath(); ctx.ellipse(width * .5, height * .54, width * .21, height * .42, 0, 0, Math.PI * 2); ctx.fill();
    // Yard lights and distant factory silhouettes give the route map a miniature-world scale.
    for (let i = 0; i < 8; i++) {
      const x = (i * 193 + 77) % width, y = height * (.2 + (i % 4) * .19);
      ctx.fillStyle = "rgba(6,13,16,.22)"; ctx.fillRect(x, y, 34 + (i % 3) * 9, 18 + (i % 2) * 11);
      ctx.fillStyle = "rgba(245,166,77,.22)"; ctx.fillRect(x + 6, y + 6, 3, 3);
    }
    ctx.restore();
  }

  function roundedRect(x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y); ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius); ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius); ctx.closePath();
  }

  function drawRoutes() {
    world.routes.forEach((route, index) => {
      const a = getNode(route.factoryId), b = getNode(route.warehouseId);
      if (!a || !b) return;
      const valid = remainingDemand(b, a.resource) > 0;
      const color = valid ? a.color : COLORS.coral;
      const blocked = index === world.blockedRoute;
      const geometry = routeGeometry(route, index);
      const marker = routePoint(geometry, .5);
      ctx.save();
      ctx.beginPath(); ctx.moveTo(geometry.sx, geometry.sy); ctx.quadraticCurveTo(geometry.cx, geometry.cy, geometry.ex, geometry.ey);
      ctx.strokeStyle = "rgba(5,12,15,.47)"; ctx.lineWidth = 11; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(geometry.sx, geometry.sy); ctx.quadraticCurveTo(geometry.cx, geometry.cy, geometry.ex, geometry.ey);
      ctx.strokeStyle = blocked ? "rgba(242,138,118,.72)" : `${color}66`;
      ctx.lineWidth = 5; ctx.setLineDash(blocked ? [7, 7] : []); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(geometry.sx, geometry.sy); ctx.quadraticCurveTo(geometry.cx, geometry.cy, geometry.ex, geometry.ey);
      ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.globalAlpha = blocked ? .37 : .8; ctx.stroke();
      ctx.globalAlpha = 1;
      if (world.selectedRoute === route) {
        ctx.beginPath(); ctx.moveTo(geometry.sx, geometry.sy); ctx.quadraticCurveTo(geometry.cx, geometry.cy, geometry.ex, geometry.ey);
        ctx.strokeStyle = "rgba(244,248,235,.9)"; ctx.lineWidth = 2.2; ctx.setLineDash([6, 5]); ctx.stroke(); ctx.setLineDash([]);
      }
      if (blocked) {
        ctx.fillStyle = "#f28a76"; ctx.strokeStyle = "#172328"; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(marker.x, marker.y, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#172328"; ctx.font = "700 12px 'DM Mono', monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("×", marker.x, marker.y + 1);
      } else {
        ctx.fillStyle = color; ctx.globalAlpha = .8;
        for (let j = 0; j < 3; j++) {
          const t = (world.elapsed * .14 + j / 3) % 1;
          const point = routePoint(geometry, t);
          ctx.beginPath(); ctx.arc(point.x, point.y, 1.7, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
    });
  }

  function drawNodes() {
    const all = world.factories.concat(world.warehouses);
    for (const node of all) {
      const selected = world.selectedNode === node;
      ctx.save();
      const shake = node.shake > 0 ? Math.sin(node.shake * 70) * 3 : 0;
      ctx.translate(shake, 0);
      ctx.shadowColor = `${node.color}26`; ctx.shadowBlur = 22;
      ctx.fillStyle = "#18282d"; ctx.strokeStyle = selected ? "#f5f0cf" : `${node.color}a0`; ctx.lineWidth = selected ? 2 : 1;
      roundedRect(node.x - 39, node.y - 32, 78, 64, 15); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      if (node.kind === "factory") drawFactory(node);
      else drawWarehouse(node);
      ctx.fillStyle = "#e7eeeb"; ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.font = "700 9px 'DM Mono', monospace"; ctx.fillText(node.name, node.x, node.y + 40);
      ctx.fillStyle = "#93a39e"; ctx.font = "8px 'DM Mono', monospace";
      ctx.fillText(node.kind === "warehouse" ? demandSummary(node) : node.sub, node.x, node.y + 53);
      if (selected) {
        ctx.strokeStyle = "rgba(245,166,77,.65)"; ctx.setLineDash([3, 5]);
        ctx.beginPath(); ctx.arc(node.x, node.y, 47, 0, Math.PI * 2); ctx.stroke();
      }
      if (node.kind === "factory") {
        ctx.fillStyle = "rgba(10,17,20,.8)"; roundedRect(node.x - 33, node.y - 48, 66, 14, 5); ctx.fill();
        ctx.fillStyle = "#b8c5c0"; ctx.font = "8px 'DM Mono', monospace";
        ctx.fillText(`${node.resource.toUpperCase()}  ×${node.inventory}`, node.x, node.y - 45);
        const glow = .45 + .35 * Math.sin(node.pulse);
        ctx.globalAlpha = glow; ctx.fillStyle = node.color; ctx.beginPath(); ctx.arc(node.x + 25, node.y - 20, 3, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
  }

  function drawFactory(node) {
    const x = node.x, y = node.y;
    ctx.fillStyle = "#293b3e"; ctx.strokeStyle = "#60736d"; ctx.lineWidth = 1;
    ctx.fillRect(x - 25, y - 15, 50, 28); ctx.strokeRect(x - 25, y - 15, 50, 28);
    ctx.fillStyle = "#35494a"; ctx.fillRect(x - 24, y - 21, 17, 7); ctx.fillRect(x - 4, y - 24, 19, 10);
    ctx.fillStyle = node.color; ctx.globalAlpha = .88;
    ctx.fillRect(x - 22, y - 7, 10, 4); ctx.fillRect(x - 7, y - 7, 10, 4); ctx.fillRect(x + 8, y - 7, 10, 4);
    ctx.globalAlpha = 1;
    const chimney = Math.sin(node.pulse * .8);
    ctx.fillStyle = "rgba(220,228,214,.2)";
    for (let i = 0; i < 3; i++) {
      const offset = (node.pulse * 6 + i * 7) % 18;
      ctx.beginPath(); ctx.arc(x - 15 + i * 2, y - 27 - offset, 2 + offset / 8, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#1a282b"; ctx.fillRect(x + 15, y - 3, 6, 16);
    ctx.fillStyle = node.color; ctx.fillRect(x + 16, y + 1, 4, 5 + chimney * 2);
  }

  function drawWarehouse(node) {
    const x = node.x, y = node.y;
    ctx.fillStyle = "#273a3c"; ctx.strokeStyle = "#667b74"; ctx.lineWidth = 1;
    ctx.fillRect(x - 25, y - 14, 50, 27); ctx.strokeRect(x - 25, y - 14, 50, 27);
    ctx.beginPath(); ctx.moveTo(x - 28, y - 14); ctx.lineTo(x, y - 25); ctx.lineTo(x + 28, y - 14); ctx.closePath(); ctx.fillStyle = "#344a4b"; ctx.fill(); ctx.stroke();
    const resources = Object.keys(node.orders);
    resources.forEach((resource, index) => {
      ctx.fillStyle = resourceColor(resource);
      ctx.fillRect(x - (resources.length * 12) / 2 + index * 12 + 2, y - 7, 8, 8);
    });
    const gap = resources.length > 1 ? 2 : 0;
    const availableWidth = 58 - gap * (resources.length - 1);
    let barX = x - 29;
    resources.forEach((resource, index) => {
      const required = node.orders[resource];
      const segmentWidth = availableWidth * required / node.required;
      ctx.fillStyle = "rgba(0,0,0,.42)";
      roundedRect(barX, y + 20, segmentWidth, 4, 2); ctx.fill();
      const delivered = node.deliveredByResource[resource] || 0;
      ctx.fillStyle = resourceColor(resource);
      roundedRect(barX, y + 20, segmentWidth * delivered / required, 4, 2); ctx.fill();
      barX += segmentWidth + (index < resources.length - 1 ? gap : 0);
    });
    if (node.flash > 0) {
      ctx.strokeStyle = node.flashColor || node.color; ctx.globalAlpha = node.flash; ctx.lineWidth = 2;
      roundedRect(x - 42, y - 35, 84, 70, 18); ctx.stroke(); ctx.globalAlpha = 1;
    }
    ctx.fillStyle = "#f0f3e8"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = "8px 'DM Mono', monospace";
    ctx.fillText(`${node.delivered}/${node.required}`, x, y + 26);
  }

  function drawPackages() {
    for (const pack of world.packages) {
      const a = getNode(pack.route.factoryId), b = getNode(pack.route.warehouseId);
      if (!a || !b) continue;
      const t = Math.min(1, pack.progress);
      const geometry = routeGeometry(pack.route, world.routes.indexOf(pack.route));
      const point = routePoint(geometry, t);
      ctx.save(); ctx.translate(point.x, point.y); ctx.rotate(Math.sin(world.elapsed * 5 + t * 7) * .05);
      ctx.shadowColor = pack.color; ctx.shadowBlur = 12; ctx.fillStyle = pack.color;
      roundedRect(-7, -6, 14, 12, 3); ctx.fill(); ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(28,38,37,.65)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(0, 5); ctx.stroke();
      ctx.restore();
    }
  }

  function drawEffects() {
    for (const s of world.sparks) {
      ctx.globalAlpha = Math.min(1, s.life * 2); ctx.fillStyle = s.color;
      ctx.beginPath(); ctx.arc(s.x, s.y, 1.6, 0, Math.PI * 2); ctx.fill();
    }
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawPreview() {
    const node = pointer.dragging;
    ctx.save(); ctx.setLineDash([5, 6]); ctx.strokeStyle = node.color; ctx.globalAlpha = .8; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(node.x, node.y); ctx.lineTo(pointer.x, pointer.y); ctx.stroke();
    ctx.restore();
  }

  function drawWorldCaption() {
    ctx.save();
    ctx.fillStyle = "rgba(206,221,214,.46)"; ctx.font = "9px 'DM Mono', monospace"; ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillText(`FREIGHT YARD  /  ${LEVELS[levelNumber].name.toUpperCase()}  /  ${world.routes.length} ACTIVE LINES`, width * .5, Math.max(112, height * .17));
    if (world.factories.length >= 3 && width > 620) {
      ctx.fillStyle = "rgba(117,170,255,.26)";
      for (let i = 0; i < 7; i++) {
        const x = width * (.39 + i * .035), y = height * (.73 + Math.sin(world.elapsed + i) * .018);
        ctx.fillRect(x, y, 14, 2);
      }
    }
    ctx.restore();
  }

  function frame(now) {
    const dt = Math.min(.05, (now - lastFrame) / 1000 || 0);
    lastFrame = now;
    update(dt);
    draw();
    animationId = requestAnimationFrame(frame);
  }

  resize();
  showTitle();
  animationId = requestAnimationFrame(frame);
})();
