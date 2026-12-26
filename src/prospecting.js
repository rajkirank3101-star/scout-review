import { accountBlock, personBlock, canonicalProfile as profile } from './eligibility.js';
import {contradictsFit} from './fit.js';
import { authenticatedEmployment, recheckDays, researchQueue } from './research.js';

export const offer = 'MLDS Bengaluru sponsorship and exhibition';
export const searchRoles = ['field marketing', 'events', 'sponsorships', 'partnerships'];
const shortlistLimit = 5;
const day = 86_400_000;
const fallbackOrder = ['clay', 'apollo', 'fullenrich', 'public', 'sales_navigator'];
const eventAudiences = ['developer', 'technical_ai'];
const sponsorshipKinds = ['organizer_roster', 'organizer_announcement', 'sponsor_announcement'];
const employmentKinds = ['current_profile_experience', 'official_team', 'direct_profile_check'];
const routeKinds = ['sponsorship_owner', 'regional_events', 'regional_partnerships', 'founder_event', 'programme_evaluator', 'evidenced_referral'];
const signalLabels = {
  sponsorship_owner: 'Sponsorship responsibility',
  regional_events: 'Regional events responsibility',
  regional_partnerships: 'Regional partnerships responsibility',
  founder_event: 'Founder connected to the event',
  programme_evaluator: 'Programme evaluation responsibility',
  evidenced_referral: 'Documented referral route',
};

function compareRoutes(left, right, signalCount) {
  return routeKinds.indexOf(left.kind) - routeKinds.indexOf(right.kind) ||
    Number(right.region === 'india') - Number(left.region === 'india') ||
    signalCount(right) - signalCount(left) || (date(right.date) || 0) - (date(left.date) || 0);
}
const regionalScopes = ['india', 'south_asia', 'apj', 'apac', 'global'];

export function evidenceUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

function indiaRemitEvidence(route) {
  const source = evidenceUrl(route.indiaRemit?.source);
  const responsibility = route.indiaRemit?.responsibility;
  return source && normalized(responsibility) ? { source, responsibility: responsibility.trim() } : null;
}

function domain(value) {
  try {
    return new URL(value?.includes('://') ? value : 'https://' + value).hostname.toLowerCase().replace(/^www\./, '');
  } catch { return ''; }
}

const normalized = (value) => typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ') : '';
export const accountId = (company) => company.id || 'scout:' + normalized(company.name);

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
function date(value) {
  if (!isoDate.test(value)) return NaN;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value ? parsed : NaN;
}

function matchesAccountName(value, company) {
  const name = normalized(value);
  return Boolean(name) && [company.name, ...(Array.isArray(company.aliases) ? company.aliases : [])]
    .some((alias) => normalized(alias) === name);
}

function matchesAccount(identity, company) {
  if (!identity || (identity.id && identity.id !== accountId(company))) return false;
  const expectedDomain = company.website || company.domain;
  if (identity.domain && expectedDomain) return Boolean(domain(expectedDomain)) && domain(identity.domain) === domain(expectedDomain);
  return matchesAccountName(identity.name, company);
}

function employerConflicts(employment, company) {
  return !matchesAccount(employment.account, company) ||
    (Boolean(normalized(employment.employer)) && !matchesAccountName(employment.employer, company));
}

export function catalogSearch(company, now, claims) {
  const row = researchQueue([company], {}, now)[0];
  const lead = row.candidate?.person;
  const leads = [...new Set([lead, ...company.leads].filter(Boolean))];
  const contacts = leads.filter(person => !personBlock(person)).map((person) => {
    const observation = authenticatedEmployment(person);
    const employment = observation ? {
      kind: 'direct_profile_check', account: { name: observation.employer }, employer: observation.employer,
      title: observation.title, checkedAt: new Date(observation.checkedAt).toISOString().slice(0, 10),
      source: observation.source,
      profileUrl: person.linkedin,
      current: true,
    } : undefined;
    return { name: person.name, profileUrl: person.linkedin, employment, route: claims ? claims.routes[profile(person.linkedin)]?.value : person.sponsorshipEvidence };
  });
  const event = claims ? claims.event.value : company.sponsorEvidence;
  return { contacts, accountEvidence: event ? [event] : [] };
}

