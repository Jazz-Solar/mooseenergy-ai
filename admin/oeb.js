import { escapeHtml as e } from "./site-access.js?v=20261105-1";

const kinds = { asset: "Asset", member: "Participant", provider: "Provider" };
const fmt = (n) =>
  n == null ? "—" : n.toLocaleString("en-CA", { maximumFractionDigits: 2 });
const yes = (v) => (v ? "Yes" : "No");
const when = (iso) =>
  new Date(iso).toLocaleString("en-CA", {
    timeZone: "America/Toronto",
    dateStyle: "medium",
    timeStyle: "short",
  });
const tabLabel = {
  asset: "Assets",
  member: "People & training",
  provider: "Providers",
  fleet: "Monitoring",
  jobs: "Bookings",
};
const status = (text, ok = false) =>
  `<span class="oe-status ${ok ? "good" : ""}">${e(text)}</span>`;

export function summarize(d) {
  const enabled = d.records.filter((r) => r.enabled);
  const connected = d.systems.filter((r) => r.links > 0);
  const assets = enabled.filter((r) => r.kind === "asset");
  const integrated = new Set(
    connected.filter((s) => s.integrated).map((s) => s.id),
  );
  const people = enabled.filter((r) => r.kind === "member");
  const sites = new Set(assets.filter((r) => r.live).map((r) => r.location));
  return {
    connected,
    targets: [
      ["Live sites", sites.size, 3, "Distinct locations"],
      [
        "Integrated assets",
        assets.filter((r) => integrated.has(r.subject)).length,
        60,
        "Approved and connected",
      ],
      [
        "Active users",
        people.filter((r) => r.active).length,
        25,
        "Selected month",
      ],
      [
        "Trained people",
        people.filter((r) => r.trained).length,
        20,
        "Recorded completions",
      ],
      [
        "Verified providers",
        enabled.filter((r) => r.kind === "provider" && r.qualified).length,
        1,
        "Participation still required",
      ],
    ],
  };
}

// The export is deliberately narrower than the staff view. Never include
// names, contact information, internal keys, individual survey scores or notes.
export function evidenceCsv(d, environment) {
  const { connected, targets } = summarize(d);
  const rows = [
    [
      "Environment",
      "Report month",
      "Snapshot UTC",
      "Section",
      "Measure or code",
      "Value",
      "Target or unit",
      "Detail",
      "Evidence date",
    ],
  ];
  const add = (...cells) => rows.push([environment, d.month, d.at, ...cells]);
  for (const [label, n, target, desc] of targets)
    add("Pilot", label, n, target, desc, "");
  add(
    "Fleet",
    "Connected systems",
    connected.length,
    "systems",
    "Current snapshot",
    "",
  );
  add(
    "Fleet",
    "Systems with readings",
    connected.filter((s) => s.days > 0).length,
    "systems",
    "Selected month",
    d.through,
  );
  add(
    "Fleet",
    "Recorded energy",
    Number(connected.reduce((sum, s) => sum + (s.kwh ?? 0), 0).toFixed(2)),
    "kWh",
    "Partial coverage",
    d.through,
  );
  add(
    "Adoption",
    "Survey responses",
    d.surveys,
    "people",
    "One latest response per person",
    "",
  );
  if (d.surveys >= 3)
    add(
      "Adoption",
      "Mean ease of use",
      d.rating,
      "out of 5",
      "Selected month",
      "",
    );
  add(
    "Bookings",
    "Physical requests opened",
    d.bookings.length,
    "requests",
    "Legacy service bookings",
    "",
  );
  add(
    "Bookings",
    "Completed",
    d.bookings.filter((j) => j.status === "completed").length,
    "requests",
    "From selected opening month",
    "",
  );
  for (const r of d.records.filter((r) => r.enabled)) {
    if (r.kind === "asset") {
      const s = d.systems.find((x) => x.id === r.subject);
      add(
        "Asset",
        r.code,
        r.location,
        r.technology,
        s?.integrated ? "Connected" : "Disconnected",
        r.enrolled,
      );
      add(
        "Monitoring",
        r.code,
        s?.days ?? 0,
        "days with readings",
        r.live ? "Recent" : "No recent pilot data",
        s?.latest,
      );
    }
    if (r.kind === "provider")
      add(
        "Provider",
        r.code,
        yes(r.qualified),
        "Eligible now",
        "Review expiry",
        r.expires,
      );
  }
  for (const j of d.bookings)
    add(
      "Service ledger",
      j.asset || "Outside register",
      j.status,
      j.provider || "Unconfirmed",
      j.reported ? "Report filed" : "No report",
      j.created_at,
    );
  return (
    rows
      .map((row) =>
        row
          .map((value) => {
            const v = String(value ?? "").replace(/[\r\n\t]/g, " ");
            return (
              '"' +
              (/^[\s\uFEFF]*[=+@-]/.test(v) ? "'" : "") +
              v.replaceAll('"', '""') +
              '"'
            );
          })
          .join(","),
      )
      .join("\r\n") + "\r\n"
  );
}

