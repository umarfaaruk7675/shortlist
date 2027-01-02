/** What people study, for the dropdowns in setup and Profile. Anything else is typed under "Other". */

export type Level = 'phd' | 'mba' | 'master' | 'bachelor' | 'associate' | 'school';

export interface Group { label: string; items: string[] }

export const DEGREES: (Group & { level: Level | null })[] = [
  { label: "Bachelor's", level: 'bachelor', items: [
    'B.Tech', 'B.E', 'B.Sc', 'B.Com', 'BA', 'BBA', 'BCA', 'BMS', 'BS', 'B.Arch', 'B.Plan', 'B.Des', 'BFA', 'B.Pharm', 'B.Sc Nursing', 'B.Sc Agriculture',
    'BPT', 'BMLT', 'MBBS', 'BDS', 'BAMS', 'BHMS', 'BUMS', 'B.V.Sc', 'LLB', 'BA LLB', 'BBA LLB', 'B.Ed', 'B.P.Ed', 'B.Lib', 'BSW', 'BHM', 'BJMC', 'B.Voc', "Bachelor's degree",
  ] },
  { label: "Master's", level: 'master', items: [
    'M.Tech', 'M.E', 'M.Sc', 'MS', 'MCA', 'M.Com', 'MA', 'M.Arch', 'M.Plan', 'M.Des', 'MFA', 'M.Pharm', 'M.Sc Nursing', 'MPT', 'MPH', 'MHA', 'MD', 'MDS', 'M.V.Sc',
    'LLM', 'M.Ed', 'M.Lib', 'MSW', 'MHM', 'MJMC', 'M.Phil', 'PG Diploma', "Master's degree",
  ] },
  { label: 'Management', level: 'mba', items: ['MBA', 'PGDM', 'Executive MBA'] },
  { label: 'Doctorate', level: 'phd', items: ['Ph.D', 'D.Sc', 'DBA'] },
  { label: 'Diploma and ITI', level: 'associate', items: ['Diploma', 'Polytechnic diploma', 'ITI', 'Associate degree'] },
  { label: 'School', level: 'school', items: ['Intermediate (Class 12)', 'SSC (Class 10)'] },
  { label: 'Professional', level: null, items: ['CA', 'CMA', 'CS (Company Secretary)', 'CFA', 'ACCA', 'Pharm.D'] },
];

export const FIELDS: Group[] = [
  { label: 'Computers', items: [
    'Computer Science', 'Computer Science and Engineering', 'Artificial Intelligence and Machine Learning', 'Data Science', 'Information Technology', 'Cyber Security',
    'Software Engineering', 'Cloud Computing', 'Internet of Things', 'Computer Applications',
  ] },
  { label: 'Engineering', items: [
    'Electronics and Communication', 'Electrical and Electronics', 'Electrical Engineering', 'Mechanical Engineering', 'Civil Engineering', 'Chemical Engineering', 'Instrumentation',
    'Automobile Engineering', 'Aerospace Engineering', 'Mechatronics', 'Robotics', 'Industrial and Production', 'Metallurgy', 'Mining Engineering', 'Petroleum Engineering',
    'Biomedical Engineering', 'Biotechnology', 'Food Technology', 'Textile Engineering', 'Environmental Engineering', 'Architecture',
  ] },
  { label: 'Business and commerce', items: [
    'Accounting', 'Finance', 'Banking and Insurance', 'Marketing', 'Human Resources', 'Operations', 'Business Analytics', 'Business Administration', 'International Business',
    'Supply Chain and Logistics', 'Economics', 'Commerce', 'Hotel Management', 'Travel and Tourism',
  ] },
  { label: 'Science', items: [
    'Mathematics', 'Statistics', 'Physics', 'Chemistry', 'Biology', 'Microbiology', 'Biochemistry', 'Genetics', 'Zoology', 'Botany', 'Geology', 'Environmental Science', 'Forensic Science', 'Agriculture',
  ] },
  { label: 'Health', items: ['Medicine', 'Dentistry', 'Nursing', 'Pharmacy', 'Physiotherapy', 'Medical Lab Technology', 'Radiology', 'Public Health', 'Nutrition', 'Veterinary Science'] },
  { label: 'Arts, law and others', items: [
    'English', 'History', 'Political Science', 'Public Administration', 'Psychology', 'Sociology', 'Social Work', 'Philosophy', 'Journalism and Mass Communication', 'Law', 'Education',
    'Fine Arts', 'Graphic Design', 'Fashion Design', 'Interior Design', 'Animation', 'Physical Education', 'Library Science',
  ] },
];

export const LANGUAGES = [
  'English', 'Hindi', 'Telugu', 'Tamil', 'Kannada', 'Malayalam', 'Marathi', 'Bengali', 'Gujarati', 'Punjabi', 'Urdu', 'Odia', 'Assamese', 'Konkani', 'Kashmiri', 'Nepali', 'Sanskrit', 'Sindhi',
  'Arabic', 'Chinese', 'Dutch', 'French', 'German', 'Italian', 'Japanese', 'Korean', 'Portuguese', 'Russian', 'Spanish', 'Turkish',
];

const key = (s: string) => s.toLowerCase().replace(/\./g, '').replace(/&/g, ' and ').replace(/[^a-z0-9']+/g, ' ').trim();
const ALIAS: Record<string, string> = {
  'ai and ml': 'Artificial Intelligence and Machine Learning', 'ai ml': 'Artificial Intelligence and Machine Learning', aiml: 'Artificial Intelligence and Machine Learning',
  cse: 'Computer Science and Engineering', cs: 'Computer Science', it: 'Information Technology', ece: 'Electronics and Communication', eee: 'Electrical and Electronics', hr: 'Human Resources',
  btech: 'B.Tech', be: 'B.E', intermediate: 'Intermediate (Class 12)', phd: 'Ph.D',
};

/** The listed entry a saved value names, whatever its dots and capitals; null when it is not in the list. */
export function listed(groups: Group[], value: string): string | null {
  const k = key(value);
  if (!k) return null;
  const all = groups.flatMap((g) => g.items);
  return all.find((x) => key(x) === k) ?? all.find((x) => x === ALIAS[k]) ?? null;
}

/** The listed degree a longer wording starts with: "B.Tech., Computer Science" is B.Tech. */
export function degreeIn(value: string): string | null {
  const k = key(value);
  return listed(DEGREES, value) ?? DEGREES.flatMap((g) => g.items).filter((x) => k.startsWith(`${key(x)} `)).sort((a, b) => b.length - a.length)[0] ?? null;
}

export function listedLevel(value: string): Level | null | undefined {
  const d = degreeIn(value);
  return d ? DEGREES.find((g) => g.items.includes(d))!.level : undefined;
}
