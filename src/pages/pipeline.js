import React, {useEffect, useMemo, useState} from 'react';
import Layout from '@theme/Layout';
import Link from '@docusaurus/Link';
import {ENTRIES, KINDS, CHOOSER, WHATS_NEW, PIPELINE_VERSION, PIPELINE_UPDATED_ON, CONTROL_COHORTS} from '../data/entrypoints';
import styles from './pipeline.module.css';

const clsx = (...c) => c.filter(Boolean).join(' ');

// ---------- Command-builder option definitions ----------
const OPTION_DEFS = {
  sequence_design: {doc: 'var#key-parameters', label: 'sequence_design', type: 'select', flag: '--sequence_design', values: ['WGS', 'WES', 'ONT', 'PACBIO'], def: 'WGS', always: true,
    help: 'Picks the workflow inside VAR and the DeepVariant model.'},
  fqf_mode: {doc: 'var#fastqforward-run-mode', label: 'fqf_mode', type: 'segment', flag: '--fqf_mode', values: ['module', 'container'], def: 'module', isNew: true,
    help: 'FASTQ2BAM: original fastqforward/master-dev module, or the srynobio/fastqforward:perl image.'},
  fqf_stall_minutes: {doc: 'var#fastqforward-run-mode', label: 'fqf_stall_minutes', type: 'number', flag: '--fqf_stall_minutes', def: 45, isNew: true,
    help: 'Watchdog: minutes without progress before a FastQforward run is killed and retried.'},
  straglr_loci: {doc: 'ont#key-parameters', label: 'straglr_loci', type: 'text', flag: '--straglr_loci', def: '', placeholder: 'STRchive disease loci (default)',
    help: 'Repeat loci BED for Straglr. Leave empty for the default STRchive disease loci. Straglr always runs, and the run stops if the BED is missing.'},
  ont_phase_contigs: {doc: 'ont#key-parameters', label: 'ont_phase_contigs', type: 'text', flag: '--ont_phase_contigs', def: '', placeholder: 'chr1,…,chr22,chrX,chrY,chrM (default)',
    help: 'Contigs phased one per WhatsHap task.'},
  control_cohort: {doc: 'rna#control-cohort', label: 'control_cohort', type: 'select', flag: '--control_cohort', values: ['whole_blood_local', 'whole_blood_gtex', 'fibroblasts_local', 'fibroblasts_gtex', 'muscle_sra'], def: 'whole_blood_local', always: true, isNew: true,
    help: 'Set by UCGDPipeline from the Mosaic “RNA control cohort” attribute; names a folder under DiagnosticRNASeq/control_cohort/. The run stops if it is missing or empty.'},
  mosaic_upload_multiqc: {doc: 'post_process#multiqc-report', label: 'mosaic_upload_multiqc', type: 'toggle', flag: '--mosaic_upload_multiqc', def: true, offFlag: true, enables: 'mosaic_upload_multiqc', isNew: true,
    help: 'Register the finished MultiQC report as a Mosaic project file (on by default).'},
  genomic_vcf_path: {doc: 'rna#prior-wgs-project', label: 'genomic_vcf_path', type: 'text', flag: '--genomic_vcf_path', def: '', placeholder: '/path/to/<project>_<epoch>.unannotated.vcf.gz',
    help: 'Prior WGS joint VCF. Set by UCGDPipeline from the Mosaic “Prior WGS project” attribute; empty = call variants from the RNA with GATK.', enables: 'prior_wgs'},
  target_hpo_terms_path: {doc: 'rna#key-parameters', label: 'target_hpo_terms_path', type: 'text', flag: '--target_hpo_terms_path', def: '', placeholder: '/path/to/hpo_terms.txt',
    help: 'Patient HPO terms; adds HPO-based gene ranking.'},
  cohort_prep: {doc: 'rna#launch', label: 'Build control cohort', type: 'toggle', def: false,
    help: 'Adds the rna_control_cohort_prep profile: builds a cohort instead of a diagnostic run.'},
  multiqc: {doc: 'post_process#switches', label: 'multiqc', type: 'toggle', flag: '--multiqc', def: true, enables: 'multiqc', help: 'Project MultiQC report.'},
  run_strling: {doc: 'post_process#switches', label: 'run_strling', type: 'toggle', flag: '--run_strling', def: false, enables: 'run_strling', help: 'STRling on PolishedCrams (skipped for ONT).'},
  vep_annotate: {doc: 'post_process#vep-steps', label: 'vep_annotate', type: 'toggle', flag: '--vep_annotate', def: true, enables: 'vep_annotate', help: 'VEP-annotate the newest joint VCF.'},
  calypso_annotate: {doc: 'post_process#switches', label: 'calypso_annotate', type: 'toggle', flag: '--calypso_annotate', def: false, enables: 'calypso_annotate', help: 'Run Calypso.'},
  jgt_source: {doc: 'jgt#input', label: 'source_file', type: 'text', flag: '--source_file', def: '/path/to/gvcf_list.txt', always: true, help: 'One line per sample; gVCF path in column 2.'},
  genekids: {doc: 'calypso#which-vcf-is-used', label: 'genekids', type: 'toggle', flag: '--genekids', def: false, help: 'Use an explicit --vcf instead of the newest unannotated VCF.'},
};