function coverage(connected) {
  return (
    [...new Set(connected.map((s) => s.provider))]
      .sort()
      .map((key) => {
        const rows = connected.filter((s) => s.provider === key),
          any = rows.filter((s) => s.days > 0).length;
        return `<div class="oe-track"><span>${e(key)}</span><meter min="0" max="${rows.length}" value="${any}" aria-label="${e(key)} systems with readings"></meter><b>${any} / ${rows.length}</b></div>`;
      })
      .join("") || "<p>No connected physical systems in this environment.</p>"
  );
}

function overview(d) {
  const { connected, targets } = summarize(d);
  const valid = connected.filter((s) => s.days > 0),
    issues = connected.filter((s) => s.issue);
  return `<div class="oe-cards">${targets
    .map(
      ([
        label,
        n,
        t,
        desc,
      ]) => `<article><h3>${label}</h3><strong>${n}<small> / ${t}</small></strong>
 <progress aria-label="${label}" max="${t}" value="${Math.min(n, t)}"></progress><span>${desc}</span></article>`,
    )
    .join("")}</div>
 <div class="oe-insights"><article>
 <h3>Fleet coverage <span>Selected month</span></h3>
 <div class="oe-stat"><b>${valid.length} of ${connected.length}</b> connected systems with readings</div>
 ${coverage(connected)}
 <p>${valid.length ? fmt(valid.reduce((n, s) => n + s.kwh, 0)) + " kWh recorded" : "No recorded generation"} · ${issues.length} current collection flags</p>
 <button type="button" data-filter="issues">Review flagged systems →</button></article>
 <article><h3>Participation <span>Selected month</span></h3>
 <div class="oe-stat"><b>${d.logins}</b> accounts with explicit logins</div>
 <p>${d.accounts} current accounts across Moose. Only enrolled dashboard users count toward the activity target.</p>
 <p>${d.surveys} pilot response${d.surveys === 1 ? "" : "s"} · ${d.surveys >= 3 ? fmt(d.rating) + " / 5 for ease of use" : "Average shown at 3 responses"}</p>
 <p>${d.contacted} of ${d.outreach} outreach records marked contacted or further.</p></article>
 <article><h3>Service activity <span>Physical sites</span></h3>
 <div class="oe-stat"><b>${d.bookings.length}</b> booking${d.bookings.length === 1 ? "" : "s"} opened in the selected month</div>
 <p>${d.bookings.filter((b) => b.status === "completed").length} completed from this group · ${d.openBookings} open across all months.</p>
 <p>${d.practice} retained practice orders excluded. Service bookings alone do not prove marketplace use.</p>
 <button type="button" data-tab="jobs">See booking ledger →</button></article></div>
 <details class="oe-def"><summary>Counting rules and reporting dates</summary>
 <p>Site and enrolment totals use the current register. One provider system counts as one approved asset when connected and configured. Live sites are distinct location codes with a qualifying reading on or after enrolment in the last seven complete days. Shared account access never multiplies a system.</p>
 <p>Activity counts distinct eligible participants who opened the dashboard in the selected Toronto month. No historical sessions were inferred. ${d.activitySince ? "First recorded view on " + e(d.activitySince) + "." : "No eligible dashboard views recorded yet."} Training includes offline attendees. Use one participant code per person. Only the latest monthly response counts.</p>
 <p>Generation includes recorded zeros through ${e(d.through || "no completed days yet")}. Missing readings are unknown. Credentials require separate review, a linked active account, recorded consent and unexpired participation evidence. All OEB records are independent of access grants.</p></details>`;
}

