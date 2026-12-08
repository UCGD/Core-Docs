---
sidebar_position: 2
title: DGN
---

# `-entry DGN`

:::tip Interactive view
See [`DGN` in the Pipeline explorer](/pipeline#DGN) for a clickable step diagram and launch-command builder.
:::

Diagnostic processing. `DGN` always runs the short-read workflow (`VAR_PROCESS`), whatever `sequence_design` is set to. Use it when a project must go through the standard short-read path without dispatching to ONT or PacBio.

## What it does

The steps are the same as the short-read path of [VAR](./var):

input preprocess → fastp QC → FastQforward alignment → lossless check (stops the run on failure) + CRAM → alignstats + goleft → DeepVariant gVCF → GLnexus → peddy + bcftools stats → SV calling (smoove + Manta).

The FastQforward changes in this update (`--fqf_mode`, the stall watchdog) apply here too. See [FastQforward run mode](./var#fastqforward-run-mode).

## Launch

```
nextflow run ucgd_main.nf -c project.config -params-file ucgd_post_params.yaml \
  -entry DGN --sequence_design WGS \
  -profile standard -resume
```

On the queue side, scope of work `DGN` is routed to the `VAR` queue by `UCGDPipeline`; launch `-entry DGN` by hand when you need the diagnostic path explicitly.

## Input

| Param | Meaning |
| --- | --- |
| `source_file` | `External/source_files_ids.txt`. Required. |
| `sequence_design` | `WGS` or `WES`; sets the DeepVariant model (`WES` also makes VEP shard on `callableBed` later). |

## Outputs

CRAMs, gVCFs, `<project>_<epoch>.unannotated.vcf.gz`, smoove and Manta SV VCFs, and QC reports, in the same folders as [VAR](./var#outputs).