const ENTRY_BY_ID = Object.fromEntries(ENTRIES.map((e) => [e.id, e]));

/** 'var#launch' → /docs/UCGD-Pipeline/entrypoints/var#launch; absolute paths pass through. */
const docUrl = (d) => (d.startsWith('/') ? d : `/docs/UCGD-Pipeline/entrypoints/${d}`);

function DocLink({to, children, className}) {
  return <Link to={docUrl(to)} className={clsx(styles.docInline, className)}>{children || 'Docs'} ↗</Link>;
}

function defaultsFor(entry) {
  const o = {};
  entry.options.forEach((k) => { o[k] = OPTION_DEFS[k].def; });
  if (entry.id === 'DGN') o.sequence_design = 'WGS';
  if (entry.id === 'CALYPSO') o.vcf = '/path/to/project.vcf.gz';
  return o;
}

function buildCommand(entry, opts) {
  const profile = entry.id === 'RNA' && opts.cohort_prep ? 'rna,rna_control_cohort_prep' : entry.profile;
  const parts = ['nextflow run ucgd_main.nf', '-c project.config'];
  if (entry.profile === 'standard' && entry.id !== 'SV' && entry.id !== 'JGT' && entry.id !== 'CALYPSO') parts.push('-params-file ucgd_post_params.yaml');
  parts.push(`-entry ${entry.id}`, `-profile ${profile}`);
  if (entry.fixedDesign) parts.push(`--sequence_design ${entry.fixedDesign}`);
  entry.options.forEach((k) => {
    const d = OPTION_DEFS[k];
    const v = opts[k];
    if (!d.flag) return;
    if (d.type === 'toggle') {
      if (d.offFlag) { if (!v) parts.push(`${d.flag} false`); return; }
      if (v) parts.push(`${d.flag} true`);
      if (k === 'genekids' && v) parts.push(`--vcf ${opts.vcf || '/path/to/project.vcf.gz'}`);
      return;
    }
    if (d.type === 'text' && !v) return;
    if (!d.always && String(v) === String(d.def)) return;
    parts.push(`${d.flag} ${v}`);
  });
  parts.push('-resume');
  // wrap into lines of ~3 args
  const lines = [];
  let cur = '';
  parts.forEach((p) => {
    if ((cur + ' ' + p).length > 58 && cur) { lines.push(cur); cur = '  ' + p; } else { cur = cur ? `${cur} ${p}` : p; }
  });
  lines.push(cur);
  return lines.join(' \\\n');
}

// ---------- Small pieces ----------
function CopyButton({text}) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={styles.copy}
      onClick={() => {
        try { navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); } catch (e) { /* ignore */ }
      }}>
      {done ? 'Copied' : 'Copy'}
    </button>
  );
}

