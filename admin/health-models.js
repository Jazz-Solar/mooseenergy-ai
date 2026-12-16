import { utilityEvidenceHtml, loadUtilityEvidence } from './utility-evidence.js?v=20261126-2';
import { escapeHtml as e } from './site-access.js?v=20260914-fit-rates-1';

const metric = (value, suffix = '', precision = 2) => typeof value === 'number' && Number.isFinite(value)
  ? `${value.toLocaleString(undefined, { maximumFractionDigits: precision })}${suffix}` : 'Unavailable';
const percent = value => metric(typeof value === 'number' ? value * 100 : null, '%');
const time = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : 'Not published';
const badge = tier => {
  const labels = { GREEN: 'Green · no model flag', YELLOW: 'Yellow · model flag', RED: 'Red · model flag', REVIEW: 'Review · uncertain' };
  return `<span class="model-badge ${Object.hasOwn(labels, tier) ? tier.toLowerCase() : 'unknown'}">${labels[tier] || 'Not scored'}</span>`;
};
const detector = (row, type) => row[type]
  ? `${badge(row[type].tier)}<small>${type === 'conformal' ? 'Unusualness' : 'Predicted loss'}: ${e(type === 'conformal' ? metric(row[type].score, '', 4) : percent(row[type].score))}</small>`
  : '<span class="model-badge unknown">Not scored</span>';

