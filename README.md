# mooseenergy.ai — Moose AI website

Public marketing site and staff portal for **Moose AI**, the solar O&M platform
by JAZZ Solar Solutions. Static HTML, hosted on **GitHub Pages** with the custom
domain `mooseenergy.ai` (see `CNAME`).

## How deploys work

**Pushing to `main` = live.** GitHub Pages builds and deploys the static files
automatically after a push. There is no separate local production compilation.
Before publishing, run the portal checks below; after pushing, verify the
**pages build and deployment** workflow succeeds for the new `main` commit and
check <https://mooseenergy.ai/admin/>. Keep `CNAME` unchanged.

The sibling `../deploy/release.sh` releases the backend repositories and excludes
this website. Website releases merge `dev` into `main` and use GitHub Pages.

## What's in here

| Path | What it is |
|---|---|
| `index.html` | The main site (product, team, First Nations partnerships) |
| `admin.html` + `admin/` | **Staff admin portal** — overview trends, Sites, People & access, and feedback. Sign-in gated server-side to Moose staff accounts; safe to be in a public repo because all data access happens through an authenticated Supabase edge function |
| `app/` | App download page (`mooseenergy.ai/app`): sends phones to the App Store or Google Play, shows both QR codes on desktop |
| `news.html` | News/announcements |
| `register.html` | Interest / registration page |
| `privacy-policy.html` | Privacy policy |
| `robots.txt`, `sitemap.xml` | SEO plumbing |
| `CNAME` | Custom-domain binding for GitHub Pages — **do not delete** (removing it takes the site off mooseenergy.ai) |
| logos / `Showcase photos/` / `assets/` | Images used by the pages |

## Things to know before editing

The staff portal now includes connection reviews, customer/site mappings,
effective assignments, and decision history. On `mooseenergy.ai` and
`www.mooseenergy.ai`, it defaults to **production**; local previews default to
**development**. The environment selector and explicit `?environment=` links
use separate Auth sessions for each environment. Planned
systems never grant site access. Both environments require the matching Moose
backend contract before staff controls are enabled.

Run `npm run dev` and open `http://127.0.0.1:4173/admin/`. Sign in with a development
Moose staff account. Use `npm test` for portal checks and `npm run test:browser`
for desktop/mobile journeys (requires the sibling `Mooose` repo, its dependencies,
and `npx playwright install chromium`). The backend implementation and rollout
requirements are documented in `../Mooose/docs/site-access/README.md`.

**Alert monitoring** shows connected sites in the 48-hour waiting period, daily-reminder eligibility, setup/reading gaps, next checks and per-recipient notification history. Reviewed historical qualifications are labeled separately from continuous checks. It uses the verified-admin `staff-site-access` action `alert_monitoring`; deploy the matching Mooose migrations and Edge first. Run `npm run test:alerts:browser` for desktop/mobile navigation, filtering, failure recovery and session-clearing coverage. The view refreshes every minute while open and cannot send or prequalify alerts.

**Verify the matching production backend before publishing portal changes.** The
original preflight found missing onboarding migrations. A read-only production
check on September 15, 2026 found those migrations, the workspace/review-v2/FIT-rate
RPCs, and active `staff-site-access`, `connection-review`, and `admin-stats`
functions. Staff sign-in and the intended workflows still need verification for
each rollout. The mobile staff link checks `admin/portal-contract.json` before
opening the environment-aware portal.

The admin navigation contains Overview, Sites, People & access, Pilot and Feedback.
Sites includes Health, Alerts, Site attributes and Digital Twin. People & access combines Users,
Requests, Assignments, Active access, and History. Legacy section URLs continue
to work; the removed Onboarding route returns to Overview.

Overview requires the companion `admin-stats` update before publication. It counts
canonical systems once, reads all account/system pages, and supplies 90 days of
registration growth. Charts describe records still present, grouped by their
creation date in UTC; they are not historical active-user or connected-site
snapshots. Missing dates leave the trend unavailable. Login/feedback counts retain
their bounded windows.

Sites → Health shows GCP results beside each site in the review queue.
Sites → Digital Twin covers every physical site, including sites without an
open issue. Both tables match the staff-only `health_model_overview` by exact
system ID. A site outside the registry shows “Not configured”. A configured
site can have delayed, partial or missing results. Use **GCP coverage** and
**Search / refresh** to find configured sites, sites with scores or sites with
no published scores across the entire filtered inventory.

Choose **Review site** to compare Digital Twin, Conformal and XGBoost on one
completed local day. The table dates for saved production and the latest
GCP results can differ. The review starts on the site's latest published
day in the 31-day window, or yesterday when there are no scores. Changing
the analysis day leaves the incident time unchanged.

Digital Twin flags energy below 70% of expected. Each GCP detector flags
a site if any mapped inverter is yellow or red. A no-flag result requires
full coverage. These flags never change incidents or send notifications.

Run `npm run test:admin:browser` for charts, keyboard tabs, legacy URLs, supported
and unsupported review sites, mobile overflow, and sign-out clearing. Browser
journeys use synthetic fixtures, not live acceptance data.

## Temporary local production presentation

To use this checkout with production without pushing to GitHub Pages:

```sh
npm run preview:production
```

Open <http://127.0.0.1:4174/admin/?environment=production> and sign in with your
production Moose staff account. Leave the terminal running; Ctrl+C stops it.
Use `npm run preview:production -- --port 4175` if port 4174 is busy. This port has
its own browser storage, so sign in again even if the usual dev preview is open.
Production edits affect real customers, as shown by the portal's environment bar.

This server binds only to loopback and serves the admin assets. It relays the four
admin function routes to the selected, fixed Supabase project, carrying the
signed-in user's JWT and public API key. It requires same-origin requests and
never reads service keys or management credentials. Authentication goes directly
to Supabase, and all backend authorization and readiness checks still apply.
Development also works through this server when selected in the environment menu.

The proxy marker is injected only by this command. Regular `npm run dev` and
GitHub Pages continue to call Supabase directly. The normal local preview cannot
call production functions because production excludes local origins from CORS.

## Backend and publication

- **`CNAME` must survive every commit** — Pages reads the custom domain from it.
- The admin portal calls the `admin-stats` / `staff-site-access` Supabase edge
  functions in the Moose app project (`Jazz-Solar/Mooose` repo). Changing those
  APIs means updating `admin/` here too.
- No secrets belong in this repo, ever — it is public and serves as-is.

## Ownership

Customer/site mapping includes registered-user and known-site dropdowns, search,
Show all and Load more. Selecting a user fills their verified account binding when
eligible; unverified users and customers before signup stay pending. Both directories
are protected backend operations, independent of telemetry access.

The `dev` branch carries portal changes; GitHub Pages publishes `main`.
Request reviews rank possible sites against the submitted address or site name,
including matches beyond the first directory page. Each hint links to that site's
Solar.web permissions; selecting it still requires the reviewer to confirm the
observed permission. Site options show saved addresses, or “Address not recorded”.
New verification forms start with an editable UUID reference, Authorized email,
and Guest; existing assignment verification values are retained. Run
`npm run test:review-hints` for the desktop/mobile regression checks. Address
metadata and address search require the companion backend migration
`20260915030000_staff_site_catalog_addresses.sql`.

Run `npm run dev` and open `http://127.0.0.1:4173/admin/?environment=development`.
The companion app's `docs/site-access/presentation.md` contains the demo walkthrough.

Company asset of JAZZ Solar Solutions / Moose AI (Jazz-Solar GitHub org).
Related repos: `Jazz-Solar/Mooose` (mobile app), `Jazz-Solar/Inverto`
(interop API), `Jazz-Solar/moose-digital-twin` (pvlib twin).

**Site health** groups incidents by site before pagination. Active sites show the
highest confirmed status and elapsed time since the earliest recorded open issue;
closed history does not extend that duration. Review retains each incident's
shared/account scope. Staff-confirmed red updates connected owners' app health
and queues owner emails plus one email per distinct preferred technician, with a
factual evidence summary. This requires the `staff_health_sites` RPC and the
confirmed-fault technician migration. Run `npm run test:health:browser` for the
site summary and review flow; publish only after the matching backend is verified.

Site health and Alert monitoring provide direct Solar.web site links in a new
tab. Site health reviews show connected account names, emails and roles; expand
Connected accounts in Alert monitoring for the same information. The list reads
every page of the existing staff assignment directory, matches the exact site,
and includes all connected assignments (labeling inactive access). Provider
sign-in and permissions continue to apply. No backend migration is needed.

### Pilot contacts

Pilot is a staff-only outreach tracker with editable priorities, team assignments, outreach status and notes. Account creation is matched automatically to current Auth emails; invitations, unverified signups and ambiguous matches remain explicit. Sort/filter by priority, assignee, status or provider, and open the audit history from contact details. It loads through the protected admin endpoint on navigation; contact data stays in private backend storage and is cleared on sign-out. Run `npm run test:pilot:browser` for mobile and desktop coverage.

Pilot's **Draft email** action opens Gmail with the contact, subject and a short personalized message. The detail view also offers the default email app. Review the sending mailbox in Gmail, especially when managing a delegated inbox; the portal does not choose or authenticate a sender. Existing accounts receive adoption copy. On-hold, not-interested and invalid-address contacts cannot use the draft action until their status/address is reviewed. No email is sent and no tracking state changes when a draft opens; record Contacted after sending. Private contact notes and site-source URLs are excluded from the message.

## OEB pilot evidence

Use the staff portal at /admin/?environment=development#oeb after deploying the
matching backend. The outreach list stays in Pilot. The OEB register starts
empty. Record an approved asset with its stable asset and location codes, or an
enrolled person with a restricted evidence reference. Reuse a learner code
when linking an account after training. Keep names and personal details out
of reference codes. Deactivate a record to remove it from the current cohort.
This has no effect on site access or dispatch.

The month picker changes observations, service requests and engagement. The
cohort remains the current snapshot, so archive each period's CSV as of review.
The 7-day live threshold is an operational indicator. Confirm reporting rules
and asset eligibility with the project lead before using a result for OEB.
CSV contains codes and aggregate data only. It is still for internal review.
Run npm test and npm run test:oeb:browser with a matching local browser.
