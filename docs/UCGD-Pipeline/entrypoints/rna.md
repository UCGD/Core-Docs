---
sidebar_position: 5
title: RNA
---

# `-entry RNA`

:::tip Interactive view
See [`RNA` in the Pipeline explorer](/pipeline#RNA) for a clickable step diagram and launch-command builder.
:::

Bulk RNA-seq (`RNA_PROCESS`). `rna.nf` runs the DiagnosticRNASeq analysis (`RNA_DIAGNOSTIC`) and the UCGD QC/reporting steps side by side. It always runs with `-profile rna`.

## Steps

**Resources** (`LOAD_RESOURCES`): `ParseSourceFile` turns the source file into a reads list; the genome FASTA is indexed, a GATK dictionary is built, and the STAR index is used (or built if `Genome` is missing); the chosen control cohort and HPO files are loaded.

**Preprocessing**: `TrimFastQ` (Trim Galore) when `trim_reads` is true, otherwise `RunFastQC` → `RunSTAR` → `SortBam` → `IndexBam` → `MergeCounts` + `SubsetGeneCountsControls` → `MakeIgvSjBed` and `BamToBW`.

**Aberrant splicing**: `BamToJunc` → `SubsetJuncControls` → `IntronClustering` → `LeafcutterMD` → `ParseLeafcutter`, plus `Spot` (SPOT splicing outliers).

**Aberrant expression**: `Outrider` → `ParseOutrider` → `*_aberrant_expression.tsv.gz`.

**RNA variant calling**: `SplitNCigarReads` → `ReplaceReadGroup` → `MarkDuplicates` → `HaplotypeCaller` → `CombineGVCFs` → `GenotypeGVCF` → `*_gatk_unfilt.vcf.gz`.

**Allelic imbalance**: uses `genomic_vcf_path` if it exists, otherwise the RNA VCF → `AseCounter` → `AseAnalysisPython` → `*_ase_{snp,gene}_stats.tsv.gz`.

**Candidate genes**: `ToolsIntegration` → `*_gene_ranks.tsv.gz`; with `target_hpo_terms_path`, `HpoInterpolation` re-ranks by HPO match.

**UCGD QC and reporting**: `QC_RNA` (fastp, alignstats, RNA-SeQC 2.4.2 on the STAR BAMs), `KALLISTO` (`--bias -b 100 --genomebam`), and `RNA_MULTIQC` → `<project>.RNA.multiqc.report.html`.

## Launch

```
nextflow run ucgd_main.nf -c project.config -entry RNA -profile rna \
  --control_cohort whole_blood_local -resume
```

With patient HPO terms:

```
nextflow run ucgd_main.nf -c project.config -entry RNA -profile rna \
  --control_cohort fibroblasts_gtex \
  --target_hpo_terms_path /path/to/hpo_terms.txt -resume
```

**Build a control cohort** instead of running a diagnostic analysis: `-entry RNA -profile rna,rna_control_cohort_prep`. This runs only the resources, preprocessing and splicing steps to produce counts and junction files.

## Key parameters

| Param | Default | Meaning |
| --- | --- | --- |
| `control_cohort` | — | `whole_blood_local`, `whole_blood_gtex`, `fibroblasts_local`, `fibroblasts_gtex` or `muscle_sra`. Match the project's tissue. |
| `rna_data_dir` | `/scratch/ucgd/lustre-core/common/data/DiagnosticRNASeq` | Shared control cohorts, HPO files and LeafCutter image. |
| `target_hpo_terms_path` | unset | Patient HPO terms for gene ranking. |
| `genomic_vcf_path` | unset | DNA VCF for allelic imbalance; falls back to the RNA VCF. |
| `tissue_type` | `wholeblood` | Used in the results folder name. |
| `trim_reads`, `trimgalore_params` | `true`, `--length 15` | Trim before STAR. |
| `strand` | `unstranded` | STAR `ReadsPerGene` column. |
| `outrider_ctrls_max`, `leafcutter_ctrls_max` | `150`, `50` | Maximum controls selected. |
| `pval_threshold` | `0.05` | Adjusted p-value cut-off. |

## Outputs

Analysis results are copied to `UCGD/GRCh38/RNASeq/analysis_<tissue>_<timestamp>/`:

`0_resources`, `0_qc` (FastQC/Trim Galore, STAR logs, control selection), `1_bam` (BAMs, bigWigs, SJ BEDs), `2_gene_counts`, `3_junc`, `4_intron_clusters`, `5_outrider`, `5_leafcutter_md`, `5_spot`, `5_vcf`, `5_allelic_imbalance`, `6_data_integration`.

UCGD QC goes to `UCGD/GRCh38/RNASeq/Reports/` (fastp, alignstats, RNA-SeQC, kallisto, MultiQC) and `RNASeq/Data/`.

## Changes in this update

- `RNA_ALIGNSTATS` now publishes to `params.rnaseq_alignstats`; previously it failed with an undefined variable.
- FastQC output is now written inside the run folder: `analysis_<tissue>_<timestamp>/0_qc/...` rather than `0_qc/analysis_<tissue>_<timestamp>/...`.
- The RNA workflow uses the shared DiagnosticRNASeq data and a selectable control cohort (`--control_cohort`).
- `LeafcutterMD` uses `DiagnosticRNASeq/singularity/leafcutter.sif` (needs the CRAN package TailRank); the LeafCutter image was rebuilt to fix SPOT.

## Notes

- The `rna` profile uses `maxRetries = 10`, loads `ucgd_modules` for every task and binds `$TMPDIR`. `kallisto` gets a full node.
- RNA runs do not yet write `ucgd_versions.yml`.