function checkEvidence(company, evidence, contacts, now, triggerDays, verifiedProfiles, approvedRoutes) {
  const signalCount = route => approvedRoutes?.[route.profileUrl]?.value === route ? route.independentSignals : 0;
  const trigger = evidence.filter((item) => item && matchesAccount(item.account, company) && normalized(item.event) &&
    item.region === 'india' && eventAudiences.includes(item.audience) &&
    ['sponsor', 'exhibitor'].includes(item.activity) && sponsorshipKinds.includes(item.kind) &&
    evidenceUrl(item.source) && now - date(item.date) >= 0 &&
    date(item.date) >= Math.floor(now / day) * day - triggerDays * day)
    .sort((a, b) => sponsorshipKinds.indexOf(a.kind) - sponsorshipKinds.indexOf(b.kind) || date(b.date) - date(a.date))[0];
  const gaps = new Set();
  if (!trigger) gaps.add('No dated qualifying sponsor or exhibitor evidence for this exact account and edition.');
  const qualified = [];
  const finalists = [];
  for (const person of contacts.values()) {
    const { employment, routes } = person;
    if (!person.profileUrl) { gaps.add('A named prospect lacks an exact LinkedIn profile.'); continue; }
    if (person.blocked) continue;
    if (person.employerConflict || (employment && (!employment.current || employerConflicts(employment, company)))) {
      gaps.add('Current employer evidence conflicts with the mapped account.'); continue;
    }
    const year = Number(trigger?.date?.slice?.(0,4));
    if (routes.some(r => [r.reason, r.indiaRemit?.responsibility].some(value => contradictsFit(value, year)))) {
      gaps.add('Conflicting responsibility evidence. Review the original source.');
      continue;
    }
    const supportedRoutes = routes.filter((candidate) => normalized(candidate.reason) && evidenceUrl(candidate.source) &&
      candidate.offer === offer && profile(candidate.profileUrl) === person.profileUrl &&
      matchesAccount(candidate.account, company) &&
      (candidate.kind === 'founder_event'
        ? /\bfounder\b/i.test(employment?.title ?? person.discoveryTitle ?? '') && candidate.event === trigger?.event && candidate.date === trigger?.date
        : regionalScopes.includes(candidate.region)));
    const route = supportedRoutes.filter((candidate) => candidate.kind === 'founder_event' ||
      candidate.region === 'india' || indiaRemitEvidence(candidate))
      .sort((left, right) => compareRoutes(left, right, signalCount))[0];
    if (!route) {
      gaps.add(supportedRoutes.length ? 'Broader regional role needs sourced India remit for this offer.'
        : 'No sourced sponsorship route for this offer. A technical talk alone is insufficient.');
      continue;
    }
    if (!trigger) continue;
    if (verifiedProfiles && !verifiedProfiles.has(person.profileUrl)) {
      finalists.push({ route, profileUrl: person.profileUrl });
      continue;
    }
    if (!employment || !normalized(employment.title) || !normalized(employment.employer) || !employmentKinds.includes(employment.kind) ||
        !evidenceUrl(employment.source) || profile(employment.profileUrl) !== person.profileUrl) {
      gaps.add('No sourced current role on the exact profile.'); continue;
    }
    const age = now - date(employment.checkedAt);
    if (!(age >= 0 && age < recheckDays * day)) {
      gaps.add('Current role evidence needs a fresh check.'); continue;
    }
    qualified.push({ ...person, route });

  }
  if (!contacts.size) gaps.add('No named contact was returned.');
  const order = (left, right) => compareRoutes(left.route, right.route, signalCount) || left.profileUrl.localeCompare(right.profileUrl);
  return { trigger, people: qualified.sort(order).slice(0, shortlistLimit),
    finalists: finalists.sort(order).slice(0, shortlistLimit), gaps: qualified.length ? [] : [...gaps] };
}

