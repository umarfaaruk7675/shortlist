/**
 * Where a job can be done from, read out of its free-text location.
 *
 * ATS location strings are messy: "Bengaluru, Karnataka", "Remote - US",
 * "London, UK / Remote (EMEA)", "New York, NY". A plain substring check gets
 * both directions wrong: "Bengaluru" never contains "India", and "Indiana"
 * does. This module matches whole words against country names, short forms,
 * major cities and broad regions, so the feed can show a user the jobs in
 * their countries plus the remote roles actually open to them.
 *
 * The same term lists drive the in-memory check (matching, dashboard) and the
 * SQL filter on the Browse page, so both agree on what "in India" means.
 */

import { COUNTRIES } from './countries';

type Region = 'apac' | 'asia' | 'emea' | 'europe' | 'americas' | 'north-america' | 'latam' | 'mena' | 'africa' | 'oceania';

interface Place { terms: string[]; regions: Region[] }

const EU: Region[] = ['emea', 'europe'];

/** Hand-written aliases for the countries most job boards list. Anything else falls back to its name. */
const PLACES: Partial<Record<(typeof COUNTRIES)[number], Place>> = {
  India: {
    terms: ['india', 'bharat', 'bengaluru', 'bangalore', 'hyderabad', 'secunderabad', 'pune', 'mumbai', 'bombay',
      'navi mumbai', 'thane', 'chennai', 'madras', 'delhi', 'new delhi', 'ncr', 'delhi ncr', 'gurgaon', 'gurugram',
      'noida', 'greater noida', 'faridabad', 'kolkata', 'calcutta', 'ahmedabad', 'gandhinagar', 'kochi', 'cochin',
      'thiruvananthapuram', 'trivandrum', 'coimbatore', 'mysore', 'mysuru', 'mangalore', 'mangaluru', 'jaipur',
      'chandigarh', 'mohali', 'indore', 'bhopal', 'nagpur', 'lucknow', 'vadodara', 'surat', 'visakhapatnam',
      'vizag', 'vijayawada', 'bhubaneswar', 'madurai', 'karnataka', 'telangana', 'maharashtra', 'tamil nadu',
      'kerala', 'andhra pradesh', 'west bengal', 'gujarat', 'haryana', 'uttar pradesh', 'rajasthan', 'odisha', 'punjab'],
    regions: ['apac', 'asia'],
  },
  'United States': {
    terms: ['united states', 'united states of america', 'usa', 'us', 'u[.]s[.]', 'u[.]s[.]a[.]',
      'new york', 'nyc', 'san francisco', 'sf bay area', 'bay area', 'silicon valley', 'seattle', 'austin', 'boston',
      'chicago', 'los angeles', 'denver', 'atlanta', 'washington dc', 'washington d[.]c[.]', 'miami', 'dallas',
      'houston', 'san diego', 'san jose', 'palo alto', 'mountain view', 'menlo park', 'sunnyvale', 'cupertino',
      'redwood city', 'oakland', 'portland', 'philadelphia', 'pittsburgh', 'salt lake city', 'phoenix',
      'minneapolis', 'detroit', 'nashville', 'raleigh', 'durham', 'columbus', 'indianapolis', 'boulder',
      'california', 'texas', 'florida', 'washington state', 'massachusetts', 'illinois', 'colorado', 'georgia',
      'virginia', 'north carolina', 'new jersey', 'pennsylvania', 'ohio', 'michigan', 'arizona', 'oregon',
      'utah', 'minnesota', 'tennessee', 'maryland', 'wisconsin', 'missouri', 'indiana', 'connecticut'],
    regions: ['americas', 'north-america'],
  },
  'United Kingdom': {
    terms: ['united kingdom', 'uk', 'u[.]k[.]', 'great britain', 'britain', 'england', 'scotland', 'wales',
      'northern ireland', 'london', 'manchester', 'edinburgh', 'glasgow', 'bristol', 'cambridge', 'oxford',
      'birmingham', 'leeds', 'belfast', 'reading'],
    regions: EU,
  },
  Canada: { terms: ['canada', 'toronto', 'vancouver', 'montreal', 'ottawa', 'calgary', 'waterloo', 'ontario', 'british columbia', 'quebec', 'alberta'], regions: ['americas', 'north-america'] },
  Germany: { terms: ['germany', 'deutschland', 'berlin', 'munich', 'münchen', 'hamburg', 'frankfurt', 'cologne', 'köln', 'stuttgart', 'düsseldorf'], regions: EU },
  Ireland: { terms: ['ireland', 'dublin', 'cork', 'galway', 'limerick'], regions: EU },
  Netherlands: { terms: ['netherlands', 'the netherlands', 'holland', 'amsterdam', 'rotterdam', 'utrecht', 'eindhoven', 'the hague'], regions: EU },
  France: { terms: ['france', 'paris', 'lyon', 'toulouse', 'marseille', 'nice'], regions: EU },
  Spain: { terms: ['spain', 'españa', 'madrid', 'barcelona', 'valencia', 'seville', 'malaga'], regions: EU },
  Portugal: { terms: ['portugal', 'lisbon', 'lisboa', 'porto'], regions: EU },
  Poland: { terms: ['poland', 'warsaw', 'krakow', 'kraków', 'wroclaw', 'wrocław', 'gdansk'], regions: EU },
  Sweden: { terms: ['sweden', 'stockholm', 'gothenburg', 'malmö', 'malmo'], regions: EU },
  Switzerland: { terms: ['switzerland', 'zurich', 'zürich', 'geneva', 'lausanne', 'basel'], regions: EU },
  Italy: { terms: ['italy', 'milan', 'milano', 'rome', 'turin'], regions: EU },
  Australia: { terms: ['australia', 'sydney', 'melbourne', 'brisbane', 'perth', 'adelaide', 'canberra'], regions: ['apac', 'oceania'] },
  'New Zealand': { terms: ['new zealand', 'auckland', 'wellington', 'christchurch'], regions: ['apac', 'oceania'] },
  Singapore: { terms: ['singapore'], regions: ['apac', 'asia'] },
  Japan: { terms: ['japan', 'tokyo', 'osaka', 'kyoto'], regions: ['apac', 'asia'] },
  'South Korea': { terms: ['south korea', 'korea', 'seoul'], regions: ['apac', 'asia'] },
  China: { terms: ['china', 'beijing', 'shanghai', 'shenzhen', 'hangzhou', 'guangzhou'], regions: ['apac', 'asia'] },
  'Hong Kong': { terms: ['hong kong'], regions: ['apac', 'asia'] },
  Taiwan: { terms: ['taiwan', 'taipei'], regions: ['apac', 'asia'] },
  Philippines: { terms: ['philippines', 'manila', 'cebu'], regions: ['apac', 'asia'] },
  Indonesia: { terms: ['indonesia', 'jakarta', 'bali'], regions: ['apac', 'asia'] },
  Malaysia: { terms: ['malaysia', 'kuala lumpur'], regions: ['apac', 'asia'] },
  Vietnam: { terms: ['vietnam', 'ho chi minh', 'hanoi'], regions: ['apac', 'asia'] },
  Thailand: { terms: ['thailand', 'bangkok'], regions: ['apac', 'asia'] },
  Pakistan: { terms: ['pakistan', 'karachi', 'lahore', 'islamabad'], regions: ['apac', 'asia'] },
  Bangladesh: { terms: ['bangladesh', 'dhaka'], regions: ['apac', 'asia'] },
  'Sri Lanka': { terms: ['sri lanka', 'colombo'], regions: ['apac', 'asia'] },
  'United Arab Emirates': { terms: ['united arab emirates', 'uae', 'dubai', 'abu dhabi'], regions: ['emea', 'mena'] },
  'Saudi Arabia': { terms: ['saudi arabia', 'ksa', 'riyadh', 'jeddah'], regions: ['emea', 'mena'] },
  Qatar: { terms: ['qatar', 'doha'], regions: ['emea', 'mena'] },
  Israel: { terms: ['israel', 'tel aviv', 'jerusalem', 'haifa'], regions: ['emea', 'mena'] },
  Egypt: { terms: ['egypt', 'cairo'], regions: ['emea', 'mena', 'africa'] },
  'South Africa': { terms: ['south africa', 'cape town', 'johannesburg'], regions: ['emea', 'africa'] },
  Nigeria: { terms: ['nigeria', 'lagos', 'abuja'], regions: ['emea', 'africa'] },
  Kenya: { terms: ['kenya', 'nairobi'], regions: ['emea', 'africa'] },
  Brazil: { terms: ['brazil', 'brasil', 'são paulo', 'sao paulo', 'rio de janeiro'], regions: ['americas', 'latam'] },
  Mexico: { terms: ['mexico', 'méxico', 'mx', 'mexico city', 'guadalajara', 'monterrey'], regions: ['americas', 'latam', 'north-america'] },
  Argentina: { terms: ['argentina', 'buenos aires'], regions: ['americas', 'latam'] },
  Colombia: { terms: ['colombia', 'bogota', 'bogotá', 'medellin', 'medellín'], regions: ['americas', 'latam'] },
  Chile: { terms: ['chile', 'santiago'], regions: ['americas', 'latam'] },
};

