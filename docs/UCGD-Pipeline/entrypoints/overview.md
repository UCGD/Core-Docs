---
sidebar_position: 0
title: Overview
slug: /UCGD-Pipeline/entrypoints
---

# Entry workflows

Current pipeline version: **`4.30.152`** (December 2026).

:::tip Interactive view
The [Pipeline explorer](/pipeline) shows every entry as a clickable step diagram with a launch-command builder.
:::

The UCGD Pipeline is a Nextflow DSL2 pipeline that runs on the CHPC cluster through Slurm, using Singularity/Apptainer containers and Lmod modules. `ucgd_main.nf` defines ten `-entry` workflows. **Primary** entries take raw reads from a project's source file; **follow-on** entries read finished outputs from the project's folders.

| Entry | Data type / purpose | Aligner | Variant calling |
|-------|---------------------|---------|-----------------|
| [`VAR`](./var.md) | Short-read WGS/WES (or ONT/PacBio via `sequence_design`) | BWA-MEM2 via FastQforward | DeepVariant via FastQforward + GLnexus |
| [`DGN`](./dgn.md) | Short-read diagnostic, always the short-read workflow | BWA-MEM2 via FastQforward | DeepVariant + GLnexus |
| [`ONT`](./ont.md) | Oxford Nanopore | minimap2 (`lr:hq`) | DeepVariant `ONT_R104` + GLnexus, WhatsHap phasing |
| [`PACBIO`](./pacbio.md) | PacBio HiFi | pbmm2 | DeepVariant `PACBIO` + GLnexus, HiPhase |
| [`RNA`](./rna.md) | Bulk RNA-seq (DiagnosticRNASeq) | STAR, kallisto | GATK HaplotypeCaller |
| [`POST_PROCESS`](./post_process.md) | MultiQC, STRling, VEP, Calypso | — | — |
| [`MOSAIC`](./mosaic.md) | Stats and uploads to Mosaic | — | — |
| [`SV`](./sv.md) | smoove + Manta on existing CRAMs | — | — |
| [`JGT`](./jgt.md) | GLnexus on existing gVCFs | — | — |
| [`CALYPSO`](./calypso.md) | Calypso on the newest joint VCF | — | — |

## How a project reaches an entry

Projects are created and managed in Mosaic; see [Project setup](/docs/UCGD-Projects/setup) for the whole path. Once a project is submitted, `UCGDPipeline` routes it by scope of work:

| Scope of work | Queue | Entry run |
|---------------|-------|-----------|
| `VAR`, `DGN` | `VAR` | `VAR` (dispatches to ONT/PacBio by `sequence_design`) |
| `JGT` | `JGT` | `JGT` |
| `RNA` | `RNA` | `RNA` |
| `VRC` | `VRC` | VCF uploads only; there is no `VRC` entry in `ucgd_main.nf` |

After a successful run the project moves to the `MOSAIC` queue, then `POST_PROCESS`, then `complete_projects`.

Every launch uses the same command shape:

```
nextflow -log <QUEUE>.log run <project>/Scratch/nextflow/ucgd_main.nf \
  -c project.config -params-file ucgd_post_params.yaml \
  -entry <QUEUE> --sequence_design <VAR|ONT|PACBIO> \
  -with-trace UCGD_<QUEUE>_Trace_Report.txt -with-report <QUEUE>_project_report.html \
  -profile <standard|rna> -resume
```

The profile is `rna` for the RNA queue and `standard` for everything else. Because `-resume` is always set, relaunching a failed project restarts from the last cached step. Each project runs from its own `Scratch/nextflow/` folder, which links to the production pipeline code.

## Profiles

| Profile | Used for | Key settings |
|---------|----------|--------------|
| `standard` | All DNA work | Slurm, `errorStrategy retry` (5 retries), `bash -euo pipefail`, whole-node jobs (`--exclusive --mem=0`). |
| `rna` | RNA queue | Slurm, 10 retries, `module load ucgd_modules` for every task, pinned Seqera images, binds `$TMPDIR`. |
| `rna_control_cohort_prep` | With `rna` | Builds a control cohort instead of a diagnostic analysis. |

## Release notes

### 4.30.152 (December 2026)

* **New entries:** `ONT`, `PACBIO` and `CALYPSO` join `VAR`, `DGN`, `RNA`, `POST_PROCESS`, `SV`, `JGT` and `MOSAIC`. `VAR` now dispatches to ONT or PacBio processing based on `sequence_design`.
* **ONT:** minimap2 uses the `lr:hq` preset to match the new index; per-chromosome WhatsHap phasing and haplotagging; Sniffles2, modkit and Straglr added.
* **RNA:** new DiagnosticRNASeq-based workflow with selectable control cohorts (`--control_cohort`), HPO-based gene ranking and a control-cohort build profile. `RNA_ALIGNSTATS` publish path fixed; FastQC output now lands inside the run folder.
* **FastQforward:** new `--fqf_mode` (`module`, the default, or `container`) for `FASTQ2BAM`; `BAM2GVCF` runs from the `srynobio/fastqforward:deepvariant` image (DeepVariant 1.6.1, CPU) with a FIPS workaround for Redwood nodes. See [FastQforward run mode](./var.md#fastqforward-run-mode).
* **Stall watchdog:** every FastQforward step runs under `scripts/fqf_watchdog.sh`, which kills a run with no progress for `fqf_stall_minutes` (default 45) so Nextflow retries.
* **Known gap:** `ucgd.master.config` still reports version `4.26.134`.

### 4.x (2024)

* Mosaic replaced REDCap as the point of project creation and management, with AWS API Gateway, Lambda and SQS driving project state. See [Project setup](/docs/UCGD-Projects/setup).

### 3.x (2023)

* Processing moved to DeepVariant and GLnexus; Sentieon and NeoSeq processing were archived.
* Migration to Nextflow DSL2, processing based on UCGD scope of work, GRCh38 as the only reference, and all Nextflow work kept in the project's `Scratch` folder.