function register(d, tab, query, filter) {
  const term = query.toLowerCase().trim();
  const rows = [],
    systems = new Map(d.systems.map((s) => [s.id, s]));
  let heads;
  const add = (keys, values) => {
    if (!term || keys.join(" ").toLowerCase().includes(term))
      rows.push(
        "<tr>" + values.map((c) => "<td>" + c + "</td>").join("") + "</tr>",
      );
  };
  if (tab === "fleet") {
    heads = [
      "System",
      "Provider",
      "Links",
      "Reading days",
      "Latest in month",
      "Recorded kWh",
      "Collection",
    ];
    for (const s of d.systems) {
      if (
        !s.links ||
        (filter === "issues" && !s.issue) ||
        (filter === "missing" && s.days)
      )
        continue;
      add(
        [s.name, s.provider, s.issue],
        [
          e(s.name),
          e(s.provider),
          s.links,
          s.days,
          e(s.latest || "—"),
          fmt(s.kwh),
          s.issue ? e(s.issue.toLowerCase().replaceAll("_", " ")) : "No flag",
        ],
      );
    }
  } else if (tab === "jobs") {
    heads = [
      "Opened ET",
      "Pilot asset",
      "Provider code",
      "Booking",
      "Report",
      "Completed ET",
    ];
    for (const r of d.bookings)
      add(
        [r.status, r.asset, r.provider],
        [
          e(when(r.created_at)),
          e(r.asset || "Outside register"),
          e(r.provider || "Unconfirmed"),
          e(r.status),
          yes(r.reported),
          r.completed_at ? e(when(r.completed_at)) : "—",
        ],
      );
  } else {
    heads = [
      "Code",
      kinds[tab],
      "Enrolled",
      tab === "member"
        ? "Trained"
        : tab === "asset"
          ? "Location"
          : "Review expires",
      "Status",
      "",
    ];
    d.records.forEach((r, index) => {
      if (r.kind !== tab) return;
      const s = systems.get(r.subject);
      const state = !r.enabled
        ? status("Inactive")
        : tab === "asset"
          ? r.live
            ? status("Live", true)
            : status(s?.integrated ? "Awaiting data" : "Disconnected")
          : tab === "provider"
            ? status(r.qualified ? "Verified" : "Review required", r.qualified)
            : status(
                r.active
                  ? "Active this month"
                  : r.subject
                    ? "No view"
                    : "Offline",
                r.active,
              );
      add(
        [r.code, r.name, r.location, r.reference],
        [
          e(r.code),
          e(r.name),
          e(r.enrolled),
          e(r.trained || r.location || r.expires || "—"),
          state,
          `<button data-edit="${index}" aria-label="Edit ${e(r.code)}">Edit</button>`,
        ],
      );
    });
  }
  const empty = term
    ? "No matching records."
    : tab === "fleet"
      ? "No systems match this filter."
      : tab === "jobs"
        ? "No physical requests opened in this month."
        : "No " +
          tabLabel[tab].toLowerCase() +
          " recorded. Add an approved record to start tracking.";
  return `<div class="oe-table" role="region" aria-label="${tabLabel[tab]}" tabindex="0"><table><thead><tr>${heads.map((h) => '<th scope="col">' + h + "</th>").join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>${rows.length ? "" : '<p class="oe-empty">' + empty + "</p>"}</div><p class="oe-count">${rows.length} record${rows.length === 1 ? "" : "s"}</p>`;
}

