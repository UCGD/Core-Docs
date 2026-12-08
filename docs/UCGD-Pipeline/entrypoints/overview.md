---
sidebar_position: 0
title: Overview
slug: /UCGD-Pipeline/entrypoints
---

# Entry workflows

Current pipeline version: **`4.30.152`**, with updates through December 8, 2026.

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

RNA projects also get `--control_cohort <value>` from the Mosaic attribute **RNA control cohort**, and are not launched until it is set. If **Prior WGS project** is set, they also get `--genomic_vcf_path` pointing at that project's newest joint VCF. The profile is `rna` for the RNA queue and `standard` for everything else. Because `-resume` is always set, relaunching a failed project restarts from the last cached step. Each project runs from its own `Scratch/nextflow/` folder, which links to the production pipeline code.

## Profiles

| Profile | Used for | Key settings |
|---------|----------|--------------|
| `standard` | All DNA work | Slurm, `errorStrategy retry` (5 retries), `bash -euo pipefail`, whole-node jobs (`--exclusive --mem=0`). |
| `rna` | RNA queue | Slurm, 10 retries, `module load ucgd_modules` for every task, pinned Seqera images, binds `$TMPDIR`. |
| `rna_control_cohort_prep` | With `rna` | Builds a control cohort instead of a diagnostic analysis. |

## Containers

Every container image the pipeline runs is pinned by version tag or digest; no `:latest` tags remain (the FastQforward images are the one exception). The pipeline repository's `containers/` folder holds:

| File | What it is |
|------|------------|
| `images.yml` | Every image the pipeline uses, where it comes from and its recipe. Kept in step with the `container =` lines in `ucgd.master.config`. |
| `build.sh` | Builds, tags and pushes `containers/<tool>/Dockerfile` as `<tool>:<VERSION>-<BUILD>`. It never overwrites a pushed tag and records each digest. |
| `<tool>/Dockerfile` | One recipe per UCGD image. |

Images come from, in order of preference:

| Source | Tools |
|--------|-------|
| **Official images** from the tool's developers | GLnexus (`ghcr.io/dnanexus-rnd/glnexus:v1.4.1`), MultiQC (`multiqc/multiqc:v1.33`), smoove (`brentp/smoove:v0.2.6`) |
| **BioContainers** (`quay.io/biocontainers`) for single tools | alignstats 0.10, bcftools 1.18, fastp 0.23.4, fastplong 0.2.2, goleft 0.2.4, kallisto 0.45.0, mosdepth 0.3.3, peddy 0.4.8, samtools 1.15.1, Straglr 1.5.1 |
| **UCGD recipes** where a step needs several tools or no image exists | cramino, Manta, modkit, mosaic, Sniffles2, WhatsHap — pinned by digest until rebuilt with `build.sh` |
| **Vendor images** | PacBio's `quay.io/pacbio/*`, Seqera Wave images for the RNA steps, and Frameshift's `mosaic-public-utils` (pinned by digest) |

To release a new image: bump `ARG VERSION` (or `ARG BUILD`) in its Dockerfile, run `containers/build.sh <tool>`, copy the printed tag and digest into `images.yml` and `ucgd.master.config`, then test the step before merging. See `containers/README.md` in the pipeline repository.

## Release notes

### December 8, 2026

* **RNA, Prior WGS project:** a new optional Mosaic attribute. Set it to an earlier WGS project's Mosaic ID and the RNA run uses that project's DNA variant calls for allelic imbalance instead of calling variants from the RNA. See [Prior WGS project](./rna.md#prior-wgs-project).
* **RNA, OUTRIDER:** FPKM gene filter, all-genes, candidate-genes and outlier-burden tables; `strand` defaults to `reversestrand` and is checked for every sample and control; `run_info.txt` records each run.
* **RNA:** faster HaplotypeCaller using every core on the node and GATK's RNA-seq settings. See [RNA](./rna.md#changes-in-december).
* **ONT:** Straglr always runs; the run stops at start-up if its loci BED is missing.

### December 5–7, 2026

* **RNA:** results go to a fixed `RNASeq/Analysis/` folder grouped by analysis; published alignments are CRAM; the control cohort comes from the required Mosaic attribute **RNA control cohort**, and the run stops early if it is missing or empty; RNA alignstats removed; kallisto accepts single-end reads. See [RNA](./rna.md#changes-in-december).
* **Lossless check:** short reads only. A failure is retried 3 times, then stops the run, and only BAMs that pass become CRAMs. ONT and PacBio no longer run it. `src/utils/lossless_audit.py` audits existing CRAMs.
* **QC:** PacBio read QC uses fastplong instead of fastp; `bcftools stats` reports per-sample counts; peddy and goleft retry twice, then skip, and skips are listed in the MultiQC report.
* **MultiQC:** UCGD custom content, a failed/skipped steps table, software versions and pass/warn/fail General Statistics; the DNA and RNA reports are registered as Mosaic project files (`--mosaic_upload_multiqc`). See [MultiQC report](./post_process.md#multiqc-report).
* **Containers:** every image pinned; recipes moved to `containers/` with `build.sh` and `images.yml`. See [Containers](#containers).

### 4.30.152 (December 2–4, 2026)

* **New entries:** `ONT`, `PACBIO` and `CALYPSO` join `VAR`, `DGN`, `RNA`, `POST_PROCESS`, `SV`, `JGT` and `MOSAIC`. `VAR` now dispatches to ONT or PacBio processing based on `sequence_design`.
* **ONT:** minimap2 uses the `lr:hq` preset to match the new index; per-chromosome WhatsHap phasing and haplotagging; Sniffles2, modkit and Straglr added. Straglr runs on every ONT project at the STRchive disease loci.
* **RNA:** new DiagnosticRNASeq-based workflow with selectable control cohorts (`--control_cohort`), HPO-based gene ranking and a control-cohort build profile. `RNA_ALIGNSTATS` publish path fixed; FastQC output now lands inside the run folder.
* **FastQforward:** new `--fqf_mode` (`module`, the default, or `container`) for `FASTQ2BAM`; `BAM2GVCF` runs from the `srynobio/fastqforward:deepvariant` image (DeepVariant 1.6.1, CPU) with a FIPS workaround for Redwood nodes. See [FastQforward run mode](./var.md#fastqforward-run-mode).
* **Stall watchdog:** every FastQforward step runs under `scripts/fqf_watchdog.sh`, which kills a run with no progress for `fqf_stall_minutes` (default 45) so Nextflow retries.
* **Known gap:** `ucgd.master.config` still reports version `4.26.134`.

### 4.x (2024)

* Mosaic replaced REDCap as the point of project creation and management, with AWS API Gateway, Lambda and SQS driving project state. See [Project setup](/docs/UCGD-Projects/setup).

### 3.x (2023)

* Processing moved to DeepVariant and GLnexus; Sentieon and NeoSeq processing were archived.
* Migration to Nextflow DSL2, processing based on UCGD scope of work, GRCh38 as the only reference, and all Nextflow work kept in the project's `Scratch` folder.
