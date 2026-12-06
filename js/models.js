(() => {
  const getPerf = () => window.NG_PERF || { shipLod: 0, halo: true, faceStroke: true };

  /* ==================== Арт и 3D-модель корабля ==================== */
  function bakeReflection(canvas, color) {
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d");
    const bloom = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    bloom.addColorStop(0, color + "66");
    bloom.addColorStop(0.2, color + "52");
    bloom.addColorStop(0.4, color + "34");
    bloom.addColorStop(0.6, color + "1a");
    bloom.addColorStop(0.8, color + "08");
    bloom.addColorStop(1, color + "00");
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, 128, 128);
  }

  var vertices = [];
  var faces = [];
  var vertexIds = new Map();
  var edgeRecs = new Map();
  var jets = [];
  var beacons = [];
  function vertex(p) {
    const key = p.join(",");
    if (!vertexIds.has(key)) {
      vertexIds.set(key, vertices.length);
      vertices.push(p);
    }
    return vertexIds.get(key);
  }
  function face(points, material, normals, bias = 0) {
    const [a, b, c] = points;
    const u = b.map((n, i) => n - a[i]), v = c.map((n, i) => n - a[i]);
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const magnitude = Math.hypot(...normal);
    if (!magnitude) return;
    faces.push({ ids: points.map(vertex), normal: normal.map((n) => n / magnitude), material, normals, bias, edges: [] });
  }
  function edge(a, b, style) {
    const ia = vertex(a), ib = vertex(b);
    const key = ia < ib ? ia * 4096 + ib : ib * 4096 + ia;
    const sIdx = EDGE_STYLE_IDX[style] ?? 0;
    const rec = edgeRecs.get(key);
    if (rec) { rec.style = style; rec.styleIdx = sIdx; }
    else edgeRecs.set(key, { a: ia, b: ib, style, styleIdx: sIdx, faces: [] });
  }
  function loft(cx, sections, material, sides = 10, cap = material, opts = {}) {
    const origSides = sides;
    if (getPerf().shipLod && sides >= 12) {
      sides = Math.max(8, Math.round(sides * 0.65));
    }
    const bias = opts.bias ?? 0;
    const rings = sections.map(([z, y, rx, ry]) => Array.from({ length: sides }, (_, i) => {
      const a = (i + 0.5) * 2 * Math.PI / sides;
      return [cx + rx * Math.sin(a), y + ry * Math.cos(a), z];
    }));
    const normals = rings.map((ring, i) => ring.map((point, j) => {
      const prev = ring[(j + sides - 1) % sides], next = ring[(j + 1) % sides];
      const ahead = rings[Math.max(0, i - 1)][j], aft = rings[Math.min(rings.length - 1, i + 1)][j];
      const a = next.map((v, k) => v - prev[k]), b = aft.map((v, k) => v - ahead[k]);
      const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const length = Math.hypot(...n) || 1;
      return n.map((v) => v / length);
    }));
    face([...rings[0]].reverse(), material, void 0, bias);
    for (let i = 1; i < rings.length; i++) {
      for (let j = 0; j < sides; j++) {
        const k = (j + 1) % sides;
        face(
          [rings[i - 1][j], rings[i - 1][k], rings[i][k], rings[i][j]],
          material,
          [normals[i - 1][j], normals[i - 1][k], normals[i][k], normals[i][j]],
          bias
        );
      }
    }
    face(rings[rings.length - 1], cap, void 0, bias);
    for (const [i, style] of Object.entries(opts.rings ?? {})) {
      for (let j = 0; j < sides; j++) edge(rings[+i][j], rings[+i][(j + 1) % sides], style);
    }
    for (const [j, style] of Object.entries(opts.columns ?? {})) {
      const col = sides === origSides ? +j : Math.min(sides - 1, Math.round(+j * sides / origSides));
      for (let i = 1; i < rings.length; i++) edge(rings[i - 1][col], rings[i][col], style);
    }
  }
  function buildClassic() {
  loft(0, [
    [0.69, 0.015, 0.018, 0.015],
    [0.49, 0.04, 0.083, 0.065],
    [0.2, 0.052, 0.165, 0.109],
    [-0.1, 0.045, 0.178, 0.13],
    [-0.33, 0.022, 0.123, 0.089],
    [-0.45, 0.01, 0.064, 0.044]
  ], "metal", 16, "metal", { bias: 0.015, columns: { 2: "belt", 13: "belt", 6: "belt", 9: "belt" }, rings: { 1: "panel", 4: "panel" } });
  loft(0, [
    [0.425, 0.095, 0.028, 8e-3],
    [0.27, 0.114, 0.101, 0.043],
    [0.08, 0.126, 0.152, 0.086],
    [-0.085, 0.118, 0.143, 0.085],
    [-0.205, 0.109, 0.083, 0.041],
    [-0.252, 0.093, 0.026, 0.012]
  ], "frame", 16, "frame", { bias: 0.03 });
  loft(0, [
    [0.4, 0.095, 0.025, 8e-3],
    [0.27, 0.132, 0.092, 0.047],
    [0.08, 0.163, 0.132, 0.082],
    [-0.085, 0.161, 0.123, 0.085],
    [-0.19, 0.133, 0.075, 0.045],
    [-0.235, 0.104, 0.025, 0.012]
  ], "glass", 16, "glass", { bias: 0.05, columns: { 0: "spec" } });
  for (const side of [-1, 1]) {
    let panel = function(points, mat, bias = 0) {
      const p = points.map(mirror);
      face(side > 0 ? p : [...p].reverse(), mat, void 0, bias);
    };
    const mirror = (p) => [p[0] * side, p[1], p[2]];
    const leading = [
      [0.095, 0.06, 0.405],
      [0.265, 0.07, 0.16],
      [0.55, 0.052, -0.075],
      [0.512, 0.057, -0.19],
      [0.399, 0.045, -0.38],
      [0.255, 0.024, -0.32],
      [0.12, 0.031, -0.2]
    ];
    const root = [0.245, 0.109, -0.035];
    const under = (p) => [p[0] * 0.98, p[1] - 0.063, p[2]];
    const bellyRoot = [root[0] * 0.98, 0.045 - 0.063, root[2]];
    for (let i = 0; i < leading.length; i++) {
      const j = (i + 1) % leading.length;
      panel([root, leading[i], leading[j]], i === 0 || i === 1 ? "metal" : "wing");
      panel([leading[j], leading[i], under(leading[i]), under(leading[j])], "dark");
      panel([bellyRoot, under(leading[j]), under(leading[i])], "wing");
    }
    for (const i of [0, 1, 2, 3]) {
      const a = leading[i], b = leading[i + 1];
      const inset = (p) => [p[0] * 0.956 + root[0] * 0.044, p[1] * 0.956 + root[1] * 0.044 + 2e-3, p[2] * 0.956 + root[2] * 0.044];
      panel([inset(a), [a[0], a[1] + 2e-3, a[2]], [b[0], b[1] + 2e-3, b[2]], inset(b)], "rail", 5e-3);
    }
    for (const i of [2, 3, 4, 5]) edge(mirror(leading[i]), mirror(leading[i + 1]), "outline");
    for (let i = 2; i < 7; i++) edge(mirror(root), mirror(leading[i]), "panel");
    const belly = (p) => [p[0] * 0.98, p[1] - 0.063, p[2]];
    for (const i of [0, 1, 2, 3, 4, 5]) edge(mirror(belly(leading[i])), mirror(belly(leading[i + 1])), "outline");
    const x = side * 0.315;
    loft(x, [
      [0.08, 0.063, 0.028, 0.024],
      [-0.06, 0.078, 0.067, 0.059],
      [-0.26, 0.075, 0.083, 0.072],
      [-0.394, 0.055, 0.07, 0.06]
    ], "pod", 10, "pod");
    loft(x, [[-0.39, 0.055, 0.07, 0.06], [-0.417, 0.055, 0.066, 0.054]], "dark", 10, "dark");
    loft(x, [[-0.418, 0.055, 0.052, 0.042], [-0.433, 0.055, 0.047, 0.037]], "ring", 10, "engine");
    jets.push([x, 0.055, -0.438]);
    const fin = [[0.312, 0.118, -0.2], [0.333, 0.223, -0.346], [0.336, 0.207, -0.384], [0.311, 0.111, -0.32]];
    panel(fin, "metal");
    panel([...fin].reverse(), "pod");
    edge(mirror(fin[0]), mirror(fin[1]), "fin");
    edge(mirror(fin[1]), mirror(fin[2]), "fin");
    beacons.push([side * 0.55, 0.052, -0.075, 0.036], [side * 0.334, 0.215, -0.366, 0.022]);
  }
  }
  function linkEdges() {
  for (let f = 0; f < faces.length; f++) {
    const ids = faces[f].ids;
    for (let k = 0; k < ids.length; k++) {
      const a = ids[k], b = ids[(k + 1) % ids.length];
      const rec = edgeRecs.get(a < b ? a * 4096 + b : b * 4096 + a);
      if (rec) {
        rec.faces.push(f);
        faces[f].edges.push(rec);
      }
    }
  }
  }

  // ---- Плоские «дельта»-глайдеры (силуэт из neon-glider: широкое крыло, киль, два двигателя) ----
  function orient(pts, c) {
    const [p, q, r] = pts;
    const u = q.map((n, i) => n - p[i]), v = r.map((n, i) => n - p[i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const m = pts.reduce((acc, pt) => acc.map((x, i) => x + pt[i] / pts.length), [0, 0, 0]);
    return n[0] * (m[0] - c[0]) + n[1] * (m[1] - c[1]) + n[2] * (m[2] - c[2]) < 0 ? [...pts].reverse() : pts;
  }
  function buildFlat(o) {
    const yT = o.top, yB = o.top - o.thick, s = o.len ?? 1;
    const [A, B, C, D] = o.plan;
    const P = [A, B, C, D, [-C[0], C[1]], [-B[0], B[1]]];
    const T = P.map((q) => [q[0], yT, q[1]]);
    const L = P.map((q) => [q[0], yB, q[1]]);
    const cen = [0, 0.05, -0.05];
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]]) {
      face(orient([T[i], T[j], T[k]], cen), i === 0 && j === 1 ? "metal" : "wing", void 0, 0);
      face(orient([L[i], L[j], L[k]], cen), "dark", void 0, 0);
    }
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      face(orient([T[i], T[j], L[j], L[i]], cen), "rail", void 0, 5e-3);
      if (i !== 3) edge(T[i], T[j], i === 2 ? "belt" : "outline");
    }
    edge(T[0], T[2], "panel");
    edge(T[0], T[3], "panel");
    edge(T[0], T[4], "panel");
    loft(0, [
      [0.46 * s, yT + 0.01, 0.018, 0.012],
      [0.25 * s, yT + 0.035, 0.075, 0.05],
      [-0.05 * s, yT + 0.045, 0.105, 0.062],
      [-0.3 * s, yT + 0.03, 0.075, 0.045],
      [-0.4 * s, yT + 0.015, 0.03, 0.02]
    ], "metal", 12, "metal", { bias: 0.02, columns: { 3: "belt", 9: "belt" } });
    loft(0, [
      [0.3 * s, yT + 0.05, 0.02, 0.01],
      [0.14 * s, yT + 0.09, 0.058, 0.034],
      [-0.04 * s, yT + 0.1, 0.07, 0.04],
      [-0.17 * s, yT + 0.07, 0.04, 0.02]
    ], "glass", 10, "glass", { bias: 0.05, columns: { 0: "spec" } });
    for (const f of o.fins) {
      for (const side of f.x === 0 ? [1] : [-1, 1]) {
        const x = f.x * side, lean = f.lean * side;
        const fin = [
          [x, yT + 0.04, f.zf],
          [x + lean, yT + 0.04 + f.h, f.zt],
          [x + lean, yT + 0.02 + f.h, f.zt - 0.045],
          [x, yT + 0.04, f.zb]
        ];
        face(fin, "metal");
        face([...fin].reverse(), "pod");
        edge(fin[0], fin[1], "fin");
        edge(fin[1], fin[2], "fin");
        beacons.push([x + lean, yT + 0.03 + f.h, f.zt - 0.02, 0.022]);
      }
    }
    for (const side of [-1, 1]) {
      const x = o.engine * side, y = yT + 0.012, r = o.pod ?? 1;
      loft(x, [[-0.16, y, 0.03 * r, 0.026 * r], [-0.3, y, 0.055 * r, 0.048 * r], [-0.42, y, 0.058 * r, 0.05 * r]], "pod", 10, "pod");
      loft(x, [[-0.42, y, 0.058 * r, 0.05 * r], [-0.445, y, 0.055 * r, 0.047 * r]], "dark", 10, "dark");
      loft(x, [[-0.446, y, 0.043 * r, 0.036 * r], [-0.46, y, 0.039 * r, 0.032 * r]], "ring", 10, "engine");
      jets.push([x, y, -0.466]);
      beacons.push([side * B[0], yT + 0.01, B[1], 0.034]);
    }
  }
  // ---- Модели в стиле Rider (светоцикл, спорткар GT, болид F1, кибер-трак, НЛО, катамаран) ----
  function addCap(pts, cen, mat, bias) {
    if (pts.length === 6) {
      face(orient([pts[0], pts[1], pts[2], pts[5]], cen), mat, void 0, bias);
      face(orient([pts[5], pts[2], pts[3], pts[4]], cen), mat, void 0, bias);
    } else if (pts.length === 5) {
      face(orient([pts[0], pts[1], pts[4]], cen), mat, void 0, bias);
      face(orient([pts[1], pts[2], pts[3], pts[4]], cen), mat, void 0, bias);
    } else {
      face(orient(pts, cen), mat, void 0, bias);
    }
  }
  function addPrism(topPts, botPts, matTop = "metal", matSide = "wing", matBot = "dark", edgeStyle = "outline", bias = 0, sideEdge = null) {
    const n = topPts.length;
    const all = [...topPts, ...botPts];
    const cen = [0, 1, 2].map((k) => all.reduce((s, p) => s + p[k], 0) / all.length);
    addCap(topPts, cen, matTop, bias);
    addCap(botPts, cen, matBot, bias);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      face(orient([topPts[i], topPts[j], botPts[j], botPts[i]], cen), matSide, void 0, bias);
      if (edgeStyle) edge(topPts[i], topPts[j], edgeStyle);
      if (sideEdge) edge(botPts[i], botPts[j], sideEdge);
    }
  }
  function addBox(x0, x1, y0, y1, z0, z1, matTop = "metal", matSide = "wing", edgeStyle = "outline", bias = 0) {
    addPrism(
      [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]],
      [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]],
      matTop, matSide, "dark", edgeStyle, bias
    );
  }
  function addWheel(cx, cy, cz, r, hw, segs = 12) {
    if (getPerf().shipLod && segs > 8) segs = Math.max(8, Math.round(segs * 0.7));
    const cen = [cx, cy, cz];
    const leftOut = [], rightOut = [], leftRim = [], rightRim = [];
    for (let i = 0; i < segs; i++) {
      const a = i * 2 * Math.PI / segs;
      const dy = r * Math.sin(a), dz = r * Math.cos(a);
      leftOut.push([cx - hw, cy + dy, cz + dz]);
      rightOut.push([cx + hw, cy + dy, cz + dz]);
      leftRim.push([cx - hw - 0.004, cy + dy * 0.62, cz + dz * 0.62]);
      rightRim.push([cx + hw + 0.004, cy + dy * 0.62, cz + dz * 0.62]);
    }
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      face(orient([leftOut[i], leftOut[j], rightOut[j], rightOut[i]], cen), "dark");
      face(orient([leftOut[i], leftOut[j], leftRim[j], leftRim[i]], cen), "ring", void 0, 0.01);
      face(orient([rightOut[i], rightOut[j], rightRim[j], rightRim[i]], cen), "ring", void 0, 0.01);
      edge(leftOut[i], leftOut[j], "outline");
      edge(rightOut[i], rightOut[j], "outline");
      edge(leftRim[i], leftRim[j], "ring");
      edge(rightRim[i], rightRim[j], "ring");
    }
    face(orient(leftRim, cen), "dark", void 0, 0.015);
    face(orient(rightRim, cen), "dark", void 0, 0.015);
  }
  function addVerticalLoft(cx, cz, layers, mat = "metal", sides = 16, capTop = mat, capBot = "dark", opts = {}) {
    if (getPerf().shipLod && sides >= 12) sides = Math.max(10, Math.round(sides * 0.65));
    const bias = opts.bias ?? 0;
    const rings = layers.map(([y, rx, rz]) => Array.from({ length: sides }, (_, i) => {
      const a = (i + 0.5) * 2 * Math.PI / sides;
      return [cx + rx * Math.sin(a), y, cz + rz * Math.cos(a)];
    }));
    const cen = [cx, layers.reduce((s, l) => s + l[0], 0) / layers.length, cz];
    face(orient(rings[0], cen), capBot, void 0, bias);
    for (let i = 1; i < rings.length; i++) {
      for (let j = 0; j < sides; j++) {
        const k = (j + 1) % sides;
        face(orient([rings[i - 1][j], rings[i - 1][k], rings[i][k], rings[i][j]], cen), mat, void 0, bias);
      }
    }
    face(orient(rings[rings.length - 1], cen), capTop, void 0, bias);
    for (const [i, style] of Object.entries(opts.rings ?? {})) {
      for (let j = 0; j < sides; j++) edge(rings[+i][j], rings[+i][(j + 1) % sides], style);
    }
  }
  function buildBike() {
    // Два массивных светящихся колеса (силуэт Tron / Rider)
    addWheel(0, 0.15, 0.42, 0.165, 0.058, 12);
    addWheel(0, 0.16, -0.37, 0.175, 0.078, 12);
    // Арочный обтекатель рамы между колёсами
    addPrism(
      [[-0.075, 0.27, 0.36], [0.075, 0.27, 0.36], [0.14, 0.30, 0.04], [0.115, 0.27, -0.33], [-0.115, 0.27, -0.33], [-0.14, 0.30, 0.04]],
      [[-0.065, 0.11, 0.28], [0.065, 0.11, 0.28], [0.13, 0.07, 0.02], [0.105, 0.09, -0.25], [-0.105, 0.09, -0.25], [-0.13, 0.07, 0.02]],
      "metal", "wing", "dark", "outline", 0.02, "belt"
    );
    // Обтекаемое ветровое стекло и кабина пилота
    addPrism(
      [[-0.045, 0.36, 0.22], [0.045, 0.36, 0.22], [0.085, 0.41, -0.02], [-0.085, 0.41, -0.02]],
      [[-0.075, 0.27, 0.34], [0.075, 0.27, 0.34], [0.115, 0.28, -0.09], [-0.115, 0.28, -0.09]],
      "glass", "frame", "dark", "belt", 0.04
    );
    // Боковые неоновые крылья-стабилизаторы
    for (const side of [-1, 1]) {
      const fin = [
        [side * 0.13, 0.22, 0.12],
        [side * 0.23, 0.17, -0.18],
        [side * 0.21, 0.14, -0.34],
        [side * 0.11, 0.21, -0.28]
      ];
      face(side > 0 ? fin : [...fin].reverse(), "rail", void 0, 0.025);
      face(side > 0 ? [...fin].reverse() : fin, "pod", void 0, 0.025);
      edge(fin[0], fin[1], "fin");
      edge(fin[1], fin[2], "fin");
    }
    // Сопло турбины над задним колесом (без пересечения с покрышкой)
    loft(0, [[-0.30, 0.285, 0.064, 0.052], [-0.45, 0.295, 0.052, 0.042]], "ring", 10, "engine", { bias: 0.04 });
    jets.push([0, 0.295, -0.46]);
    beacons.push([0, 0.25, 0.56, 0.038], [-0.11, 0.27, -0.35, 0.024], [0.11, 0.27, -0.35, 0.024]);
  }
  function buildSport() {
    // 4 светящихся неоновых колеса
    for (const sx of [-1, 1]) {
      addWheel(sx * 0.35, 0.105, 0.32, 0.115, 0.056, 10);
      addWheel(sx * 0.37, 0.115, -0.29, 0.125, 0.068, 10);
    }
    // Клиновидный корпус синтвейв-суперкара
    addPrism(
      [[-0.27, 0.14, 0.57], [0.27, 0.14, 0.57], [0.35, 0.215, 0.18], [0.37, 0.235, -0.46], [-0.37, 0.235, -0.46], [-0.35, 0.215, 0.18]],
      [[-0.28, 0.05, 0.55], [0.28, 0.05, 0.55], [0.34, 0.05, 0.16], [0.36, 0.06, -0.46], [-0.36, 0.06, -0.46], [-0.34, 0.05, 0.16]],
      "metal", "wing", "dark", "outline", 0.02, "panel"
    );
    // Стеклянная кабина
    addPrism(
      [[-0.17, 0.335, 0.08], [0.17, 0.335, 0.08], [0.19, 0.335, -0.20], [-0.19, 0.335, -0.20]],
      [[-0.25, 0.21, 0.25], [0.25, 0.21, 0.25], [0.28, 0.235, -0.35], [-0.28, 0.235, -0.35]],
      "glass", "glass", "dark", "belt", 0.04
    );
    // Стойки и высокое GT-антикрыло
    for (const sx of [-1, 1]) {
      addBox(sx * 0.24 - 0.02, sx * 0.24 + 0.02, 0.22, 0.32, -0.46, -0.40, "pod", "pod", null, 0.03);
    }
    addPrism(
      [[-0.41, 0.345, -0.39], [0.41, 0.345, -0.39], [0.41, 0.355, -0.50], [-0.41, 0.355, -0.50]],
      [[-0.41, 0.315, -0.39], [0.41, 0.315, -0.39], [0.41, 0.325, -0.50], [-0.41, 0.325, -0.50]],
      "rail", "metal", "dark", "fin", 0.04
    );
    // Две выхлопные турбины
    for (const sx of [-1, 1]) {
      loft(sx * 0.16, [[-0.44, 0.13, 0.055, 0.045], [-0.49, 0.13, 0.048, 0.038]], "ring", 10, "engine", { bias: 0.03 });
      jets.push([sx * 0.16, 0.13, -0.495]);
    }
    beacons.push([-0.23, 0.13, 0.58, 0.032], [0.23, 0.13, 0.58, 0.032], [-0.31, 0.19, -0.47, 0.026], [0.31, 0.19, -0.47, 0.026]);
  }
  function buildFormula() {
    // Открытые колёса F1 (задние шире и крупнее)
    for (const sx of [-1, 1]) {
      addWheel(sx * 0.39, 0.11, 0.34, 0.115, 0.065, 10);
      addWheel(sx * 0.43, 0.135, -0.34, 0.145, 0.085, 10);
      // Боковые понтоны-воздухозаборники
      addPrism(
        [[sx * 0.14, 0.19, 0.14], [sx * 0.31, 0.17, 0.08], [sx * 0.28, 0.17, -0.26], [sx * 0.14, 0.19, -0.30]],
        [[sx * 0.14, 0.06, 0.14], [sx * 0.32, 0.06, 0.08], [sx * 0.29, 0.06, -0.26], [sx * 0.14, 0.06, -0.30]],
        "wing", "pod", "dark", "belt", 0.015
      );
    }
    // Узкий длинный монокок
    addPrism(
      [[-0.055, 0.14, 0.67], [0.055, 0.14, 0.67], [0.14, 0.215, 0.12], [0.15, 0.225, -0.45], [-0.15, 0.225, -0.45], [-0.14, 0.215, 0.12]],
      [[-0.05, 0.07, 0.65], [0.05, 0.07, 0.65], [0.15, 0.06, 0.12], [0.16, 0.07, -0.45], [-0.16, 0.07, -0.45], [-0.15, 0.06, 0.12]],
      "metal", "wing", "dark", "outline", 0.02
    );
    // Кокпит и верхний воздухозаборник
    addPrism(
      [[-0.065, 0.31, 0.02], [0.065, 0.31, 0.02], [0.055, 0.32, -0.24], [-0.055, 0.32, -0.24]],
      [[-0.10, 0.21, 0.14], [0.10, 0.21, 0.14], [0.11, 0.22, -0.30], [-0.11, 0.22, -0.30]],
      "glass", "frame", "dark", "belt", 0.04
    );
    // Широкое переднее антикрыло
    addBox(-0.45, 0.45, 0.06, 0.105, 0.50, 0.62, "rail", "metal", "fin", 0.03);
    // Высокое заднее антикрыло (стойки в центре, торцевые пластины выше задних колёс)
    addBox(-0.39, 0.39, 0.31, 0.355, -0.50, -0.39, "rail", "metal", "fin", 0.04);
    for (const sx of [-1, 1]) {
      addBox(sx * 0.11 - 0.016, sx * 0.11 + 0.016, 0.20, 0.32, -0.46, -0.40, "pod", "pod", null, 0.03);
      addBox(sx * 0.38 - 0.015, sx * 0.38 + 0.015, 0.29, 0.365, -0.50, -0.39, "metal", "wing", "outline", 0.035);
    }
    loft(0, [[-0.44, 0.15, 0.068, 0.058], [-0.49, 0.15, 0.058, 0.048]], "ring", 10, "engine", { bias: 0.03 });
    jets.push([0, 0.15, -0.50]);
    beacons.push([-0.45, 0.11, 0.58, 0.026], [0.45, 0.11, 0.58, 0.026], [-0.39, 0.35, -0.48, 0.024], [0.39, 0.35, -0.48, 0.024]);
  }
  function buildMonster() {
    // 4 огромных внедорожных колеса
    for (const sx of [-1, 1]) {
      addWheel(sx * 0.41, 0.165, 0.31, 0.18, 0.096, 12);
      addWheel(sx * 0.41, 0.165, -0.31, 0.18, 0.096, 12);
    }
    // Мосты подвески
    addBox(-0.34, 0.34, 0.13, 0.18, 0.28, 0.34, "dark", "pod", null, 0.01);
    addBox(-0.34, 0.34, 0.13, 0.18, -0.34, -0.28, "dark", "pod", null, 0.01);
    // Лифтованный бронированный кузов кибер-трака
    addPrism(
      [[-0.29, 0.30, 0.46], [0.29, 0.30, 0.46], [0.31, 0.31, -0.45], [-0.31, 0.31, -0.45]],
      [[-0.27, 0.17, 0.43], [0.27, 0.17, 0.43], [0.29, 0.17, -0.43], [-0.29, 0.17, -0.43]],
      "metal", "wing", "dark", "outline", 0.02, "belt"
    );
    // Высокая угловатая кабина
    addPrism(
      [[-0.21, 0.46, 0.15], [0.21, 0.46, 0.15], [0.22, 0.46, -0.22], [-0.22, 0.46, -0.22]],
      [[-0.26, 0.30, 0.25], [0.26, 0.30, 0.25], [0.27, 0.31, -0.28], [-0.27, 0.31, -0.28]],
      "metal", "glass", "dark", "belt", 0.04
    );
    // Неоновая люстра на крыше
    addBox(-0.18, 0.18, 0.46, 0.495, 0.10, 0.16, "rail", "frame", "fin", 0.05);
    for (const sx of [-1, 1]) {
      loft(sx * 0.16, [[-0.43, 0.22, 0.058, 0.048], [-0.48, 0.22, 0.05, 0.04]], "ring", 10, "engine", { bias: 0.03 });
      jets.push([sx * 0.16, 0.22, -0.49]);
    }
    beacons.push([-0.22, 0.25, 0.47, 0.034], [0.22, 0.25, 0.47, 0.034], [-0.15, 0.485, 0.15, 0.026], [0.15, 0.485, 0.15, 0.026]);
  }
  function buildUfo() {
    // Основной диск летающей тарелки
    addVerticalLoft(0, 0.02, [
      [0.03, 0.24, 0.24],
      [0.09, 0.56, 0.56],
      [0.145, 0.58, 0.58],
      [0.20, 0.31, 0.31]
    ], "wing", 16, "metal", "dark", { bias: 0.01, rings: { 1: "outline", 2: "belt", 3: "panel" } });
    // Прозрачный купол-кабина сверху
    addVerticalLoft(0, 0.02, [
      [0.195, 0.29, 0.29],
      [0.28, 0.25, 0.25],
      [0.35, 0.15, 0.15],
      [0.375, 0.04, 0.04]
    ], "glass", 14, "glass", "dark", { bias: 0.05, rings: { 0: "fin" } });
    // Три плазменных двигателя сзади
    jets.push([0, 0.10, -0.57], [-0.25, 0.10, -0.51], [0.25, 0.10, -0.51]);
    for (let i = 0; i < 6; i++) {
      const a = i * 2 * Math.PI / 6;
      beacons.push([0.57 * Math.sin(a), 0.12, 0.02 + 0.57 * Math.cos(a), 0.028]);
    }
  }
  function buildCatamaran() {
    // Два острых параллельных кибер-лезвия (катамаран-перехватчик)
    for (const sx of [-1, 1]) {
      addPrism(
        [[sx * 0.22, 0.14, 0.66], [sx * 0.34, 0.14, 0.52], [sx * 0.42, 0.18, -0.38], [sx * 0.24, 0.18, -0.44], [sx * 0.20, 0.15, 0.12]],
        [[sx * 0.22, 0.04, 0.62], [sx * 0.33, 0.04, 0.48], [sx * 0.40, 0.04, -0.38], [sx * 0.25, 0.04, -0.44], [sx * 0.21, 0.04, 0.12]],
        "metal", "wing", "dark", "outline", 0.015, "panel"
      );
      // Кили на корме каждого понтона
      const fin = [
        [sx * 0.34, 0.18, -0.14],
        [sx * 0.40, 0.34, -0.38],
        [sx * 0.40, 0.31, -0.44],
        [sx * 0.34, 0.17, -0.36]
      ];
      face(sx > 0 ? fin : [...fin].reverse(), "metal", void 0, 0.03);
      face(sx > 0 ? [...fin].reverse() : fin, "pod", void 0, 0.03);
      edge(fin[0], fin[1], "fin");
      edge(fin[1], fin[2], "fin");
      loft(sx * 0.32, [[-0.42, 0.11, 0.068, 0.056], [-0.47, 0.11, 0.056, 0.046]], "ring", 10, "engine", { bias: 0.03 });
      jets.push([sx * 0.32, 0.11, -0.48]);
      beacons.push([sx * 0.26, 0.13, 0.64, 0.03], [sx * 0.40, 0.33, -0.41, 0.022]);
    }
    // Соединительный мост и подвесная центральная капсула-кокпит
    addBox(-0.28, 0.28, 0.08, 0.15, -0.34, 0.10, "wing", "rail", "belt", 0.02);
    loft(0, [
      [0.36, 0.15, 0.03, 0.02],
      [0.18, 0.20, 0.11, 0.07],
      [-0.08, 0.21, 0.13, 0.08],
      [-0.28, 0.17, 0.09, 0.05]
    ], "glass", 12, "glass", { bias: 0.05, columns: { 0: "spec", 3: "belt", 9: "belt" } });
  }
  var SHIP_MODELS = {
    classic: buildClassic,
    delta: () => buildFlat({ plan: [[0, 0.62], [0.62, -0.34], [0.22, -0.4], [0, -0.3]], top: 0.07, thick: 0.03, engine: 0.3, fins: [{ x: 0, lean: 0, zf: -0.02, zt: -0.3, zb: -0.38, h: 0.27 }] }),
    manta: () => buildFlat({ plan: [[0, 0.5], [0.74, -0.18], [0.5, -0.4], [0, -0.32]], top: 0.065, thick: 0.028, engine: 0.42, pod: 0.9, fins: [{ x: 0.26, lean: 0.06, zf: 0, zt: -0.26, zb: -0.36, h: 0.2 }] }),
    dart: () => buildFlat({ plan: [[0, 0.72], [0.4, -0.38], [0.17, -0.42], [0, -0.32]], top: 0.075, thick: 0.034, engine: 0.2, pod: 0.85, len: 1.1, fins: [{ x: 0, lean: 0, zf: 0, zt: -0.3, zb: -0.38, h: 0.34 }] }),
    bike: buildBike,
    sport: buildSport,
    formula: buildFormula,
    monster: buildMonster,
    ufo: buildUfo,
    catamaran: buildCatamaran
  };
  var FACE_COUNT = 0, PX, PY, PZ, drawDepth, faceShown, faceRank, jetScreen, beaconScreen;
  var currentModel = "";
  var currentModelLod = -1;
  const meshCache = new Map();
  const materialsCache = new WeakMap();
  function setShipModel(kind, force = false) {
    if (!SHIP_MODELS[kind]) kind = "classic";
    const lod = getPerf().shipLod ? 1 : 0;
    if (!force && kind === currentModel && lod === currentModelLod) return;
    const key = kind + ":" + lod;
    let mesh = meshCache.get(key);
    if (!mesh || force) {
      vertices = [];
      faces = [];
      jets = [];
      beacons = [];
      vertexIds.clear();
      edgeRecs.clear();
      SHIP_MODELS[kind]();
      linkEdges();
      const count = faces.length;
      mesh = {
        vertices, faces, jets, beacons,
        PX: new Float32Array(vertices.length),
        PY: new Float32Array(vertices.length),
        PZ: new Float32Array(vertices.length),
        drawDepth: new Float32Array(count + jets.length + beacons.length),
        faceShown: new Uint8Array(count),
        faceRank: new Int32Array(count),
        jetScreen: new Float32Array(jets.length * 4),
        beaconScreen: new Float32Array(beacons.length * 2)
      };
      meshCache.set(key, mesh);
    }
    ({ vertices, faces, jets, beacons, PX, PY, PZ, drawDepth, faceShown, faceRank, jetScreen, beaconScreen } = mesh);
    currentModel = kind;
    currentModelLod = lod;
    FACE_COUNT = faces.length;

  }
  function rgb(hex) {
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  }
  function mixHex(a, b, t) {
    const A = rgb(a), B = rgb(b);
    return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join("");
  }
  function ramp(base, reflection, gloss) {
    const b = rgb(base), r = rgb(reflection);
    return Array.from({ length: 64 }, (_, i) => {
      const t = i / 63, shine = Math.pow(t, gloss);
      const c = b.map((n, k) => Math.round(Math.min(255, n * (0.42 + 0.95 * t) + r[k] * shine * 0.7)));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    });
  }
  function bakeGlowSprite(size, stops) {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const ctx = c.getContext("2d");
    const half = size / 2;
    const g = ctx.createRadialGradient(half, half, 0, half, half, half);
    for (const [offset, color] of stops) g.addColorStop(offset, color);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return c;
  }
  function bakeFlamePlume(color) {
    const c = document.createElement("canvas");
    c.width = 48;
    c.height = 96;
    const ctx = c.getContext("2d");
    const cx = 24, half = 16;
    const plume = ctx.createLinearGradient(cx, 0, cx, 96);
    plume.addColorStop(0, "#ffffff");
    plume.addColorStop(0.22, color);
    plume.addColorStop(1, color + "00");
    ctx.fillStyle = plume;
    ctx.beginPath();
    ctx.moveTo(cx - half, 0);
    ctx.quadraticCurveTo(cx - half * 0.9, 48, cx, 96);
    ctx.quadraticCurveTo(cx + half * 0.9, 48, cx + half, 0);
    ctx.closePath();
    ctx.fill();
    const core = ctx.createLinearGradient(cx, 0, cx, 60);
    core.addColorStop(0, "#ffffff");
    core.addColorStop(1, "#ffffff00");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.moveTo(cx - half * 0.4, 0);
    ctx.lineTo(cx, 60);
    ctx.lineTo(cx + half * 0.4, 0);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(cx, 32, 4.2, 0, 6.2832);
    ctx.arc(cx, 56, 2.8, 0, 6.2832);
    ctx.fill();
    return c;
  }
  const EDGE_STYLE_IDX = { outline: 0, belt: 1, ring: 2, fin: 3, panel: 4, spec: 5 };
  function shipMaterials(skin) {
    shipHaloFaceBuckets.clear();
    const cached = materialsCache.get(skin);
    if (cached) return cached;
    const tint = (hex, t) => mixHex(hex, skin.body, t);
    const line = (color, w, a, halo, hot) => ({ color, w, a, halo, hot });
    const m = {
      skin,
      auraSprite: bakeGlowSprite(96, [[0, skin.light + "18"], [1, skin.light + "00"]]),
      beaconSprite: bakeGlowSprite(48, [[0, "#ffffff"], [0.25, skin.accent + "dd"], [1, skin.accent + "00"]]),
      flameGlowSprite: bakeGlowSprite(48, [[0, skin.exhaust + "aa"], [1, skin.exhaust + "00"]]),
      flamePlumeSprite: bakeFlamePlume(skin.exhaust),
      fills: {
        metal: ramp(tint("#080d19", 0.2), tint("#2b4466", 0.3), 4),
        wing: ramp(tint("#09101e", 0.18), tint("#1d3150", 0.3), 5),
        pod: ramp(tint("#0a101d", 0.18), tint("#26405f", 0.25), 5),
        dark: ramp("#04070f", "#111a2a", 6),
        glass: ramp("#050c1a", mixHex(skin.body, skin.light, 0.3), 3),
        frame: [skin.light],
        rail: [skin.light],
        ring: [skin.accent],
        engine: ["#fff3e6"]
      },
      glow: { frame: skin.light, rail: skin.light, ring: skin.accent },
      lines: {
        outline: line(skin.light, 1.5, 1, 0.22, 0.55),
        belt: line(skin.accent, 1.3, 0.95, 0.2, 0.4),
        ring: line(skin.accent, 1.3, 0.9, 0.2, 0.35),
        fin: line(skin.accent, 1.5, 1, 0.24, 0.55),
        panel: line(skin.light, 0.8, 0.28, 0, 0),
        spec: line("#ffffff", 1, 0.5, 0, 0)
      },
      lineList: null
    };
    // Финиши корпуса: минималистичные 3D-материалы поверх неоновых линий
    const finish = skin.finish;
    const hull = (a, ar, g) => {
      m.fills.metal = ramp(tint(a, 0.2), tint(ar, 0.3), g);
      m.fills.wing = ramp(tint(a, 0.16), tint(ar, 0.26), g + 1);
      m.fills.pod = ramp(tint(a, 0.16), tint(ar, 0.22), g + 1);
    };
    if (finish === "chrome") {
      hull("#1b2640", "#b8d4f5", 2.6);
      m.fills.dark = ramp("#0a1020", "#2a3a58", 4);
      m.lines.panel = line(skin.light, 0.9, 0.4, 0, 0);
      m.lines.outline = line(skin.light, 1.6, 1, 0.3, 0.7);
    } else if (finish === "obsidian") {
      hull("#05060c", "#3a2a40", 4);
      m.fills.dark = ramp("#020307", "#0c0f1a", 6);
      m.fills.glass = ramp("#04060e", mixHex(skin.body, skin.light, 0.45), 2.5);
      m.lines.outline = line(skin.light, 1.7, 1, 0.42, 0.7);
      m.lines.belt = line(skin.accent, 1.5, 1, 0.34, 0.55);
      m.lines.panel = line(skin.light, 0.9, 0.5, 0.1, 0);
    } else if (finish === "pearl") {
      hull("#3a4366", "#f2f6ff", 2.4);
      m.fills.dark = ramp("#1a2036", "#46557c", 5);
      m.lines.outline = line(skin.light, 1.5, 1, 0.26, 0.6);
      m.lines.panel = line(skin.accent, 0.8, 0.45, 0, 0);
    } else if (finish === "wire") {
      hull("#03060b", "#12303a", 5);
      m.fills.dark = ramp("#010204", "#07121a", 6);
      m.lines.outline = line(skin.light, 1.9, 1, 0.5, 0.8);
      m.lines.panel = line(skin.light, 1, 0.8, 0.22, 0);
      m.lines.belt = line(skin.accent, 1.6, 1, 0.4, 0.6);
      m.lines.fin = line(skin.accent, 1.8, 1, 0.45, 0.7);
    } else if (finish === "matte") {
      hull("#150d16", "#6a4a68", 7);
      m.lines.panel = line(skin.light, 0.8, 0.34, 0, 0);
    }
    m.lineList = [m.lines.outline, m.lines.belt, m.lines.ring, m.lines.fin, m.lines.panel, m.lines.spec];
    materialsCache.set(skin, m);
    return m;
  }
  var drawOrder = [];
  const byDrawDepth = (a, b) => drawDepth[b] - drawDepth[a];
  setShipModel("classic");
  var shipHaloFaces = [];
  var shipHaloFaceBuckets = new Map();
  var shipEdgeBuckets = [[], [], [], [], [], []];
  var shipHaloEdgeBuckets = [[], [], [], [], [], []];
  function drawFlame(ctx, sx, sy, ex, ey, base, alpha, time, seed, glowSprite, plumeSprite) {
    const dx = ex - sx, dy = ey - sy, length = Math.hypot(dx, dy);
    if (length < 1.5) return;
    const flicker = 1 + 0.03 * Math.sin(time * 24 + seed) + 0.015 * Math.sin(time * 37 + seed * 2);
    const len = length * flicker;
    ctx.globalAlpha = alpha * 0.8;
    if (glowSprite) ctx.drawImage(glowSprite, sx - base * 1.5, sy - base * 1.5, base * 3, base * 3);
    if (plumeSprite) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(Math.atan2(dy, dx) - 1.5707963);
      ctx.globalAlpha = alpha * 0.92;
      ctx.drawImage(plumeSprite, -base * 0.78, 0, base * 1.56, len);
      ctx.restore();
    }
  }
  function drawShipModel(ctx, x, y, width, ship, { pitch = 0, yaw = 0, roll = 0, view = -0.82, road, time = 0, thrust = 0 } = {}) {
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cr = Math.cos(roll), sr = Math.sin(roll), cv = Math.cos(view), sv = Math.sin(view);
    // Прямой расчёт базиса без замыканий и временных массивов
    // right = rotate(1, 0, 0)
    const rBy = cy * sr;
    const rx = cy * cr, ry = rBy * cv + sy * sv, rz = rBy * sv - sy * cv;
    // up = rotate(0, 1, 0)
    const uTx = sp * sy, uTz = sp * cy, uBy = uTx * sr + cp * cr;
    const ux = uTx * cr - cp * sr, uy = uBy * cv - uTz * sv, uz = uBy * sv + uTz * cv;
    // forward = rotate(0, 0, 1)
    const fTx = cp * sy, fTz = cp * cy, fBy = fTx * sr - sp * cr;
    const fx = fTx * cr + sp * sr, fy = fBy * cv - fTz * sv, fz = fBy * sv + fTz * cv;

    const vLen = vertices.length;
    if (road) {
      const ds = road.depthScale, rh = road.horizontal, rv = road.vertical, ds29 = 2.9 * ds;
      for (let i = 0; i < vLen; i++) {
        const p = vertices[i], a = p[0], b = p[1], c = p[2];
        const dz = a * rz + b * uz + c * fz;
        const persp = width / (1 + dz * ds);
        PX[i] = x + (a * rx + b * ux + c * fx - rh * dz) * persp;
        PY[i] = y + (-a * ry - b * uy - c * fy - rv * dz) * persp;
        PZ[i] = ds29 * dz;
      }
    } else {
      for (let i = 0; i < vLen; i++) {
        const p = vertices[i], a = p[0], b = p[1], c = p[2];
        const dz = a * rz + b * uz + c * fz;
        const s = 2.9 * width / (2.9 + dz);
        PX[i] = x + (a * rx + b * ux + c * fx) * s;
        PY[i] = y - (a * ry + b * uy + c * fy) * s;
        PZ[i] = dz;
      }
    }
    const lx = -0.48 * rx + 0.62 * ry - 0.62 * rz;
    const ly = -0.48 * ux + 0.62 * uy - 0.62 * uz;
    const lz = -0.48 * fx + 0.62 * fy - 0.62 * fz;
    const k = Math.max(0.55, Math.min(1.5, width / 130));
    const A = ctx.globalAlpha;
    const { fills, glow } = ship;
    const jetPulse = thrust > 0 ? 0.01 * Math.sin(time * 14) : 0;
    let count = 0;
    for (let f = 0; f < FACE_COUNT; f++) {
      const F = faces[f], ids = F.ids;
      const a = ids[0], b = ids[1], c = ids[2];
      if ((PX[b] - PX[a]) * (PY[c] - PY[a]) - (PY[b] - PY[a]) * (PX[c] - PX[a]) <= 0.02) {
        faceShown[f] = 0;
        continue;
      }
      faceShown[f] = 1;
      let z = 0;
      for (let i = 0; i < ids.length; i++) z += PZ[ids[i]];
      drawDepth[f] = z / ids.length - F.bias;
      drawOrder[count++] = f;
    }
    const jetBase = FACE_COUNT, beaconBase = FACE_COUNT + jets.length;
    if (thrust > 0) {
      const ds = road ? road.depthScale : 0, rh = road ? road.horizontal : 0, rv = road ? road.vertical : 0, ds29 = 2.9 * ds;
      for (let i = 0; i < jets.length; i++) {
        const p = jets[i];
        const pulse = 0.96 + 0.02 * Math.sin(time * 9 + p[0] * 2) + jetPulse;
        const a1 = p[0], b1 = p[1], c1 = p[2];
        const b2 = b1 - 0.016, c2 = c1 - (0.19 + 0.27 * thrust) * pulse;
        let za, zb;
        if (road) {
          const dza = a1 * rz + b1 * uz + c1 * fz, pa = width / (1 + dza * ds);
          jetScreen[i * 4] = x + (a1 * rx + b1 * ux + c1 * fx - rh * dza) * pa;
          jetScreen[i * 4 + 1] = y + (-a1 * ry - b1 * uy - c1 * fy - rv * dza) * pa;
          za = ds29 * dza;
          const dzb = a1 * rz + b2 * uz + c2 * fz, pb = width / (1 + dzb * ds);
          jetScreen[i * 4 + 2] = x + (a1 * rx + b2 * ux + c2 * fx - rh * dzb) * pb;
          jetScreen[i * 4 + 3] = y + (-a1 * ry - b2 * uy - c2 * fy - rv * dzb) * pb;
          zb = ds29 * dzb;
        } else {
          za = a1 * rz + b1 * uz + c1 * fz;
          const sa = 2.9 * width / (2.9 + za);
          jetScreen[i * 4] = x + (a1 * rx + b1 * ux + c1 * fx) * sa;
          jetScreen[i * 4 + 1] = y - (a1 * ry + b1 * uy + c1 * fy) * sa;
          zb = a1 * rz + b2 * uz + c2 * fz;
          const sb = 2.9 * width / (2.9 + zb);
          jetScreen[i * 4 + 2] = x + (a1 * rx + b2 * ux + c2 * fx) * sb;
          jetScreen[i * 4 + 3] = y - (a1 * ry + b2 * uy + c2 * fy) * sb;
        }
        drawDepth[jetBase + i] = (za + zb) * 0.5 - 0.03;
        drawOrder[count++] = jetBase + i;
      }
    }
    if (beacons.length) {
      const ds = road ? road.depthScale : 0, rh = road ? road.horizontal : 0, rv = road ? road.vertical : 0, ds29 = 2.9 * ds;
      for (let i = 0; i < beacons.length; i++) {
        const p = beacons[i], a1 = p[0], b1 = p[1], c1 = p[2];
        let zb;
        if (road) {
          const dz = a1 * rz + b1 * uz + c1 * fz, ps = width / (1 + dz * ds);
          beaconScreen[i * 2] = x + (a1 * rx + b1 * ux + c1 * fx - rh * dz) * ps;
          beaconScreen[i * 2 + 1] = y + (-a1 * ry - b1 * uy - c1 * fy - rv * dz) * ps;
          zb = ds29 * dz;
        } else {
          zb = a1 * rz + b1 * uz + c1 * fz;
          const s = 2.9 * width / (2.9 + zb);
          beaconScreen[i * 2] = x + (a1 * rx + b1 * ux + c1 * fx) * s;
          beaconScreen[i * 2 + 1] = y - (a1 * ry + b1 * uy + c1 * fy) * s;
        }
        drawDepth[beaconBase + i] = zb - 0.04;
        drawOrder[count++] = beaconBase + i;
      }
    }
    drawOrder.length = count;
    drawOrder.sort(byDrawDepth);
    for (let r = 0; r < count; r++) if (drawOrder[r] < FACE_COUNT) faceRank[drawOrder[r]] = r;
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const perf = getPerf();
    const doHalo = perf.halo;
    const doFaceStroke = perf.faceStroke;
    shipHaloFaces.length = 0;
    let hasHaloEdges = false;
    for (let bi = 0; bi < 6; bi++) { shipEdgeBuckets[bi].length = 0; shipHaloEdgeBuckets[bi].length = 0; }
    let isLighter = false;
    if (A > 0.05) {
      ctx.globalCompositeOperation = "lighter";
      isLighter = true;
      ctx.globalAlpha = A;
      ctx.drawImage(ship.auraSprite, x - width, y - width, width * 2, width * 2);
    }
    for (let r = 0; r < count; r++) {
      const id = drawOrder[r];
      if (id >= beaconBase) {
        const i = id - beaconBase, p = beacons[i];
        const bx = beaconScreen[i * 2], by = beaconScreen[i * 2 + 1];
        const radius = width * p[3] * (0.9 + 0.12 * Math.sin(time * 3 + i * 1.7));
        if (!isLighter) { ctx.globalCompositeOperation = "lighter"; isLighter = true; }
        ctx.globalAlpha = A;
        ctx.drawImage(ship.beaconSprite, bx - radius, by - radius, radius * 2, radius * 2);
        continue;
      }
      if (id >= jetBase) {
        const i = id - jetBase;
        if (!isLighter) { ctx.globalCompositeOperation = "lighter"; isLighter = true; }
        drawFlame(ctx, jetScreen[i * 4], jetScreen[i * 4 + 1], jetScreen[i * 4 + 2], jetScreen[i * 4 + 3], width * 0.098, A * Math.min(1, thrust), time, i * 2.3, ship.flameGlowSprite, ship.flamePlumeSprite);
        continue;
      }
      if (isLighter) { ctx.globalCompositeOperation = "source-over"; isLighter = false; }
      const F = faces[id], ids = F.ids, palette = fills[F.material];
      let color = palette[0];
      if (palette.length > 1) {
        let light;
        if (F.normals) {
          let sum = 0;
          const ns = F.normals;
          for (let ni = 0; ni < 4; ni++) {
            const n = ns[ni];
            const dot = -(rz * n[0] + uz * n[1] + fz * n[2]);
            const facing = dot > 0 ? dot : 0;
            const rim = (1 - facing) * (1 - facing);
            sum += 31 + 31 * (lx * n[0] + ly * n[1] + lz * n[2]) + 15 * rim;
          }
          light = sum * 0.25;
        } else {
          const n = F.normal;
          const dot = -(rz * n[0] + uz * n[1] + fz * n[2]);
          const facing = dot > 0 ? dot : 0;
          const rim = (1 - facing) * (1 - facing);
          light = 31 + 31 * (lx * n[0] + ly * n[1] + lz * n[2]) + 15 * rim;
        }
        color = palette[light < 0 ? 0 : light > 63 ? 63 : light | 0];
      }
      ctx.globalAlpha = A;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(PX[ids[0]], PY[ids[0]]);
      for (let i = 1; i < ids.length; i++) ctx.lineTo(PX[ids[i]], PY[ids[i]]);
      ctx.closePath();
      ctx.fill();
      if (doFaceStroke) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
      const halo = glow[F.material];
      if (halo && doHalo) shipHaloFaces.push(id, halo);
      const fEdges = F.edges;
      const eLen = fEdges.length;
      if (eLen) {
        for (let ei = 0; ei < eLen; ei++) {
          const rec = fEdges[ei];
          const rFaces = rec.faces;
          let later = false;
          for (let fi = 0; fi < rFaces.length; fi++) {
            const other = rFaces[fi];
            if (other !== id && faceShown[other] && faceRank[other] > r) {
              later = true;
              break;
            }
          }
          if (later) continue;
          const sIdx = rec.styleIdx;
          shipEdgeBuckets[sIdx].push(rec);
          if (doHalo && ship.lineList[sIdx].halo) { shipHaloEdgeBuckets[sIdx].push(rec); hasHaloEdges = true; }
        }
      }
    }
    if (isLighter) { ctx.globalCompositeOperation = "source-over"; isLighter = false; }
    const lineList = ship.lineList;
    for (let bi = 0; bi < 6; bi++) {
      const recs = shipEdgeBuckets[bi];
      if (!recs.length) continue;
      const style = lineList[bi];
      ctx.beginPath();
      for (let i = 0; i < recs.length; i++) {
        const rec = recs[i];
        ctx.moveTo(PX[rec.a], PY[rec.a]);
        ctx.lineTo(PX[rec.b], PY[rec.b]);
      }
      ctx.strokeStyle = style.color;
      ctx.globalAlpha = A * style.a;
      ctx.lineWidth = style.w * k;
      ctx.stroke();
      if (style.hot) {
        ctx.globalAlpha = A * style.hot;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = style.w * k * 0.38;
        ctx.stroke();
      }
    }
    if (shipHaloFaces.length || hasHaloEdges) {
      if (!isLighter) ctx.globalCompositeOperation = "lighter";
      if (shipHaloFaces.length) {
        for (const arr of shipHaloFaceBuckets.values()) arr.length = 0;
        for (let i = 0; i < shipHaloFaces.length; i += 2) {
          const col = shipHaloFaces[i + 1];
          let arr = shipHaloFaceBuckets.get(col);
          if (!arr) { arr = []; shipHaloFaceBuckets.set(col, arr); }
          arr.push(shipHaloFaces[i]);
        }
        ctx.globalAlpha = A * 0.28;
        ctx.lineWidth = 4 * k;
        for (const [col, fIds] of shipHaloFaceBuckets) {
          if (!fIds.length) continue;
          ctx.strokeStyle = col;
          ctx.beginPath();
          for (let i = 0; i < fIds.length; i++) {
            const ids = faces[fIds[i]].ids;
            ctx.moveTo(PX[ids[0]], PY[ids[0]]);
            for (let j = 1; j < ids.length; j++) ctx.lineTo(PX[ids[j]], PY[ids[j]]);
            ctx.closePath();
          }
          ctx.stroke();
        }
      }
      if (hasHaloEdges) {
        for (let bi = 0; bi < 6; bi++) {
          const recs = shipHaloEdgeBuckets[bi];
          if (!recs.length) continue;
          const style = lineList[bi];
          ctx.strokeStyle = style.color;
          ctx.globalAlpha = A * style.halo;
          ctx.lineWidth = style.w * k * 4.4;
          ctx.beginPath();
          for (let i = 0; i < recs.length; i++) {
            const rec = recs[i];
            ctx.moveTo(PX[rec.a], PY[rec.a]);
            ctx.lineTo(PX[rec.b], PY[rec.b]);
          }
          ctx.stroke();
        }
      }
    }
    ctx.restore();
    ctx.globalAlpha = A;
  }


  window.NG_MODELS = { bakeReflection, setShipModel, mixHex, shipMaterials, drawShipModel };
})();