export function modelOutcome(rows, type, configured) {
  const scored = rows.filter(i => i.deviceId && i[type]);
  const flags = scored.filter(i => ['YELLOW','RED'].includes(i[type].tier)).length;
  const uncertain = scored.some(i => i[type].tier === 'REVIEW');
  return { flags, scored: scored.length, state: flags ? 'flagged' : uncertain ? 'uncertain' : scored.length && scored.length === configured ? 'clear' : 'unavailable' };
}
const outcomeLabel = { flagged:'Flagged', clear:'No flag', uncertain:'Uncertain', unavailable:'Unavailable' };
export function comparisonHtml(data) {
  const source = data.source, twin = data.twin, rows = data.inverters;
  const validTwin = twin.state === 'available' && twin.availability === 'available' && typeof twin.actualKwh === 'number' && twin.actualKwh >= 0 && typeof twin.expectedKwh === 'number' && twin.expectedKwh > 0;
  const twinState = validTwin ? twin.actualKwh / twin.expectedKwh < .7 ? 'flagged' : 'clear' : 'unavailable';
  const conformal = modelOutcome(rows,'conformal',source.configuredInverters), xgb = modelOutcome(rows,'xgb',source.configuredInverters);
  const complete = source.configuredInverters > 0 && [conformal,xgb].every(m => m.scored === source.configuredInverters) && !source.unmappedInverters;
  const states = [twinState,conformal.state,xgb.state];
  const agreement = !complete || states.includes('unavailable') ? 'Comparison incomplete' : states.includes('uncertain') ? 'One model is uncertain' : new Set(states).size === 1 ? 'Models agree' : 'Models disagree';
  const freshness = source.state === 'stale' ? `Delayed update · latest published day: ${source.latestDate}.`
    : source.state === 'unavailable' ? (data.sourceError === 'not_configured' ? 'GCP connection is not configured.' : 'GCP results could not be loaded. Retry to check again.')
    : source.state === 'no_scores' ? 'No published scores in the last 31 days.' : `Latest published day: ${source.latestDate}.`;
  const card = (name,state,signal,coverage) => `<article class="model-card"><h4>${name}</h4><strong class="model-outcome ${state}">${outcomeLabel[state]}</strong><p>${signal}</p><small>${coverage}</small></article>`;
  return `<div class="models-caption"><strong>${e(data.name)}</strong><span>${e(data.date)} · ${e(data.timezone)}</span></div>
    <div class="model-verdict"><strong>${agreement}</strong><span>Same site · same completed day</span></div>
    <div class="models-columns">
      ${card('Digital Twin',twinState,validTwin ? `${e(percent(twin.actualKwh/twin.expectedKwh))} of expected production` : 'Daily production evidence unavailable', 'Site energy · flagged below 70% of expected')}
      ${card('GCP · Conformal',conformal.state,`${conformal.flags} flagged / ${conformal.scored} scored inverters`,`${conformal.scored} of ${source.configuredInverters} mapped inverters · any flag marks the site`)}
      ${card('GCP · XGBoost',xgb.state,`${xgb.flags} flagged / ${xgb.scored} scored inverters`,`${xgb.scored} of ${source.configuredInverters} mapped inverters · any flag marks the site`)}
    </div>
    <div class="model-energy"><span>Site production</span><strong>${e(metric(twin.actualKwh,' kWh'))}<small>Actual</small></strong><strong>${e(metric(twin.expectedKwh,' kWh'))}<small>Expected</small></strong><span>${!source.configuredInverters ? 'No mapped inverters' : source.missingInverters ? `${source.missingInverters} inverter(s) missing GCP scores` : 'All configured inverters scored'}${source.unmappedInverters ? ` · ${source.unmappedInverters} unmapped` : ''}</span></div>
    <p class="models-freshness ${source.state === 'stale' || source.state === 'unavailable' ? 'delayed' : ''}" role="status">${e(freshness)} Last scored: ${e(time(source.scoredAt))}</p>
    <details class="model-inverters"><summary>Inverter evidence (${rows.length})</summary><p>Recorded monitoring and daily GCP results. Digital Twin energy above is site-wide.</p><div class="access-table-scroll" role="region" aria-label="Daily inverter model comparison" tabindex="0"><table class="access-table models-table"><caption>Inverter results for ${e(data.date)}</caption><thead><tr><th scope="col">Inverter</th><th scope="col">Recorded monitoring</th><th scope="col">GCP · Conformal</th><th scope="col">GCP · XGBoost</th></tr></thead><tbody>
      ${rows.map(i => `<tr><th scope="row">${e(i.name)}<small>${e(i.label)}</small><small class="model-device">${e(i.deviceId || 'Device mapping unavailable')}</small></th><td>${e(({ green: 'Producing', yellow: 'Needs review', red: 'Fault recorded' })[i.monitoringStatus] || 'Unavailable')}<small>${e(i.monitoringReason ? String(i.monitoringReason).replaceAll('_', ' ') : 'No recorded monitoring evidence')}</small></td><td>${detector(i, 'conformal')}</td><td>${detector(i, 'xgb')}</td></tr>`).join('')}
    </tbody></table></div></details>
    <details class="models-help"><summary>How results are compared</summary><p>All three results answer whether this site was flagged on the selected local day. Digital Twin flags site energy below 70% of expected. Each GCP detector flags the site if any mapped inverter is yellow or red. A no-flag result requires scores for every configured inverter; missing results stay unavailable. Agreement requires complete coverage.</p><p>These methods use different baselines and thresholds. Their percentages and scores are not equivalent measurements. Conformal unusualness is not fault probability. XGBoost estimates energy loss and its tier also uses an uncertainty interval absent from this export.</p><p>Model flags support investigation. They do not confirm a physical fault or send an alert. Recorded monitoring can include provider offline observations or reviewed faults and is shown separately. Shared site settings are used; private account assumptions are excluded.</p><p>Twin calculated: ${e(time(twin.calculatedAt))}. ${e(source.schedule)}.</p></details>`;
}

// Scoped to a signed-in dashboard. Pagination and switching tabs share the
// latest export. A failed read can be retried without losing the site list.
export function createModelOverview(call) {
  let pending, cached, expires = 0;
  return async function overview() {
    if (cached && Date.now() < expires) return cached;
    if (!pending) {
      pending = call('staff-site-access', { action: 'health_model_overview', input: {} })
        .then(({data}) => {
          if (!Array.isArray(data?.sites)) throw Error('Model configuration unavailable.');
          const byId = new Map(data.sites.map(site => [site.systemId, site]));
          if (byId.size !== data.sites.length) throw Error('Duplicate model site.');
          cached = byId;
          expires = Date.now() + 60000;
          return byId;
        }).finally(() => { pending = null; });
    }
    return pending;
  };
}

