// Offline review routing only. Lookup returns saved, adjudicated fixture
// results. This module never searches, qualifies, or saves a contact.
import { normalize, personBlock } from '../src/eligibility.js';
import { evidenceUrl } from '../src/prospecting.js';

const regional = ['south_asia', 'apj', 'apac', 'asia'];
const day = 86_400_000;

function currentIndiaActivity(signal, account, offer, now) {
  if (signal?.confirmed !== true || signal.region !== 'india' ||
      normalize(signal.account) !== normalize(account) || signal.offer !== offer ||
      !evidenceUrl(signal.source) || !/^\d{4}-\d{2}-\d{2}$/.test(signal.date)) return false;
  const date = Date.parse(signal.date);
  return Number.isFinite(date) && new Date(date).toISOString().slice(0, 10) === signal.date &&
    now >= date && now - date < 90 * day;
}

export function geographicFallback({ account, offer, now, market, mode, lookup }) {
  const stop = reason => ({ candidate: null, reason });
  if (!normalize(account) || !normalize(offer) || !Number.isFinite(now)) return stop('missing_scope');
  const scopes = [['india', ['india']], ['regional', regional], ['global', ['global']]];
  for (const [stage, regions] of scopes) {
    if (stage !== 'india' && (mode !== 'conditional' || !currentIndiaActivity(market, account, offer, now))) {
      return stop('fallback_not_supported');
    }
    const result = lookup(stage);
    if (result?.status !== 'complete' || !Array.isArray(result.candidates)) return stop('coverage_unresolved');
    const candidates = result.candidates.filter(value =>
      normalize(value?.account) === normalize(account) && value.offer === offer &&
      regions.includes(value.region) && value.relevant === true && evidenceUrl(value.source) && !personBlock(value));
    const candidate = regions.map(region => candidates.find(value => value.region === region)).find(Boolean);
    if (candidate) return { candidate, reason: 'review_only' };
    if (result.candidates.some(value => value?.needsReview === true)) return stop('candidate_unresolved');
  }
  return stop('no_review_route');
}
