import site from "../site.config.js";
import Section from "../components/Section.jsx";
import Icon from "../components/Icon.jsx";
import Rich from "../lib/rich.jsx";
import "./Experience.css";

export default function Experience({ id, index }) {
  const e = site.experience;

  return (
    <Section
      id={id}
      index={index}
      eyebrow={e.eyebrow}
      title={e.title}
      aside={
        site.person.resume && (
          <a
            href={site.person.resume}
            target="_blank"
            rel="noreferrer"
            className="btn btn--ghost btn--sm"
            data-goatcounter-click="click/resume"
            data-goatcounter-title="Résumé (experience)"
          >
            <Icon name="resume" /> Download résumé
          </a>
        )
      }
    >
      <ol className="timeline">
        {e.items.map((job) => (
          <li key={`${job.company}-${job.role}-${job.team ?? ""}`} className="job reveal">
            <div className="job__logo">
              {job.logo ? <img src={job.logo} alt="" loading="lazy" /> : <span>{job.company[0]}</span>}
            </div>
            <div className="job__body">
              <div className="job__head">
                <h3 className="job__title">
                  {job.role}{" "}
                  {/* Keep "@ Company" together so it never splits across lines. */}
                  <span className="job__where">
                    <span className="job__at">@ </span>
                    {job.url ? (
                      <a href={job.url} target="_blank" rel="noreferrer" className="job__company">
                        {job.company}
                        <Icon name="arrow-up-right" size={14} />
                      </a>
                    ) : (
                      <span className="job__company">{job.company}</span>
                    )}
                  </span>
                  {job.team && (
                    <span className="job__team">
                      <span className="job__sep" aria-hidden="true">
                        {" · "}
                      </span>
                      {job.team}
                    </span>
                  )}
                </h3>
                <span className="job__meta">
                  {job.current && (
                    <span className="job__current">
                      <span className="pulse" aria-hidden="true" />
                      Current
                    </span>
                  )}
                  {job.period && <span className="job__period">{job.period}</span>}
                </span>
              </div>
              {job.description && (
                <p className="job__desc">
                  <Rich text={job.description} />
                </p>
              )}
              {job.tags?.length > 0 && (
                <ul className="tags">
                  {job.tags.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              )}
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}
