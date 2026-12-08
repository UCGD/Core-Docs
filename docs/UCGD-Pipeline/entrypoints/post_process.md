---
sidebar_position: 6
title: POST_PROCESS
---

# `-entry POST_PROCESS`

:::tip Interactive view
See [`POST_PROCESS` in the Pipeline explorer](/pipeline#POST_PROCESS) for a clickable step diagram and launch-command builder.
:::

Follow-on steps for a finished project. Each step runs only if its switch is set, so you can run any combination.

## Switches

| Switch | Step | What it does | Output |
| --- | --- | --- | --- |
| `--multiqc true` | `MULTIQC` | Project QC report; see [MultiQC report](#multiqc-report). | `Reports/<project>.multiqc.report.html` |
| `--mosaic_upload_multiqc` (default `true`) | `MULTIQC_TO_MOSAIC` | Registers the MultiQC report as a Mosaic project file. Runs only with `--multiqc true`. | Mosaic project file |
| `--run_strling true` | `STRLING` | Runs the external `UCGD/STRling-nf` pipeline on `PolishedCrams/*cram`. Skipped for ONT (Straglr runs inside the ONT workflow). Ignored on error. | `Reports/strling` |
| `--vep_annotate true` | `VEP_ANNOTATIONS` | VEP-annotates the newest joint VCF (see below). | `VCF/Complete/<project>_<epoch>.vep.vcf.gz` |
| `--calypso_annotate true` | `CALYPSO` | Runs [CALYPSO](./calypso) on the newest unannotated VCF. | `VCF/Complete/*_calypso_final.vcf.gz` |

## MultiQC report

1. `scripts/multiqc/ucgd_mqc_prep.py` prepares UCGD content before MultiQC runs:
    - custom sections for alignstats, cramino, fastplong and HiPhase;
    - a **Failed or skipped steps** table built from the run's trace files (for example peddy or goleft after their retries);
    - software versions and a report header;
    - General Statistics columns with pass/warn/fail colouring for coverage, % mapped and % duplicates. Thresholds are set in `GS_COLUMNS` in the script.
2. `multiqc` runs with `scripts/multiqc/multiqc_config.yaml` (sample-name cleaning and search patterns) on the official `multiqc/multiqc:v1.33` image → `Reports/<project>.multiqc.report.html`.
3. `MULTIQC_TO_MOSAIC` registers the report as a Mosaic project file with `mosaicist.py add_data_file_to_project --skip_existing`, so a rerun doesn't add it twice. It is retried twice, then skipped. Turn it off with `--mosaic_upload_multiqc false`; `--mosaic_multiqc_type` sets an optional Mosaic file type.

## Which VCF is used

The newest file (by modification time) in `VCF/Complete` matching:

- `*phased.vcf.gz` when `--sequence_design ONT`
- `*unannotated.vcf.gz` for everything else

## VEP steps

1. `GENERATE_SAMPLE_FILE` pulls the Mosaic sample list.
2. `CREATE_SHARDS` splits `callableBed` (WES) or `regionBeds` into 20 Mb shards (10 Mb when the sample-list file is over 500 bytes).
3. `RUNVEP` per shard: `vep --offline --everything --fork 10` (VEP 104.3) with GO, LoFtool, CADD, SpliceRegion, MaxEntScan, SpliceAI, dbscSNV and GeneSplicer.
4. `MERGEVEP`: `bcftools concat` → `<project>_<epoch>.vep.vcf.gz`.

## Launch

```
nextflow run ucgd_main.nf -c project.config -params-file ucgd_post_params.yaml \
  -entry POST_PROCESS -profile standard --sequence_design WGS \
  --vep_annotate true --multiqc true -resume
```

## Notes

- If several timestamped VCFs are in `VCF/Complete`, VEP picks the newest; move older VCFs aside if that is not the one you want.
- `CREATE_SHARDS` measures the sample list in bytes, so the shard size switches to 10 Mb at about 50 samples.
- `tabix` region pulls can repeat indels that cross a shard edge, which can leave duplicate records after the merge.
