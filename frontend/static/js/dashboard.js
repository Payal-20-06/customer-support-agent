/* Supportly AI — admin dashboard interactions (vanilla JS + Chart.js). */
(() => {
  const D = DASHBOARD_DATA;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const slug = (s) => s.toLowerCase().replace(/\s+/g, "-");
  const initials = (n) =>
    n
      .split(" ")
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
  const AVATAR_COLORS = [
    "#5B3DF5",
    "#EC4899",
    "#10B981",
    "#F59E0B",
    "#3B82F6",
    "#8B5CF6",
    "#EF4444",
    "#14B8A6",
  ];
  const avatar = (name, cls = "") =>
    `<span class="avatar ${cls}" style="background:${AVATAR_COLORS[name.length % AVATAR_COLORS.length]}">${initials(name)}</span>`;
  const badge = (s) => `<span class="badge-x b-${slug(s)}">${esc(s)}</span>`;
  const toastEl = new bootstrap.Toast($("#toast"), { delay: 2600 });
  const toast = (msg) => {
    $("#toast-body").textContent = msg;
    toastEl.show();
  };

  /* ---------- Navigation ---------- */
  const TITLES = {
    overview: "Overview",
    conversations: "Conversations",
    inbox: "Live Inbox",
    orders: "Orders",
    products: "Products",
    knowledge: "Knowledge Base",
    agent: "AI Agent",
    settings: "Settings",
  };
  const onShow = {};
  function show(section) {
    if (!TITLES[section]) section = "overview";
    $$(".dash-section").forEach((s) =>
      s.classList.toggle("active", s.id === `sec-${section}`),
    );
    $$(".sb-nav a").forEach((a) =>
      a.classList.toggle("active", a.dataset.section === section),
    );
    $("#crumb").textContent = TITLES[section];
    document.title = `${TITLES[section]} · Supportly AI`;
    document.body.classList.remove("sb-open");
    onShow[section]?.();
    window.scrollTo({ top: 0 });
  }
  function go(section) {
    if (location.hash !== `#${section}`)
      history.pushState(null, "", `#${section}`);
    show(section);
  }
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-section]");
    if (!t) return;
    e.preventDefault();
    if (t.dataset.filter) inbox.filter = t.dataset.filter;
    go(t.dataset.section);
  });
  window.addEventListener("popstate", () => show(location.hash.slice(1)));
  $("#sb-toggle").addEventListener("click", () =>
    document.body.classList.add("sb-open"),
  );
  $("#sb-backdrop").addEventListener("click", () =>
    document.body.classList.remove("sb-open"),
  );

  const h = new Date().getHours();
  $("#greeting").textContent =
    "Customer Operations";

  /* ---------- Stats ---------- */
  const STAT_DEFS = [
    {
      key: "total",
      label: "Total Customers",
      icon: "bi-chat-dots",
      tone: "indigo",
      color: "#5B3DF5",
      series: "current",
      goodUp: true,
    },
    {
      key: "ai",
      label: "Active Conversations",
      icon: "bi-robot",
      tone: "green",
      color: "#10B981",
      series: "ai",
      goodUp: true,
    },
    {
      key: "esc",
      label: "Awaiting Reply",
      icon: "bi-person-raised-hand",
      tone: "amber",
      color: "#F59E0B",
      series: "human",
      goodUp: false,
    },
    {
      key: "rt",
      label: "Avg Response",
      icon: "bi-lightning-charge",
      tone: "blue",
      color: "#3B82F6",
      series: "previous",
      goodUp: false,
    },
  ];
  function renderStats(r) {
    const R = D.ranges[r];
    if ($("#today-pill")) {
      $("#today-pill").textContent = new Date().toLocaleDateString("en-US", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    }
    if ($("#csat-pill")) $("#csat-pill").textContent = R.stats.csat;
    if ($("#engine-rt")) $("#engine-rt").textContent = R.stats.rt;
    $("#stats").innerHTML = STAT_DEFS.map((s, i) => {
      const ch = R.stats.ch[i] ?? 0,
        good = ch >= 0 === s.goodUp;
      return `<div class="col-sm-6 col-xl-3"><div class="card-x stat" style="animation-delay:${i * 60}ms">
        <div class="d-flex align-items-center gap-3">
          <span class="stat-icon tone-${s.tone}"><i class="bi ${s.icon}"></i></span>
          <div class="min-w-0 flex-grow-1">
            <div class="stat-label">${s.label}</div>
            <div class="d-flex justify-content-between align-items-baseline gap-2">
              <div class="stat-value">${R.stats[s.key]}</div>
              <span class="delta ${good ? "up" : "down"}">${ch >= 0 ? "+" : "-"}${Math.abs(ch)}% <i class="bi bi-arrow-${ch >= 0 ? "up" : "down"}-right"></i></span>
            </div>
          </div>
        </div></div></div>`;
    }).join("");
  }

  /* ---------- Charts ---------- */
  Chart.defaults.font.family = "'Inter', system-ui, sans-serif";
  Chart.defaults.font.size = 11;
  Chart.defaults.color = "#64748B";
  Chart.defaults.plugins.legend.display = false;
  Chart.defaults.plugins.tooltip.backgroundColor = "#0F172A";
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;
  const grid = { color: "#EEF0F5", drawTicks: false };
  const axes = {
    x: { grid: { display: false }, border: { display: false } },
    y: {
      grid,
      border: { display: false },
      beginAtZero: true,
      ticks: { padding: 8 },
    },
  };
  const charts = {};

  function volumeChart(R) {
    if (!$("#ch-volume")) return null;
    const ctx = $("#ch-volume").getContext("2d");
    const fill = ctx.createLinearGradient(0, 0, 0, 260);
    fill.addColorStop(0, "rgba(91,61,245,.25)");
    fill.addColorStop(1, "rgba(91,61,245,0)");
    return new Chart(ctx, {
      type: "line",
      data: {
        labels: R.labels,
        datasets: [
          {
            label: "This period",
            data: R.current,
            borderColor: "#5B3DF5",
            backgroundColor: fill,
            fill: true,
            tension: 0.4,
            borderWidth: 2.5,
            pointRadius: 0,
            pointHoverRadius: 5,
            pointBackgroundColor: "#5B3DF5",
          },
          {
            label: "Previous",
            data: R.previous,
            borderColor: "#CBD5E1",
            borderDash: [5, 5],
            tension: 0.4,
            borderWidth: 2,
            pointRadius: 0,
            fill: false,
          },
        ],
      },
      options: {
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        scales: axes,
      },
    });
  }
  function splitChart(R) {
    if (!$("#ch-split")) return null;
    return new Chart($("#ch-split"), {
      type: "bar",
      data: {
        labels: R.labels,
        datasets: [
          {
            label: "AI Agent",
            data: R.ai,
            backgroundColor: "#5B3DF5",
            borderRadius: 6,
            maxBarThickness: 28,
          },
          {
            label: "Human",
            data: R.human,
            backgroundColor: "#F59E0B",
            borderRadius: 6,
            maxBarThickness: 28,
          },
        ],
      },
      options: {
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        scales: {
          x: { ...axes.x, stacked: true },
          y: { ...axes.y, stacked: true },
        },
      },
    });
  }
  const num = (s) => Number(String(s).replace(/[^\d.]/g, ""));
  function rateData(R) {
    const total = num(R.stats.total),
      ai = num(R.stats.ai),
      esc = num(R.stats.esc);
    return {
      ai,
      esc,
      other: Math.max(total - ai - esc, 0),
      pct: Math.round((ai / total) * 100),
    };
  }
  function rateChart(R) {
    if (!$("#ch-rate")) return null;
    const r = rateData(R);
    return new Chart($("#ch-rate"), {
      type: "doughnut",
      data: {
        labels: ["AI resolved", "Escalated", "Other"],
        datasets: [
          {
            data: [r.ai, r.esc, r.other],
            backgroundColor: ["#5B3DF5", "#F59E0B", "#E2E8F0"],
            borderWidth: 0,
            borderRadius: 4,
          },
        ],
      },
      options: {
        maintainAspectRatio: false,
        rotation: -90,
        circumference: 180,
        cutout: "78%",
      },
    });
  }
  function renderRate(R) {
    const r = rateData(R);
    $("#rate-value").textContent = `${r.pct}%`;
    $("#rate-split").innerHTML = [
      ["AI resolved", r.ai, "#5B3DF5"],
      ["Escalated", r.esc, "#F59E0B"],
      ["Other", r.other, "#94A3B8"],
    ]
      .map(
        ([l, v, c]) =>
          `<div class="col-4"><strong style="color:${c}">${v.toLocaleString()}</strong><small>${l}</small></div>`,
      )
      .join("");
  }
  function updateRange() {
    const r = $("#range").value,
      R = D.ranges[r];
    renderStats(r);
    renderRate(R);
    if (!charts.volume) {
      charts.volume = volumeChart(R);
      charts.split = splitChart(R);
      charts.rate = rateChart(R);
      return;
    }
    charts.volume.data.labels = R.labels;
    charts.volume.data.datasets[0].data = R.current;
    charts.volume.data.datasets[1].data = R.previous;
    charts.split.data.labels = R.labels;
    charts.split.data.datasets[0].data = R.ai;
    charts.split.data.datasets[1].data = R.human;
    const rd = rateData(R);
    charts.rate.data.datasets[0].data = [rd.ai, rd.esc, rd.other];
    Object.values(charts).forEach((c) => c.update());
  }
  $("#range").addEventListener("change", updateRange);
  onShow.overview = () => {
    updateRange();
  };

  /* ---------- Conversations table (reusable) ---------- */
  const STATUSES = ["Resolved", "Open", "Pending", "Escalated"];
  const CATEGORIES = [...new Set(D.conversations.map((c) => c.category))];
  const tables = [];
  function convTable(el) {
    const st = {
      el,
      limit: el.dataset.convTable === "recent" ? 6 : Infinity,
      q: "",
      status: "",
      category: "",
    };
    const opts = (list, all) =>
      `<option value="">${all}</option>${list.map((x) => `<option>${x}</option>`).join("")}`;
    el.innerHTML = `<div class="toolbar mb-3">
        <div class="input-icon"><i class="bi bi-search"></i><input class="form-control" data-f="q" placeholder="Search customer or conversation…" aria-label="Search conversations"></div>
        <select class="form-select" data-f="status" aria-label="Filter by status">${opts(STATUSES, "All statuses")}</select>
        <select class="form-select" data-f="category" aria-label="Filter by category">${opts(CATEGORIES, "All categories")}</select>
        <button class="btn btn-sm btn-link text-muted d-none" data-reset>Clear filters</button>
      </div>
      <div class="table-responsive"><table class="table table-x align-middle mb-0"><thead><tr><th>Customer</th><th>Conversation</th><th>Category</th><th>Assigned To</th><th>Status</th><th>Time</th><th class="text-end">Actions</th></tr></thead><tbody></tbody></table></div>
      <div class="table-foot"><span data-count></span></div>`;
    el.addEventListener("input", (e) => {
      const f = e.target.dataset.f;
      if (f) {
        st[f] = e.target.value;
        render(st);
      }
    });
    $("[data-reset]", el).addEventListener("click", () => {
      st.q = st.status = st.category = "";
      $$("[data-f]", el).forEach((i) => {
        i.value = "";
      });
      render(st);
    });
    tables.push(st);
    render(st);
    return st;
  }
  function render(st) {
    const q = st.q.trim().toLowerCase();
    const rows = D.conversations.filter(
      (c) =>
        (!q ||
          `${c.customer} ${c.email} ${c.subject} #${c.id}`
            .toLowerCase()
            .includes(q)) &&
        (!st.status || c.status === st.status) &&
        (!st.category || c.category === st.category),
    );
    const shown = rows.slice(0, st.limit);
    $("tbody", st.el).innerHTML = shown.length
      ? shown
          .map(
            (c) => `<tr>
        <td><div class="cust">${avatar(c.customer, "avatar-sm")}<div>${esc(c.customer)}<small>${esc(c.email)}</small></div></div></td>
        <td><div class="conv-cell">${esc(c.subject)}</div><small class="text-muted">#${c.id} · ${c.channel}</small></td>
        <td><span class="cat">${c.category}</span></td>
        <td><span class="assignee">${c.assigned === "AI Agent" ? '<i class="bi bi-robot"></i>' : avatar(c.assigned, "avatar-sm")}${esc(c.assigned)}</span></td>
        <td>${badge(c.status)}</td>
        <td class="text-muted">${c.time}</td>
        <td class="text-end row-actions"><button class="btn" data-view="${c.id}" aria-label="View conversation ${c.id}"><i class="bi bi-eye"></i></button>
          <div class="dropdown d-inline-block"><button class="btn" data-bs-toggle="dropdown" aria-label="More actions"><i class="bi bi-three-dots"></i></button>
          <ul class="dropdown-menu dropdown-menu-end">
            <li><button class="dropdown-item" data-act="assign" data-id="${c.id}"><i class="bi bi-person-check me-2"></i>Assign to me</button></li>
            <li><button class="dropdown-item" data-act="resolve" data-id="${c.id}"><i class="bi bi-check2-circle me-2"></i>Mark resolved</button></li>
            <li><button class="dropdown-item text-danger" data-act="escalate" data-id="${c.id}"><i class="bi bi-exclamation-triangle me-2"></i>Escalate</button></li>
          </ul></div></td></tr>`,
          )
          .join("")
      : `<tr><td colspan="7"><div class="empty"><i class="bi bi-inbox"></i>No conversations match your filters.</div></td></tr>`;
    $("[data-count]", st.el).textContent =
      `Showing ${shown.length} of ${rows.length} conversations`;
    $("[data-reset]", st.el).classList.toggle(
      "d-none",
      !(st.q || st.status || st.category),
    );
  }
  $$("[data-conv-table]").forEach(convTable);
  const refreshAll = () => {
    tables.forEach(render);
    renderInbox();
    renderBoard();
    renderBrief();
  };

  const byId = (id) => D.conversations.find((c) => c.id === Number(id));
  function act(kind, id) {
    const c = byId(id);
    if (!c) return;
    if (kind === "assign") {
      c.assigned = "Admin";
      if (c.status === "Escalated") c.status = "Open";
      toast(`#${c.id} assigned to you`);
    }
    if (kind === "resolve") {
      c.status = "Resolved";
      toast(`#${c.id} marked resolved`);
    }
    if (kind === "escalate") {
      c.status = "Escalated";
      if (c.assigned === "AI Agent") c.assigned = "Sarah Kim";
      toast(`#${c.id} escalated to a specialist`);
    }
    refreshAll();
    if (drawerId === c.id) openDrawer(c.id);
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-act][data-id]");
    if (a) act(a.dataset.act, a.dataset.id);
    const v = e.target.closest("[data-view]");
    if (v) openDrawer(v.dataset.view);
  });

  /* ---------- Conversation drawer ---------- */
  const drawer = new bootstrap.Offcanvas($("#conv-drawer"));
  let drawerId = null;
  function thread(c) {
    if (D.messages[c.id]) return D.messages[c.id];
    const base = [
      { from: "customer", text: c.subject },
      {
        from: "ai",
        text: `Thanks ${c.customer.split(" ")[0]}! I've pulled up your account and I'm checking that for you now.`,
      },
    ];
    if (c.status === "Escalated")
      base.push({ from: "system", text: `Escalated to ${c.assigned}` });
    if (c.status === "Resolved")
      base.push({ from: "customer", text: "Perfect, thank you!" });
    return (D.messages[c.id] = base);
  }
  const msgHtml = (m) =>
    `<div class="msg ${m.from}">${m.from === "system" ? "" : `<small>${{ customer: "Customer", ai: "AI Agent", agent: "Admin" }[m.from]}</small>`}${esc(m.text)}</div>`;
  function openDrawer(id) {
    const c = byId(id);
    if (!c) return;
    drawerId = c.id;
    $("#conv-title").textContent = c.customer;
    $("#conv-sub").textContent = `#${c.id} · ${c.channel} · ${c.time}`;
    $("#conv-meta").innerHTML =
      `${badge(c.status)} <span class="cat ms-1">${c.category}</span> <span class="small text-muted ms-1">Assigned to ${esc(c.assigned)}</span>`;
    $("#conv-messages").innerHTML = thread(c).map(msgHtml).join("");
    $('#conv-drawer [data-act="open-inbox"]').textContent =
      c.status === "Resolved" ? "Reopen in inbox" : "Open in inbox";
    $('#conv-drawer [data-act="resolve"]').disabled = c.status === "Resolved";
    drawer.show();
  }
  $("#conv-drawer").addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]:not([data-id])");
    if (!b || !drawerId) return;
    if (b.dataset.act === "resolve") act("resolve", drawerId);
    if (b.dataset.act === "open-inbox") {
      const c = byId(drawerId);
      if (c.status === "Resolved") c.status = "Open";
      inbox.selected = drawerId;
      inbox.filter = "all";
      drawer.hide();
      go("inbox");
    }
  });

  /* ---------- Live inbox ---------- */
  const inbox = { filter: "all", selected: null };
  const inboxRows = () =>
    D.conversations.filter(
      (c) =>
        c.status !== "Resolved" &&
        (inbox.filter === "all" || c.status === inbox.filter),
    );
  function renderInbox() {
    $("#sb-inbox-count").textContent =
      D.conversations.filter((c) => c.status !== "Resolved").length || "";
    $$("#inbox-tabs button").forEach((b) =>
      b.classList.toggle("active", b.dataset.f === inbox.filter),
    );
    const rows = inboxRows();
    if (!rows.some((c) => c.id === inbox.selected))
      inbox.selected = rows[0]?.id ?? null;
    $("#inbox-items").innerHTML = rows.length
      ? rows
          .map(
            (
              c,
            ) => `<button class="inbox-item ${c.id === inbox.selected ? "active" : ""}" data-pick="${c.id}">
        ${avatar(c.customer, "avatar-sm")}<div class="min-w-0 flex-grow-1"><div class="d-flex justify-content-between gap-2"><strong class="small text-truncate">${esc(c.customer)}</strong><small class="text-muted">${c.time}</small></div>
        <div class="s">${esc(c.subject)}</div><div class="mt-1">${badge(c.status)}</div></div></button>`,
          )
          .join("")
      : '<div class="empty"><i class="bi bi-check2-all"></i>Inbox zero — nothing waiting.</div>';
    const c = byId(inbox.selected);
    $("#thread").innerHTML = c
      ? `<div class="thread-head"><div class="d-flex align-items-center gap-2">${avatar(c.customer)}<div><strong>${esc(c.customer)}</strong><div class="small text-muted">#${c.id} · ${c.category} · ${c.channel}</div></div></div>
        <div class="d-flex gap-2">${badge(c.status)}<button class="btn btn-sm btn-soft" data-act="resolve" data-id="${c.id}">Resolve</button></div></div>
      <div class="messages" id="inbox-messages">${thread(c).map(msgHtml).join("")}</div>
      <form class="reply-box" id="reply-form"><input class="form-control" placeholder="Reply as Admin…" aria-label="Reply" required><button class="btn btn-accent"><i class="bi bi-send"></i></button></form>`
      : '<div class="empty my-auto"><i class="bi bi-chat-square"></i>Select a conversation</div>';
    const m = $("#inbox-messages");
    if (m) m.scrollTop = m.scrollHeight;
  }
  $("#inbox-tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) {
      inbox.filter = b.dataset.f;
      renderInbox();
    }
  });
  $("#inbox-items").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pick]");
    if (b) {
      inbox.selected = Number(b.dataset.pick);
      renderInbox();
    }
  });
  $("#thread").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("input", e.target),
      c = byId(inbox.selected);
    if (!c || !input.value.trim()) return;
    thread(c).push({ from: "agent", text: input.value.trim() });
    c.assigned = "Admin";
    if (c.status === "Escalated") c.status = "Open";
    refreshAll();
    toast("Reply sent");
    $("#reply-form input")?.focus();
  });
  onShow.inbox = renderInbox;

  /* ---------- Orders (split-pane cards + shipment detail), products, knowledge base ---------- */
  let orderFilter = "All";
  let selectedOrderId = D.orders[0] ? D.orders[0].id : null;
  const orderSteps = ["Created", "Processing", "In Transit", "Delivered"];

  function renderOrders() {
    const query = ($("#orders-search")?.value || "").trim().toLowerCase();
    const statuses = ["All", ...new Set(D.orders.map((o) => o.status))];
    const tabsEl = $("#order-tabs");
    if (tabsEl) {
      tabsEl.innerHTML = statuses
        .map((st) => {
          const count = st === "All" ? D.orders.length : D.orders.filter((o) => o.status === st).length;
          return `<button type="button" class="${orderFilter === st ? "active" : ""}" data-ostatus="${esc(st)}">${esc(st)}<span>${count}</span></button>`;
        })
        .join("");
    }
    const list = D.orders.filter((o) => {
      if (orderFilter !== "All" && o.status !== orderFilter) return false;
      if (!query) return true;
      return `${o.id} ${o.customer} ${o.status} ${o.carrier}`.toLowerCase().includes(query);
    });
    if (!list.some((o) => o.id === selectedOrderId)) {
      selectedOrderId = list[0] ? list[0].id : null;
    }
    const gridEl = $("#orders-grid");
    if (gridEl) {
      gridEl.innerHTML = list.length
        ? list
            .map(
              (o) => `<div class="order-card ${o.id === selectedOrderId ? "selected" : ""}" data-oid="${esc(o.id)}">
                <div class="order-card-head"><span class="order-id">#${esc(o.id)}</span>${badge(o.status)}</div>
                <div class="order-meta">Customer</div><div class="order-val">${esc(o.customer)}</div>
                <div class="d-flex justify-content-between align-items-end">
                  <div><div class="order-meta">ETA</div><div class="order-val mb-0">${esc(o.eta)}</div></div>
                  <div class="text-end"><div class="order-meta">Carrier</div><div class="small fw-medium">${esc(o.carrier)}</div></div>
                </div>
              </div>`,
            )
            .join("")
        : '<div class="text-muted small p-3">No matching orders.</div>';
    }
    const detailEl = $("#order-detail");
    const active = D.orders.find((o) => o.id === selectedOrderId);
    if (detailEl) {
      if (!active) {
        detailEl.innerHTML = '<div class="text-muted small">Select an order to inspect shipment details.</div>';
      } else {
        const stepIdx = Math.max(0, orderSteps.indexOf(active.status));
        const pct = active.status === "Delivered" ? 100 : active.status === "In Transit" ? 68 : 35;
        detailEl.innerHTML = `
          <div class="d-flex justify-content-between align-items-center mb-3">
            <div><div class="order-meta">Shipment Details</div><h2 class="mb-0">#${esc(active.id)}</h2></div>
            ${badge(active.status)}
          </div>
          <div class="row g-2 mb-2">
            <div class="col-6"><div class="order-meta">Customer</div><div class="order-val">${esc(active.customer)}</div></div>
            <div class="col-6"><div class="order-meta">Estimated Delivery</div><div class="order-val">${esc(active.eta)}</div></div>
            <div class="col-6"><div class="order-meta">Carrier</div><div class="order-val mb-0"><i class="bi bi-truck me-1"></i>${esc(active.carrier)}</div></div>
            <div class="col-6"><div class="order-meta">Order Total</div><div class="order-val mb-0">$${active.total.toFixed(2)} (${active.items} item${active.items > 1 ? "s" : ""})</div></div>
          </div>
          <div class="ship-stepper">
            ${orderSteps
              .map(
                (s, i) => `<div class="ship-step ${i < stepIdx ? "done" : i === stepIdx ? "current" : ""}"><div class="dot"></div>${esc(s)}</div>`,
              )
              .join("")}
          </div>
          <div class="ship-kpi mb-3">
            <div class="d-flex justify-content-between small mb-1"><span class="text-muted">Delivery progress</span><strong>${pct}%</strong></div>
            <div class="ship-bar"><i style="width:${pct}%"></i></div>
          </div>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-accent flex-grow-1" data-section="inbox"><i class="bi bi-chat-dots me-1"></i>Message Customer</button>
            <button type="button" class="btn btn-soft" data-section="conversations">View Tickets</button>
          </div>`;
      }
    }
  }
  $("#order-tabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-ostatus]");
    if (!btn) return;
    orderFilter = btn.dataset.ostatus;
    renderOrders();
  });
  $("#orders-grid")?.addEventListener("click", (e) => {
    const card = e.target.closest(".order-card[data-oid]");
    if (!card) return;
    selectedOrderId = card.dataset.oid;
    renderOrders();
  });
  $("#orders-search")?.addEventListener("input", renderOrders);
  renderOrders();
  $("#products-grid").innerHTML = D.products
    .map(
      (p) => `<div class="col-sm-6 col-xl-4"><div class="card-x product">
    <div class="product-art tone-${p.tone}">
      ${p.image ? `<img src="${p.image}" alt="${esc(p.name)}">` : `<i class="bi ${p.icon}"></i>`}
      <span class="product-price">$${p.price}</span>
    </div>
    <div><div class="fw-semibold">${esc(p.name)}</div><small class="text-muted">${p.sku}</small></div>
    <div class="d-flex justify-content-between mt-3 small"><span class="badge-x ${p.stock === 0 ? "b-escalated" : p.stock < 10 ? "b-pending" : "b-resolved"}">${p.stock === 0 ? "Out of stock" : `${p.stock} in stock`}</span><span class="text-muted"><i class="bi bi-chat-left-dots me-1"></i>${p.mentions} questions</span></div></div></div>`,
    )
    .join("");

  function renderKb() {
    const q = $("#kb-search").value.trim().toLowerCase();
    const rows = D.knowledge.filter(
      (k) => !q || `${k.title} ${k.category}`.toLowerCase().includes(q),
    );
    $("#kb-list").innerHTML = rows.length
      ? rows
          .map(
            (
              k,
            ) => `<div class="list-group-item kb-item"><span class="stat-icon tone-indigo"><i class="bi bi-file-earmark-text"></i></span>
      <div class="flex-grow-1 min-w-0"><div class="fw-medium text-truncate">${esc(k.title)}</div><small class="text-muted">${k.category} · updated ${k.updated}</small></div>
      <small class="text-muted text-nowrap"><i class="bi bi-lightning me-1"></i>${k.uses} uses</small></div>`,
          )
          .join("")
      : '<div class="empty"><i class="bi bi-search"></i>No articles found.</div>';
  }
  $("#kb-search").addEventListener("input", renderKb);
  $("#kb-form").addEventListener("submit", (e) => {
    e.preventDefault();
    D.knowledge.unshift({
      title: $("#kb-title").value.trim(),
      category: $("#kb-cat").value,
      updated: "just now",
      uses: 0,
    });
    e.target.reset();
    bootstrap.Modal.getInstance($("#kb-modal")).hide();
    renderKb();
    toast("Article published");
  });
  renderKb();

  /* ---------- AI agent, settings, status ---------- */
  $("#agent-threshold").addEventListener("input", (e) => {
    $("#threshold-val").textContent = `${e.target.value}%`;
  });
  $("#agent-form").addEventListener("submit", (e) => {
    e.preventDefault();
    toast("AI agent configuration saved");
  });
  $("#settings-form").addEventListener("submit", (e) => {
    e.preventDefault();
    toast("Settings saved");
  });
  $("#agent-status").addEventListener("click", (e) => {
    const b = e.currentTarget,
      paused = b.classList.toggle("paused");
    $(".label", b).textContent = paused ? "AI Agent Paused" : "AI Agent Online";
    toast(
      paused
        ? "AI agent paused — new chats go to humans"
        : "AI agent is back online",
    );
  });

  /* ---------- Notifications, activity, search, export ---------- */
  let unread = D.notifications.length;
  function renderNotifs() {
    $("#notif-list").innerHTML = D.notifications
      .map(
        (n, i) =>
          `<div class="notif-item ${i < unread ? "unread" : ""}"><span class="stat-icon tone-${n.tone}" style="width:32px;height:32px"><i class="bi ${n.icon}"></i></span><div><div>${esc(n.text)}</div><small class="text-muted">${n.time}</small></div></div>`,
      )
      .join("");
    $("#notif-dot").classList.toggle("d-none", unread === 0);
  }
  $("#notif-read").addEventListener("click", (e) => {
    e.stopPropagation();
    unread = 0;
    renderNotifs();
  });
  renderNotifs();

  if ($("#activity")) $("#activity").innerHTML = D.activity
    .map(
      (
        a,
        i,
      ) => `<li style="animation-delay:${i * 60}ms"><span class="act-icon act-${a.type}"><i class="bi ${a.icon}"></i></span>
    <div class="min-w-0"><div class="t">${esc(a.title)}</div><div class="m">${esc(a.meta)}</div></div><time>${a.time}</time></li>`,
    )
    .join("");

  const all = tables.find((t) => t.limit === Infinity);
  $("#global-search").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = $("input", e.target).value;
    all.q = q;
    $('[data-f="q"]', all.el).value = q;
    render(all);
    go("conversations");
  });
  document.addEventListener("keydown", (e) => {
    if (
      e.key === "/" &&
      !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)
    ) {
      e.preventDefault();
      $("#global-search input").focus();
    }
  });

  $("#export").addEventListener("click", () => {
    const r = $("#range"),
      R = D.ranges[r.value];
    const lines = [
      ["Supportly AI report", r.selectedOptions[0].text],
      [],
      ["Metric", "Value"],
      ...STAT_DEFS.map((s) => [s.label, R.stats[s.key]]),
      [],
      [
        "ID",
        "Customer",
        "Conversation",
        "Category",
        "Assigned To",
        "Status",
        "Time",
      ],
      ...D.conversations.map((c) => [
        c.id,
        c.customer,
        c.subject,
        c.category,
        c.assigned,
        c.status,
        c.time,
      ]),
    ];
    const csv = lines
      .map((row) =>
        row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","),
      )
      .join("\n");
    const a = Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })),
      download: `supportly-report-${r.value}.csv`,
    });
    a.click();
    URL.revokeObjectURL(a.href);
    toast("Report exported");
  });

  /* ---------- v2: focus card, agent brief, board view ---------- */
  $$(".sb-nav a").forEach((a) => {
    a.title = a.textContent.trim();
  });
  const fc = byId(4820);
  if ($("#focus")) $("#focus").innerHTML =
    `<span class="chip warn"><i class="bi bi-exclamation-triangle"></i>Escalated ${fc.time}</span>
    <h2 class="h3 mt-3 mb-1" style="font-weight:500;letter-spacing:-.03em">${esc(fc.subject)}</h2>
    <div class="text-muted">${esc(fc.customer)} · ${fc.channel} · assigned to ${esc(fc.assigned)}</div>
    <div class="win"><div><small>Standard refund</small><b>5–7 days</b></div><div><small>Days waiting</small><b class="bad">14</b></div><div><small>With fast-track</small><b class="good">Today</b></div></div>
    <div class="track" style="--p:72%">${[
      ["Order placed", "Nov 12", 1],
      ["Shipped", "Nov 14", 1],
      ["Return received", "Nov 28", 1],
      ["Refund overdue", "Dec 5", 1],
      ["Refund paid", "Pending", 0],
    ]
      .map(
        ([a, b, d]) =>
          `<div class="stop ${d ? "" : "todo"}"><i></i>${a}<small>${b}</small></div>`,
      )
      .join("")}</div>`;

  const BRIEF = [
    {
      id: 4820,
      t: "Approve refund for Liam Carter",
      m: "RMA-2291 received Nov 28 · $89.50 · 7 days overdue",
    },
    {
      id: 4816,
      t: "Open lost-parcel case",
      m: "Oliver Brown · marked delivered, nothing at the door",
    },
    {
      id: 4818,
      t: "Review duplicate charge",
      m: "Noah Patel · charged twice for one order",
    },
  ];
  const dismissed = new Set();
  function renderBrief() {
    const left = BRIEF.filter(
      (b) => !dismissed.has(b.id) && byId(b.id).status !== "Resolved",
    );
    if (!$("#brief")) return;
    $("#brief").innerHTML =
      `<span class="chip"><i class="bi bi-stars"></i>AI agent · ${left.length} need${left.length === 1 ? "s" : ""} you</span>
      <h2>${left.length ? `${left.length} conversation${left.length === 1 ? "" : "s"} need a decision. The rest are on plan.` : "All caught up. The agent is handling the rest."}</h2>` +
      left
        .map(
          (
            b,
          ) => `<div class="rec"><strong class="small">${esc(b.t)}</strong><p class="text-muted">${esc(b.m)}</p>
        <button class="btn btn-dark2" data-approve="${b.id}">Approve</button> <button class="btn btn-soft" data-view="${b.id}">Review</button> <button class="btn text-muted" data-dismiss="${b.id}">Dismiss</button></div>`,
        )
        .join("");
  }
  const apModal = new bootstrap.Modal($("#ap-modal"));
  let apId = null;
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-approve]"),
      d = e.target.closest("[data-dismiss]");
    if (a) {
      apId = Number(a.dataset.approve);
      const b = BRIEF.find((x) => x.id === apId);
      $("#ap-text").textContent = `${b.t}. ${b.m}.`;
      apModal.show();
    }
    if (d) {
      dismissed.add(Number(d.dataset.dismiss));
      renderBrief();
    }
  });
  $("#ap-go").addEventListener("click", () => {
    apModal.hide();
    act("resolve", apId);
  });

  const COLS = [
    ["Open", "#3B82F6"],
    ["Pending", "#F59E0B"],
    ["Escalated", "#EF4444"],
    ["Resolved", "#10B981"],
  ];
  function renderBoard() {
    $("#board").innerHTML = COLS.map(([s, c]) => {
      const rows = D.conversations.filter((x) => x.status === s);
      return `<div class="col-b"><h3>${s}<span class="text-muted">${rows.length}</span></h3>${rows.map((x) => `<button class="tk" data-view="${x.id}" style="--c:${c}"><strong class="small d-block">${esc(x.subject)}</strong><span class="text-muted small">${esc(x.customer)} · ${x.time}</span><div class="bar"></div></button>`).join("")}</div>`;
    }).join("");
  }
  $("#view-seg").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    $$("#view-seg button").forEach((x) => x.classList.toggle("on", x === b));
    const bd = b.dataset.v === "board";
    $("#sec-inbox").classList.toggle("boardmode", bd);
    $("#board").classList.toggle("on", bd);
  });
  renderBoard();
  renderBrief();

  /* ---------- 3-Column Bento Workspace ---------- */
  let selectedQueueId = D.conversations[1]?.id || D.conversations[0]?.id;
  const MINI_SERIES = {
    W: [68, 74, 82, 76, 94, 62, 55],
    M: [60, 72, 65, 88, 79, 91, 84],
    "6M": [52, 61, 69, 77, 85, 92, 96],
  };

  function renderBentoQueue() {
    if (!$("#overview-queue")) return;
    const filter = $("#queue-filter")?.value || "active";
    const list = D.conversations
      .filter((c) => {
        if (filter === "active") return c.status !== "Resolved";
        if (filter === "all") return true;
        return c.status === filter;
      })
      .slice(0, 4);

    if (!list.some((c) => c.id === selectedQueueId)) selectedQueueId = list[0]?.id;

    $("#overview-queue").innerHTML =
      list
        .map(
          (c) => `
      <div class="q-card ${c.id === selectedQueueId ? "active" : ""}" data-qpick="${c.id}">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <span class="q-card-id">ID: #${c.id}-${c.channel.slice(0, 2).toUpperCase()}</span>
          <small class="text-muted">${esc(c.time)}</small>
        </div>
        <div class="d-flex gap-1 mb-2">${badge(c.status)} <span class="cat">${esc(c.category)}</span></div>
        <div class="small fw-medium text-truncate mb-2">${esc(c.subject)}</div>
        <div class="d-flex justify-content-between align-items-center pt-2 border-top">
          <div class="d-flex align-items-center gap-2">
            ${avatar(c.assigned === "AI Agent" ? "AI" : c.assigned, "avatar-sm")}
            <div><small class="text-muted d-block" style="font-size:.66rem">Handler</small><span class="small fw-semibold">${esc(c.assigned)}</span></div>
          </div>
          <div class="q-actions">
            <button type="button" class="q-act-btn" data-view="${c.id}" title="Inspect thread"><i class="bi bi-chat-dots"></i></button>
            <button type="button" class="q-act-btn" data-act="resolve" data-id="${c.id}" title="Mark resolved"><i class="bi bi-check2"></i></button>
          </div>
        </div>
      </div>`,
        )
        .join("") || '<div class="card-x text-muted small">No tickets in this filter.</div>';

    const active = byId(selectedQueueId) || D.conversations[0];
    if (!active) return;

    $("#overview-route").innerHTML = `
      <div class="route-pill d-flex justify-content-between align-items-center mb-2">
        <div><small class="text-muted d-block">Active Case</small><strong>#${active.id} · ${esc(active.customer)}</strong></div>
        ${badge(active.status)}
      </div>
      <svg class="route-svg" viewBox="0 0 280 80" aria-hidden="true">
        <path d="M18,60 C70,60 85,20 140,24 C195,28 210,58 260,22" fill="none" stroke="#e11d48" stroke-width="3" stroke-linecap="round" stroke-dasharray="6 4"/>
        <circle cx="18" cy="60" r="6" fill="#17181a"/><circle cx="140" cy="24" r="6" fill="#e11d48"/><circle cx="260" cy="22" r="6" fill="#10B981"/>
      </svg>`;

    $("#overview-specs").innerHTML = `
      <div class="row g-2">
        <div class="col-6"><small class="text-muted d-block">Channel</small><strong>${esc(active.channel)}</strong></div>
        <div class="col-6 text-end"><small class="text-muted d-block">Category</small><strong>${esc(active.category)}</strong></div>
        <div class="col-6"><small class="text-muted d-block">Assigned To</small><strong>${esc(active.assigned)}</strong></div>
        <div class="col-6 text-end"><small class="text-muted d-block">Updated</small><strong>${esc(active.time)}</strong></div>
      </div>`;

    $("#overview-timeline").innerHTML = `
      <h2 class="mb-2">Case Status</h2>
      <ul class="case-timeline">
        <li><div><strong>Customer Inquiry Received</strong><small class="text-muted d-block">${esc(active.channel)} · ${esc(active.customer)}</small></div><span class="text-muted">${esc(active.time)}</span></li>
        <li><div><strong>AI Triage &amp; Policy Grounding</strong><small class="text-muted d-block">Supervisor MCP verified</small></div><span class="text-muted">Auto</span></li>
        <li class="${active.status === "Resolved" ? "" : "todo"}"><div><strong>${active.status === "Resolved" ? "Case Resolved" : "Awaiting Final Closure"}</strong><small class="text-muted d-block">${esc(active.assigned)}</small></div><span class="text-muted">${esc(active.status)}</span></li>
      </ul>`;

    const total = D.conversations.length || 1;
    const aiPct = Math.round((D.conversations.filter((x) => x.assigned === "AI Agent").length / total) * 100);
    const escPct = Math.round((D.conversations.filter((x) => x.status === "Escalated").length / total) * 100);
    const teamPct = Math.max(0, 100 - aiPct - escPct);
    $("#handler-seg-bar").innerHTML = `
      <div style="width:${aiPct}%;background:#17181a;color:#fff">${aiPct}%</div>
      <div style="width:${teamPct}%;background:#ffe4e6;color:#9f1239">${teamPct}%</div>
      <div style="width:${escPct}%;background:#e2e8f0;color:#334155">${escPct}%</div>`;
    $("#handler-seg-legend").innerHTML = "<span>AI Handled</span><span>Human Team</span><span>Escalated</span>";
  }

  function renderMiniBars(period = "W") {
    if (!$("#overview-mini-bars")) return;
    const vals = MINI_SERIES[period];
    const days = period === "6M" ? ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Now"] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    $("#overview-mini-bars").innerHTML = vals
      .map((v, i) => `<div class="mb-col"><div class="mb-fill" style="height:${v}%" title="${v}%"></div><small>${days[i]}</small></div>`)
      .join("");
  }

  $("#overview-queue")?.addEventListener("click", (e) => {
    if (e.target.closest("button")) return;
    const card = e.target.closest("[data-qpick]");
    if (card) {
      selectedQueueId = Number(card.dataset.qpick);
      renderBentoQueue();
    }
  });
  $("#queue-filter")?.addEventListener("change", renderBentoQueue);
  $("#vol-period")?.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-p]");
    if (!b) return;
    $$("#vol-period button").forEach((x) => x.classList.toggle("on", x === b));
    renderMiniBars(b.dataset.p);
  });
  renderBentoQueue();
  renderMiniBars("W");

  /* ---------- Rexora-Style Profit Chart, Top Products & Orders Curve ---------- */
  if ($("#rx-top-products")) {
    const icons = ["bi-bag-check", "bi-smartwatch", "bi-headphones", "bi-earbuds", "bi-box-seam"];
    $("#rx-top-products").innerHTML = D.products
      .slice(0, 4)
      .map(
        (p, i) => `<div class="rx-prod-item">
          <span class="rx-prod-ico"><i class="bi ${icons[i % icons.length]}"></i></span>
          <div class="min-w-0 flex-grow-1">
            <div class="fw-semibold small text-truncate">${esc(p.name)}</div>
            <div class="text-muted" style="font-size:.72rem">${esc(p.category || "Catalog")}</div>
          </div>
          <strong class="small">$${Number(p.price).toFixed(0)}</strong>
        </div>`,
      )
      .join("");
  }

  if ($("#ch-profit") && typeof Chart !== "undefined") {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const solidVals = [22, 86, 36, 18, 56, 74, 58, 72, 48, 80, 62, 76];
    const outlineVals = [44, 62, 78, 52, 44, 74, 88, 54, 66, 58, 84, 68];
    new Chart($("#ch-profit"), {
      type: "bar",
      data: {
        labels: months,
        datasets: [
          {
            label: "Revenue ($k)",
            data: solidVals,
            backgroundColor: "#1C1917",
            hoverBackgroundColor: "#C2410C",
            borderColor: "#1C1917",
            borderWidth: 1.5,
            borderRadius: 2,
            barPercentage: 0.85,
            categoryPercentage: 0.72,
          },
          {
            label: "Target ($k)",
            data: outlineVals,
            backgroundColor: "#FFFFFF",
            hoverBackgroundColor: "#FFEDD5",
            borderColor: "#1C1917",
            borderWidth: 1.5,
            borderRadius: 2,
            barPercentage: 0.85,
            categoryPercentage: 0.72,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { color: "#F0EEEB" }, border: { color: "#D6D3D1" } },
          y: {
            beginAtZero: true,
            max: 100,
            grid: { color: "#F0EEEB" },
            border: { color: "#D6D3D1" },
            ticks: { callback: (v) => `${v}k` },
          },
        },
      },
    });
  }

  if ($("#ch-orders-curve") && typeof Chart !== "undefined") {
    const ctx = $("#ch-orders-curve").getContext("2d");
    const grad = ctx.createLinearGradient(0, 0, 0, 120);
    grad.addColorStop(0, "rgba(194, 65, 12, 0.22)");
    grad.addColorStop(1, "rgba(194, 65, 12, 0)");
    new Chart(ctx, {
      type: "line",
      data: {
        labels: ["May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
        datasets: [
          {
            label: "Orders",
            data: [1420, 1360, 1680, 1920, 1780, 2345, 2050, 2410],
            borderColor: "#C2410C",
            backgroundColor: grad,
            fill: true,
            tension: 0.42,
            borderWidth: 2.5,
            pointRadius: [0, 0, 0, 0, 0, 5, 0, 0],
            pointBackgroundColor: "#C2410C",
            pointBorderColor: "#ffffff",
            pointBorderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, border: { display: false } },
          y: { display: false, beginAtZero: false },
        },
      },
    });
  }

  /* Light / Dark Theme Toggle (persisted in localStorage) */
  function applyTheme(mode) {
    const isDark = mode === "dark";
    document.body.classList.toggle("dark", isDark);
    const icon = $("#theme-icon");
    if (icon) icon.className = isDark ? "bi bi-sun" : "bi bi-moon-stars";
  }
  applyTheme(localStorage.getItem("supportly-theme") || "light");
  $("#theme-toggle")?.addEventListener("click", () => {
    const next = document.body.classList.contains("dark") ? "light" : "dark";
    localStorage.setItem("supportly-theme", next);
    applyTheme(next);
  });

  /* Click any dashboard card to highlight/change its color */
  document.addEventListener("click", (e) => {
    if (e.target.closest("button, a, input, select, textarea")) return;
    const card = e.target.closest("#sec-overview .card-x");
    if (!card) return;
    const wasSelected = card.classList.contains("card-selected");
    $$("#sec-overview .card-x.card-selected").forEach((c) => c.classList.remove("card-selected"));
    if (!wasSelected) card.classList.add("card-selected");
  });

  renderInbox();
  show(location.hash.slice(1) || "overview");
})();
