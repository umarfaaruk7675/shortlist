import { countriesIn, jobFitsCountries, countryFilter } from '../src/lib/geo';

let failed = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok) process.exitCode = 1;
  if (!ok) failed++;
}

const IN = ['India'];

// on-site roles
check('Bengaluru, Karnataka is India', jobFitsCountries('Bengaluru, Karnataka', false, IN));
check('Hyderabad, Telangana, India is India', jobFitsCountries('Hyderabad, Telangana, India', false, IN));
check('Gurugram is India', jobFitsCountries('Gurugram, Haryana', false, IN));
check('Indianapolis, IN is not India', !jobFitsCountries('Indianapolis, Indiana', false, IN));
check('Austin, TX is not India', !jobFitsCountries('Austin, TX', false, IN));
check('London office is not India', !jobFitsCountries('London, UK', false, IN));
check('hybrid Pune passes', jobFitsCountries('Pune (Hybrid)', false, IN));

// remote roles
check('plain Remote is open', jobFitsCountries('Remote', true, IN));
check('Remote - India passes', jobFitsCountries('Remote - India', true, IN));
check('Remote, Worldwide passes', jobFitsCountries('Remote, Worldwide', true, IN));
check('Remote APAC passes for India', jobFitsCountries('Remote (APAC)', true, IN));
check('Remote - US is excluded for India', !jobFitsCountries('Remote - US', true, IN));
check('Remote, United States is excluded', !jobFitsCountries('Remote, United States', true, IN));
check('Remote EMEA is excluded for India', !jobFitsCountries('Remote - EMEA', true, IN));
check('Remote - London is excluded for India', !jobFitsCountries('Remote - London', true, IN));
check('null remote location is open', jobFitsCountries(null, true, IN));

// other countries
check('Remote - US passes for a US user', jobFitsCountries('Remote - US', true, ['United States']));
check('New York, NY is US', countriesIn('New York, NY').has('United States'));
check('Remote Europe passes for Ireland', jobFitsCountries('Remote, Europe', true, ['Ireland']));
check('Dublin passes for Ireland and India user', jobFitsCountries('Dublin, Ireland', false, ['India', 'Ireland']));
check('no countries chosen lets everything through', jobFitsCountries('Austin, TX', false, []));

// sql filter shape
const f = countryFilter(IN) ?? '';
check('quoted regexes contain no commas or quotes', (f.match(/"[^"]*"/g) ?? []).length === 3 && (f.match(/"[^"]*"/g) ?? []).every((q) => !q.slice(1, -1).includes(',')));
check('filter has no backslashes', !f.includes('\\'));
check('empty countries gives no filter', countryFilter([]) === null);

if (failed) {
  console.error(`${failed} geo check(s) failed`);
  process.exit(1);
}