function entryForm(d, kind, r) {
  const asset = kind === "asset",
    member = kind === "member";
  const options = (asset ? d.systems : member ? d.people : d.providers).slice();
  if (r?.subject && !options.some((row) => row.id === r.subject))
    options.push({ id: r.subject, name: r.name });
  const choices = options
    .map((row) => {
      const suffix = asset
        ? row.provider + " · " + (row.links ? "connected" : "unconnected")
        : member
          ? "account " + row.id.slice(-6)
          : row.status + (row.dispatch ? " · dispatch" : "");
      return `<option value="${e(row.id)}" ${row.id === r?.subject ? "selected" : ""}>${e(row.name)} · ${e(suffix)}</option>`;
    })
    .join("");
  const field = (name, label, type = "text", extra = "") =>
    `<label>${label}<input name="${name}" type="${type}" value="${e(r?.[name] ?? "")}" ${extra}></label>`;
  return `<form><h2 id="oe-edit-title">${r ? "Edit" : "Add"} ${kinds[kind].toLowerCase()}</h2>
 <p>${member ? "Use the same code for an offline attendee when linking their account later. Only enrol consenting pilot participants." : asset ? "Use the same location code for every system at a single pilot site. This never grants site access." : "Check participation, consent, qualifications, insurance and expiry against the evidence file. This record alone does not verify a technician."}</p>
 <label>${asset ? "Physical system" : member ? "Participant account" : "Directory provider"}<select name="subject" ${r?.subject ? "disabled" : ""} ${member ? "" : "required"}>
 <option value="">${member ? "Offline attendee" : "Choose a record"}</option>${choices}</select></label>
 <div class="oe-pair">${field("code", kinds[kind] + " code", "text", 'required minlength="2" maxlength="32" pattern="[a-zA-Z0-9][a-zA-Z0-9_\\-]{1,31}" ' + (r ? "readonly" : ""))}
 ${field("enrolled", "Enrolment date", "date", 'required min="2026-01-01" max="' + d.today + '"')}</div>
 ${asset ? `<div class="oe-pair">${field("location", "Location code", "text", 'required minlength="2" maxlength="32" pattern="[a-zA-Z0-9][a-zA-Z0-9_\\-]{1,31}"')}<label>Technology<select name="technology"><option value="solar">Solar</option><option value="storage" ${r?.technology === "storage" ? "selected" : ""}>Storage</option></select></label></div>` : member ? field("trained", "Training completed (required offline)", "date", 'min="2026-01-01" max="' + d.today + '"') : field("expires", "Earliest credential or approval expiry", "date", "required")}
 ${field("reference", "Evidence reference", "text", 'required minlength="3" maxlength="64" placeholder="e.g. NOV24-LOG-04"')}
 <p>Use a document code only. Keep personal details and files in the restricted project folder.</p>
 <label class="oe-checkbox"><input name="enabled" type="checkbox" ${!r || r.enabled ? "checked" : ""}> Include in the pilot register</label>
 <div role="alert"></div><div class="oe-toolbar"><button type="button" data-cancel>Cancel</button><button class="oe-primary" type="submit">Save record</button></div></form>`;
}

