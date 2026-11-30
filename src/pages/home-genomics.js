/**
 * Alternative homepage concept: "genomics workbench".
 * Preview at /home-genomics. Not linked from the site; if you prefer it,
 * its contents can replace src/pages/index.js.
 */
import React from 'react';
import Layout from '@theme/Layout';
import Link from '@docusaurus/Link';
import EstimatorCards from '../components/EstimatorCards';
import Icon from '../components/Icons';
import DnaHelix from '../components/DnaHelix';
import idx from './index.module.css';
import styles from './home-genomics.module.css';

// Deterministic pseudo-random numbers so server and browser render the same picture.
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const BASES = 'ACGT';
const PAIR = {A: 'T', T: 'A', C: 'G', G: 'C'};
const seq = (n, seed) => { const r = rng(seed); return Array.from({length: n}, () => BASES[Math.floor(r() * 4)]); };

const QUICK = [
  ['Get a CHPC account', 'Access, Duo and first login', '/docs/CHPC_Guide/Getting_Started_at_CHPC'],
  ['Set up your environment', 'UCGD modules, paths and aliases', '/docs/CHPC_Guide/Setup_UCGD_login_environment'],
  ['Move data in and out', 'Transfer nodes, Globus and Rclone', '/docs/CHPC_Guide/Transfering_Data'],
  ['Understand the pipeline', 'From FASTQ to variants', '/docs/UCGD-Pipeline/introduction'],
];
function QuickStart() {
  return (
    <nav className={idx.quick} aria-label="Quick start">
      <div className={idx.quickHead}><span>Quick start</span></div>
      <ol className={idx.quickList}>
        {QUICK.map(([t, d, to], i) => (
          <li key={to}>
            <Link to={to} className={idx.quickItem}>
              <span className={idx.quickNum}>{String(i + 1).padStart(2, '0')}</span>
              <span className={idx.quickText}><strong>{t}</strong><span>{d}</span></span>
              <Icon name="arrow" size={16} className={idx.quickArrow} />
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* ---------- Sequence ticker ---------- */
function Ticker() {
  const s = seq(160, 42);
  const row = s.map((b, i) => <span key={i} className={styles[`t${b}`]}>{b}</span>);
  return (
    <div className={styles.ticker} aria-hidden="true">
      <div className={styles.tickerRow}>{row}{row}</div>
    </div>
  );
}

/* ---------- Genome browser track (illustrative) ---------- */
function Track() {
  const W = 1200, r = rng(11);
  const N = 120, bw = W / N, varAt = 71;
  // smooth coverage profile
  let c = 34; const cov = Array.from({length: N}, (_, i) => {
    c += (r() - 0.5) * 6; c = Math.max(22, Math.min(44, c));
    const exon = (i > 18 && i < 34) || (i > 62 && i < 82) || (i > 98 && i < 110);
    return exon ? c + 10 : c;
  });
  const maxC = 60, ch = 64;
  const area = `M0,${ch} ` + cov.map((v, i) => `L${(i * bw).toFixed(1)},${(ch - (v / maxC) * ch).toFixed(1)}`).join(' ') + ` L${W},${ch} Z`;
  // reads
  const reads = [];
  for (let row = 0; row < 7; row++) {
    let x = r() * 40;
    while (x < W) {
      const len = 90 + r() * 60;
      const hasVar = x < varAt * bw && x + len > varAt * bw && r() > 0.45;
      reads.push({x, y: row * 9, len: Math.min(len, W - x), hasVar, rev: r() > 0.5});
      x += len + 6 + r() * 30;
    }
  }
  const ref = seq(N, 99);
  return (
    <div className={styles.browser} aria-hidden="true">
      <div className={styles.browserBar}>
        <span className={styles.dots3}><i /><i /><i /></span>
        <span className={styles.locus}>chr17:43,044,295-43,045,494</span>
        <span className={styles.build}>GRCh38</span>
        <span className={styles.sample}>HG002 · 32× · illustrative</span>
      </div>
      <svg viewBox={`0 0 ${W} 228`} className={styles.trackSvg} preserveAspectRatio="none">
        {/* ruler */}
        {Array.from({length: 13}, (_, i) => (
          <g key={i}>
            <line x1={i * 100} y1={0} x2={i * 100} y2={i % 2 ? 6 : 10} className={styles.tick} />
            {i % 2 === 0 && i < 12 && <text x={i * 100 + 4} y={10} className={styles.tickLbl}>{(43044295 + i * 100).toLocaleString('en-US')}</text>}
          </g>
        ))}
        {/* coverage */}
        <g transform="translate(0,18)">
          <text x={4} y={10} className={styles.trackLbl}>coverage</text>
          <path d={area} className={styles.coverage} />
          <rect x={varAt * bw} y={ch * 0.18} width={bw} height={ch * 0.82} className={styles.covVarRef} />
          <rect x={varAt * bw} y={ch * 0.55} width={bw} height={ch * 0.45} className={styles.covVarAlt} />
        </g>
        {/* reads */}
        <g transform="translate(0,92)">
          {reads.map((rd, i) => (
            <g key={i}>
              <rect x={rd.x} y={rd.y} width={rd.len} height={6} rx={1.5} className={rd.rev ? styles.readRev : styles.readFwd} />
              {rd.hasVar && <rect x={varAt * bw} y={rd.y} width={bw} height={6} className={styles.mismatch} />}
            </g>
          ))}
        </g>
        {/* variant call */}
        <g transform="translate(0,160)">
          <text x={4} y={9} className={styles.trackLbl}>variants</text>
          <rect x={varAt * bw - 1} y={0} width={bw + 2} height={12} rx={2} className={styles.call} />
          <text x={varAt * bw + bw + 6} y={10} className={styles.callLbl}>G&gt;A · het · GQ 48</text>
        </g>
        {/* gene model */}
        <g transform="translate(0,186)">
          <line x1={0} y1={8} x2={W} y2={8} className={styles.intron} />
          {[[18, 34], [62, 82], [98, 110]].map(([a, b]) => <rect key={a} x={a * bw} y={1} width={(b - a) * bw} height={14} rx={2} className={styles.exon} />)}
          {Array.from({length: 14}, (_, i) => <path key={i} d={`M${i * 88 + 40},4 l5,4 l-5,4`} className={styles.arrow} />)}
        </g>
        {/* reference */}
        <g transform="translate(0,212)">
          {ref.map((b, i) => <rect key={i} x={i * bw + 0.5} y={0} width={bw - 1} height={10} className={styles[`r${b}`]} />)}
        </g>
        <line x1={varAt * bw + bw / 2} y1={14} x2={varAt * bw + bw / 2} y2={228} className={styles.cursor} />
      </svg>
    </div>
  );
}

/* ---------- Pipeline ---------- */
const STAGES = [
  {k: 'Input', f: 'FASTQ · BAM · CRAM', t: 'Sequencer output or existing alignments', to: '/docs/UCGD-Pipeline/introduction'},
  {k: 'Align & QC', f: 'CRAM', t: 'fastp, alignstats, peddy, goleft', to: '/docs/UCGD-Pipeline/version_3'},
  {k: 'Call', f: 'gVCF', t: 'DeepVariant per sample, plus Manta and Smoove SVs', to: '/docs/UCGD-Pipeline/version_3'},
  {k: 'Joint genotype', f: 'VCF', t: 'GLnexus across the cohort and background samples', to: '/docs/UCGD-Pipeline/version_3'},
  {k: 'Annotate', f: 'VCF', t: 'VEP and Calypso post-processing', to: '/docs/UCGD-Cloud/ucgd_calypso_pipeline_guide'},
  {k: 'Mosaic', f: 'Project', t: 'Results delivered for review and analysis', to: '/docs/UCGD-Pipeline/version_4'},
];
function Pipeline() {
  return (
    <ol className={styles.pipe}>
      {STAGES.map((s, i) => (
        <li key={s.k} className={styles.stage}>
          <Link to={s.to} className={styles.stageCard}>
            <span className={styles.stageNum}>{String(i + 1).padStart(2, '0')}</span>
            <span className={styles.stageName}>{s.k}</span>
            <span className={styles.stageFile}>{s.f}</span>
            <span className={styles.stageText}>{s.t}</span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

/* ---------- Docs as a directory listing ---------- */
const TREE = [
  ['CHPC_Guide/', 16, 'Accounts, environment, Slurm, job limits, transfers, Globus, Rclone', '/docs/CHPC_Guide/Getting_Started_at_CHPC'],
  ['UCGD-Pipeline/', 4, 'How projects move from reads to variants, by version', '/docs/UCGD-Pipeline/introduction'],
  ['UCGD-Cloud/', 4, 'AWS ParallelCluster, Nextflow, ECR and EFS', '/docs/UCGD-Cloud/version_1'],
  ['UCGD-Projects/', 1, 'Setting up a new project', '/docs/UCGD-Projects/setup'],
  ['Public-Datasets/', 2, 'GIAB / NIST truth sets and 1000 Genomes Phase 3', '/docs/Public-Datasets/NIST'],
];
function DocTree() {
  return (
    <div className={styles.term}>
      <div className={styles.termBar}><span className={styles.dots3}><i /><i /><i /></span><span>ucgd@redwood: ~/core-docs</span></div>
      <div className={styles.termBody}>
        <p className={styles.cmd}><span className={styles.ps}>$</span> tree -L 1 docs/</p>
        <p className={styles.dim}>docs/</p>
        {TREE.map(([d, n, t, to], i) => (
          <Link key={d} to={to} className={styles.treeRow}>
            <span className={styles.branch}>{i === TREE.length - 1 ? '└──' : '├──'}</span>
            <span className={styles.dir}>{d}</span>
            <span className={styles.count}>{n} {n === 1 ? 'page' : 'pages'}</span>
            <span className={styles.desc}>{t}</span>
            <span className={styles.go}>open →</span>
          </Link>
        ))}
        <p className={styles.dim}>5 directories, 27 files</p>
        <p className={styles.cmd}><span className={styles.ps}>$</span> <span className={styles.caret} /></p>
      </div>
    </div>
  );
}

export default function HomeGenomics() {
  return (
    <Layout title="Home (genomics concept)" description="UCGD Core documentation">
      <header className={styles.hero}>
        <div className={styles.heroGrid} aria-hidden="true" />
        <DnaHelix />
        <div className={`container ${styles.heroInner}`}>
          <div className={styles.heroText}>
            <p className={styles.prompt}><span className={styles.ps}>&gt;</span> utah center for genetic discovery<span className={styles.caret} /></p>
            <h1 className={styles.title}><span className={styles.lU}>U</span><span className={styles.lC}>C</span><span className={styles.lG}>G</span><span className={styles.lD}>D</span> <span className={styles.core}>Core</span></h1>
            <p className={styles.lead}>
              Documentation for computing, storing and analyzing genomic data at UCGD: from raw reads on CHPC to annotated
              variants in Mosaic.
            </p>
            <div className={styles.actions}>
              <Link className={styles.btnPrimary} to="/docs/Homepage">Read the docs <Icon name="arrow" size={18} /></Link>
              <Link className={styles.btnGhost} to="/estimators">Cost estimators</Link>
            </div>
            <dl className={styles.specs}>
              <div><dt>Reference</dt><dd>GRCh38</dd></div>
              <div><dt>Caller</dt><dd>DeepVariant</dd></div>
              <div><dt>Joint</dt><dd>GLnexus</dd></div>
              <div><dt>Workflow</dt><dd>Nextflow DSL2</dd></div>
            </dl>
          </div>
          <QuickStart />
        </div>
        <Ticker />
      </header>

      <main>
        <section className={styles.sectionDark}>
          <div className="container">
            <div className={styles.head}>
              <p className={styles.kicker}>// the pipeline</p>
              <h2>From reads to reviewed variants</h2>
              <p>Every UCGD project follows the same automated path, orchestrated with Nextflow inside the CHPC Protected Environment.</p>
            </div>
            <Pipeline />
            <Track />
          </div>
        </section>

        <section className={styles.section}>
          <div className="container">
            <div className={styles.head}>
              <p className={styles.kicker}>// documentation</p>
              <h2>Browse the docs</h2>
              <p>Guides maintained by the UCGD team, from your first CHPC login to running the pipeline in the cloud.</p>
            </div>
            <DocTree />
          </div>
        </section>

        <section className={styles.sectionAlt}>
          <div className="container">
            <div className={styles.head}>
              <p className={styles.kicker}>// estimators</p>
              <h2>Price a project before it starts</h2>
              <p>Interactive calculators built on published UCGD, CHPC and AWS rates.</p>
            </div>
            <EstimatorCards />
          </div>
        </section>
      </main>
    </Layout>
  );
}
