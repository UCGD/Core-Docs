---
sidebar_position: 5
title: RNA
---

# `-entry RNA`

:::tip Interactive view
See [`RNA` in the Pipeline explorer](/pipeline#RNA) for a clickable step diagram and launch-command builder.
:::

Bulk RNA-seq (`RNA_PROCESS`). `rna.nf` runs the DiagnosticRNASeq analysis (`RNA_DIAGNOSTIC`) and the UCGD QC/reporting steps side by side. It always runs with `-profile rna`.

## Control cohort

OUTRIDER and LeafCutterMD compare each sample against a **control cohort**, so every RNA run needs one.

- **Where it comes from:** the Mosaic project attribute **RNA control cohort**, which is required on the RNA attribute form. `UCGDPipeline` reads it and launches the run with `--control_cohort <value>`.
- **If it is not set:** the project is not launched. The reason is logged and posted to the UCGD notification channel, and the project stays out of the processing queue until the attribute is set and the project is resubmitted.
- **What the value means:** the name of a folder under `DiagnosticRNASeq/control_cohort/`. The Mosaic value must match the folder name exactly. The available cohorts are described [below](#available-control-cohorts).
- **Check before the run starts:** the workflow stops at once if that folder is missing or has no `*_ReadsPerGene.out.tab` (gene counts) or `*.junc` (junctions) files, so OUTRIDER and LeafCutter never run without controls. The check is skipped when building a control cohort.

### Available control cohorts

Each name is **tissue** + **source**. The tissue must match the patient samples, because gene expression and splicing differ widely between tissues; comparing blood against fibroblast controls would flag tissue differences as outliers.

| Value | Tissue | Source | Controls |
|-------|--------|--------|----------|
| `whole_blood_local` | Whole blood | **Local**: sequenced in-house at UCGD | 143 |
| `whole_blood_gtex` | Whole blood | **GTEx**: the public Genotype-Tissue Expression project | about 453 |
| `fibroblasts_local` | Cultured skin fibroblasts | **Local**: sequenced in-house at UCGD | 36 |
| `fibroblasts_gtex` | Cultured skin fibroblasts | **GTEx** | about 304 |
| `muscle_sra` | Skeletal muscle | **SRA**: public samples from NCBI's Sequence Read Archive | about 35 |

The sources differ in how closely they match a UCGD sample:

- **Local** cohorts were prepared and sequenced like the patient samples, so they share library preparation and sequencing effects and are the closest match. They are smaller than the GTEx cohorts.
- **GTEx** cohorts are much larger but come from another lab's protocols, so technical differences can add some noise to the outlier calls.
- **SRA** is the only option for muscle; the samples come from public studies.

As a rule, use the local cohort for a tissue when one exists, and the GTEx cohort when a larger reference is needed. `whole_blood_local` is the default for runs launched by hand without `--control_cohort`.

**How controls are used.** The pipeline doesn't use every control in the cohort. For each run it selects the controls most similar to the patient samples (by principal component analysis of gene counts for OUTRIDER, and of splice junctions for LeafCutterMD), up to `outrider_ctrls_max` (150) and `leafcutter_ctrls_max` (50), counting only genes and junctions with at least 50 supporting reads. The selection is saved in `Analysis/preprocessing/qc/control_selection/`.

Each cohort folder holds per-sample gene counts (`gene_counts/*_ReadsPerGene.out.tab`) and splice junctions (`junc_files/*.junc`). To add a new cohort, build it with `-profile rna,rna_control_cohort_prep` and make sure the Mosaic **RNA control cohort** attribute accepts its exact folder name.

## Prior WGS project

By default the RNA run calls variants from the RNA itself with GATK, and uses them for allelic imbalance. If the same individuals already have a processed WGS project, the run can use that project's DNA variant calls instead.

- **How to set it:** fill in the Mosaic project attribute **Prior WGS project** with the Mosaic project ID of the earlier WGS project, for example `12345` (numbers only). It is optional; leave it blank to call variants from the RNA with GATK.
- **Which VCF is used:** `UCGDPipeline` reads the WGS project's data path and picks its newest joint VCF, `VCF/Complete/<project>_<epoch>.unannotated.vcf.gz`, then launches the run with `--genomic_vcf_path <that VCF>`. An existing `.tbi` next to it is reused.
- **What changes in the run:**
    - GATK genotyping on the RNA (HaplotypeCaller, CombineGVCFs, GenotypeGVCFs) is skipped. SplitNCigarReads and MarkDuplicates still run, because allelic imbalance needs their alignments.
    - `CheckGenomicVcf` checks the DNA VCF first and writes `preprocessing/qc/genomic_vcf_check.txt`.
    - Allelic imbalance uses the DNA calls, dropping FILTERed records such as DeepVariant `RefCall`.
- **Sample IDs must match:** every RNA sample must be in the DNA VCF under the same sample ID. If any are missing, or no contig names match the reference, the run stops and names the missing samples.
- **If the value can't be used** (not a number, the WGS project has no data path or no `VCF/Complete` folder, or no `*.unannotated.vcf.gz` is found), the project is not launched. The reason is logged and posted to the UCGD notification channel; fix or clear **Prior WGS project** in Mosaic and resubmit.

## Steps

**Resources** (`LOAD_RESOURCES`): `ParseSourceFile` turns the source file into a reads list; the genome FASTA is indexed, a GATK dictionary is built, and the STAR index is used (or built if `Genome` is missing); the control cohort and HPO files are loaded. These reference files are inputs, so they are no longer copied into the run folder.

**Preprocessing**: `TrimFastQ` (Trim Galore) when `trim_reads` is true, otherwise `RunFastQC` → `RunSTAR` → `SortBam` → `IndexBam` → `MergeCounts` + `SubsetGeneCountsControls` → `MakeIgvSjBed` and `BamToBW`.

**Strand check**: `MergeCounts` checks every patient and control `ReadsPerGene` file against the expected strandedness, `strand` (default `reversestrand`, which matches the in-house libraries and `whole_blood_local`). A mismatch stops the run, and the result is written to `preprocessing/qc/strand_check.tsv`. Set `--strand` if a project's libraries differ.

**Aberrant splicing**: `BamToJunc` → `SubsetJuncControls` → `IntronClustering` → `LeafcutterMD` → `ParseLeafcutter`, plus `Spot` (SPOT splicing outliers).

### Aberrant expression (OUTRIDER)

`Outrider` → `ParseOutrider` → `*_aberrant_expression.tsv.gz`.

- **Gene filter:** only genes with FPKM above `outrider_fpkm_cutoff` (default `1`) are tested, using gene lengths from the GTF. This replaces the old minimum-count filter.
- **All genes:** `outrider_all_genes_samples.tsv.gz` holds every tested gene for every sample.
- **Candidate genes:** with `--candidate_genes_path` (one Ensembl ID or gene symbol per line, for example genes from DNA review), `outrider_candidates.tsv` lists those genes first and marks each as tested or not tested.
- **Outlier burden:** `outrider_outlier_burden.tsv` flags samples with an unusually high number of outliers (more than the median + 3 × IQR, and at least 10). It is a flag for review only; no sample is removed.
- R warnings are logged instead of failing the step, and `outrider_sessionInfo.txt` records the R package versions.


**RNA variant calling** (skipped when a [Prior WGS project](#prior-wgs-project) is set, except SplitNCigarReads and MarkDuplicates): `SplitNCigarReads` → `ReplaceReadGroup` → `MarkDuplicates` → `HaplotypeCaller` → `CombineGVCFs` → `GenotypeGVCF` → `*_gatk_unfilt.vcf.gz`. HaplotypeCaller uses GATK's RNA-seq best-practice settings (`--dont-use-soft-clipped-bases`, `--standard-min-confidence-threshold-for-calling 20`) and every core on the node for the pair-HMM (`--native-pair-hmm-threads`).

**Allelic imbalance**: uses the prior WGS VCF (`genomic_vcf_path`) when set, after `CheckGenomicVcf`, otherwise the RNA VCF → `SelectVariants` (drops FILTERed calls) → `AseCounter` → `AseAnalysisPython` → `*_ase_{snp,gene}_stats.tsv.gz`.

**Candidate genes**: `ToolsIntegration` → `*_gene_ranks.tsv.gz`; with `target_hpo_terms_path`, `HpoInterpolation` re-ranks by HPO match.

### UCGD QC and reporting

1. `QC_RNA`: fastp and RNA-SeQC 2.4.2 on the STAR BAMs. RNA alignstats was removed: it used the DNA target regions and MultiQC couldn't read it; RNA-SeQC covers RNA alignment QC.
2. `KALLISTO`: `kallisto quant --bias -b 100 --genomebam` for paired-end reads, or `--single -l 200 -s 20` for single-end reads. Its log is saved for MultiQC.
3. `RNA_MULTIQC`: waits until OUTRIDER, fastp, RNA-SeQC and kallisto have all finished, then scans `RNASeq/Reports` and the run folder's `preprocessing/qc` (FastQC, Trim Galore, STAR) → `<project>.RNA.multiqc.report.html`.
4. `MULTIQC_TO_MOSAIC`: registers the report as a Mosaic project file (turn off with `--mosaic_upload_multiqc false`). Retried twice, then skipped.

### Alignments are stored as CRAM

Every alignment the run publishes is converted with `samtools` to CRAM + `.crai` (new `BAM_TO_CRAM` step). The CRAM is reference-based when the BAM's contigs match the genome FASTA, and self-contained otherwise, and the step fails unless the CRAM reads back with the same record count as the BAM. BAMs stay in Nextflow's `work/` folder for steps that need them (RNA-SeQC, deepTools).

The one exception is kallisto's pseudoalignment BAM: kallisto writes mapped reads at position 0, which CRAM cannot store, so it is kept as BAM (+ `.bai`).

## Launch

`UCGDPipeline` launches RNA projects with the cohort from Mosaic, plus `--genomic_vcf_path` when **Prior WGS project** is set. To run by hand:

```
nextflow run ucgd_main.nf -c project.config -entry RNA -profile rna \
  --control_cohort whole_blood_local -resume
```

With a prior WGS VCF:

```
nextflow run ucgd_main.nf -c project.config -entry RNA -profile rna \
  --control_cohort whole_blood_local \
  --genomic_vcf_path /path/to/<project>_<epoch>.unannotated.vcf.gz -resume
```

With patient HPO terms:

```
nextflow run ucgd_main.nf -c project.config -entry RNA -profile rna \
  --control_cohort fibroblasts_gtex \
  --target_hpo_terms_path /path/to/hpo_terms.txt -resume
```

**Build a control cohort** instead of running a diagnostic analysis: `-entry RNA -profile rna,rna_control_cohort_prep`. This runs only the resources, preprocessing and splicing steps to produce counts and junction files, and publishes no alignments.

## Key parameters

| Param | Default | Meaning |
| --- | --- | --- |
| `control_cohort` | from Mosaic | Folder under `DiagnosticRNASeq/control_cohort/`. See [Control cohort](#control-cohort). |
| `rna_data_dir` | `/scratch/ucgd/lustre-core/common/data/DiagnosticRNASeq` | Shared control cohorts, HPO files and LeafCutter image. |
| `main_output_dir` | `Analysis` | Run folder under `RNASeq/`. Fixed, so a rerun writes into the same folder. |
| `target_hpo_terms_path` | unset | Patient HPO terms for gene ranking. |
| `genomic_vcf_path` | from Mosaic, or unset | Prior WGS joint VCF, set from **Prior WGS project**. When set, RNA genotyping is skipped; a missing path or a file that isn't `.vcf.gz` stops the run. Unset = call variants from the RNA. |
| `candidate_genes_path` | unset | Genes to list first in `outrider_candidates.tsv`, one Ensembl ID or symbol per line. |
| `outrider_fpkm_cutoff` | `1` | OUTRIDER tests genes with FPKM above this. |
| `mosaic_upload_multiqc` | `true` | Register the RNA MultiQC report as a Mosaic project file. |
| `trim_reads`, `trimgalore_params` | `true`, `--length 15` | Trim before STAR. |
| `strand` | `reversestrand` | Library strandedness: `unstranded`, `stranded` or `reversestrand`. Every sample and control is checked against it. |
| `outrider_ctrls_max`, `leafcutter_ctrls_max` | `150`, `50` | Maximum controls selected. |
| `pval_threshold` | `0.05` | Adjusted p-value cut-off. |

## Outputs

Analysis results are copied to `UCGD/GRCh38/RNASeq/Analysis/`, grouped by analysis:

```
Analysis/
├── run_info.txt             commit, parameters, cohort, controls, references, containers
├── preprocessing/
│   ├── inputs/              reads list
│   ├── alignment/           *_Aligned.sortedByCoord.out.cram, *_cigarfixed.cram, *_mrkdup.cram (+ .crai)
│   ├── gene_counts/
│   ├── junctions/
│   └── qc/                  fastqc, trimgalore, star, bigwig, splice_junction_bed,
│                            duplication_metrics, control_selection/{outrider,leafcutter},
│                            strand_check.tsv, genomic_vcf_check.txt (prior WGS only)
├── aberrant_expression/
│   └── outrider/           *_aberrant_expression.tsv.gz, outrider_all_genes_samples.tsv.gz,
│                            outrider_candidates.tsv, outrider_outlier_burden.tsv
├── aberrant_splicing/
│   ├── intron_clusters/
│   ├── leafcuttermd/
│   └── spot/
├── allelic_imbalance/
│   ├── rna_variants/        (not written when a prior WGS VCF is used)
│   └── ase/
└── candidate_genes/         *_gene_ranks.tsv.gz, *_gene_ranks_with_hpo-*.tsv.gz
```

UCGD QC goes to `UCGD/GRCh38/RNASeq/Reports/` (fastp, RNA-SeQC, kallisto with its log, and `<project>.RNA.multiqc.report.html`). kallisto quantifications and its pseudoalignment BAM go to `RNASeq/Data/Kallisto/`.

## Changes in December

**December 8**

- **Prior WGS project:** a new optional Mosaic attribute. When set, the run uses that WGS project's newest joint VCF for allelic imbalance and skips RNA genotyping; sample IDs are checked first. See [Prior WGS project](#prior-wgs-project).
- **OUTRIDER:** genes filtered by FPKM (`outrider_fpkm_cutoff`, default 1) instead of a minimum count; new all-genes, candidate-genes and outlier-burden tables.
- **Strand check:** `strand` now defaults to `reversestrand`, and the run stops if any sample or control has a different strandedness.
- **Run record:** `run_info.txt` in `Analysis/` lists the pipeline commit, parameters, cohort, selected controls, references and containers.
- HaplotypeCaller is faster: it uses every core on the node for the pair-HMM and GATK's RNA-seq settings (soft-clipped bases ignored, calling confidence 20).

**December 5–7**

- Results go to a fixed `Analysis/` folder grouped by analysis, replacing the numbered `analysis_<tissue>_<timestamp>/` folders that were created on every launch.
- Published alignments are CRAM instead of BAM (kallisto's pseudoalignment BAM excepted).
- The control cohort comes from the required Mosaic attribute **RNA control cohort**; the run stops early if the cohort is missing or empty.
- RNA alignstats removed; kallisto now accepts single-end reads and saves its log; RNA MultiQC waits for every QC step and is uploaded to Mosaic.
- Project build-out no longer creates the unused `RNASeq/Data/StarBams` and `RNASeq/Reports/{leafcutter,outrider,star}` folders.

**December 4**

- `RNA_ALIGNSTATS` publish path fixed (the step was later removed).
- The workflow uses the shared DiagnosticRNASeq data and selectable control cohorts; `LeafcutterMD` uses `DiagnosticRNASeq/singularity/leafcutter.sif`, rebuilt to fix SPOT.

## Notes

- The `rna` profile uses `maxRetries = 10`, loads `ucgd_modules` for every task and binds `$TMPDIR`. `kallisto` gets a full node.
- RNA runs do not yet write `ucgd_versions.yml`.
