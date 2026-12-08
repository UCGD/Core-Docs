---
sidebar_position: 1
title: VAR
---

# `-entry VAR`

:::tip Interactive view
See [`VAR` in the Pipeline explorer](/pipeline#VAR) for a clickable step diagram and launch-command builder.
:::

Standard variant calling. `VAR` is the entry `UCGDPipeline` launches for every DNA project on the `VAR` queue (scopes of work `VAR` and `DGN`), including ONT and PacBio projects.

## What it does

`VAR` reads `--source_file` and dispatches on `--sequence_design`:

| `sequence_design` | Workflow run | See |
| --- | --- | --- |
| `ONT` | `ONT_PROCESS` | [ONT](./ont) |
| `PACBIO` | `PACBIO_PROCESS` | [PACBIO](./pacbio) |
| anything else (`WGS`, `WES`, ...) | `VAR_PROCESS` (short reads) | below |

## Short-read steps (`VAR_PROCESS`)

1. **Input preprocessing** (`INPUT_PREPROCESS`): `CHECK_SOURCE_FILE` validates the source file and stops the run on error; `RUN_ANATOMIZE` writes `all_path_input.txt`; `ALL_PREP` writes one `.align` file per sample (`Files=<fastqs>;RG=<read group>`).
2. **FASTQ QC** (`QC_FASTQ`): `fastp --thread 10`. QC only; trimmed reads are not used downstream.
3. **Alignment** (`FASTQ2BAM`, `fqf` label, 4 nodes × 24 ranks): `FastQforward.pl fastq2bam -bwa2 -ref <reference_masked> -<pcrLibrary> -hyperthread -align_seed <align_seed>`. See [FastQforward run mode](#fastqforward-run-mode) below.
4. **Lossless check and CRAM**: `LOSSLESS_VALIDATE` (`lossless_validator2.pl -qual -id`) compares each BAM with its FASTQs. A failure is retried 3 times (4 attempts), then stops the run. Only BAMs that pass go to `CRAMER` (`samtools view -C`) → `PolishedCrams`. The check runs for short reads only; ONT and PacBio skip it. To audit CRAMs made before this change, use `src/utils/lossless_audit.py`.
5. **CRAM QC** (`QC_CRAM`): `ALIGNSTATS` per CRAM and `GOLEFT_INDEXCOV` across all CRAMs, published to `Reports/goleft`. goleft is retried twice, then skipped; a skip is listed in the MultiQC report's "Failed or skipped steps" table.
6. **Per-sample variant calling** (`BAM2GVCF`): FastQforward + DeepVariant 1.6.1 (CPU) from the `srynobio/fastqforward:deepvariant` image. Model is `WES` for `WES`, otherwise `WGS`.
7. **Joint genotyping** (`GLNEXUS`): `glnexus_cli` on all gVCFs, then `bcftools +fill-tags` → `<project>_<epoch>.unannotated.vcf.gz`.
8. **VCF QC** (`QC_VCF`): `MAKE_PEDFILE`, `PEDDY` (retried twice, then skipped and listed in the MultiQC report), `FINAL_STATS` (`bcftools stats -s -` for per-sample counts).
9. **Structural variants** (`SV_PROCESS`): smoove call/merge/genotype/paste/annotate and Manta per sample. Same steps as [SV](./sv).

BAMs feed DeepVariant while CRAMs feed QC and SV calling, so the two branches run side by side.

## FastQforward run mode

As of the December 2026 update, `FASTQ2BAM` has two run modes set by `--fqf_mode`:

| `fqf_mode` | Behaviour |
| --- | --- |
| `module` (default) | The original production command: `ibrun FastQforward.pl` from the `fastqforward/master-dev` module on the `fqf` label. |
| `container` | Runs FastQforward from the `srynobio/fastqforward:perl` image (`fqf_container`), copied to node-local `$TMPDIR` on every node. |

The default went back to `module` because container runs aligned normally and then sat idle after the last alignment, so every retry repeated the stall.

Every FastQforward step (`FASTQ2BAM` and `BAM2GVCF`) now runs under a **stall watchdog** (`scripts/fqf_watchdog.sh`). If a run shows no progress (no `.command.err` growth, no work-dir changes and too little CPU) for `fqf_stall_minutes` (default 45), the watchdog kills it and exits 75 so Nextflow retries. If the watchdog script is missing, the step still runs, without it, and logs a warning.

## Launch

```
nextflow run ucgd_main.nf -c project.config -params-file ucgd_post_params.yaml \
  -entry VAR --sequence_design WGS \
  -profile standard -resume
```

## Key parameters

| Param | Default | Meaning |
| --- | --- | --- |
| `source_file` | `External/source_files_ids.txt` | One line per input file: `<sample><TAB><path>`. Required. |
| `sequence_design` | `WGS` | Picks the workflow and DeepVariant model. |
| `fqf_mode` | `module` | `module` or `container` (see above). |
| `fqf_stall_minutes` | `45` | Watchdog stall limit for FastQforward steps. |
| `fqf_stall_min_cores` | `null` | CPU cores that count as real work; `null` = max(4, 0.05 × ranks). |
| `fqf_repull` | `false` | Re-pull the FastQforward images after pushing a new one. |
| `pcrLibrary`, `align_seed` | from `project.config` | `pcr`/`nopcr`; seed 26 for saliva, else 19. |

## Outputs

| Folder | Contents |
| --- | --- |
| `UCGD/GRCh38/Data/PolishedCrams` | `<sample>.cram` + `.crai` |
| `UCGD/GRCh38/VCF/GVCFs` | `<sample>.g.vcf.gz` + `.tbi` |
| `UCGD/GRCh38/VCF/Complete` | `<project>_<epoch>.unannotated.vcf.gz` |
| `UCGD/GRCh38/VCF/Smoove`, `VCF/Manta` | SV VCFs |
| `UCGD/GRCh38/Reports/*` | fastp, alignstats, goleft, peddy, stats, `<project>.ped` |

## Troubleshooting

- `FASTQ2BAM` slow or idle: run `scripts/fqf_check.sh <jobid>` and look for the `[FASTQ2BAM] mode=` line in `.command.err`. `scripts/fqf_debug.sh` takes a snapshot of a stuck job.
- Repeated watchdog kills (exit 75): read `.command.err` in the task's work folder before resubmitting.
- Short-read runs currently get `--sequence_design VAR` from `UCGDPipeline`, so exomes are called with the WGS model until the real design is passed.
