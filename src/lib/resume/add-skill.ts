import type { ResumeData } from './schema';

/** A skill name a user may add: short, plain, no markup. */
export function cleanSkill(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim();
  return s.length >= 1 && s.length <= 60 ? s : null;
}

/** Compare on the skill name only: "Docker (college project)" is Docker. */
const base = (s: string) => s.replace(/\(.*?\)/g, '').trim().toLowerCase();
const has = (list: string, skill: string) =>
  list.split(/[,;|•·]/).some((x) => base(x) === base(skill));

/** "Docker" plus an optional note of where it was used: "Docker (college project)". */
export function withNote(skill: string, note: unknown): string {
  if (typeof note !== 'string') return skill;
  const n = note.replace(/[\u0000-\u001f<>()]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  return n ? `${skill} (${n})` : skill;
}

/** Add a skill to a builder resume: to an "Other" group, or the last group. */
export function addSkillToBuilder(data: ResumeData, skill: string): ResumeData {
  if (data.skills.some((g) => has(g.items, skill))) return data;
  const skills = [...data.skills];
  const i = skills.findIndex((g) => /^(other|additional|tools)/i.test(g.label));
  if (i >= 0) skills[i] = { ...skills[i]!, items: `${skills[i]!.items}, ${skill}`.replace(/^, /, '') };
  else if (skills.length && skills.length < 8 && !skills[skills.length - 1]!.label) {
    const last = skills.length - 1;
    skills[last] = { ...skills[last]!, items: `${skills[last]!.items}, ${skill}` };
  } else if (skills.length < 8) skills.push({ label: 'Other', items: skill });
  else skills[skills.length - 1] = { ...skills[skills.length - 1]!, items: `${skills[skills.length - 1]!.items}, ${skill}` };
  return { ...data, skills };
}

/**
 * Add a skill to a plain-text resume: on the line after a "Skills" heading
 * (or on a "Skills: ..." line), else as a new Skills section at the end.
 */
export function addSkillToText(text: string, skill: string): string {
  const lines = text.split('\n');
  const inline = lines.findIndex((l) => /^\s*(technical\s+)?skills\s*[:\-]/i.test(l));
  if (inline >= 0) {
    if (has(lines[inline]!.replace(/^[^:\-]*[:\-]/, ''), skill)) return text;
    lines[inline] = `${lines[inline]!.replace(/\s+$/, '')}, ${skill}`;
    return lines.join('\n');
  }
  const head = lines.findIndex((l) => /^\s*(technical\s+|key\s+)?skills\s*$/i.test(l));
  if (head >= 0) {
    let j = head + 1;
    while (j < lines.length && !lines[j]!.trim()) j++;
    if (j < lines.length && !/^\s*[A-Z][A-Za-z ]{2,30}\s*$/.test(lines[j]!)) {
      if (has(lines[j]!, skill)) return text;
      lines[j] = `${lines[j]!.replace(/\s+$/, '')}, ${skill}`;
    } else {
      lines.splice(head + 1, 0, skill);
    }
    return lines.join('\n');
  }
  return `${text.replace(/\s+$/, '')}\n\nSkills\n${skill}`;
}
