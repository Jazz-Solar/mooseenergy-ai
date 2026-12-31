import { escapeHtml as e } from "./site-access.js?v=20261105-1";

const gaps = {
  directory: "Directory record",
  account: "Verified account & consent",
  verification: "Staff verification",
  consent: "Contact permission",
  availability: "Availability",
  insurance: "Current insurance",
  wsib: "WSIB clearance",
  profile: "Available work profile",
  licence: "Electrical licence",
};
const when = (iso) =>
  new Date(iso).toLocaleString("en-CA", {
    timeZone: "America/Toronto",
    dateStyle: "medium",
    timeStyle: "short",
  });
const money = (cents) =>
  new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(
    cents / 100,
  );
const pill = (text, ok = false) =>
  `<span class="mk-pill ${ok ? "mk-good" : ""}">${e(text)}</span>`;
function providerRows(providers, filtered) {
  return (
    providers
      .filter((p) => !filtered || p.gaps.length)
      .map(
        (p) => `
  <li><div><strong>${e(p.name)}</strong><small>${e(p.category || "No work profile")}${p.enrolled ? " · OEB registered" : ""}</small></div>
  <div class="mk-tags">${p.gaps.length ? p.gaps.map((g) => pill(gaps[g] || "Review required")).join("") : pill("Checks passed", true)}</div></li>`,
      )
      .join("") || "<li>No matching providers.</li>"
  );
}
function stats(r) {
  const candidates = r.providers.filter((p) => !p.gaps.length);
  const tiles = [
    [
      "Provider checks",
      candidates.length + " / " + r.providers.length,
      "Directory entries passing",
    ],
    ["Work profiles", r.profiles, r.unlinked + " without a directory match"],
    [
      "OEB providers",
      candidates.filter((p) => p.enrolled).length,
      "Registered and passing",
    ],
    ["Payments to review", r.attention, "Flagged or pending over 20 min"],
  ];
  return `<div class="mk-stats">${tiles.map(([label, value, detail]) => `<article><small>${e(label)}</small><strong>${e(String(value))}</strong><small>${e(detail)}</small></article>`).join("")}</div>
   <div class="mk-line"><span>${pill(r.simulation ? "Simulator enabled" : "Simulator off")} ${r.practice} practice · ${r.incidentTests} incident tests · ${r.testDestinations} Stripe test destinations</span><span>No live payments or dispatch</span></div>
    <p class="mk-configuration">${r.testCredentialsPresent ? "Stripe test credentials present. Verify event delivery before funding." : "Stripe test setup incomplete. Test funding is disabled."}</p>
    ${
      r.alerts?.length
        ? `<article class="mk-alerts"><h3>Payment holds</h3><p>Check the provider record before taking any further action. Staff decisions cannot override a payment hold.</p>
    <ul>${r.alerts.map((a) => `<li><strong>#${e(a.job)} · ${e(a.kind)}</strong><small>${e(when(a.at))} ET</small></li>`).join("")}</ul></article>`
        : ""
    }`;
}
function caseCard(c) {
  const canDecide = c.status === "reviewing" && c.mine,
    refund = c.provider === "Simulator" && c.stage !== "released";
  return `<article class="mk-case">
  <div class="mk-line"><strong>${e(c.category)} · #${e(c.job.slice(0, 8))}</strong>${pill(c.status, c.status === "resolved")}</div>
  <small>${e(c.reporter)} report · ${e(when(c.created_at))} ET · ${e(c.provider)} · ${e(c.stage)}</small>
  <p class="mk-report">${e(c.reason)}</p>
  <details><summary>Review ${c.items.length} task${c.items.length === 1 ? "" : "s"} · ${money(c.cents)} CAD</summary>
   <ul>${c.items.map((item, i) => `<li><span>${c.completed.includes(i) ? "✓ " : "○ "}${e(item.task)}</span><strong>${money(item.cents)}</strong></li>`).join("")}</ul>
   <p>Technician ${money(c.technician_cents)} · Practice fee ${money(c.fee_cents)} · Owner total ${money(c.cents)}</p>
  </details>
  ${
    c.status === "open"
      ? `<button data-case="${e(c.id)}" data-action="review">Start review</button>`
      : canDecide
        ? `<div class="mk-tools"><button data-case="${e(c.id)}" data-action="resolved">Resolve hold</button>${refund ? `<button data-case="${e(c.id)}" data-action="refunded">Record simulator refund</button>` : ""}</div>`
        : c.status === "reviewing"
          ? "<small>Another staff member is reviewing this case.</small>"
          : `<p>Decision · ${e(c.decision || "")}</p>`
  }
  </article>`;
}
export function mountMarket(root, call, environment) {
  const $ = (s) => root.querySelector(s);
  const api = async (action, input = {}) =>
    (await call("staff-site-access", { action, input })).data;
  let seq = 0,
    dead = false,
    saving = false,
    tab = "providers",
    offset = 0,
    filtered = false,
    rows = [],
    readiness = null;
  function canLeave() {
    return !saving && !$("dialog")?.open;
  }
  async function show(note = "") {
    if (dead || !canLeave()) return;
    const request = ++seq;
    rows = [];
    readiness = null;
    root.innerHTML = '<p role="status">Checking provider records…</p>';
    try {
      const r = await api("market_readiness");
      if (dead || seq !== request) return;
      if (!r.simulation) tab = "providers";
      const cases =
        tab === "providers"
          ? null
          : await api("market_cases", { view: tab, offset });
      if (dead || seq !== request) return;
      readiness = r;
      rows = cases?.rows || [];
      root.innerHTML = `<header><div><h2>Marketplace readiness</h2><p>${e(environment)} · ${e(when(r.at))} ET</p></div><button data-refresh>Refresh</button></header>
      <div role="status">${e(note)}</div>${stats(r)}
      <nav aria-label="Marketplace views">${Object.entries({
        providers: "Providers",
        ...(r.simulation
          ? { active: "Open disputes", closed: "Decisions" }
          : {}),
      })
        .map(
          ([id, label]) =>
            `<button data-tab="${id}" aria-pressed="${tab === id}">${label}</button>`,
        )
        .join("")}</nav>
      ${
        tab === "providers"
          ? `<article class="mk-register"><div class="mk-line"><h3>Provider checks</h3><label><input type="checkbox" data-filter ${filtered ? "checked" : ""}> Show gaps only</label></div>
      <p>Each label shows a missing check. Verify documents and trade requirements before assigning field work. OEB registration is tracked separately.</p>
      <ul id="mk-providers">${providerRows(r.providers, filtered)}</ul></article>`
          : `<p>Case details are restricted to independent staff. Resolving a hold does not approve a transfer.</p>
        ${rows.map(caseCard).join("") || `<article class="mk-empty">${tab === "active" ? "No open disputes in your queue." : "No decisions in this view."}</article>`}
        <div class="mk-tools"><button data-prev ${!offset ? "disabled" : ""}>Previous</button><span>${cases.total ? offset + 1 + "–" + (offset + rows.length) + " of " + cases.total : "0 cases"}</span><button data-next ${offset + rows.length >= cases.total ? "disabled" : ""}>Next</button></div>`
      }
       <dialog aria-labelledby="mk-heading"></dialog>`;
    } catch {
      if (!dead && seq === request)
        root.innerHTML =
          '<p role="alert">Could not load marketplace checks. Verify your staff access and refresh.</p><button data-refresh>Refresh</button>';
    }
  }
  function decision(id, action) {
    const c = rows.find((x) => x.id === id);
    if (!c || saving) return;
    const modal = $("dialog"),
      review = action === "review",
      refund = action === "refunded";
    const title = review
      ? "Start review"
      : refund
        ? "Record simulator refund"
        : "Resolve hold";
    modal.innerHTML = `<form><h3 id="mk-heading">${title} · #${e(c.job.slice(0, 8))}</h3>
    <p>${review ? "You will be responsible for this decision. The hold remains in place." : refund ? "Close this simulator order as refunded. No money moves." : "Close this review and remove the hold. Any outstanding release still needs owner approval."}</p>
    ${review ? "" : '<label>Staff decision<textarea minlength="5" maxlength="1000" required rows="4" placeholder="Describe the outcome without contact or payment details"></textarea></label>'}
    <div class="mk-tools"><button type="button" data-close>Cancel</button><button class="mk-primary" type="submit">${title}</button></div></form>`;
    modal.oncancel = (ev) => {
      if (saving) ev.preventDefault();
    };
    $("form").onsubmit = async (ev) => {
      ev.preventDefault();
      if (dead || saving) return;
      const note = $("textarea")?.value.trim();
      if (!review && (!note || note.length < 5)) {
        $("textarea").focus();
        return;
      }
      saving = true;
      modal.querySelectorAll("button").forEach((b) => (b.disabled = true));
      let message = "Case updated.";
      try {
        await api("market_decide", {
          id,
          decision: action,
          ...(note ? { note } : {}),
        });
      } catch {
        message =
          "Could not confirm the decision. Check the current case status before retrying.";
      } finally {
        saving = false;
      }
      if (dead) return;
      modal.close();
      offset = 0;
      await show(message);
    };
    modal.showModal();
  }
  function click(ev) {
    const b = ev.target.closest("button");
    if (!b || dead || saving) return;
    if (b.hasAttribute("data-close")) {
      $("dialog").close();
      return;
    }
    if (!canLeave()) return;
    if (b.dataset.case) {
      decision(b.dataset.case, b.dataset.action);
      return;
    }
    if (b.dataset.tab) {
      tab = b.dataset.tab;
      offset = 0;
    } else if (b.hasAttribute("data-prev")) offset = Math.max(0, offset - 25);
    else if (b.hasAttribute("data-next")) offset += 25;
    else if (!b.hasAttribute("data-refresh")) return;
    void show();
  }
  function change(ev) {
    if (!ev.target.matches("[data-filter]") || !readiness) return;
    filtered = ev.target.checked;
    $("#mk-providers").innerHTML = providerRows(readiness.providers, filtered);
  }
  root.addEventListener("click", click);
  root.addEventListener("change", change);
  return {
    show,
    canLeave,
    destroy() {
      dead = true;
      seq++;
      rows = [];
      readiness = null;
      $("dialog")?.close();
      root.replaceChildren();
      root.removeEventListener("click", click);
      root.removeEventListener("change", change);
    },
  };
}
