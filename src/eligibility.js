export const normalize = value => typeof value === 'string'
  ? value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() : '';

export function domainKey(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const input = value.trim();
    const url = new URL(input.includes('://') ? input : 'https://' + input);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    return url.hostname.replace(/^www\./, '').replace(/\.$/, '');
  } catch {
    return '';
  }
}

export function canonicalProfile(value) {
  try {
    const url = new URL(value);
    const match = url.pathname.match(/^\/in\/([a-z0-9][a-z0-9-]*)\/?$/i);
    return url.protocol === 'https:' && !url.username && !url.password &&
      /^(?:[a-z]+\.)?linkedin\.com$/i.test(url.hostname) && match
      ? 'https://www.linkedin.com/in/' + match[1].toLowerCase() : '';
  } catch {
    return '';
  }
}

export function mldsExcluded(account) {
  const names = [account?.name, ...(Array.isArray(account?.aliases) ? account.aliases : [])];
  return names.some(name => normalize(name) === 'paytm') ||
    [...names, account?.website, account?.domain].some(value => /(^|\.)paytm\.com$/.test(domainKey(value)));
}

function restriction(record) {
  if (record?.suppression) return 'suppressed';
  if (record?.excluded) return 'excluded';
  if (record?.employerConflict) return 'employment_conflict';
  if (record?.researchDisposition?.state === 'closed') return 'closed';
  if (record?.researchDisposition?.state || normalize(record?.qualification?.rank) === 'hold' ||
      /^hold\b/.test(normalize(record?.qualification?.status))) return 'hold';
  return null;
}

export function accountBlock(account) {
  if (!normalize(account?.name) || !Array.isArray(account.aliases ?? []) ||
      (account.aliases ?? []).some(alias => !normalize(alias)) ||
      [account.website, account.domain].some(value => value != null && value !== '' && !domainKey(value))) return 'invalid_account';
  return mldsExcluded(account) ? 'excluded' : restriction(account);
}

const employmentConflicts = new Set(['former_employee', 'former_employee_wrong_account', 'role_ended',
  'employer_mismatch', 'employer_review', 'identity_review']);

export function personBlock(person) {
  return restriction(person) || restriction(person?.verification) ||
    (employmentConflicts.has(person?.verification?.boxCheck) ? 'employment_conflict' : null);
}