export function mountOeb(root, call, environment) {
  let data = null,
    tab = "asset",
    filter = "",
    month = "",
    seq = 0,
    dead = false,
    dirty = false,
    saving = false;
  const $ = (s) => root.querySelector(s);
  const api = async (action, input) =>
    (await call("staff-site-access", { action, input })).data;
  function table() {
    $("#oe-rows").innerHTML = register(
      data,
      tab,
      $("#oe-search").value,
      filter,
    );
  }
  function pick(next, flag = "") {
    tab = next;
    filter = flag;
    const buttons = Object.entries(tabLabel)
      .map(
        ([k, v]) =>
          `<button data-tab="${k}" aria-pressed="${k === tab}">${v}</button>`,
      )
      .join("");
    $("#oe-list").innerHTML =
      `<nav aria-label="Evidence registers">${buttons}</nav>
   <div class="oe-toolbar"><input id="oe-search" type="search" aria-label="Search records" placeholder="Search records">
   ${kinds[tab] ? `<button class="oe-primary" data-add>Add ${kinds[tab].toLowerCase()}</button>` : tab === "fleet" ? `<select aria-label="Monitoring filter" id="oe-filter"><option value="">All connected systems</option><option value="issues">Collection flagged</option><option value="missing">No monthly data</option></select>` : ""}</div>
   <div id="oe-rows"></div>`;
    if ($("#oe-filter")) $("#oe-filter").value = filter;
    table();
  }
  function render(note = "") {
    root.innerHTML = `<header><div><h2>Pilot evidence</h2><p>Milestone 3 · ${e(when(data.at))} ET · ${e(environment)}</p></div>
   <div class="oe-toolbar"><input type="month" min="2026-01" max="${e(data.today.slice(0, 7))}" aria-label="Reporting month" value="${e(month)}">
   <button data-refresh>Refresh</button><button data-export class="oe-primary">Export CSV ↓</button></div></header>
   <div role="status">${e(note)}</div>${overview(data)}<article id="oe-list"></article><dialog aria-labelledby="oe-edit-title"></dialog>`;
    pick(tab, filter);
  }
  async function show(note = "") {
    if (dead || saving || $("dialog")?.open) return;
    const ticket = ++seq;
    data = null;
    root.innerHTML = '<p role="status">Loading pilot evidence…</p>';
    try {
      const result = await api(
        "oeb_dashboard",
        month ? { month: month + "-01" } : {},
      );
      if (dead || ticket !== seq) return;
      if (!result?.systems || !result?.records) throw Error();
      data = result;
      month = result.month.slice(0, 7);
      render(note);
    } catch {
      if (!dead && seq === ticket) {
        data = null;
        month = "";
        root.innerHTML = `<p role="alert">${note ? "Record saved. Reload to see the updated figures." : "Pilot evidence is unavailable. Check staff access and the selected environment."}</p><button data-refresh>Retry</button>`;
      }
    }
  }
  function edit(record) {
    const dialog = $("dialog");
    dirty = false;
    dialog.innerHTML = entryForm(data, tab, record);
    const form = $("form");
    form.oninput = () => {
      dirty = true;
    };
    dialog.oncancel = (ev) => {
      if (saving || (dirty && !confirm("Discard these changes?")))
        ev.preventDefault();
      else dirty = false;
    };
    $("[data-cancel]").onclick = () => {
      if (!saving && (!dirty || confirm("Discard these changes?"))) {
        dirty = false;
        dialog.close();
      }
    };
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      if (saving || dead) return;
      const values = Object.fromEntries(new FormData(form));
      const error = $("dialog [role=alert]");
      if (
        tab === "member" &&
        !record?.subject &&
        !values.subject &&
        !values.trained
      ) {
        error.textContent =
          "Choose an account or record the offline training date.";
        return;
      }
      if (values.expires && values.expires < values.enrolled) {
        error.textContent = "Expiry must be on or after enrolment.";
        return;
      }
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._/-]{2,63}$/.test(values.reference)) {
        error.textContent =
          "Use an evidence code with letters, digits, dots, slashes, hyphens or underscores.";
        return;
      }
      saving = true;
      const ticket = seq;
      for (const el of form.elements) el.disabled = true;
      try {
        await api("oeb_save", {
          ...values,
          kind: tab,
          subject: record?.subject || values.subject || null,
          enabled: !!values.enabled,
          version: record?.version || 0,
        });
        if (dead || ticket !== seq) return;
        dirty = false;
        saving = false;
        dialog.close();
        await show("Record saved.");
      } catch (ex) {
        if (dead || ticket !== seq) return;
        saving = false;
        for (const el of form.elements) el.disabled = false;
        form.elements.subject.disabled = !!record?.subject;
        error.textContent =
          ex.status === 409
            ? "This code or subject is already used, or another person edited the record. Cancel and refresh before retrying."
            : "Could not save. Check dates, eligibility and staff access.";
      }
    };
    dialog.showModal();
  }
  root.onclick = (ev) => {
    const btn = ev.target.closest("button");
    if (!btn || dead) return;
    const b = btn.dataset;
    if ("refresh" in b) {
      void show();
      return;
    }
    if (!data || saving) return;
    if (b.tab || b.filter) {
      pick(b.tab || "fleet", b.filter);
      if (!btn.closest("nav"))
        $("#oe-list").scrollIntoView({ block: "nearest" });
      else $("#oe-list nav [aria-pressed=true]").focus();
    }
    if ("add" in b) edit(null);
    if ("edit" in b) edit(data.records[Number(b.edit)]);
    if ("export" in b) {
      const a = document.createElement("a");
      a.download = "Moose-OEB-" + environment + "-" + month + ".csv";
      a.href = URL.createObjectURL(
        new Blob(["\uFEFF", evidenceCsv(data, environment)], {
          type: "text/csv;charset=utf-8",
        }),
      );
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  };
  root.oninput = (ev) => {
    if (ev.target.id === "oe-search") table();
  };
  root.onchange = (ev) => {
    if (ev.target.id === "oe-filter") {
      filter = ev.target.value;
      table();
    }
    if (ev.target.type === "month") {
      if (!ev.target.value || !ev.target.validity.valid) {
        ev.target.value = month;
        return;
      }
      month = ev.target.value;
      void show();
    }
  };
  return {
    show,
    canLeave() {
      if (saving || (dirty && !confirm("Discard these changes?"))) return false;
      dirty = false;
      $("dialog")?.close();
      return true;
    },
    destroy() {
      dead = true;
      seq++;
      data = null;
      root.onclick = root.oninput = root.onchange = null;
      $("dialog")?.close();
      root.replaceChildren();
    },
  };
}