function EntryRail({active, onPick}) {
  const groups = [
    {key: 'primary', label: 'Primary · raw reads'},
    {key: 'followon', label: 'Follow-on · finished projects'},
  ];
  return (
    <nav className={styles.rail} aria-label="Entry workflows">
      {groups.map((g) => (
        <div key={g.key} className={styles.railGroup}>
          <p className={styles.railLabel}>{g.label}</p>
          <ul>
            {ENTRIES.filter((e) => e.group === g.key).map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => onPick(e.id)}
                  className={clsx(styles.railItem, styles[`c_${e.color}`], active === e.id && styles.railActive)}
                  aria-current={active === e.id ? 'true' : undefined}>
                  <span className={styles.railId}>{e.id}</span>
                  <span className={styles.railTitle}>{e.title}</span>
                  
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Flow({stages, selected, onSelect, enabled, kindFilter}) {
  return (
    <div className={styles.flowScroll}>
      <ol className={clsx(styles.flow, stages.length === 1 && styles.flowSingle)}>
        {stages.map((stage, si) => {
          const isAlt = stage.length > 1 && stage.every((n) => n.alt);
          const nodeButton = (n) => {
            const off = n.cond && !enabled[n.cond];
            const dim = kindFilter && kindFilter !== n.kind;
            return (
              <button
                key={n.id + si}
                type="button"
                onClick={() => onSelect(n)}
                className={clsx(
                  styles.node, styles[`k_${n.kind}`],
                  selected && selected.id === n.id && styles.nodeActive,
                  off && styles.nodeOff, dim && styles.nodeDim,
                )}>
                <span className={styles.nodeName}>
                  {n.name}
                  {n.isNew && <span className={styles.dot} title="Changed in the December updates" />}
                </span>
                <span className={styles.nodeTool}>{n.tool}</span>
                {n.cond && <span className={styles.nodeCond}>{n.condLabel && typeof n.condLabel === 'object' ? (off ? n.condLabel.off : n.condLabel.on) : `${off ? 'off' : 'on'} · ${n.condLabel || n.cond}`}</span>}
                {n.inputFrom && <span className={styles.nodeInput}>input · {enabled[n.inputFrom.key] ? n.inputFrom.on : n.inputFrom.off}</span>}
              </button>
            );
          };
          return (
            <li key={si} className={clsx(styles.stage, isAlt && styles.stageAlt)}>
              <span className={styles.stageNum}>{String(si + 1).padStart(2, '0')}{isAlt && ' · one of'}</span>
              <div className={styles.stageNodes}>
                {isAlt
                  ? stage.map((n, i) => (
                    <React.Fragment key={n.id}>
                      {i > 0 && <span className={styles.orSep} aria-hidden="true">or</span>}
                      <div className={styles.altItem}>{nodeButton(n)}</div>
                    </React.Fragment>
                  ))
                  : stage.map(nodeButton)}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function StepDetail({node, entry}) {
  if (!node) {
    return <div className={styles.detailEmpty}>Select a step in the flow to see the tool, command and outputs.</div>;
  }
  return (
    <div className={clsx(styles.detail, styles[`k_${node.kind}`])} key={node.id}>
      <div className={styles.detailHead}>
        <span className={styles.kindTag}>{KINDS[node.kind]}</span>
        <h3>{node.name}</h3>
        <span className={styles.detailTool}>{node.tool}</span>
      </div>
      <p className={styles.detailDesc}>{node.desc}</p>
      {node.cmd && (
        <div className={styles.codeWrap}>
          <pre className={styles.code}><code>{node.cmd}</code></pre>
          <CopyButton text={node.cmd} />
        </div>
      )}
      {node.out && (
        <div className={styles.outs}>
          {node.out.map((o) => <code key={o}>{o}</code>)}
        </div>
      )}
      <Link className={styles.readMore} to={docUrl(node.doc || entry.anchors.steps)}>
        Read more about {node.name} in the docs →
      </Link>
    </div>
  );
}

function OptionControl({k, value, onChange, opts, setOpts}) {
  const d = OPTION_DEFS[k];
  let control;
  if (d.type === 'select') {
    control = (
      <select className={styles.select} value={value} onChange={(e) => onChange(e.target.value)}>
        {d.values.map((v) => <option key={v} value={v}>{v}</option>)}
      </select>
    );
  } else if (d.type === 'segment') {
    control = (
      <div className={styles.segment} role="radiogroup">
        {d.values.map((v) => (
          <button key={v} type="button" role="radio" aria-checked={value === v}
            className={clsx(value === v && styles.segOn)} onClick={() => onChange(v)}>{v}</button>
        ))}
      </div>
    );
  } else if (d.type === 'toggle') {
    control = (
      <button type="button" role="switch" aria-checked={!!value}
        className={clsx(styles.switch, value && styles.switchOn)} onClick={() => onChange(!value)}>
        <span />
      </button>
    );
  } else if (d.type === 'number') {
    control = <input className={styles.input} type="number" min="5" value={value} onChange={(e) => onChange(e.target.value)} />;
  } else {
    control = <input className={styles.input} type="text" value={value} placeholder={d.placeholder} onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <div className={styles.opt}>
      <div className={styles.optTop}>
        <label className={styles.optLabel}>{d.label}</label>
        {control}
      </div>
      <p className={styles.optHelp}>{d.help} {d.doc && <DocLink to={d.doc} />}</p>
      {k === 'control_cohort' && CONTROL_COHORTS[value] && <p className={styles.cohortNote}>{CONTROL_COHORTS[value]} <DocLink to="rna#available-control-cohorts">All cohorts</DocLink></p>}
      {k === 'genekids' && value && (
        <input className={styles.input} type="text" value={opts.vcf || ''} placeholder="/path/to/project.vcf.gz"
          onChange={(e) => setOpts({...opts, vcf: e.target.value})} />
      )}
    </div>
  );
}

// ---------- Page ----------
export default function PipelineExplorer() {
  const [activeId, setActiveId] = useState('VAR');
  const [opts, setOpts] = useState(defaultsFor(ENTRY_BY_ID.VAR));
  const [selected, setSelected] = useState(null);
  const [kindFilter, setKindFilter] = useState(null);

  const entry = ENTRY_BY_ID[activeId];

  // Hash deep links (#ONT, #RNA …)
  useEffect(() => {
    const fromHash = () => {
      const h = decodeURIComponent(window.location.hash.replace('#', '')).toUpperCase();
      if (ENTRY_BY_ID[h]) pick(h, false);
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pick(id, push = true) {
    setActiveId(id);
    setOpts(defaultsFor(ENTRY_BY_ID[id]));
    setSelected(null);
    setKindFilter(null);
    if (push && typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${id}`);
      const el = document.getElementById('explorer');
      if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({behavior: 'smooth'});
    }
  }

  // VAR dispatches on sequence_design
  const dispatchTarget = useMemo(() => {
    if (!entry.dispatch) return null;
    if (opts.sequence_design === 'ONT') return 'ONT';
    if (opts.sequence_design === 'PACBIO') return 'PACBIO';
    return 'VAR_PROCESS';
  }, [entry, opts.sequence_design]);

  const stages = dispatchTarget && dispatchTarget !== 'VAR_PROCESS' ? ENTRY_BY_ID[dispatchTarget].stages : entry.stages;

  const enabled = useMemo(() => {
    const e = {};
    entry.options.forEach((k) => {
      const d = OPTION_DEFS[k];
      if (d.enables) e[d.enables] = !!opts[k];
    });
    if (activeId === 'POST_PROCESS' && opts.sequence_design === 'ONT') e.run_strling = false;
    if (entry.options.includes('multiqc') && !opts.multiqc) e.mosaic_upload_multiqc = false;
    if (entry.id === 'RNA') e.rna_genotyping = !opts.genomic_vcf_path;
    return e;
  }, [entry, opts, activeId, dispatchTarget]);

  const command = buildCommand(entry, opts);
  const stepCount = stages.reduce((n, s) => n + s.length, 0);
  const kindsPresent = Object.keys(KINDS).filter((k) => stages.some((st) => st.some((n) => n.kind === k)));

  return (
    <Layout title="Pipeline explorer" description="Interactive guide to every UCGD Pipeline Nextflow entry workflow.">
      <header className={styles.head}>
        <div className="container">
          <p className={styles.kicker}>UCGD Pipeline · v{PIPELINE_VERSION}</p>
          <h1 className={styles.title}>Pipeline explorer</h1>
          <p className={styles.lead}>
            Every <code>-entry</code> in <code>ucgd_main.nf</code>, step by step. Pick an entry, click any step for its
            tool, command and outputs, and build the launch command as you go.
          </p>
          <div className={styles.headLinks}>
            <Link to="/docs/UCGD-Pipeline/entrypoints">Entry workflow docs</Link>
            <Link to="/docs/UCGD-Projects/setup">Project setup</Link>
            <Link to="/docs/UCGD-Pipeline/entrypoints#release-notes">Release notes</Link>
            <Link to="/docs/UCGD-Pipeline/introduction">Pipeline introduction</Link>
          </div>
          <div className={styles.news}>
            <span className={styles.newsLabel}>Updated {PIPELINE_UPDATED_ON}</span>
            <ul>{WHATS_NEW.map((w) => <li key={w.t}><Link to={w.to}>{w.t}</Link></li>)}</ul>
          </div>
        </div>
      </header>

      <main className={styles.main}>
        <div className="container">
          <section className={styles.chooser} aria-label="Which entry do I need?">
            <h2>Which entry do I need?</h2>
            <div className={styles.chips}>
              {CHOOSER.map((c) => (
                <button key={c.q} type="button" className={clsx(styles.chip, activeId === c.a && styles.chipOn)} onClick={() => pick(c.a)}>
                  {c.q}<span>{c.a}</span>
                </button>
              ))}
            </div>
          </section>

          <div className={styles.layout} id="explorer">
            <EntryRail active={activeId} onPick={pick} />

            <section className={clsx(styles.panel, styles[`c_${entry.color}`])} key={activeId}>
              <div className={styles.panelHead}>
                <div>
                  <p className={styles.panelKicker}>-entry {entry.id}<DocLink to={entry.docs} className={styles.kickerDoc}>Reference</DocLink></p>
                  <h2 className={styles.panelTitle}>{entry.title}</h2>
                  <p className={styles.panelSummary}>{entry.summary}</p>
                </div>
                <dl className={styles.meta}>
                  <div><dt>Input</dt><dd>{entry.input} <DocLink to="/docs/UCGD-Projects/setup#5-ucgd-configures-and-launches-the-run">How</DocLink></dd></div>
                  <div><dt>Profile</dt><dd>{entry.id === 'RNA' && opts.cohort_prep ? 'rna,rna_control_cohort_prep' : entry.profile} <DocLink to="/docs/UCGD-Pipeline/entrypoints#profiles" /></dd></div>
                  <div><dt>Steps</dt><dd>{stepCount} in {stages.length} stages</dd></div>
                </dl>
              </div>

              {entry.dispatch && (
                <div className={styles.dispatch}>
                  <span className={styles.dispatchLabel}>Dispatch on <code>sequence_design</code> <DocLink to="var#what-it-does" /></span>
                  <div className={styles.dispatchRow}>
                    {[['WGS', 'VAR_PROCESS'], ['WES', 'VAR_PROCESS'], ['ONT', 'ONT'], ['PACBIO', 'PACBIO']].map(([d, t]) => (
                      <button key={d} type="button"
                        className={clsx(styles.dispatchBtn, opts.sequence_design === d && styles.dispatchOn)}
                        onClick={() => { setOpts({...opts, sequence_design: d}); setSelected(null); }}>
                        <span>{d}</span><b>→ {t}</b>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className={styles.legend}>
                {kindsPresent.map((k) => (
                  <button key={k} type="button"
                    className={clsx(styles.legendItem, styles[`k_${k}`], kindFilter === k && styles.legendOn)}
                    onMouseEnter={() => setKindFilter(k)} onMouseLeave={() => setKindFilter(null)}
                    onFocus={() => setKindFilter(k)} onBlur={() => setKindFilter(null)}>
                    <i />{KINDS[k]}
                  </button>
                ))}
                <DocLink to={entry.anchors.steps} className={styles.legendDoc}>Step reference</DocLink>
                <span className={styles.legendHint}><span className={styles.dot} /> changed in December</span>
              </div>

              <Flow stages={stages} selected={selected} onSelect={setSelected} enabled={enabled} kindFilter={kindFilter} />
              <StepDetail node={selected} entry={entry} />

              <div className={styles.lower}>
                <div className={styles.builder}>
                  <h3 className={styles.h3Row}>Launch command <DocLink to={`${entry.docs}#launch`} /></h3>
                  {entry.options.length > 0 ? (
                    <div className={styles.opts}>
                      {entry.options.map((k) => (
                        <OptionControl key={k} k={k} value={opts[k]} opts={opts} setOpts={setOpts}
                          onChange={(v) => setOpts({...opts, [k]: v})} />
                      ))}
                    </div>
                  ) : <p className={styles.optHelp}>No entry-specific options. Run from the project&apos;s <code>Scratch/nextflow/</code> folder.</p>}
                  <div className={styles.codeWrap}>
                    <pre className={clsx(styles.code, styles.codeBig)}><code>{command}</code></pre>
                    <CopyButton text={command} />
                  </div>
                </div>

                <div className={styles.side}>
                  <h3 className={styles.h3Row}>Outputs <DocLink to={entry.anchors.outputs} /></h3>
                  <p className={styles.sideNote}>Under <code>UCGD/GRCh38/</code> in the project&apos;s data path.</p>
                  <ul className={styles.tree}>
                    {entry.outputs.map((o) => <li key={o}><code>{o}</code></li>)}
                  </ul>
                  {entry.notes && (
                    <>
                      <h3 className={styles.h3Row}>Notes <DocLink to={entry.anchors.notes} /></h3>
                      <ul className={styles.notesList}>{entry.notes.map((n) => <li key={n}>{n}</li>)}</ul>
                    </>
                  )}
                  <Link className={styles.docLink} to={`/docs/UCGD-Pipeline/entrypoints/${entry.docs}`}>
                    Full {entry.id} reference →
                  </Link>
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>
    </Layout>
  );
}