function mergeContacts(target, contacts, company, useEmployment = true) {
  if (!Array.isArray(contacts)) return;
  for (const item of contacts) {
    if (!item || !normalized(item.name)) continue;
    const profileUrl = profile(item.profileUrl);
    const key = profileUrl || 'unverified:' + normalized(item.name);
    const previous = target.get(key);
    const incoming = useEmployment ? item.employment : undefined;
    const conflictingObservation = !useEmployment && item.employment &&
      (item.employment.current === false || employerConflicts(item.employment, company));
    const distinctEmployers = incoming && previous?.employment && incoming.current === true &&
      employerConflicts(incoming, company) !== employerConflicts(previous.employment, company);
    const routes = previous?.routes ?? [];
    if (routeKinds.includes(item.route?.kind)) routes.push(item.route);
    target.set(key, {
      name: previous?.name || item.name, profileUrl,
      employment: !previous?.employment || (incoming && date(incoming.checkedAt) > date(previous.employment.checkedAt)) ? incoming : previous.employment,
      routes,
      discoveryTitle: item.employment?.title || previous?.discoveryTitle,
      blocked: previous?.blocked || personBlock(item),
      employerConflict: Boolean(previous?.employerConflict || item.employerConflict || distinctEmployers || conflictingObservation),
    });
  }
}

function outcome(error) {
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return 'timeout';
  if (error?.status === 429) return 'rate_limited';
  if ([401, 403].includes(error?.status)) return 'access_denied';
  return error?.transient || error?.status >= 500 ? 'temporary_error' : 'error';
}

function reportedCost(value) {
  return typeof value?.amount === 'number' && Number.isFinite(value.amount) && value.amount >= 0 &&
    typeof value.unit === 'string' && value.unit.trim() ? { amount: value.amount, unit: value.unit } : null;
}

