// @ts-check
// Interacao do mapa SVG: tooltip (mouse, toque e teclado), zoom e arraste. Sem dependencias.
(() => {
  const MAX_ZOOM = 8;
  const NARROW = window.matchMedia("(max-width: 520px)");

  const svg = /** @type {SVGSVGElement} */ (/** @type {unknown} */ (document.getElementById("world")));
  const stage = /** @type {HTMLElement} */ (document.getElementById("stage"));
  const tip = /** @type {HTMLElement} */ (document.getElementById("tip"));
  const tools = /** @type {HTMLElement} */ (document.querySelector(".tools"));
  /** @type {Record<string, { n: string, c: number, t: string[], x?: number }>} */
  const data = JSON.parse(document.getElementById("data")?.textContent || "{}");

  const [bx, by, bw, bh] = (svg.dataset.view || "0 0 1 1").split(" ").map(Number);
  const view = { x: bx, y: by, w: bw, h: bh };
  let zoom = 1;
  /** @type {Element | null} */
  let pinned = null;
  /** @type {Element | null} */
  let active = null;

  // O <title> de cada pais e o tooltip nativo (e o fallback sem JS); com JS ele so duplicaria o nosso.
  svg.querySelectorAll(".has > title").forEach((node) => node.remove());
  tools.hidden = false;

  // O arquivo também funciona sozinho. No painel, o título já fica fora do iframe.
  const countries = /** @type {HTMLElement} */ (document.querySelector(".countries"));
  const atlas = /** @type {HTMLElement} */ (document.querySelector(".atlas"));
  const rows = new Map();
  if (window.self === window.top) {
    const back = /** @type {HTMLAnchorElement} */ (document.getElementById("back"));
    const source = document.referrer && new URL(document.referrer);
    if (source && source.origin === location.origin && source.pathname === new URL("dashboard.html", location.href).pathname) {
      source.hash = "mapa";
      back.href = source.href;
      back.hidden = false;
    }
    const total = Object.keys(data).length;
    document.querySelector(".overview")?.removeAttribute("hidden");
    const count = document.getElementById("countryCount");
    if (count) count.textContent = total === 1 ? "1 país" : total + " países";
    if (total) {
      document.body.classList.add("standalone");
      countries.classList.remove("visually-hidden");
      for (const row of countries.querySelectorAll("tr[data-country]")) {
        const node = document.getElementById(row.getAttribute("data-country") || "");
        const cell = row.querySelector("th");
        if (!cell || !node) continue;
        const button = document.createElement("button");
        button.textContent = cell.textContent;
        button.setAttribute("aria-pressed", "false");
        button.addEventListener("click", () => {
          if (pinned === node) return unpin();
          zoom = 1;
          apply();
          pinned = node;
          show(node);
          if (atlas.getBoundingClientRect().top < 0) atlas.scrollIntoView();
        });
        cell.replaceChildren(button);
        rows.set(node, button);
      }
    }
  }

  /** @param {number} value @param {number} lo @param {number} hi */
  const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

  /* ------------------------------------------------------------ tooltip */

  /** @param {string} tag @param {string} text @param {string} [cls] */
  function el(tag, text, cls) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }

  /** @param {Element} node */
  function fill(node) {
    const entry = data[node.id];
    tip.replaceChildren();
    if (!entry) return false;
    tip.append(el("strong", entry.n), el("span", `${entry.c} ${entry.c === 1 ? "filme" : "filmes"}`, "count"));
    if (entry.t.length) {
      const list = document.createElement("ul");
      for (const title of entry.t) list.append(el("li", title));
      if (entry.x) list.append(el("li", `… e mais ${entry.x}`, "more"));
      tip.append(list);
    }
    return true;
  }

  /** Posiciona o tooltip perto do ponto (coordenadas de tela), sem sair do mapa. @param {number} cx @param {number} cy */
  function place(cx, cy) {
    if (NARROW.matches) {
      tip.style.transform = "";
      return;
    }
    const box = atlas.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let left = cx - box.left + 16;
    let top = cy - box.top + 16;
    if (left + w > box.width - 8) left = cx - box.left - w - 16;
    if (top + h > box.height - 8) top = cy - box.top - h - 16;
    left = clamp(left, 8, Math.max(8, box.width - w - 8));
    top = clamp(top, 8, Math.max(8, box.height - h - 8));
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  /** @param {Element} node @param {number} [cx] @param {number} [cy] */
  function show(node, cx, cy) {
    if (!fill(node)) return;
    tip.hidden = false;
    if (active && active !== node) {
      active.classList.remove("is-active");
      rows.get(active)?.setAttribute("aria-pressed", "false");
    }
    rows.get(node)?.setAttribute("aria-pressed", String(node === pinned));
    active = node;
    node.classList.add("is-active");
    if (cx === undefined || cy === undefined) {
      const r = node.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
    }
    place(cx, cy);
  }

  function hide() {
    tip.hidden = true;
    tip.replaceChildren(); // no celular o cartao fica no layout: sem isso o pais anterior apareceria junto da dica
    rows.get(active)?.setAttribute("aria-pressed", "false");
    active?.classList.remove("is-active");
    active = null;
  }

  function unpin() {
    pinned = null;
    hide();
  }

  /** @param {EventTarget | null} target */
  const countryOf = (target) => (target instanceof Element ? target.closest(".has") : null);

  svg.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || pinned || dragging) return;
    const node = countryOf(event.target);
    if (node) show(node, event.clientX, event.clientY);
    else hide();
  });
  svg.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse" && !pinned) hide();
  });

  // clique (mouse), toque e Enter/Espaco: fixa o tooltip; tocar de novo ou fora dele solta
  svg.addEventListener("click", (event) => {
    if (suppressClick) return;
    const node = countryOf(event.target);
    if (!node || node === pinned) return unpin();
    pinned = node;
    show(node, event.clientX || undefined, event.clientY || undefined);
  });
  svg.addEventListener("keydown", (event) => {
    const node = countryOf(event.target);
    if (!node || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    if (node === pinned) return unpin();
    pinned = node;
    show(node);
  });
  svg.addEventListener("focusin", (event) => {
    const node = countryOf(event.target);
    if (node && node.matches(":focus-visible") && !pinned) show(node);
  });
  svg.addEventListener("focusout", () => {
    if (!pinned) hide();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") unpin();
  });

  /* --------------------------------------------------------- zoom e arraste */

  /** Unidades do mapa por pixel de tela (muda com o tamanho do iframe e com o zoom). */
  const unitsPerPixel = () => 1 / (svg.getScreenCTM()?.a || 1);

  function dotSizes() {
    const u = unitsPerPixel();
    svg.querySelectorAll(".dot").forEach((dot) => dot.setAttribute("r", String(Math.round(5.5 * u))));
  }

  function apply() {
    view.w = bw / zoom;
    view.h = bh / zoom;
    view.x = clamp(view.x, bx, bx + bw - view.w);
    view.y = clamp(view.y, by, by + bh - view.h);
    svg.setAttribute("viewBox", `${view.x} ${view.y} ${view.w} ${view.h}`);
    svg.classList.toggle("is-zoomed", zoom > 1);
    tools.querySelector("[data-zoom=in]")?.toggleAttribute("disabled", zoom >= MAX_ZOOM);
    tools.querySelector("[data-zoom=out]")?.toggleAttribute("disabled", zoom <= 1);
    tools.querySelector("[data-zoom=reset]")?.toggleAttribute("disabled", zoom <= 1);
    dotSizes();
  }

  /** Aproxima/afasta mantendo o ponto (em coordenadas do mapa) parado na tela. @param {number} factor @param {number} px @param {number} py */
  function zoomAt(factor, px, py) {
    const next = clamp(zoom * factor, 1, MAX_ZOOM);
    const f = next / zoom;
    view.x = px - (px - view.x) / f;
    view.y = py - (py - view.y) / f;
    zoom = next;
    if (!pinned) hide();
    apply();
    if (pinned) show(pinned);
  }

  /** @param {number} cx @param {number} cy tela -> mapa */
  function toMap(cx, cy) {
    const m = svg.getScreenCTM();
    if (!m) return { x: view.x + view.w / 2, y: view.y + view.h / 2 };
    const p = new DOMPoint(cx, cy).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  }

  tools.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest("button") : null;
    const action = button?.dataset.zoom;
    if (!action) return;
    if (action === "reset") {
      zoom = 1;
      view.x = bx;
      view.y = by;
      unpin();
      apply();
      return;
    }
    zoomAt(action === "in" ? 1.6 : 1 / 1.6, view.x + view.w / 2, view.y + view.h / 2);
  });

  svg.addEventListener(
    "wheel",
    (event) => {
      if (!event.ctrlKey && !event.metaKey) return; // rolagem comum continua rolando a pagina
      event.preventDefault();
      const p = toMap(event.clientX, event.clientY);
      zoomAt(Math.exp(-event.deltaY * 0.01), p.x, p.y);
    },
    { passive: false },
  );

  /** @type {Map<number, { x: number, y: number }>} */
  const pointers = new Map();
  let dragging = false;
  let suppressClick = false;
  let startX = 0;
  let startY = 0;
  let pinch = 0;

  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  svg.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    startX = event.clientX;
    startY = event.clientY;
    if (pointers.size === 2) pinch = spread();
  });

  svg.addEventListener("pointermove", (event) => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    const now = { x: event.clientX, y: event.clientY };
    if (pointers.size === 2) {
      pointers.set(event.pointerId, now);
      const next = spread();
      if (pinch > 0 && next > 0) {
        const [a, b] = [...pointers.values()];
        const mid = toMap((a.x + b.x) / 2, (a.y + b.y) / 2);
        zoomAt(next / pinch, mid.x, mid.y);
      }
      pinch = next;
      suppressClick = true;
      return;
    }
    if (zoom <= 1) return; // sem zoom nao ha o que arrastar (e o dedo rola a pagina)
    if (!dragging && Math.hypot(now.x - startX, now.y - startY) < 5) return;
    if (!dragging) {
      dragging = true;
      svg.classList.add("is-dragging");
      svg.setPointerCapture(event.pointerId);
      hide();
    }
    const u = unitsPerPixel();
    view.x -= (now.x - last.x) * u;
    view.y -= (now.y - last.y) * u;
    pointers.set(event.pointerId, now);
    apply();
  });

  /** @param {PointerEvent} event */
  function release(event) {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = 0;
    if (pointers.size > 0) return;
    // o click que o navegador manda logo apos arrastar ou fazer pinca nao pode fixar um pais
    if (dragging || suppressClick) {
      suppressClick = true;
      setTimeout(() => (suppressClick = false), 0);
    }
    dragging = false;
    svg.classList.remove("is-dragging");
  }
  svg.addEventListener("pointerup", release);
  svg.addEventListener("pointercancel", release);

  // tocar no fundo (fora de qualquer pais) solta o tooltip fixado
  document.addEventListener("click", (event) => {
    if (event.target instanceof Node && countries.contains(event.target)) return;
    if (!(event.target instanceof Node) || !svg.contains(event.target)) {
      if (!tip.contains(/** @type {Node} */ (event.target))) unpin();
    }
  });

  new ResizeObserver(() => {
    dotSizes();
    if (active && !tip.hidden) show(active);
  }).observe(stage);
  apply();
})();
