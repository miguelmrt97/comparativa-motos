/* =========================================================
   ErgoMoto A2 — Interactive Biomechanical Simulator & Comparator
   ========================================================= */
(() => {
  const BIKES = [...window.BIKES].sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }));

  const state = {
    view: "detalle",
    selectedId: "zontes-703rr",
    detailId: "zontes-703rr",
    detailFilter: "all",
    carouselIndex: 0,
    detailCompareIds: ["cbr500r", "gsx-8r"],
    ghostId: "z400",
    compareA: "zontes-703rr",
    compareB: "z400",
    height: 180,
    inseam: 83,
    highwayMode: false, // false = ciudad 50km/h, true = autovía 120km/h
    weights: {
      estetica: 85,
      cuello: 90,
      carretera: 75,
      ciudad: 70,
      autovia: 65,
      maniobra: 60
    },
    tableFilter: "all",
    tableSort: { key: "name", dir: "asc" },
    kmRoad: 3500,
    kmCity: 2500,
    fuelPrice: 1.60,
    costSort: "tco",
    buyMode: "new" // "new" | "used"
  };

  const getBike = (id) => BIKES.find((b) => b.id === id) || BIKES[0];

  // Las descatalogadas (usedOnly) solo tienen precio de segunda mano
  const priceText = (b) => `${b.price.toLocaleString("es-ES")} €${b.usedOnly ? " (2.ª mano)" : ""}`;

  /* Índice de maniobrabilidad 0-10: peso 40 %, giro 25 %, batalla 20 %, palanca del manillar 15 %.
     El giro usa el radio publicado; si no, el ángulo; si no, un valor estimado según el manillar. */
  function computeManeuver(bike) {
    const clamp = (v) => Math.max(3, Math.min(10, v));
    const weight = clamp(10 - ((bike.weight - 165) / 55) * 6);
    const base = clamp(10 - ((bike.wheelbase - 1320) / 150) * 6);
    const lever = { ancho: 10, elevado: 7, bajo: 4 }[bike.barType];
    let turn = { ancho: 7.5, elevado: 6.5, bajo: 4.5 }[bike.barType];
    if (bike.turnRadius) turn = clamp(10 - ((bike.turnRadius - 2.5) / 0.7) * 6);
    else if (bike.steerLock) turn = clamp(4 + ((bike.steerLock - 28) / 7) * 5.5);
    const score = +(weight * 0.4 + turn * 0.25 + base * 0.2 + lever * 0.15).toFixed(1);
    const data = [
      bike.turnRadius ? `radio ${String(bike.turnRadius).replace(".", ",")} m` : "",
      bike.steerLock ? `giro ${bike.steerLock}°` : ""
    ].filter(Boolean).join(" · ");
    const turnTxt = data || "giro sin dato publicado";
    return { score, text: score.toFixed(1).replace(".", ","), turnTxt };
  }

  /* -------------------------------------------------------
     Biomechanics calculation adjusted for rider height/inseam & speed
     ------------------------------------------------------- */
  function computeErgo(bike, height = state.height, inseam = state.inseam, highway = state.highwayMode) {
    const hDelta = height - 180; // taller rider = slightly less forward lean to reach bars, tighter knees
    const iDelta = inseam - 83;

    // Lean angle decreases slightly if taller (longer arms/torso), increases if shorter
    const lean = Math.round(Math.max(8, Math.min(48, bike.baseLean - hDelta * 0.22)));
    // Neck extension tracks torso lean; in highway mode on naked bikes, wind adds neck strain
    const windNeckPenalty = highway && !bike.isRStyle ? 7 : 0;
    const neck = Math.round(Math.max(6, Math.min(46, lean - 3 + windNeckPenalty)));
    // Knee angle: longer inseam closes knee angle slightly
    const knee = Math.round(Math.max(54, Math.min(88, bike.baseKnee - iDelta * 0.55)));
    // Wrist load: at 120 km/h wind cushion relieves ~15-20% on sport bikes
    const wristRelief = highway && bike.isRStyle ? Math.round(bike.wristLoad * 0.22) : 0;
    const wrists = Math.max(10, Math.min(95, Math.round(bike.wristLoad - wristRelief - hDelta * 0.25)));

    // Foot reach at stop (inseam vs seatHeight)
    const seatCm = bike.seatHeight / 10;
    const reachMargin = inseam - seatCm;
    let footing = "Pies planos con holgura";
    if (reachMargin < 0.5) footing = "De puntillas / un pie firme";
    else if (reachMargin < 3.5) footing = "Pies planos justos (cómodo)";

    return { lean, neck, knee, wrists, footing };
  }

  /* -------------------------------------------------------
     2-bone Inverse Kinematics for SVG Rider Skeleton
     ------------------------------------------------------- */
  function solveIK(ax, ay, bx, by, L1, L2, bendDir = 1) {
    const dx = bx - ax;
    const dy = by - ay;
    const dist = Math.max(1, Math.min(L1 + L2 - 1, Math.hypot(dx, dy)));
    const cosA = (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist);
    const angleA = Math.acos(Math.max(-1, Math.min(1, cosA)));
    const baseAngle = Math.atan2(dy, dx);
    const theta = baseAngle + bendDir * angleA;
    return {
      x: ax + L1 * Math.cos(theta),
      y: ay + L1 * Math.sin(theta)
    };
  }

  /* -------------------------------------------------------
     SVG Motorcycle + Articulated Rider Renderer
     ------------------------------------------------------- */
  function renderBikeChassis(bike, isGhost = false) {
    const g = bike.geo;
    const opacity = isGhost ? 0.28 : 1;
    const imgW = 376;
    const imgH = +(imgW * (bike.imgH / bike.imgW)).toFixed(1);
    const imgX = 122;
    const imgY = +(324 - imgH).toFixed(1);
    const filter = isGhost ? 'style="filter: grayscale(1) contrast(1.1)"' : "";

    return `
      <g opacity="${opacity}">
        <image href="${bike.image}" x="${imgX}" y="${imgY}" width="${imgW}" height="${imgH}" preserveAspectRatio="xMidYMax meet" ${filter}/>
        ${!isGhost ? `
          <!-- Ergonomic Anchor Points (Seat, Footpeg, Handlebar) -->
          <circle cx="${g.seatX}" cy="${g.seatY}" r="4.5" fill="${bike.color}" stroke="var(--surface)" stroke-width="1.5"/>
          <circle cx="${g.pegX}" cy="${g.pegY}" r="4.5" fill="${bike.color}" stroke="var(--surface)" stroke-width="1.5"/>
          <circle cx="${g.barX}" cy="${g.barY}" r="4.5" fill="${bike.color}" stroke="var(--surface)" stroke-width="1.5"/>
        ` : ""}
      </g>
    `;
  }

  function renderRiderSkeleton(bike, color, isGhost = false, showAnnotations = true) {
    const g = bike.geo;
    const ergo = computeErgo(bike);
    const scale = state.height / 180;
    const legScale = state.inseam / 83;

    // Hip sits slightly above seat pad
    const hipX = g.seatX - 2;
    const hipY = g.seatY - 12;

    // Torso length scaled to rider height
    const torsoLen = 88 * scale;
    const leanRad = (ergo.lean * Math.PI) / 180;
    const shoulderX = hipX + torsoLen * Math.sin(leanRad);
    const shoulderY = hipY - torsoLen * Math.cos(leanRad);

    // Neck & Helmet center
    const neckLen = 20 * scale;
    const headX = shoulderX + neckLen * Math.sin(leanRad * 0.85);
    const headY = shoulderY - neckLen * Math.cos(leanRad * 0.85) - 6;

    // Arms IK (shoulder -> elbow -> handlebar), bendDir = +1 bends elbow down/back
    const upperArm = 46 * scale;
    const foreArm = 46 * scale;
    const elbow = solveIK(shoulderX, shoulderY, g.barX, g.barY, upperArm, foreArm, 1);

    // Legs IK (hip -> knee -> footpeg), bendDir = -1 bends knee forward
    const thigh = 64 * legScale;
    const shin = 64 * legScale;
    const knee = solveIK(hipX, hipY, g.pegX, g.pegY, thigh, shin, -1);

    const strokeW = isGhost ? 4.5 : 6;
    const opacity = isGhost ? 0.48 : 1;
    const dash = isGhost ? 'stroke-dasharray="7 5"' : "";

    // Vertical reference & lean arc
    let annotations = "";
    if (showAnnotations && !isGhost) {
      const arcR = 54;
      const arcEndX = hipX + arcR * Math.sin(leanRad);
      const arcEndY = hipY - arcR * Math.cos(leanRad);
      annotations = `
        <!-- Vertical reference line from hip -->
        <line x1="${hipX}" y1="${hipY}" x2="${hipX}" y2="${hipY - 98}" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="4 4" opacity="0.7"/>
        <!-- Lean angle arc -->
        <path d="M ${hipX} ${hipY - arcR} A ${arcR} ${arcR} 0 0 1 ${arcEndX} ${arcEndY}" fill="none" stroke="${color}" stroke-width="2.4"/>
        <rect x="${hipX - 4}" y="${hipY - arcR - 22}" width="44" height="19" rx="6" fill="var(--surface)" stroke="${color}" stroke-width="1.2"/>
        <text x="${hipX + 18}" y="${hipY - arcR - 9}" text-anchor="middle" font-size="11" font-weight="800" fill="${color}">${ergo.lean}°</text>

        <!-- Sightline / Neck extension indicator -->
        <line x1="${headX + 14}" y1="${headY - 2}" x2="${headX + 82}" y2="${headY - 2}" stroke="var(--muted)" stroke-width="1.3" stroke-dasharray="3 3"/>
        <text x="${headX + 52}" y="${headY - 10}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--muted)">Cuello ${ergo.neck}°</text>

        <!-- Knee angle badge -->
        <rect x="${knee.x + 8}" y="${knee.y - 11}" width="40" height="18" rx="5" fill="var(--surface)" stroke="var(--border)"/>
        <text x="${knee.x + 28}" y="${knee.y + 1}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--text)">${ergo.knee}°</text>
      `;
    }

    // Wind airflow lines when Highway Mode (120 km/h) is active
    let windLines = "";
    if (state.highwayMode && !isGhost) {
      const deflectY = bike.isRStyle ? headY - 18 : shoulderY + 4;
      windLines = `
        <g stroke="#38bdf8" stroke-width="2" fill="none" opacity="0.75">
          <path d="M 590 135 Q 500 135 ${g.screenTopX} ${deflectY}" stroke-dasharray="8 6"/>
          <path d="M 590 165 Q 510 162 ${g.screenTopX + 6} ${deflectY + 24}" stroke-dasharray="8 6"/>
          <text x="535" y="122" font-size="10" font-weight="700" fill="#38bdf8">120 km/h</text>
        </g>
      `;
    }

    return `
      <g opacity="${opacity}">
        ${annotations}
        ${windLines}
        <!-- Leg (Thigh + Shin + Boot) -->
        <polyline points="${hipX},${hipY} ${knee.x},${knee.y} ${g.pegX},${g.pegY} ${g.pegX + 16},${g.pegY + 2}" fill="none" stroke="${color}" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round" ${dash}/>
        <!-- Torso -->
        <line x1="${hipX}" y1="${hipY}" x2="${shoulderX}" y2="${shoulderY}" stroke="${color}" stroke-width="${strokeW + 1.5}" stroke-linecap="round" ${dash}/>
        <!-- Arm (Upper + Forearm) -->
        <polyline points="${shoulderX},${shoulderY} ${elbow.x},${elbow.y} ${g.barX},${g.barY}" fill="none" stroke="${color}" stroke-width="${strokeW - 0.8}" stroke-linecap="round" stroke-linejoin="round" ${dash}/>
        <!-- Joints -->
        <circle cx="${hipX}" cy="${hipY}" r="5.5" fill="var(--surface)" stroke="${color}" stroke-width="2.5"/>
        <circle cx="${shoulderX}" cy="${shoulderY}" r="5" fill="var(--surface)" stroke="${color}" stroke-width="2.5"/>
        <circle cx="${knee.x}" cy="${knee.y}" r="4.2" fill="var(--surface)" stroke="${color}" stroke-width="2"/>
        <!-- Helmet -->
        <ellipse cx="${headX}" cy="${headY}" rx="17" ry="15" fill="var(--surface)" stroke="${color}" stroke-width="3" ${dash}/>
        <!-- Visor looking forward horizontally -->
        <path d="M ${headX + 5} ${headY - 5} L ${headX + 17} ${headY - 2} L ${headX + 15} ${headY + 5} L ${headX + 5} ${headY + 4} Z" fill="${color}" opacity="0.85"/>
      </g>
    `;
  }

  function renderGridSVG() {
    let lines = "";
    for (let x = 40; x < 620; x += 40) {
      lines += `<line x1="${x}" y1="0" x2="${x}" y2="324" stroke="var(--grid-line)" stroke-width="1"/>`;
    }
    for (let y = 40; y < 324; y += 40) {
      lines += `<line x1="0" y1="${y}" x2="620" y2="${y}" stroke="var(--grid-line)" stroke-width="1"/>`;
    }
    lines += `<line x1="20" y1="324" x2="600" y2="324" stroke="var(--border)" stroke-width="2"/>`;
    return lines;
  }

  /* -------------------------------------------------------
     Render View 1: Simulador de Postura
     ------------------------------------------------------- */
  function renderSimulator() {
    const bike = getBike(state.selectedId);
    const ghost = state.ghostId !== "none" && state.ghostId !== bike.id ? getBike(state.ghostId) : null;
    const ergo = computeErgo(bike);

    // Update selector checked state
    document.querySelectorAll("#sim-bike-list .bike-chip").forEach((btn) => {
      btn.setAttribute("aria-checked", btn.dataset.id === bike.id ? "true" : "false");
    });

    // Header info
    document.getElementById("sim-bike-name").textContent = bike.name;
    document.getElementById("sim-bike-sub").textContent = `${bike.engine} · ${bike.handlebarType} · ${priceText(bike)}`;

    const badgesEl = document.getElementById("sim-badges");
    badgesEl.innerHTML = `
      <span class="badge ${bike.isRStyle ? "r-style" : ""}">${bike.isRStyle ? "Estética R" : "Naked"}</span>
      <span class="badge">${bike.a2Type}</span>
      <span class="badge">Asiento ${bike.seatHeight} mm</span>
    `;

    const ring = document.getElementById("sim-score-ring");
    const ringColor = bike.comfortScore >= 8 ? "var(--good)" : bike.comfortScore >= 6.5 ? "var(--warn)" : "var(--bad)";
    ring.style.setProperty("--ring-color", ringColor);
    document.getElementById("sim-comfort-num").textContent = bike.comfortScore.toFixed(1);

    // SVG diagram
    const svg = document.getElementById("ergo-svg");
    svg.innerHTML = `
      ${renderGridSVG()}
      ${ghost ? renderBikeChassis(ghost, true) : ""}
      ${renderBikeChassis(bike, false)}
      ${ghost ? renderRiderSkeleton(ghost, "#64748b", true, false) : ""}
      ${renderRiderSkeleton(bike, bike.color, false, true)}
    `;

    // Legend
    const legend = document.getElementById("canvas-legend");
    const seatDiff = ghost ? bike.seatHeight - ghost.seatHeight : 0;
    const seatDiffTxt = ghost ? ` (${seatDiff >= 0 ? "+" : ""}${seatDiff} mm vs ${ghost.shortName})` : "";
    legend.innerHTML = `
      <span class="legend-item"><span class="legend-line" style="background:${bike.color}"></span> ${bike.shortName} (${ergo.lean}° · ${bike.seatHeight} mm)</span>
      ${ghost ? `<span class="legend-item"><span class="legend-line" style="background:#64748b;opacity:.6"></span> Ref: ${ghost.shortName} (${computeErgo(ghost).lean}° · ${ghost.seatHeight} mm)</span>` : ""}
      <span class="legend-item">Asiento: <strong>${bike.seatHeight} mm${seatDiffTxt}</strong> · ${ergo.footing}</span>
    `;

    // Metrics
    const leanTone = ergo.lean <= 22 ? "tone-good" : ergo.lean <= 30 ? "tone-warn" : "tone-bad";
    const neckTone = ergo.neck <= 19 ? "tone-good" : ergo.neck <= 27 ? "tone-warn" : "tone-bad";
    const wristTone = ergo.wrists <= 35 ? "tone-good" : ergo.wrists <= 58 ? "tone-warn" : "tone-bad";
    const kneeTone = ergo.knee >= 72 ? "tone-good" : ergo.knee >= 66 ? "tone-warn" : "tone-bad";

    document.getElementById("sim-metrics").innerHTML = `
      <div class="metric-tile">
        <span class="metric-label">Inclinación torso</span>
        <strong class="metric-value">${ergo.lean}°</strong>
        <span class="metric-note ${leanTone}">${ergo.lean <= 22 ? "Muy natural" : ergo.lean <= 30 ? "Sport civilizada" : "Muy encorvado"}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-label">Cuello hacia arriba</span>
        <strong class="metric-value">${ergo.neck}°</strong>
        <span class="metric-note ${neckTone}">${ergo.neck <= 19 ? "Cervicales relajadas" : ergo.neck <= 27 ? "Tensión leve" : "Carga cervical alta"}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-label">Presión muñecas</span>
        <strong class="metric-value">${ergo.wrists}%</strong>
        <span class="metric-note ${wristTone}">${ergo.wrists <= 35 ? "Muy baja" : ergo.wrists <= 58 ? "Moderada" : "Alta en ciudad"}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-label">Ángulo rodilla</span>
        <strong class="metric-value">${ergo.knee}°</strong>
        <span class="metric-note ${kneeTone}">${ergo.knee >= 72 ? "Piernas cómodas" : ergo.knee >= 66 ? "Flexión sport" : "Rodillas cerradas"}</span>
      </div>
    `;

    // Cruise RPM & Economics compact strip
    const rpmPct = Math.round((bike.rpm120 / bike.redline) * 100);
    const rpmTone = bike.rpm120 <= 5300 ? "tone-good" : bike.rpm120 <= 6200 ? "tone-warn" : "tone-bad";
    const rangeKm = Math.round((bike.tank / bike.consumption) * 100);
    const depEur = Math.round(bike.price * (bike.depreciation2yPct / 100));
    const man = computeManeuver(bike);
    document.getElementById("sim-cruise").innerHTML = `
      <div class="cruise-pill">
        <span>Maniobrabilidad</span>
        <strong>${man.text} / 10</strong>
        <span>${man.turnTxt}</span>
      </div>
      <div class="cruise-pill">
        <span>Autovía 120 km/h (6.ª)</span>
        <strong class="${rpmTone}">~${bike.rpm120.toLocaleString("es-ES")} rpm (${rpmPct}%)</strong>
      </div>
      <div class="cruise-pill">
        <span>Consumo medio real</span>
        <strong>${bike.consumption.toFixed(1).replace(".", ",")} L/100 km</strong>
      </div>
      <div class="cruise-pill">
        <span>Autonomía estimada</span>
        <strong>~${rangeKm} km (${bike.tank} L)</strong>
      </div>
      <div class="cruise-pill">
        <span>Depreciación 2 años</span>
        <strong>${bike.usedOnly ? "" : `-${bike.depreciation2yPct}% nueva · `}-${bike.usedDep2yPct}% 2.ª mano</strong>
      </div>
    `;

    // Analysis box
    const analysis = document.getElementById("sim-analysis");
    analysis.style.borderLeftColor = bike.color;
    analysis.innerHTML = `
      <p><strong>Sensación para ${(state.height / 100).toFixed(2).replace(".", ",")} m:</strong> ${bike.neckNote}</p>
      <p class="muted-copy" style="margin:6px 0 0">${bike.summary}</p>
    `;
  }

  /* -------------------------------------------------------
     Render View 1B: Ficha Detallada + Carrusel + Comparador Multimoto
     ------------------------------------------------------- */
  function getDefaultRivals(bike, count = 2) {
    return BIKES
      .filter((b) => b.id !== bike.id)
      .sort((a, b) => {
        const sameA = a.isRStyle === bike.isRStyle ? 0 : 1;
        const sameB = b.isRStyle === bike.isRStyle ? 0 : 1;
        if (sameA !== sameB) return sameA - sameB;
        return Math.abs(a.price - bike.price) - Math.abs(b.price - bike.price);
      })
      .slice(0, count)
      .map((b) => b.id);
  }

  function openBikeDetail(bikeId) {
    state.detailId = bikeId;
    state.carouselIndex = 0;
    state.detailCompareIds = state.detailCompareIds.filter((id) => id !== bikeId);
    if (state.detailCompareIds.length === 0) {
      state.detailCompareIds = getDefaultRivals(getBike(bikeId), 2);
    }
    switchView("detalle");
    renderDetail();
  }

  function renderDetailList() {
    const filtered = BIKES.filter((b) => {
      if (state.detailFilter === "r") return b.isRStyle;
      if (state.detailFilter === "naked") return !b.isRStyle;
      return true;
    });
    document.getElementById("detail-count-hint").textContent = `${filtered.length} motos A2`;
    const listEl = document.getElementById("detail-bike-list");
    listEl.innerHTML = filtered.map((b) => `
      <button type="button" class="bike-chip" role="radio" aria-checked="${b.id === state.detailId}" data-id="${b.id}" style="--bike-color:${b.color}">
        <img class="bike-thumb" src="${b.image}" alt="${b.name}" loading="lazy">
        <span class="bike-chip-info">
          <span class="bike-chip-name">${b.name}</span>
          <span class="bike-chip-meta">${b.usedOnly ? "Solo" : `${priceText(b)} ·`} 2.ª mano ~${b.usedPrice.toLocaleString("es-ES")} €</span>
        </span>
      </button>
    `).join("");
  }

  function renderCarousel(bike) {
    const photos = bike.gallery && bike.gallery.length
      ? bike.gallery
      : [{ src: bike.image, caption: "Perfil lateral oficial", fit: "contain" }];
    if (state.carouselIndex >= photos.length) state.carouselIndex = 0;
    if (state.carouselIndex < 0) state.carouselIndex = photos.length - 1;

    const current = photos[state.carouselIndex];
    const viewport = document.getElementById("carousel-viewport");
    const imgEl = document.getElementById("carousel-img");
    viewport.classList.toggle("is-cover", current.fit === "cover");
    imgEl.src = current.src;
    imgEl.alt = `${bike.name} — ${current.caption}`;

    document.getElementById("carousel-counter").textContent = `${state.carouselIndex + 1} / ${photos.length}`;
    document.getElementById("carousel-caption").textContent = current.caption;

    document.getElementById("carousel-dots").innerHTML = photos.map((p, idx) => `
      <button type="button" class="carousel-dot" role="tab" aria-selected="${idx === state.carouselIndex}" aria-label="Foto ${idx + 1}: ${p.caption}" data-slide="${idx}"></button>
    `).join("");

    document.getElementById("carousel-thumbs").innerHTML = photos.map((p, idx) => `
      <button type="button" class="carousel-thumb-btn ${idx === state.carouselIndex ? "active" : ""} ${p.fit === "contain" ? "is-contain" : ""}" data-slide="${idx}" aria-label="Ver ${p.caption}">
        <img src="${p.src}" alt="${p.caption}" loading="lazy">
      </button>
    `).join("");
  }

  function renderDetailCompare(mainBike) {
    // Ensure mainBike is never duplicated in rivals list
    state.detailCompareIds = state.detailCompareIds.filter((id) => id !== mainBike.id).slice(0, 3);
    const compareBikes = [mainBike, ...state.detailCompareIds.map(getBike)];

    // Populate add dropdown
    const addSel = document.getElementById("detail-cmp-add");
    const activeIds = new Set(compareBikes.map((b) => b.id));
    addSel.innerHTML = `<option value="">${compareBikes.length >= 4 ? "Máximo 4 motos" : "+ Añadir moto..."}</option>` +
      BIKES.filter((b) => !activeIds.has(b.id))
        .map((b) => `<option value="${b.id}">${b.name} (${priceText(b)})</option>`)
        .join("");
    addSel.disabled = compareBikes.length >= 4;

    // Render pills
    document.getElementById("detail-cmp-chips").innerHTML = compareBikes.map((b, idx) => `
      <span class="cmp-bike-pill" style="--bike-color:${b.color}">
        <span class="bike-dot" style="--bike-color:${b.color}"></span>
        ${b.shortName}${idx === 0 ? " (actual)" : ""}
        ${idx > 0 ? `<button type="button" data-remove-cmp="${b.id}" aria-label="Quitar ${b.name}">×</button>` : ""}
      </span>
    `).join("");

    const wrap = document.getElementById("detail-cmp-wrap");
    if (compareBikes.length < 2) {
      wrap.innerHTML = `<div class="multi-cmp-empty">Añade al menos otra moto arriba o pulsa <strong>Rivales directas</strong> para compararlas lado a lado.</div>`;
      return;
    }

    const enriched = compareBikes.map((b) => ({
      bike: b,
      ergo: computeErgo(b),
      ecoNew: computeEconomics(b, "new"),
      ecoUsed: computeEconomics(b, "used")
    }));

    const minPrice = Math.min(...enriched.map((x) => x.bike.price));
    const minUsed = Math.min(...enriched.map((x) => x.bike.usedPrice));
    const minWeight = Math.min(...enriched.map((x) => x.bike.weight));
    const minLean = Math.min(...enriched.map((x) => x.ergo.lean));
    const maxComfort = Math.max(...enriched.map((x) => x.bike.comfortScore));
    const minCons = Math.min(...enriched.map((x) => x.bike.consumption));
    const minRpm = Math.min(...enriched.map((x) => x.bike.rpm120));
    const minTcoNew = Math.min(...enriched.map((x) => x.ecoNew.tco2y));
    const minTcoUsed = Math.min(...enriched.map((x) => x.ecoUsed.tco2y));

    wrap.innerHTML = `
      <table class="multi-cmp-table">
        <thead>
          <tr>
            <th>Característica</th>
            ${enriched.map(({ bike }, idx) => `
              <th>
                <div class="multi-cmp-col-head">
                  <img class="multi-cmp-thumb" src="${bike.image}" alt="${bike.name}" loading="lazy">
                  <div class="multi-cmp-col-title">
                    <span class="bike-dot" style="--bike-color:${bike.color}"></span>
                    <span>${bike.name}</span>
                  </div>
                  <div class="multi-cmp-col-actions">
                    ${idx > 0 ? `<button type="button" data-open-detail="${bike.id}">Ver ficha</button>` : `<span class="badge">Actual</span>`}
                    ${idx > 0 ? `<button type="button" data-pair-compare="${bike.id}">Cara a cara</button>` : ""}
                  </div>
                </div>
              </th>
            `).join("")}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Precio nueva</th>
            ${enriched.map(({ bike }) => `<td class="${bike.price === minPrice ? "multi-cmp-best" : ""}">${priceText(bike)}</td>`).join("")}
          </tr>
          <tr>
            <th scope="row">2.ª mano (horquilla)</th>
            ${enriched.map(({ bike }) => {
              const range = bike.usedPriceRange
                ? `${bike.usedPriceRange[0].toLocaleString("es-ES")}–${bike.usedPriceRange[1].toLocaleString("es-ES")} €`
                : `~${bike.usedPrice.toLocaleString("es-ES")} €`;
              return `<td class="${bike.usedPrice === minUsed ? "multi-cmp-best" : ""}">~${bike.usedPrice.toLocaleString("es-ES")} €<br><span class="hint-text">${range}</span></td>`;
            }).join("")}
          </tr>
          <tr>
            <th scope="row">Carnet A2 / Potencia</th>
            ${enriched.map(({ bike }) => `<td>${bike.specs ? bike.specs.power : bike.a2Type}</td>`).join("")}
          </tr>
          <tr>
            <th scope="row">Motor</th>
            ${enriched.map(({ bike }) => `<td>${bike.engine}</td>`).join("")}
          </tr>
          <tr>
            <th scope="row">Peso / Asiento</th>
            ${enriched.map(({ bike }) => `<td class="${bike.weight === minWeight ? "multi-cmp-best" : ""}">${bike.weight} kg · ${bike.seatHeight} mm</td>`).join("")}
          </tr>
          <tr>
            <th scope="row">Postura (${state.height} cm)</th>
            ${enriched.map(({ bike, ergo }) => `
              <td class="${ergo.lean === minLean ? "multi-cmp-best" : ""}">
                Torso ${ergo.lean}° · Cuello ${ergo.neck}°<br>
                <span class="hint-text">Muñecas ${ergo.wrists}% · Rodilla ${ergo.knee}°</span>
              </td>
            `).join("")}
          </tr>
          <tr>
            <th scope="row">Maniobrabilidad</th>
            ${enriched.map(({ bike }) => {
              const best = Math.max(...enriched.map((x) => computeManeuver(x.bike).score));
              const m = computeManeuver(bike);
              return `<td class="${m.score === best ? "multi-cmp-best" : ""}">${m.text} / 10<br><span class="hint-text">${m.turnTxt} · batalla ${bike.wheelbase} mm</span></td>`;
            }).join("")}
          </tr>
          <tr>
            <th scope="row">Confort postural</th>
            ${enriched.map(({ bike }) => `<td class="${bike.comfortScore === maxComfort ? "multi-cmp-best" : ""}">${bike.comfortScore.toFixed(1)} / 10</td>`).join("")}
          </tr>
          <tr>
            <th scope="row">Consumo / Depósito</th>
            ${enriched.map(({ bike }) => {
              const rangeKm = Math.round((bike.tank / bike.consumption) * 100);
              return `<td class="${bike.consumption === minCons ? "multi-cmp-best" : ""}">${bike.consumption.toFixed(1).replace(".", ",")} L/100 · ${bike.tank} L (~${rangeKm} km)</td>`;
            }).join("")}
          </tr>
          <tr>
            <th scope="row">120 km/h (6.ª)</th>
            ${enriched.map(({ bike }) => `<td class="${bike.rpm120 === minRpm ? "multi-cmp-best" : ""}">~${bike.rpm120.toLocaleString("es-ES")} rpm</td>`).join("")}
          </tr>
          <tr>
            <th scope="row">TCO 2 años (nueva)</th>
            ${enriched.map(({ ecoNew }) => `<td class="${ecoNew.tco2y === minTcoNew ? "multi-cmp-best" : ""}">${ecoNew.tco2y.toLocaleString("es-ES")} € <span class="hint-text">(-${ecoNew.depPct}%${ecoNew.isUsed ? " · 2.ª mano" : ""})</span></td>`).join("")}
          </tr>
          <tr>
            <th scope="row">TCO 2 años (2.ª mano)</th>
            ${enriched.map(({ ecoUsed }) => `<td class="${ecoUsed.tco2y === minTcoUsed ? "multi-cmp-best" : ""}">${ecoUsed.tco2y.toLocaleString("es-ES")} € <span class="hint-text">(-${ecoUsed.depPct}%)</span></td>`).join("")}
          </tr>
          <tr>
            <th scope="row">Electrónica</th>
            ${enriched.map(({ bike }) => `<td>${bike.specs ? bike.specs.electronics : "—"}</td>`).join("")}
          </tr>
          <tr>
            <th scope="row">Frenos / Suspensión</th>
            ${enriched.map(({ bike }) => `<td>${bike.specs ? `${bike.specs.brakes}<br><span class="hint-text">${bike.specs.suspension}</span>` : "—"}</td>`).join("")}
          </tr>
        </tbody>
      </table>
    `;
  }

  function renderDetail() {
    const bike = getBike(state.detailId);
    const ergo = computeErgo(bike);
    const ecoNew = computeEconomics(bike, "new");
    const ecoUsed = computeEconomics(bike, "used");

    renderDetailList();

    // Header
    document.getElementById("detail-bike-name").textContent = bike.name;
    document.getElementById("detail-bike-sub").textContent =
      `${bike.category} · ${bike.engine} · ${bike.weight} kg`;
    document.getElementById("detail-badges").innerHTML = `
      <span class="badge ${bike.isRStyle ? "r-style" : ""}">${bike.isRStyle ? "Estética R" : "Naked"}</span>
      <span class="badge">${bike.a2Type}</span>
      <span class="badge">Asiento ${bike.seatHeight} mm</span>
    `;

    // Carousel
    renderCarousel(bike);

    // Summary
    document.getElementById("detail-summary").textContent = bike.summary;

    // Prices (New vs Second-Hand)
    const [uMin, uMax] = bike.usedPriceRange || [Math.round(bike.usedPrice * 0.9), Math.round(bike.usedPrice * 1.1)];
    const markerPct = Math.max(15, Math.min(85, Math.round(((bike.usedPrice - uMin) / Math.max(1, uMax - uMin)) * 76 + 12)));
    const buySavings = bike.price - bike.usedPrice;
    const tcoSavings = ecoNew.tco2y - ecoUsed.tco2y;

    document.getElementById("detail-prices").innerHTML = `
      ${bike.usedOnly ? "" : `<article class="price-card">
        <div class="price-card-top">
          <span class="price-card-label">Precio nueva (PVP)</span>
          <span class="badge">${bike.a2KitCost > 0 ? `+${bike.a2KitCost} € kit A2` : "Nativa A2 · 0 € kit"}</span>
        </div>
        <div class="price-big">${bike.price.toLocaleString("es-ES")} €</div>
        <p class="price-tip">${bike.priceNote || "PVP orientativo en concesionarios de España."}</p>
        <div class="price-meta-list">
          <div class="price-meta-item">
            <span>Reventa est. 2 años</span>
            <strong>${ecoNew.resale2y.toLocaleString("es-ES")} € (-${bike.depreciation2yPct}%)</strong>
          </div>
          <div class="price-meta-item">
            <span>TCO real 2 años</span>
            <strong>${ecoNew.tco2y.toLocaleString("es-ES")} € (~${ecoNew.perMonth} €/mes)</strong>
          </div>
          <div class="price-meta-item">
            <span>Seguro A2 estimado</span>
            <strong>~${bike.insuranceYear} €/año</strong>
          </div>
          <div class="price-meta-item">
            <span>Mantenimiento medio</span>
            <strong>~${bike.maintYear} €/año</strong>
          </div>
        </div>
      </article>`}

      <article class="price-card">
        <div class="price-card-top">
          <span class="price-card-label">Segunda mano (${bike.usedNote})</span>
          <span class="badge tone-good">${bike.usedOnly ? "Descatalogada" : `-${buySavings.toLocaleString("es-ES")} € compra`}</span>
        </div>
        <div class="price-big tone-good">~${bike.usedPrice.toLocaleString("es-ES")} €</div>
        <div>
          <div class="price-range-bar" aria-label="Horquilla de precios de segunda mano">
            <div class="price-range-fill"></div>
            <div class="price-range-marker" style="left:${markerPct}%"></div>
          </div>
          <div class="price-range-labels">
            <span>Mín. ${uMin.toLocaleString("es-ES")} €</span>
            <span>Media mercado</span>
            <span>Máx. ${uMax.toLocaleString("es-ES")} €</span>
          </div>
        </div>
        <p class="price-tip">${bike.usedTips || "Valores orientativos del mercado de ocasión en España."}</p>
        <div class="price-meta-list">
          <div class="price-meta-item">
            <span>Reventa est. 2 años</span>
            <strong>${ecoUsed.resale2y.toLocaleString("es-ES")} € (-${bike.usedDep2yPct}%)</strong>
          </div>
          <div class="price-meta-item">
            <span>TCO real 2 años</span>
            <strong class="tone-good">${ecoUsed.tco2y.toLocaleString("es-ES")} €${bike.usedOnly ? "" : ` (-${tcoSavings.toLocaleString("es-ES")} €)`}</strong>
          </div>
        </div>
      </article>
    `;

    // KPIs & Full Specs
    document.getElementById("detail-ergo-hint").textContent =
      `Postura para ${(state.height / 100).toFixed(2).replace(".", ",")} m · ${ergo.footing}`;
    const rangeKm = Math.round((bike.tank / bike.consumption) * 100);
    const rpmPct = Math.round((bike.rpm120 / bike.redline) * 100);

    document.getElementById("detail-kpis").innerHTML = `
      <div class="metric-tile">
        <span class="metric-label">Potencia / A2</span>
        <strong class="metric-value" style="font-size:0.98rem">${bike.specs ? bike.specs.power.split(" (")[0] : bike.a2Type}</strong>
        <span class="metric-note">${bike.a2Type}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-label">Peso en orden de marcha</span>
        <strong class="metric-value">${bike.weight} kg</strong>
        <span class="metric-note">Asiento ${bike.seatHeight} mm</span>
      </div>
      <div class="metric-tile">
        <span class="metric-label">Consumo y autonomía</span>
        <strong class="metric-value">${bike.consumption.toFixed(1).replace(".", ",")} L</strong>
        <span class="metric-note">~${rangeKm} km (${bike.tank} L)</span>
      </div>
      <div class="metric-tile">
        <span class="metric-label">Autovía 120 km/h (6.ª)</span>
        <strong class="metric-value">~${bike.rpm120.toLocaleString("es-ES")} rpm</strong>
        <span class="metric-note">${rpmPct}% de línea roja</span>
      </div>
      <div class="metric-tile">
        <span class="metric-label">Inclinación / Cuello</span>
        <strong class="metric-value">${ergo.lean}° / ${ergo.neck}°</strong>
        <span class="metric-note">Muñecas ${ergo.wrists}% · Rodilla ${ergo.knee}°</span>
      </div>
      <div class="metric-tile">
        <span class="metric-label">Confort / Aire</span>
        <strong class="metric-value">${bike.comfortScore.toFixed(1)} / 10</strong>
        <span class="metric-note">Protección viento ${bike.windProtection}/10</span>
      </div>
      <div class="metric-tile">
        <span class="metric-label">Maniobrabilidad</span>
        <strong class="metric-value">${computeManeuver(bike).text} / 10</strong>
        <span class="metric-note">${computeManeuver(bike).turnTxt} · batalla ${bike.wheelbase} mm</span>
      </div>
    `;

    const s = bike.specs || {};
    document.getElementById("detail-specs").innerHTML = `
      <div class="spec-row"><dt>Motor</dt><dd>${bike.engine}</dd></div>
      <div class="spec-row"><dt>Par motor</dt><dd>${s.torque || "—"}</dd></div>
      <div class="spec-row"><dt>Transmisión</dt><dd>${s.transmission || "6 velocidades"}</dd></div>
      <div class="spec-row"><dt>Manillar y ergonomía</dt><dd>${bike.handlebarType}</dd></div>
      <div class="spec-row"><dt>Suspensiones</dt><dd>${s.suspension || "—"}</dd></div>
      <div class="spec-row"><dt>Frenos</dt><dd>${s.brakes || "—"}</dd></div>
      <div class="spec-row" style="grid-column:1 / -1"><dt>Electrónica y equipamiento</dt><dd>${s.electronics || "—"}</dd></div>
    `;

    document.getElementById("detail-pros-cons").innerHTML = `
      <div class="pros-box">
        <h3>Puntos fuertes</h3>
        <ul>${(bike.pros || []).map((p) => `<li>${p}</li>`).join("")}</ul>
      </div>
      <div class="cons-box">
        <h3>A tener en cuenta</h3>
        <ul>${(bike.cons || []).map((c) => `<li>${c}</li>`).join("")}</ul>
      </div>
    `;

    // Multi-bike comparison
    renderDetailCompare(bike);
  }

  /* -------------------------------------------------------
     Render View 2: Cara a Cara
     ------------------------------------------------------- */
  function renderCompare() {
    const a = getBike(state.compareA);
    const b = getBike(state.compareB);
    const ea = computeErgo(a);
    const eb = computeErgo(b);

    document.getElementById("cmp-height-lbl").textContent = `${state.height} cm`;

    const colorA = "#ef4444";
    const colorB = "#3b82f6";

    document.getElementById("compare-svg").innerHTML = `
      ${renderGridSVG()}
      ${renderBikeChassis(b, true)}
      ${renderBikeChassis(a, false)}
      ${renderRiderSkeleton(b, colorB, true, false)}
      ${renderRiderSkeleton(a, colorA, false, false)}
    `;

    const dLean = ea.lean - eb.lean;
    const dNeck = ea.neck - eb.neck;
    const dWrist = ea.wrists - eb.wrists;
    const dSeat = a.seatHeight - b.seatHeight;

    const fmtDiff = (val, unit, lowerBetter = true) => {
      if (val === 0) return `Igual (${unit})`;
      const sign = val > 0 ? "+" : "";
      const better = lowerBetter ? val < 0 : val > 0;
      const cls = better ? "tone-good" : "tone-warn";
      return `<span class="${cls}">${sign}${val}${unit} (${a.shortName})</span>`;
    };

    document.getElementById("compare-deltas").innerHTML = `
      <div class="delta-chip">Torso<strong>${ea.lean}° vs ${eb.lean}°</strong>${fmtDiff(dLean, "°")}</div>
      <div class="delta-chip">Cuello<strong>${ea.neck}° vs ${eb.neck}°</strong>${fmtDiff(dNeck, "°")}</div>
      <div class="delta-chip">Muñecas<strong>${ea.wrists}% vs ${eb.wrists}%</strong>${fmtDiff(dWrist, "%")}</div>
      <div class="delta-chip">Asiento<strong>${a.seatHeight} vs ${b.seatHeight} mm</strong><span>${dSeat >= 0 ? "+" : ""}${dSeat} mm</span></div>
    `;

    const metrics = [
      { label: "Comodidad postural (más es mejor)", va: a.comfortScore * 10, vb: b.comfortScore * 10, txta: `${a.comfortScore}/10`, txtb: `${b.comfortScore}/10` },
      { label: "Maniobrabilidad (más es mejor)", va: computeManeuver(a).score * 10, vb: computeManeuver(b).score * 10, txta: `${computeManeuver(a).text}/10 (${computeManeuver(a).turnTxt})`, txtb: `${computeManeuver(b).text}/10 (${computeManeuver(b).turnTxt})` },
      { label: "Altura del asiento (mm)", va: ((a.seatHeight - 740) / 110) * 100, vb: ((b.seatHeight - 740) / 110) * 100, txta: `${a.seatHeight} mm`, txtb: `${b.seatHeight} mm` },
      { label: "Protección viento (Carretera / Autovía)", va: a.windProtection * 10, vb: b.windProtection * 10, txta: `${a.windProtection}/10`, txtb: `${b.windProtection}/10` },
      { label: "Carga en muñecas (menos es mejor)", va: ea.wrists, vb: eb.wrists, txta: `${ea.wrists}%`, txtb: `${eb.wrists}%` },
      { label: "Autonomía / Depósito", va: (a.tank / 18) * 100, vb: (b.tank / 18) * 100, txta: `${a.tank} L`, txtb: `${b.tank} L` }
    ];

    document.getElementById("compare-bars").innerHTML = metrics.map((m) => `
      <div>
        <div class="cmp-row-head">
          <span>${m.label}</span>
          <span><strong style="color:${colorA}">${m.txta}</strong> · <strong style="color:${colorB}">${m.txtb}</strong></span>
        </div>
        <div class="dual-bar">
          <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, m.va)}%;background:${colorA}"></div></div>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, m.vb)}%;background:${colorB}"></div></div>
        </div>
      </div>
    `).join("");

    const winner = a.comfortScore >= b.comfortScore ? a : b;
    const loser = winner.id === a.id ? b : a;
    document.getElementById("compare-verdict").innerHTML = `
      <strong>Veredicto postura:</strong> Para uso diario en carretera secundaria, ciudad y viajes por autovía, la <strong>${winner.name}</strong> exige menos a tu cuello y muñecas que la <strong>${loser.name}</strong> (${Math.abs(ea.lean - eb.lean)}° de diferencia en inclinación de espalda).
    `;
  }

  /* -------------------------------------------------------
     Render View 3: Ranking Dinámico según Uso Real
     ------------------------------------------------------- */
  function renderRanking() {
    const w = state.weights;
    const totalW = Math.max(1, w.estetica + w.cuello + w.carretera + w.ciudad + w.autovia + w.maniobra);

    const ranked = BIKES.map((b) => {
      const score = (
        b.scores.estetica * w.estetica +
        b.scores.cuello * w.cuello +
        b.scores.carretera * w.carretera +
        b.scores.ciudad * w.ciudad +
        b.scores.autovia * w.autovia +
        computeManeuver(b).score * w.maniobra
      ) / totalW;
      return { bike: b, score };
    }).sort((x, y) => y.score - x.score);

    const list = document.getElementById("ranking-list");
    list.innerHTML = ranked.map(({ bike, score }, idx) => {
      const ergo = computeErgo(bike);
      return `
        <button type="button" class="rank-card" data-jump="${bike.id}">
          <span class="rank-pos ${idx === 0 ? "top1" : ""}">#${idx + 1}</span>
          <img class="rank-thumb" src="${bike.image}" alt="${bike.name} vista lateral" loading="lazy">
          <div>
            <div class="rank-title-row">
              <span class="bike-dot" style="--bike-color:${bike.color}"></span>
              <span class="rank-name">${bike.name}</span>
              <span class="badge ${bike.isRStyle ? "r-style" : ""}">${bike.isRStyle ? "Estética R" : "Naked"}</span>
            </div>
            <p class="rank-desc">${bike.handlebarType} · ${priceText(bike)}</p>
            <div class="rank-bars">
              <span class="mini-tag">Asiento ${bike.seatHeight} mm</span>
              <span class="mini-tag">Torso ${ergo.lean}°</span>
              <span class="mini-tag">Cuello ${ergo.neck}°</span>
              <span class="mini-tag">Carretera: ${bike.scores.carretera}/10</span>
              <span class="mini-tag">Autovía: ${bike.scores.autovia}/10</span>
              <span class="mini-tag">Maniobra: ${computeManeuver(bike).text}/10</span>
            </div>
          </div>
          <div class="rank-score" style="color:${idx === 0 ? "var(--good)" : "var(--text)"}">
            ${score.toFixed(1)}
            <span>/ 10</span>
          </div>
        </button>
      `;
    }).join("");

    list.querySelectorAll(".rank-card").forEach((card) => {
      card.addEventListener("click", () => {
        state.selectedId = card.dataset.jump;
        switchView("simulador");
        renderSimulator();
      });
    });
  }

  /* -------------------------------------------------------
     Render View 4: Costes, RPM 120, Consumo y Depreciación 2 años
     ------------------------------------------------------- */
  function computeEconomics(bike, mode = state.buyMode) {
    const totalKmYear = state.kmRoad + state.kmCity;
    const roadRatio = totalKmYear > 0 ? state.kmRoad / totalKmYear : 0.6;
    const cityRatio = 1 - roadRatio;
    // City adds ~12% consumption, steady road/highway saves ~5%
    const adjConsumption = +(bike.consumption * (roadRatio * 0.95 + cityRatio * 1.12)).toFixed(2);
    const rangeKm = Math.round((bike.tank / adjConsumption) * 100);
    const fuelYear = Math.round((totalKmYear / 100) * adjConsumption * state.fuelPrice);
    const fuel2y = fuelYear * 2;
    const fixed2y = (bike.insuranceYear + bike.maintYear) * 2;

    const isUsed = mode === "used" || bike.usedOnly;
    const buyPrice = isUsed ? bike.usedPrice : bike.price;
    const depPct = isUsed ? bike.usedDep2yPct : bike.depreciation2yPct;
    // Used A2 bikes are typically already limited; include ~250 EUR transfer/ITP fee
    const extraFee = isUsed ? 250 : bike.a2KitCost;
    const depEur = Math.round(buyPrice * (depPct / 100));
    const resale2y = buyPrice - depEur;
    const tco2y = depEur + fuel2y + fixed2y + extraFee;
    const perMonth = Math.round(tco2y / 24);
    const rpmPct = Math.round((bike.rpm120 / bike.redline) * 100);
    return { isUsed, buyPrice, depPct, extraFee, adjConsumption, rangeKm, fuelYear, fuel2y, fixed2y, depEur, resale2y, tco2y, perMonth, rpmPct };
  }

  function renderCosts() {
    const totalKmYear = state.kmRoad + state.kmCity;
    const modeLabel = state.buyMode === "used" ? "2.ª mano" : "Nueva";
    document.getElementById("cost-km-total").textContent =
      `${modeLabel} · ${totalKmYear.toLocaleString("es-ES")} km/año (${(totalKmYear * 2).toLocaleString("es-ES")} km en 2 años)`;

    const items = BIKES.map((bike) => ({
      bike,
      eco: computeEconomics(bike, state.buyMode),
      ecoNew: computeEconomics(bike, "new"),
      ecoUsed: computeEconomics(bike, "used")
    }));
    items.sort((a, b) => {
      if (state.costSort === "depreciation") return a.eco.depEur - b.eco.depEur;
      if (state.costSort === "consumption") return a.eco.adjConsumption - b.eco.adjConsumption;
      if (state.costSort === "rpm120") return a.bike.rpm120 - b.bike.rpm120;
      return a.eco.tco2y - b.eco.tco2y;
    });

    const minTco = Math.min(...items.map((x) => x.eco.tco2y));
    const maxTco = Math.max(...items.map((x) => x.eco.tco2y));
    const tcoSpan = Math.max(1, maxTco - minTco);

    document.getElementById("cost-cards-list").innerHTML = items.map(({ bike, eco, ecoNew, ecoUsed }) => {
      const rpmColor = bike.rpm120 <= 5300 ? "var(--good)" : bike.rpm120 <= 6200 ? "var(--warn)" : "var(--bad)";
      const rpmLabel = bike.rpm120 <= 5300 ? "Muy desahogada" : bike.rpm120 <= 6200 ? "Régimen medio" : "Revolucionada";
      const tcoRatio = (eco.tco2y - minTco) / tcoSpan;
      const tcoBarPct = Math.round(18 + tcoRatio * 82);
      const tcoColor = tcoRatio <= 0.35 ? "var(--good)" : tcoRatio <= 0.70 ? "var(--warn)" : "var(--bad)";
      const tcoLabel = tcoRatio <= 0.35 ? "Coste bajo" : tcoRatio <= 0.70 ? "Coste medio" : "Coste alto";
      const diffFromMin = eco.tco2y - minTco;
      const tcoDiffTxt = diffFromMin === 0 ? "La más económica" : `+${diffFromMin.toLocaleString("es-ES")} € vs mínima`;
      const savingsUsed = ecoNew.tco2y - ecoUsed.tco2y;
      const feeText = eco.isUsed
        ? `${bike.usedNote} · Transf. ~${eco.extraFee} €`
        : (bike.a2KitCost > 0 ? `Kit A2 +${bike.a2KitCost} €` : "Nativa A2 (0 € kit)");
      const compareLine = bike.usedOnly
        ? "Descatalogada: solo de segunda mano"
        : eco.isUsed
        ? `<span class="tone-good">Ahorras ~${savingsUsed.toLocaleString("es-ES")} € en 2 años vs nueva (${bike.price.toLocaleString("es-ES")} €)</span>`
        : `En 2.ª mano (~${bike.usedPrice.toLocaleString("es-ES")} €): TCO ~${ecoUsed.tco2y.toLocaleString("es-ES")} € <span class="tone-good">(-${savingsUsed.toLocaleString("es-ES")} €)</span>`;
      const depTone = eco.depPct <= 14 ? "tone-good" : eco.depPct <= 22 ? "tone-warn" : "tone-bad";

      return `
        <article class="cost-card">
          <div class="cost-card-head">
            <img class="rank-thumb" src="${bike.image}" alt="${bike.name}" loading="lazy">
            <div>
              <div class="rank-title-row">
                <span class="bike-dot" style="--bike-color:${bike.color}"></span>
                <span class="rank-name">${bike.name}</span>
                <span class="badge">${eco.isUsed ? "2.ª mano ~" : ""}${eco.buyPrice.toLocaleString("es-ES")} €</span>
              </div>
              <p class="rank-desc">Reventa est. 2 años: <strong>${eco.resale2y.toLocaleString("es-ES")} €</strong> · ${feeText}</p>
              <p class="rank-desc">${compareLine}</p>
            </div>
            <div class="cost-tco-box">
              <span class="cost-tco-val" style="color:${tcoColor}">${eco.tco2y.toLocaleString("es-ES")} €</span>
              <span class="cost-tco-sub">TCO 2 años (~${eco.perMonth} €/mes)</span>
            </div>
          </div>

          <div class="rpm-meter">
            <div class="rpm-meter-head">
              <span>120 km/h en 6.ª: <strong style="color:${rpmColor}">~${bike.rpm120.toLocaleString("es-ES")} rpm</strong> (${rpmLabel})</span>
              <span class="hint-text">${eco.rpmPct}% de ${bike.redline.toLocaleString("es-ES")} rpm</span>
            </div>
            <div class="rpm-track"><div class="rpm-fill" style="width:${Math.min(100, eco.rpmPct)}%;background:${rpmColor}"></div></div>
          </div>

          <div class="rpm-meter">
            <div class="rpm-meter-head">
              <span>Coste total 2 años: <strong style="color:${tcoColor}">${eco.tco2y.toLocaleString("es-ES")} €</strong> (${tcoLabel})</span>
              <span class="hint-text">${tcoDiffTxt}</span>
            </div>
            <div class="rpm-track"><div class="rpm-fill" style="width:${tcoBarPct}%;background:${tcoColor}"></div></div>
          </div>

          <div class="cost-grid">
            <div class="cost-cell">
              <span>Consumo / Autonomía</span>
              <strong>${eco.adjConsumption.toFixed(1).replace(".", ",")} L · ~${eco.rangeKm} km</strong>
            </div>
            <div class="cost-cell">
              <span>Gasolina (2 años)</span>
              <strong>${eco.fuel2y.toLocaleString("es-ES")} € (${eco.fuelYear} €/año)</strong>
            </div>
            <div class="cost-cell">
              <span>Seguro + Mant. (2 años)</span>
              <strong>${eco.fixed2y.toLocaleString("es-ES")} €</strong>
            </div>
            <div class="cost-cell">
              <span>Depreciación 2 años</span>
              <strong class="${depTone}">-${eco.depEur.toLocaleString("es-ES")} € (-${eco.depPct}%)</strong>
            </div>
          </div>
        </article>
      `;
    }).join("");
  }

  /* -------------------------------------------------------
     Render View 5: Responsive Sortable Table
     ------------------------------------------------------- */
  function renderTable() {
    let rows = BIKES.map((b) => ({ bike: b, ergo: computeErgo(b) }));

    if (state.tableFilter === "r") rows = rows.filter((r) => r.bike.isRStyle);
    else if (state.tableFilter === "naked") rows = rows.filter((r) => !r.bike.isRStyle);
    else if (state.tableFilter === "civil") rows = rows.filter((r) => r.ergo.lean <= 27);

    const { key, dir } = state.tableSort;
    const mult = dir === "asc" ? 1 : -1;
    rows.sort((a, b) => {
      if (key === "name") return a.bike.name.localeCompare(b.bike.name, "es", { sensitivity: "base" }) * mult;
      const val = (r) => {
        if (key === "lean") return r.ergo.lean;
        if (key === "neck") return r.ergo.neck;
        if (key === "wrists") return r.ergo.wrists;
        if (key === "seat") return r.bike.seatHeight;
        if (key === "rpm120") return r.bike.rpm120;
        if (key === "consumption") return r.bike.consumption;
        if (key === "tank") return r.bike.tank;
        if (key === "price") return r.bike.price;
        if (key === "maneuver") return computeManeuver(r.bike).score;
        return 0;
      };
      return (val(a) - val(b)) * mult;
    });

    document.querySelectorAll(".sort-btn").forEach((btn) => {
      btn.classList.remove("sorted-asc", "sorted-desc");
      if (btn.dataset.sort === key) btn.classList.add(dir === "asc" ? "sorted-asc" : "sorted-desc");
    });

    document.getElementById("bikes-tbody").innerHTML = rows.map(({ bike, ergo }) => {
      const leanCls = ergo.lean <= 22 ? "tone-good" : ergo.lean <= 30 ? "tone-warn" : "tone-bad";
      return `
        <tr>
          <th scope="row">
            <button type="button" class="table-bike-link" data-table-detail="${bike.id}" title="Abrir ficha completa de ${bike.name}">
              <img class="table-thumb" src="${bike.image}" alt="${bike.name}" loading="lazy">
              <span>${bike.name}</span>
            </button>
          </th>
          <td class="${leanCls}"><strong>${ergo.lean}°</strong></td>
          <td>${ergo.neck}°</td>
          <td>${ergo.wrists}%</td>
          <td>${bike.seatHeight} mm</td>
          <td>~${bike.rpm120.toLocaleString("es-ES")}</td>
          <td>${bike.consumption.toFixed(1).replace(".", ",")} L</td>
          <td>${bike.handlebarType}</td>
          <td>${bike.a2Type}</td>
          <td>${bike.tank} L</td>
          <td>${priceText(bike)}</td>
          <td title="${computeManeuver(bike).turnTxt}">${computeManeuver(bike).text}</td>
        </tr>
      `;
    }).join("");
  }

  /* -------------------------------------------------------
     Navigation & Tabs (Accessible, supports hidden=until-found)
     ------------------------------------------------------- */
  function switchView(viewName) {
    state.view = viewName;
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.setAttribute("aria-selected", btn.dataset.view === viewName ? "true" : "false");
    });
    document.querySelectorAll(".view-panel").forEach((panel) => {
      const isTarget = panel.id === `view-${viewName}`;
      if (isTarget) {
        panel.removeAttribute("hidden");
      } else {
        panel.setAttribute("hidden", "until-found");
      }
    });
    if (viewName === "detalle") renderDetail();
    if (viewName === "comparar") renderCompare();
    if (viewName === "uso") renderRanking();
    if (viewName === "costes") renderCosts();
    if (viewName === "ficha") renderTable();
  }

  /* -------------------------------------------------------
     Init UI & Event Listeners
     ------------------------------------------------------- */
  function init() {
    // Populate Simulator Bike Chips
    const simList = document.getElementById("sim-bike-list");
    simList.innerHTML = BIKES.map((b) => `
      <button type="button" class="bike-chip" role="radio" aria-checked="${b.id === state.selectedId}" data-id="${b.id}" style="--bike-color:${b.color}">
        <img class="bike-thumb" src="${b.image}" alt="${b.name}" loading="lazy">
        <span class="bike-chip-info">
          <span class="bike-chip-name">${b.name}</span>
          <span class="bike-chip-meta">${b.isRStyle ? "Estética R" : "Naked"} · ${b.baseLean}° · ${b.seatHeight} mm</span>
        </span>
      </button>
    `).join("");

    simList.addEventListener("click", (e) => {
      const btn = e.target.closest(".bike-chip");
      if (!btn) return;
      state.selectedId = btn.dataset.id;
      renderSimulator();
    });

    // Quick jump from Simulator to Detail Ficha
    document.getElementById("sim-open-detail").addEventListener("click", () => {
      openBikeDetail(state.selectedId);
    });

    // Detail View: Filter, Bike List, Carousel, Quick Actions & Multi-Bike Compare
    document.querySelectorAll("[data-detail-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.detailFilter = btn.dataset.detailFilter;
        document.querySelectorAll("[data-detail-filter]").forEach((b) => b.classList.toggle("active", b === btn));
        renderDetailList();
      });
    });

    document.getElementById("detail-bike-list").addEventListener("click", (e) => {
      const btn = e.target.closest(".bike-chip");
      if (!btn) return;
      state.detailId = btn.dataset.id;
      state.carouselIndex = 0;
      state.detailCompareIds = state.detailCompareIds.filter((id) => id !== state.detailId);
      renderDetail();
    });

    document.getElementById("detail-go-posture").addEventListener("click", () => {
      state.selectedId = state.detailId;
      switchView("simulador");
      renderSimulator();
    });

    document.getElementById("detail-go-compare").addEventListener("click", () => {
      state.compareA = state.detailId;
      if (state.compareB === state.detailId) {
        const rival = getDefaultRivals(getBike(state.detailId), 1)[0];
        if (rival) state.compareB = rival;
      }
      document.getElementById("compare-a").value = state.compareA;
      document.getElementById("compare-b").value = state.compareB;
      switchView("comparar");
      renderCompare();
    });

    const stepCarousel = (delta) => {
      state.carouselIndex += delta;
      renderCarousel(getBike(state.detailId));
    };
    document.getElementById("carousel-prev").addEventListener("click", () => stepCarousel(-1));
    document.getElementById("carousel-next").addEventListener("click", () => stepCarousel(1));
    document.getElementById("carousel-dots").addEventListener("click", (e) => {
      const dot = e.target.closest("[data-slide]");
      if (!dot) return;
      state.carouselIndex = Number(dot.dataset.slide);
      renderCarousel(getBike(state.detailId));
    });
    document.getElementById("carousel-thumbs").addEventListener("click", (e) => {
      const thumb = e.target.closest("[data-slide]");
      if (!thumb) return;
      state.carouselIndex = Number(thumb.dataset.slide);
      renderCarousel(getBike(state.detailId));
    });

    // Touch swipe on carousel
    let touchStartX = null;
    const viewportEl = document.getElementById("carousel-viewport");
    viewportEl.addEventListener("touchstart", (e) => {
      touchStartX = e.changedTouches[0].clientX;
    }, { passive: true });
    viewportEl.addEventListener("touchend", (e) => {
      if (touchStartX === null) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      touchStartX = null;
      if (Math.abs(dx) > 40) stepCarousel(dx < 0 ? 1 : -1);
    }, { passive: true });

    // Keyboard navigation for carousel when Detail view is active
    document.addEventListener("keydown", (e) => {
      if (state.view !== "detalle") return;
      if (e.target.matches("input, select, textarea")) return;
      if (e.key === "ArrowLeft") stepCarousel(-1);
      if (e.key === "ArrowRight") stepCarousel(1);
    });

    // Multi-bike comparison controls
    document.getElementById("detail-cmp-add").addEventListener("change", (e) => {
      const id = e.target.value;
      if (!id) return;
      if (!state.detailCompareIds.includes(id) && id !== state.detailId && state.detailCompareIds.length < 3) {
        state.detailCompareIds.push(id);
        renderDetailCompare(getBike(state.detailId));
      }
      e.target.value = "";
    });
    document.getElementById("detail-cmp-rivals").addEventListener("click", () => {
      state.detailCompareIds = getDefaultRivals(getBike(state.detailId), 3);
      renderDetailCompare(getBike(state.detailId));
    });
    document.getElementById("detail-cmp-clear").addEventListener("click", () => {
      state.detailCompareIds = [];
      renderDetailCompare(getBike(state.detailId));
    });
    document.getElementById("detail-cmp-chips").addEventListener("click", (e) => {
      const rm = e.target.closest("[data-remove-cmp]");
      if (!rm) return;
      state.detailCompareIds = state.detailCompareIds.filter((id) => id !== rm.dataset.removeCmp);
      renderDetailCompare(getBike(state.detailId));
    });
    document.getElementById("detail-cmp-wrap").addEventListener("click", (e) => {
      const openBtn = e.target.closest("[data-open-detail]");
      if (openBtn) {
        openBikeDetail(openBtn.dataset.openDetail);
        return;
      }
      const pairBtn = e.target.closest("[data-pair-compare]");
      if (pairBtn) {
        state.compareA = state.detailId;
        state.compareB = pairBtn.dataset.pairCompare;
        document.getElementById("compare-a").value = state.compareA;
        document.getElementById("compare-b").value = state.compareB;
        switchView("comparar");
        renderCompare();
      }
    });

    // Clicking a bike in Table opens its Detail Ficha
    document.getElementById("bikes-tbody").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-table-detail]");
      if (!btn) return;
      openBikeDetail(btn.dataset.tableDetail);
    });

    // Populate Selects (Ghost + Compare A/B)
    const ghostSel = document.getElementById("ghost-select");
    const cmpA = document.getElementById("compare-a");
    const cmpB = document.getElementById("compare-b");
    BIKES.forEach((b) => {
      ghostSel.insertAdjacentHTML("beforeend", `<option value="${b.id}">${b.name} (${b.baseLean}°)</option>`);
      cmpA.insertAdjacentHTML("beforeend", `<option value="${b.id}">${b.name}</option>`);
      cmpB.insertAdjacentHTML("beforeend", `<option value="${b.id}">${b.name}</option>`);
    });
    ghostSel.value = state.ghostId;
    cmpA.value = state.compareA;
    cmpB.value = state.compareB;

    ghostSel.addEventListener("change", () => { state.ghostId = ghostSel.value; renderSimulator(); });
    cmpA.addEventListener("change", () => { state.compareA = cmpA.value; renderCompare(); });
    cmpB.addEventListener("change", () => { state.compareB = cmpB.value; renderCompare(); });
    document.getElementById("swap-compare").addEventListener("click", () => {
      [state.compareA, state.compareB] = [state.compareB, state.compareA];
      cmpA.value = state.compareA;
      cmpB.value = state.compareB;
      renderCompare();
    });

    // Rider Height & Inseam Sliders
    const heightIn = document.getElementById("rider-height");
    const inseamIn = document.getElementById("rider-inseam");
    const syncRider = () => {
      state.height = Number(heightIn.value);
      state.inseam = Number(inseamIn.value);
      document.getElementById("height-val").textContent = `${state.height} cm`;
      document.getElementById("inseam-val").textContent = `${state.inseam} cm`;
      document.getElementById("profile-summary").textContent =
        `Piloto de referencia: ${(state.height / 100).toFixed(2).replace(".", ",")} m · Diario · Carretera · Autovía`;
      renderSimulator();
      if (state.view === "detalle") renderDetail();
      if (state.view === "comparar") renderCompare();
      if (state.view === "uso") renderRanking();
      if (state.view === "ficha") renderTable();
    };
    heightIn.addEventListener("input", () => {
      // Automatically nudge inseam proportionally if user drags height
      inseamIn.value = Math.round(Number(heightIn.value) * 0.461);
      syncRider();
    });
    inseamIn.addEventListener("input", syncRider);
    document.getElementById("reset-rider").addEventListener("click", () => {
      heightIn.value = 180;
      inseamIn.value = 83;
      syncRider();
    });

    // Highway 120 km/h Wind Mode Toggle
    const speedBtn = document.getElementById("btn-speed-mode");
    speedBtn.addEventListener("click", () => {
      state.highwayMode = !state.highwayMode;
      speedBtn.setAttribute("aria-pressed", String(state.highwayMode));
      document.getElementById("speed-mode-label").textContent = state.highwayMode ? "Autovía / 120 km/h" : "Ciudad / 50 km/h";
      renderSimulator();
      if (state.view === "detalle") renderDetail();
      if (state.view === "comparar") renderCompare();
      if (state.view === "ficha") renderTable();
    });

    // Navigation Tabs + beforematch sync for hidden=until-found
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });
    document.querySelectorAll(".view-panel").forEach((panel) => {
      panel.addEventListener("beforematch", () => {
        switchView(panel.id.replace("view-", ""));
      });
    });

    // Usage Weight Sliders & Presets
    const weightKeys = ["estetica", "cuello", "carretera", "ciudad", "autovia", "maniobra"];
    const applyWeights = (obj) => {
      weightKeys.forEach((k) => {
        state.weights[k] = obj[k];
        document.getElementById(`w-${k}`).value = obj[k];
        document.getElementById(`wv-${k}`).textContent = `${obj[k]}%`;
      });
      renderRanking();
    };
    weightKeys.forEach((k) => {
      const el = document.getElementById(`w-${k}`);
      el.addEventListener("input", () => {
        state.weights[k] = Number(el.value);
        document.getElementById(`wv-${k}`).textContent = `${state.weights[k]}%`;
        renderRanking();
      });
    });
    const presets = {
      equilibrado: { estetica: 85, cuello: 90, carretera: 75, ciudad: 70, autovia: 65, maniobra: 60 },
      estetica:    { estetica: 100, cuello: 45, carretera: 65, ciudad: 50, autovia: 50, maniobra: 40 },
      confort:     { estetica: 35, cuello: 100, carretera: 85, ciudad: 90, autovia: 85, maniobra: 85 }
    };
    document.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => applyWeights(presets[btn.dataset.preset]));
    });

    // Costes / TCO sliders & sort
    const kmRoadEl = document.getElementById("km-road");
    const kmCityEl = document.getElementById("km-city");
    const fuelEl = document.getElementById("fuel-price");
    const costSortEl = document.getElementById("cost-sort");
    const syncCosts = () => {
      state.kmRoad = Number(kmRoadEl.value);
      state.kmCity = Number(kmCityEl.value);
      state.fuelPrice = Number(fuelEl.value);
      state.costSort = costSortEl.value;
      document.getElementById("km-road-val").textContent = `${state.kmRoad.toLocaleString("es-ES")} km`;
      document.getElementById("km-city-val").textContent = `${state.kmCity.toLocaleString("es-ES")} km`;
      document.getElementById("fuel-price-val").textContent = `${state.fuelPrice.toFixed(2).replace(".", ",")} €/L`;
      renderCosts();
    };
    kmRoadEl.addEventListener("input", syncCosts);
    kmCityEl.addEventListener("input", syncCosts);
    fuelEl.addEventListener("input", syncCosts);
    costSortEl.addEventListener("change", syncCosts);
    document.querySelectorAll("[data-buy]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.buyMode = btn.dataset.buy;
        document.querySelectorAll("[data-buy]").forEach((b) => b.classList.toggle("active", b === btn));
        renderCosts();
      });
    });

    // Table Filter & Sort
    document.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tableFilter = btn.dataset.filter;
        document.querySelectorAll("[data-filter]").forEach((b) => b.classList.toggle("active", b === btn));
        renderTable();
      });
    });
    document.querySelectorAll(".sort-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.sort;
        if (state.tableSort.key === key) {
          state.tableSort.dir = state.tableSort.dir === "asc" ? "desc" : "asc";
        } else {
          state.tableSort = { key, dir: "asc" };
        }
        renderTable();
      });
    });

    // Theme Toggle (Light / Dark override on :root)
    const toggleTheme = () => {
      const root = document.documentElement;
      const current = root.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      root.dataset.theme = current === "dark" ? "light" : "dark";
    };
    document.getElementById("theme-toggle").addEventListener("click", toggleTheme);
    document.getElementById("theme-toggle-mobile").addEventListener("click", toggleTheme);

    // Initial render
    renderSimulator();
    renderDetail();
    renderCompare();
    renderRanking();
    renderCosts();
    renderTable();
  }

  init();
})();
