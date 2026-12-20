import type { ResumeData } from '@/lib/resume/schema';

/** The resume laid out like the PDF: read-only, for the profile page. */
export function ResumeView({ d }: { d: ResumeData }) {
  const contact = [d.email, d.phone, d.location, d.linkedin, d.website].filter(Boolean);
  const dates = (s: string, e: string) => [s, e].filter(Boolean).join(' – ');
  return (
    <article className="rv">
      <header className="rv-head">
        <h3>{d.fullName || 'Your name'}</h3>
        {d.headline && <p className="rv-headline">{d.headline}</p>}
        {contact.length > 0 && <p className="rv-contact">{contact.join('  ·  ')}</p>}
      </header>

      {d.summary && <Sec title="Summary"><p>{d.summary}</p></Sec>}

      {d.experience.length > 0 && (
        <Sec title="Experience">
          {d.experience.map((e, i) => (
            <div className="rv-entry" key={i}>
              <div className="rv-row">
                <b>{[e.role, e.company].filter(Boolean).join(' · ')}</b>
                <span>{dates(e.start, e.end)}</span>
              </div>
              {e.location && <p className="rv-sub">{e.location}</p>}
              {e.bullets.length > 0 && <ul>{e.bullets.map((b, j) => <li key={j}>{b}</li>)}</ul>}
            </div>
          ))}
        </Sec>
      )}

      {d.projects.length > 0 && (
        <Sec title="Projects">
          {d.projects.map((p, i) => (
            <div className="rv-entry" key={i}>
              <div className="rv-row"><b>{p.name}</b>{p.link && <span>{p.link}</span>}</div>
              {p.tech && <p className="rv-sub">{p.tech}</p>}
              {p.bullets.length > 0 && <ul>{p.bullets.map((b, j) => <li key={j}>{b}</li>)}</ul>}
            </div>
          ))}
        </Sec>
      )}

      {d.skills.some((s) => s.items) && (
        <Sec title="Skills">
          {d.skills.filter((s) => s.items).map((s, i) => (
            <p key={i} className="rv-skill">{s.label && <b>{s.label}: </b>}{s.items}</p>
          ))}
        </Sec>
      )}

      {d.education.some((e) => e.degree || e.school) && (
        <Sec title="Education">
          {d.education.filter((e) => e.degree || e.school).map((e, i) => (
            <div className="rv-entry" key={i}>
              <div className="rv-row"><b>{e.degree}</b><span>{dates(e.start, e.end)}</span></div>
              <p className="rv-sub">{[e.school, e.location, e.score].filter(Boolean).join(' · ')}</p>
            </div>
          ))}
        </Sec>
      )}

      {d.certifications.length > 0 && (
        <Sec title="Certifications">
          <ul>{d.certifications.map((c, i) => <li key={i}>{[c.name, c.issuer, c.year].filter(Boolean).join(' · ')}</li>)}</ul>
        </Sec>
      )}
      {d.achievements.length > 0 && (
        <Sec title="Achievements"><ul>{d.achievements.map((a, i) => <li key={i}>{a}</li>)}</ul></Sec>
      )}
      {d.languages && <Sec title="Languages"><p>{d.languages}</p></Sec>}
    </article>
  );
}

function Sec({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rv-sec">
      <h4>{title}</h4>
      {children}
    </section>
  );
}