export function modelSummary(site) {
  if (!site) return '<small>Not configured</small>';
  if (site.state === 'unavailable') return '<small>Scores unavailable</small>';
  if (!site.configuredInverters) return '<small>No mapped inverters</small>';
  if (site.state === 'no_scores') return '<small>No scores in the last 31 days</small>';
  const detectorSummary = (name, key) => {
    const {state,flags} = modelOutcome(site.inverters,key,site.configuredInverters);
    const label = flags ? `${flags} flagged` : outcomeLabel[state];
    return `<span>${name} <b class="${state}">${label}</b></span>`;
  };
  return `<div class="gcp-summary">${detectorSummary('Conformal','conformal')}${detectorSummary('XGBoost','xgb')}
    <small>${e(site.date)}${site.state === 'stale' ? ' · Delayed' : ''}<br>${site.inverters.length} of ${site.configuredInverters} scored${site.unmappedInverters ? ' · Unmapped results' : ''}</small></div>`;
}

export async function fillModelCells(root, overview, withReview = false) {
  const cells = [...root.querySelectorAll('[data-model-for]')];
  if (!cells.length) return;
  try {
    const sites = await overview();
    for (const cell of cells) {
      if (!root.contains(cell)) continue;
      const site = sites.get(cell.dataset.modelFor);
      cell.innerHTML = modelSummary(site);
      if (site && withReview) {
        cell.insertAdjacentHTML('beforeend', `<button type="button" data-model-review aria-label="Review site ${e(site.name)}">Review site</button>`);
      }
    }
  } catch {
    for (const cell of cells) if (root.contains(cell)) cell.textContent = 'GCP unavailable';
  }
}

export function mountHealthModels(root, call, {systemId, overview, prefix = 'review', includeUtility = true}) {
  let alive = true, generation = 0;
  root.innerHTML = `<section class="models-section" aria-labelledby="${prefix}-models-title"><div class="models-heading"><h3 id="${prefix}-models-title">Digital Twin vs GCP</h3></div>
    <form class="rates-toolbar" data-model-filter><div><label for="${prefix}-model-date">Analysis day</label><input id="${prefix}-model-date" data-model-date type="date" disabled></div><button type="submit" data-model-refresh disabled>Refresh comparison</button><button type="button" data-model-latest disabled>Latest published day</button></form>
    <p data-model-message role="status"></p><div data-model-result></div></section>`;
  const $ = selector => root.querySelector(selector);
  const date = $('[data-model-date]'), result = $('[data-model-result]'), message = $('[data-model-message]');
  async function load(latest = false) {
    const ticket = ++generation;
    result.replaceChildren();
    message.textContent = 'Loading daily comparison…';
    const input = { systemId };
    if (!latest && date.value) input.date = date.value;
    try {
      const sites = await overview();
      if (!alive || ticket !== generation) return;
      if (!sites.has(systemId)) { root.replaceChildren(); return; }
      $('[data-model-latest]').disabled = false;
      const {data} = await call('staff-site-access', {action:'health_model_comparison', input});
      if (!alive || ticket !== generation) return;
      if (data.systemId !== systemId || input.date && data.date !== input.date) throw Error('Comparison response did not match the selected site and day.');
      date.value = data.date;
      date.min = data.minDate;
      date.max = data.maxDate;
      date.disabled = false;
      result.innerHTML = comparisonHtml(data);
      message.textContent = '';
      if (!includeUtility) return;
      try {
        const utility = await loadUtilityEvidence(call, systemId);
        if (alive && ticket === generation) result.insertAdjacentHTML('beforeend', utilityEvidenceHtml(utility, data.date));
      } catch { if (alive && ticket === generation) result.insertAdjacentHTML('beforeend', '<p>Utility evidence is unavailable. Refresh to retry.</p>'); }
    } catch (error) {
      if (alive && ticket === generation) message.textContent = `${error.message} Use Refresh comparison to retry.`;
    } finally {
      if (alive && ticket === generation && $('[data-model-refresh]')) $('[data-model-refresh]').disabled = false;
    }
  }
  $('[data-model-filter]').onsubmit = event => { event.preventDefault(); void load(); };
  date.onchange = () => void load();
  $('[data-model-latest]').onclick = () => void load(true);
  void load(true);
  return { destroy() { alive = false; ++generation; root.replaceChildren(); } };
}
