/* =========================================================
   ErgoMoto A2 — Interactive Biomechanical Simulator & Comparator
   ========================================================= */
(() => {
  const BIKES = [...window.BIKES].sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }));

  const state = {
    view: "simulador",
    selectedId: "zontes-703rr",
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
      autovia: 65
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
    document.getElementById("sim-bike-sub").textContent = `${bike.engine} · ${bike.handlebarType} · ${bike.price.toLocaleString("es-ES")} €`;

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
    document.getElementById("sim-cruise").innerHTML = `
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
        <strong>-${bike.depreciation2yPct}% nueva · -${bike.usedDep2yPct}% 2.ª mano</strong>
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
    const totalW = Math.max(1, w.estetica + w.cuello + w.carretera + w.ciudad + w.autovia);

    const ranked = BIKES.map((b) => {
      const score = (
        b.scores.estetica * w.estetica +
        b.scores.cuello * w.cuello +
        b.scores.carretera * w.carretera +
        b.scores.ciudad * w.ciudad +
        b.scores.autovia * w.autovia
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
            <p class="rank-desc">${bike.handlebarType} · ${bike.price.toLocaleString("es-ES")} €</p>
            <div class="rank-bars">
              <span class="mini-tag">Asiento ${bike.seatHeight} mm</span>
              <span class="mini-tag">Torso ${ergo.lean}°</span>
              <span class="mini-tag">Cuello ${ergo.neck}°</span>
              <span class="mini-tag">Carretera: ${bike.scores.carretera}/10</span>
              <span class="mini-tag">Autovía: ${bike.scores.autovia}/10</span>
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

    const isUsed = mode === "used";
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
      const compareLine = eco.isUsed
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
            <span class="table-bike-cell">
              <img class="table-thumb" src="${bike.image}" alt="${bike.name}" loading="lazy">
              <span>${bike.name}</span>
            </span>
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
          <td>${bike.price.toLocaleString("es-ES")} €</td>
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
    const weightKeys = ["estetica", "cuello", "carretera", "ciudad", "autovia"];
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
      equilibrado: { estetica: 85, cuello: 90, carretera: 75, ciudad: 70, autovia: 65 },
      estetica:    { estetica: 100, cuello: 45, carretera: 65, ciudad: 50, autovia: 50 },
      confort:     { estetica: 35, cuello: 100, carretera: 85, ciudad: 90, autovia: 85 }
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
    renderCompare();
    renderRanking();
    renderCosts();
    renderTable();
  }

  init();
})();
