import { accountBlock, mldsExcluded, personBlock } from './eligibility.js';
// Campaign policy used by the workflow and the contact export.
export const recheckDays = 30;
export const mldsPriorityTiers = [1, 2, 3];
export const mldsPriority = (rank) => Math.min(rank, 3);
export const mldsPriorityLabel = (rank) => Number.isInteger(Number(rank)) && Number(rank) > 0 ? 'P' + mldsPriority(rank) : 'Unassigned';

export function contactPriority(person, position) {
  const rank = person.qualification?.rank;
  if (rank === 'HOLD') return 3;
  if (/^P[1-3]$/.test(rank)) return Number(rank[1]);
  if (/^P[1-3]$/.test(person.scoutPriority)) return Number(person.scoutPriority[1]);
  return mldsPriority(position);
}

export const contactPriorityLabel = (person, position) => mldsPriorityLabel(contactPriority(person, position));
const dayMs = 86_400_000;
const confirmedChecks = new Set(['match', 'title_differs']);
const monthNames = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const observationTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/i;

export const researchStages = {
  ready: 'Role confirmed',
  refresh: 'Recheck',
  review: 'Review',
  find: 'Find a contact',
  hold: 'On hold',
  closed: 'Closed',
  deferred: 'Deferred',
  reviewed: 'Reviewed',
  excluded: 'Excluded',
};
export const excludedFromMlds = mldsExcluded;

export const contactStates = { ready: 'Current role confirmed', refresh: 'Recheck due', review: 'Role needs review' };