const EUROPE_REST = ['Austria', 'Belgium', 'Bulgaria', 'Croatia', 'Czechia', 'Denmark', 'Estonia', 'Finland', 'Greece',
  'Hungary', 'Latvia', 'Lithuania', 'Luxembourg', 'Norway', 'Romania', 'Serbia', 'Slovakia', 'Slovenia', 'Turkey', 'Ukraine'];

function place(country: string): Place {
  const known = PLACES[country as keyof typeof PLACES];
  if (known) return known;
  const regions: Region[] = EUROPE_REST.includes(country) ? EU
    : ['Ghana', 'Morocco'].includes(country) ? ['emea', 'africa']
    : country === 'Peru' ? ['americas', 'latam']
    : [];
  // Free text from a profile becomes part of a regex: keep only letters,
  // digits, spaces, apostrophes and hyphens ("Congo (DRC)" -> "congo").
  const term = country.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^\p{L}\p{N} '-]/gu, ' ').replace(/\s+/g, ' ').trim();
  return { terms: term ? [term] : [], regions };
}

/** Words a region is written as in a location string. */
const REGION_TERMS: Record<Region, string[]> = {
  apac: ['apac', 'asia pacific', 'asia-pacific'],
  asia: ['asia'],
  emea: ['emea'],
  europe: ['europe', 'eu', 'european union', 'eea'],
  americas: ['americas'],
  'north-america': ['north america', 'na'],
  latam: ['latam', 'latin america', 'south america'],
  mena: ['mena', 'middle east', 'gcc'],
  africa: ['africa'],
  oceania: ['oceania', 'anz'],
};

