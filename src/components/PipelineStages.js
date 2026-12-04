import React from 'react';
import Link from '@docusaurus/Link';
import {ENTRIES, HOME_CARDS, DATA_TYPES, PIPELINE_VERSION, PIPELINE_UPDATED} from '../data/entrypoints';
import styles from './PipelineStages.module.css';

const GROUPS = [
  {key: 'primary', label: 'Primary', note: 'start from raw reads in the project source file'},
  {key: 'followon', label: 'Follow-on', note: 'run on a finished project’s outputs'},
];

const FLOW = [
  {n: '01', t: 'Create the project', d: 'In Mosaic, with a scope of work and attribute form.', to: '/docs/UCGD-Projects/setup#1-create-the-project-in-mosaic'},
  {n: '02', t: 'Add samples and submit', d: 'Upload files, fill attributes, complete “Submit for processing”.', to: '/docs/UCGD-Projects/setup#3-add-samples-files-and-attributes'},
  {n: '03', t: 'Primary entry runs', d: 'VAR, ONT, PACBIO, JGT or RNA, picked by scope and sequence design.', to: '/docs/UCGD-Projects/setup#5-ucgd-configures-and-launches-the-run'},
  {n: '04', t: 'MOSAIC → POST_PROCESS', d: 'Results pushed to Mosaic, then VEP, MultiQC and Calypso.', to: '/docs/UCGD-Projects/setup#6-mosaic-upload-post-processing-and-completion'},
];

/**
 * Homepage pipeline section: every Nextflow entry workflow as a card,
 * linking into the pipeline explorer and the entry's reference page.
 */
export default function PipelineStages({tone}) {
  return (
    <div className={`${styles.wrap} ${tone === 'dark' ? styles.dark : ''}`}>
      <div className={styles.bar}>
        <div className={styles.barLeft}>
          <span className={styles.version}>v{PIPELINE_VERSION}<b>Updated {PIPELINE_UPDATED}</b></span>
          <ul className={styles.types}>
            {DATA_TYPES.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </div>
        <div className={styles.barLinks}>
          <Link to="/pipeline" className={styles.btn}>Open the pipeline explorer →</Link>
          <Link to="/docs/UCGD-Pipeline/entrypoints" className={styles.btnGhost}>Entry workflow docs</Link>
        </div>
      </div>

      {GROUPS.map((g) => (
        <section key={g.key} className={styles.group} aria-label={`${g.label} entry workflows`}>
          <p className={styles.groupLabel}><strong>{g.label}</strong> · {g.note}</p>
          <ul className={styles.grid}>
            {ENTRIES.filter((e) => e.group === g.key).map((e) => {
              const c = HOME_CARDS[e.id];
              return (
                <li key={e.id} className={`${styles.card} ${styles[`c_${e.color}`]}`}>
                  <div className={styles.cardTop}>
                    <span className={styles.id}>{e.id}</span>
                    {e.isNew && <span className={styles.newBadge}>New</span>}
                  </div>
                  <Link to={`/pipeline#${e.id}`} className={styles.title}>{e.title}</Link>
                  <p className={styles.blurb}>{c.blurb}</p>
                  <ul className={styles.tools}>
                    {c.tools.map((t) => <li key={t}>{t}</li>)}
                  </ul>
                  <div className={styles.cardFoot}>
                    <span className={styles.explore}>Explore steps →</span>
                    <Link to={`/docs/UCGD-Pipeline/entrypoints/${e.docs}`} className={styles.docs}>Docs</Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <ol className={styles.flow} aria-label="How a project moves through the pipeline">
        {FLOW.map((f) => (
          <li key={f.n}>
            <Link to={f.to} className={styles.flowItem}>
              <span className={styles.flowNum}>{f.n}</span>
              <strong>{f.t}</strong>
              <span>{f.d}</span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