function profileSlug(url) {
  return (typeof url === 'string' && url.match(/^https:\/\/(?:[a-z]+\.)?linkedin\.com\/in\/([a-z0-9][a-z0-9-]*)(?=\/|\?|#|$)/i)?.[1]?.toLowerCase()) || '';
}

const normalized = (value) => typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() : '';

function sameRecordedValue(recorded, observed) {
  return Boolean(normalized(observed)) && normalized(recorded) === normalized(observed);
}

export function observationDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const day = Date.parse(value);
  return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === value ? day : NaN;
}

function hasCurrentDates(roleDates, checkedAt, dayOnly = false) {
  const range = typeof roleDates === 'string' && roleDates.trim().match(/^([a-z]+)\.?\s+(\d{4})\s*[-–—]\s*present$/i);
  if (!range || typeof checkedAt !== 'string' ||
      (!dayOnly && (!observationTime.test(checkedAt) || !Number.isFinite(Date.parse(checkedAt)))) ||
      !Number.isFinite(observationDay(checkedAt.slice(0, 10)))) return false;
  const [year, month] = checkedAt.slice(0, 10).split('-').map(Number);
  const start = range[1].toLowerCase();
  const startMonth = monthNames.findIndex(name => start === name || start === name.slice(0, 3) || (name === 'september' && start === 'sept')) + 1;
  const startYear = Number(range[2]);
  return startMonth > 0 && startYear >= 1900 && (startYear < year || (startYear === year && startMonth <= month));
}

function exactExperience(url, slug) {
  return Boolean(slug && profileSlug(url) === slug &&
    /^https:\/\/(?:[a-z]+\.)?linkedin\.com\/in\/[a-z0-9-]+\/details\/experience\/?(?:[?#]|$)/i.test(url));
}

export function recordedWorkEvidence(person) {
  const evidence = person.verification?.workEvidence;
  const slug = profileSlug(person.linkedin);
  if (!slug || evidence?.status !== 'current_role_confirmed' ||
      profileSlug(evidence.profileUrl) !== slug || !evidence.title || !evidence.employer || !evidence.source) return null;
  return evidence;
}

function boxEmployment(person, dayOnly = false) {
  const evidence = person.verification;
  if (!confirmedChecks.has(evidence?.boxCheck) || !exactExperience(evidence.boxUrl, profileSlug(person.linkedin)) ||
      !sameRecordedValue(person.employer, evidence.boxEmployer) || !sameRecordedValue(person.title, evidence.boxTitle) ||
      !hasCurrentDates(evidence.boxRoleDates, evidence.boxChecked, dayOnly)) return null;
  return { title: evidence.boxTitle, employer: evidence.boxEmployer, source: evidence.boxUrl, checkedAt: evidence.boxChecked };
}

// Only for matching an already-retained historical receipt in the review view.
export function historicalEmployment(person, asOf) {
  const evidence = person.verification;
  if (personBlock(person) || evidence?.boxFullFetch !== true || evidence.workEvidence != null) return null;
  const observed = observationDay(evidence.boxChecked);
  const captured = observationDay(evidence.boxFullFetchAt);
  // Use the oldest possible observation and require the capture day to have
  // ended. No exact observation time is known.
  if (!Number.isFinite(asOf) || !Number.isFinite(observed) || !Number.isFinite(captured) ||
      captured < observed || asOf < captured + dayMs || asOf - observed >= recheckDays * dayMs) return null;
  return boxEmployment(person, true);
}

export function authenticatedEmployment(person) {
  if (person.verification?.boxCheck) return boxEmployment(person);
  const work = recordedWorkEvidence(person);
  if (work?.method !== 'authenticated_linkedin_experience' || !exactExperience(work.source, profileSlug(person.linkedin)) ||
      !sameRecordedValue(person.employer, work.employer) || !sameRecordedValue(person.title, work.title) ||
      !hasCurrentDates(work.roleDates, work.checkedAt)) return null;
  return work;
}

export function roleObservationLabel(person) {
  const evidence = person.verification;
  if (evidence?.boxCheck === 'title_differs') {
    return sameRecordedValue(person.title, evidence.boxTitle) ? 'Stored titles agree' : 'Recorded title needs reconciliation';
  }
  return evidence?.boxCheck === 'match' ? 'Stored role match' : '';
}

export function contactState(person, now = Date.now()) {
  if (personBlock(person)) return 'review';
  const employment = authenticatedEmployment(person);
  if (!employment) return 'review';
  const checked = Date.parse(employment.checkedAt);
  return Number.isFinite(checked) && checked <= now && now - checked < recheckDays * dayMs ? 'ready' : 'refresh';
}

export function researchQueue(accounts, decisions, now = Date.now()) {
  return accounts.map((company) => {
    const candidates = company.leads.map((person, index) => ({ person, priority: index + 1, state: contactState(person, now) }));
    const orderedCandidates = [...candidates].sort((left, right) =>
      (contactPriority(left.person, left.priority) ?? 4) -
      (contactPriority(right.person, right.priority) ?? 4));
    const eligible = orderedCandidates.filter(({ person }) => !personBlock(person));
    const ready = eligible.find(({ state }) => state === 'ready');
    const refresh = eligible.find(({ state }) => state === 'refresh');
    const candidate = ready || refresh || orderedCandidates[0];
    const disposition = accountBlock(company);
    const stage = excludedFromMlds(company) ? 'excluded'
      : disposition === 'closed' ? 'closed'
        : disposition && (disposition !== 'hold' || !ready) ? 'hold'
          : company.rank > 2 ? 'deferred' : ready ? 'ready' : refresh ? 'refresh' : candidate ? 'review' : 'find';
    const evidence = JSON.stringify([company.rank, stage, candidates.map(({ person, state }) => [
      state, personBlock(person), person.linkedin, person.title, person.employer, person.qualification?.rank, person.scoutPriority, person.verification?.boxCheck,
      person.verification?.boxChecked, person.verification?.boxTitle, person.verification?.boxEmployer,
      person.verification?.boxRoleDates, person.verification?.boxUrl,
      ...(person.verification?.workEvidence ? [person.verification.workEvidence.checkedAt, person.verification.workEvidence.source,
        person.verification.workEvidence.method, person.verification.workEvidence.roleDates] : []),
    ])]);
    const decision = Object.hasOwn(decisions, company.name) ? decisions[company.name] : null;
    return { company, candidate, stage, evidence, reviewed: ['refresh', 'review', 'find'].includes(stage) && decision?.evidence === evidence ? decision : null };
  });
}