const RESTRICTED_RE = /\b(only|based in|must (be|reside|live)|residents?|located in|citizens?)\b/i;

const GLOBAL_TERMS = ['worldwide', 'anywhere', 'global', 'globally', 'international', 'any location', 'all locations'];

/** US state codes as written after a comma: "Austin, TX". IN is left out: "Bengaluru, IN" is far more common in this data than Indiana. */
const US_STATE_CODE = /,\s*(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b/;

/** Whole-word alternation, written without backslashes so it survives PostgREST quoting. */
function wordRegexSource(terms: string[]): string {
  const alt = [...new Set(terms)].sort((a, b) => b.length - a.length).join('|');
  return `(^|[^a-z])(${alt})([^a-z]|$)`;
}

function toRegex(terms: string[]) {
  return new RegExp(wordRegexSource(terms), 'i');
}

/**
 * A location that says "remote" and nothing about where. Anything else left in
 * the text ("Remote - MX", "Remote, Iowa") is a place, known to us or not, so
 * the role is treated as limited to it rather than open to everyone.
 * No backslashes or commas: Browse sends the same pattern to Postgres.
 */
const BARE_REMOTE_WORDS = ['remote', 'remotely', 'fully', 'full', 'first', 'friendly', 'eligible', 'only', 'work', 'from',
  'home', 'based', 'wfh', 'telecommute', 'virtual', 'distributed', 'flexible', 'hybrid', 'office', 'hq', 'or', 'and',
  'time', 'position', 'role', 'roles', 'job', 'optional', 'ok', 'possible', 'location'];
const BARE_REMOTE_SOURCE = `^[^a-z]*((${BARE_REMOTE_WORDS.join('|')})([^a-z]+|$))*$`;
const BARE_REMOTE = new RegExp(BARE_REMOTE_SOURCE, 'i');

const COUNTRY_RES = COUNTRIES.map((c) => ({ country: c, re: toRegex(place(c).terms) }));
const REGION_RES = (Object.keys(REGION_TERMS) as Region[]).map((r) => ({ region: r, re: toRegex(REGION_TERMS[r]) }));
const GLOBAL_RE = toRegex(GLOBAL_TERMS);

/** Countries a location string names, by name, short form or major city. */
export function countriesIn(location: string | null): Set<string> {
  const out = new Set<string>();
  if (!location) return out;
  for (const { country, re } of COUNTRY_RES) if (re.test(location)) out.add(country);
  if (US_STATE_CODE.test(location)) out.add('United States');
  // "Indiana" and "Indianapolis" are not India; the word match already stops
  // "india" inside them, so nothing extra is needed here.
  return out;
}

function regionsIn(location: string): Set<Region> {
  const out = new Set<Region>();
  for (const { region, re } of REGION_RES) if (re.test(location)) out.add(region);
  return out;
}

/**
 * Can someone who will work in `wanted` countries take this job?
 *
 * - On-site or hybrid: only if the location is in one of those countries.
 * - Remote: yes when it names one of those countries, says worldwide, or
 *   names a region containing one (APAC for India). No when it is limited to
 *   somewhere else ("Remote - US"). A bare "Remote" is treated as open; "Remote" next to a
 *   place we do not know is not.
 * - No countries chosen: everything passes.
 */
export function jobFitsCountries(location: string | null, isRemote: boolean, wanted: string[]): boolean {
  if (!wanted.length) return true;
  const loc = location ?? '';
  const found = countriesIn(loc);
  if (wanted.some((c) => found.has(c))) return true;
  if (!isRemote) return false;

  // A named region that contains the user's country wins first:
  // "Europe only (London office)" is open to Germany.
  const regions = regionsIn(loc);
  const wantedRegions = new Set(wanted.flatMap((c) => place(c).regions));
  if ([...regions].some((r) => wantedRegions.has(r))) return true;
  // "Remote - US only (global team)": a stated restriction to other countries
  // beats a descriptor like "global".
  if (found.size && RESTRICTED_RE.test(loc)) return false;
  if (GLOBAL_RE.test(loc)) return true;
  return BARE_REMOTE.test(loc);
}

/**
 * The same rule as jobFitsCountries, as a PostgREST or() filter string for
 * the jobs table. Uses imatch (case-insensitive regex) with word edges so
 * "india" never matches "Indiana".
 */
export function countryFilter(wanted: string[]): string | null {
  if (!wanted.length) return null;
  const mine = wordRegexSource(wanted.flatMap((c) => place(c).terms));
  const wantedRegions = [...new Set(wanted.flatMap((c) => place(c).regions))];
  const openTerms = [...GLOBAL_TERMS, ...wantedRegions.flatMap((r) => REGION_TERMS[r])];
  const open = wordRegexSource(openTerms);
  const q = (s: string) => `"${s}"`;
  return [
    `location.imatch.${q(mine)}`,
    `and(is_remote.is.true,or(location.is.null,location.imatch.${q(open)},location.imatch.${q(BARE_REMOTE_SOURCE)}))`,
  ].join(',');
}

/** "India", "India and Ireland", "India, Ireland and 2 more". */
export function describeCountries(wanted: string[]): string {
  if (wanted.length <= 1) return wanted[0] ?? '';
  if (wanted.length === 2) return `${wanted[0]} and ${wanted[1]}`;
  return `${wanted.slice(0, 2).join(', ')} and ${wanted.length - 2} more`;
}