export async function researchProspect(company, {
  primary = catalogSearch, providers = [], checkCrm, now = Date.now(), maxAttempts = 3,
  triggerDays = 90, claims, requireAuthenticatedFinal = false, timeoutMs = 5_000,
} = {}) {
  const cap = Number.isSafeInteger(maxAttempts) && maxAttempts >= 1 ? Math.min(maxAttempts, 10) : 3;
  const plan = fallbackOrder.map((id) => providers.find((item) => item.id === id) || { id });
  const result = {
    accountId: accountId(company), account: company.name, offer, checkedAt: new Date(now).toISOString(),
    status: 'needs_review', attempts: [], plan: plan.map(({ id }) => id),
    attemptCap: cap, paidReveals: 0, budgetOwner: 'unconfirmed', routeConfidence: 'unverified',
    handoff: 'manual_review', gaps: [], accountEvidence: null, contact: null, contacts: [],
  };
  const blocked = accountBlock(company);
  const validRoster = Array.isArray(company.leads) && company.leads.every(person =>
    person && typeof person === 'object' && !Array.isArray(person));
  if (blocked || !validRoster) {
    result.handoff = 'blocked';
    result.gaps.push(company.researchDisposition?.reason || 'Account needs review: ' + (blocked || 'invalid roster').replaceAll('_', ' ') + '.');
    return result;
  }
  const context = { account: { id: result.accountId, name: company.name, domain: domain(company.website || company.domain) },
    offer, regions: ['India', 'South Asia', 'APJ', 'APAC'], roles: searchRoles, founderFallback: true,
    paidReveals: 0, triggerDays, asOf: result.checkedAt.slice(0, 10) };
  const verifiedProfiles = requireAuthenticatedFinal ? new Set(company.leads.filter(person => {
    const observation = authenticatedEmployment(person);
    const age = now - Date.parse(observation?.checkedAt);
    return !personBlock(person) && person.verification?.boxFullFetch === true &&
      age >= 0 && age < recheckDays * day;
  }).map(person => profile(person.linkedin)).filter(Boolean)) : null;
  const evidence = [];
  const eventConflict = claims?.event.state === 'contradicted';
  const contacts = new Map();
  for (const person of company.leads) {
    const key = profile(person?.linkedin);
    const reason = personBlock(person);
    if (key && reason) contacts.set(key, { name: person.name, profileUrl: key, routes: [], blocked: reason });
  }
  for (const [key, claim] of Object.entries(claims?.routes ?? {})) {
    if (claim.state === 'contradicted' && !contacts.has(key)) {
      contacts.set(key, { profileUrl: key, routes: [], blocked: 'evidence_conflict' });
    }
  }
  const sources = new Set();
  let attempts = 0;
  let retry;
  let last = 'initial_search';
  let best = checkEvidence(company, evidence, contacts, now, triggerDays, verifiedProfiles, claims?.routes);
  for (const provider of [{ id: 'scout', search: () => primary(company, now, claims), discoveryOnly: true }, ...(company.leads.length >= shortlistLimit || eventConflict ? [] : plan)]) {
    if (best.people.length >= shortlistLimit || attempts >= cap) break;
    if (!provider.search || provider.discoveryOnly !== true || (provider.id === 'clay' && !context.account.domain)) {
      const reason = !provider.search ? 'connector_unavailable' : provider.discoveryOnly !== true ? 'paid_reveal_disallowed' : 'missing_company_domain';
      result.attempts.push({ provider: provider.id, reason, triggeredBy: last, outcome: 'skipped', cost: null });
      continue;
    }
    const source = provider.source || provider.id;
    if (sources.has(source)) {
      result.attempts.push({ provider: provider.id, reason: 'duplicate_source', triggeredBy: last, outcome: 'skipped', cost: null });
      continue;
    }
    sources.add(source);
    await run(provider);
  }
  if (best.people.length < shortlistLimit && retry && attempts < cap) await run(retry, true);
  result.evidenceConflicts = {
    event: eventConflict === true ? claims.event.sources : [],
    routes: requireAuthenticatedFinal ? [] : Object.values(claims?.routes ?? {}).filter(claim => claim.state === 'contradicted')
      .flatMap(claim => claim.sources),
  };
  result.restrictedContacts = [...contacts.values()].filter(person => person.blocked || person.employerConflict)
    .map(person => ({ ...(requireAuthenticatedFinal ? {} : { name: person.name }),
      reason: person.blocked || 'employment_conflict' }));
  if (requireAuthenticatedFinal) {
    if (best.finalists.length) result.gaps.push('Complete the remaining final Box checks on the strongest signals before CRM review.');
    result.pendingVerification = best.finalists.map(({ route }) => ({
      signal: signalLabels[route.kind], remit: route.region === 'india' ? 'India' : 'Regional with India evidence',
    }));
  }
  result.accountEvidence = best.trigger ? {
    event: best.trigger.event, date: best.trigger.date, activity: best.trigger.activity,
    kind: best.trigger.kind, source: evidenceUrl(best.trigger.source),
  } : null;
  result.gaps = [...best.gaps];
  if (company.leads.length >= shortlistLimit) result.gaps.push('Roster is at capacity. Existing records need review.');
  if (eventConflict) result.gaps.push('Conflicting event evidence needs review.');
  if (!best.people.length) {
    if (attempts >= cap) result.gaps.push('Search attempt cap reached.');
    const inaccessible = result.attempts.filter((a) => a.outcome === 'skipped' || ['timeout', 'rate_limited', 'access_denied', 'temporary_error', 'error'].includes(a.outcome));
    if (inaccessible.length) result.gaps.push('Source limitations: ' + inaccessible.map((a) => a.provider + ' (' + (a.outcome === 'skipped' ? a.reason : a.outcome) + ')').join(', ') + '.');
    return result;
  }

  result.contacts = await Promise.all(best.people.map(async ({ name, profileUrl, employment, route }) => {
    const indiaRemit = indiaRemitEvidence(route);
    const contact = { id: profileUrl, name, profileUrl, currentRole: employment.title, employer: employment.employer,
      roleEvidence: { source: evidenceUrl(employment.source), checkedAt: employment.checkedAt, kind: employment.kind },
      contactEvidence: { source: evidenceUrl(route.source), reason: route.reason, kind: route.kind, region: route.region || null,
        ...(indiaRemit && { indiaRemit }) } };
    const routeConfidence = route.kind === 'sponsorship_owner' ? 'strong' : 'credible_route';
    let handoff = 'manual_review';
    let gap = 'CRM exclusions and prior outreach require manual verification.';
    try {
      const crm = checkCrm && company.leads.length < shortlistLimit ? await bounded((signal) => checkCrm(context.account, contact, signal), timeoutMs) : null;
      const associated = crm?.accountId === result.accountId && profile(crm?.profileUrl) === profileUrl;
      if (associated && (crm.excluded === true || crm.priorOutreach === true)) {
        handoff = 'blocked';
        gap = crm.excluded ? 'CRM exclusion applies.' : 'Prior outreach exists. Review CRM ownership and history.';
      } else if (associated && crm.excluded === false && crm.priorOutreach === false && crm.checked === true) {
        handoff = 'crm_checked';
        gap = null;
      }
    } catch { gap = 'CRM check failed. Verify exclusions and prior outreach manually.'; }
    return { ...contact, routeConfidence, handoff, gap };
  }));
  result.contact = result.contacts[0];
  result.routeConfidence = result.contact.routeConfidence;
  result.handoff = result.contact.handoff;
  if (result.handoff === 'crm_checked') result.status = 'ready_for_review';
  if (result.contact.gap) result.gaps.push(result.contact.gap);
  return result;

  async function run(provider, isRetry = false) {
    attempts++;
    const receipt = { provider: provider.id, reason: isRetry ? 'transient_retry' : last, outcome: 'error', cost: null };
    const started = Date.now();
    try {
      const response = await bounded((signal) => provider.search(context, signal), timeoutMs);
      receipt.cost = provider.id === 'scout' ? { amount: 0, unit: 'credits' } : reportedCost(response?.cost);
      if (!eventConflict && Array.isArray(response?.accountEvidence)) evidence.push(...response.accountEvidence);
      mergeContacts(contacts, response?.contacts, company, !requireAuthenticatedFinal || provider.id === 'scout');
      best = checkEvidence(company, evidence, contacts, now, triggerDays, verifiedProfiles, claims?.routes);
      receipt.outcome = best.people.length ? 'sufficient'
        : response?.contacts?.length || response?.accountEvidence?.length ? 'weak_match' : 'empty';
    } catch (error) {
      receipt.outcome = outcome(error);
      receipt.cost = reportedCost(error?.cost);
      if (!isRetry && ['timeout', 'temporary_error'].includes(receipt.outcome) && provider.retrySafe !== false) retry ||= provider;
    }
    receipt.elapsedMs = Date.now() - started;
    result.attempts.push(receipt);
    last = receipt.outcome;
  }
}

async function bounded(run, ms) {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([Promise.resolve().then(() => run(controller.signal)),
      new Promise((_, reject) => { timer = setTimeout(() => {
        const error = new Error('Lookup timed out');
        error.name = 'TimeoutError';
        reject(error);
        controller.abort();
      }, ms); })]);
  } finally { clearTimeout(timer); }
}

// Keep one current decision per account and offer. A later review can replace the contact.
export function saveProspect(records, prospect) {
  return { ...records, [JSON.stringify([prospect.offer, prospect.accountId])]: prospect };
}
