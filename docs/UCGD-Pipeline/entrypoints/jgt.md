---
sidebar_position: 9
title: JGT
---

# `-entry JGT`

:::tip Interactive view
See [`JGT` in the Pipeline explorer](/pipeline#JGT) for a clickable step diagram and launch-command builder.
:::

Joint genotyping of existing gVCFs (`JGT_PROCESS`). Used for scope of work `JGT` and to re-joint-call a project, for example with added background samples.

## Input

`--source_file` is required. Each line is whitespace-separated; the gVCF path is read from **column 2**:

```
<sample>    /path/to/<sample>.g.vcf.gz
```

The run exits with `--source_file required.` if it is not set.

## Steps

1. `GLNEXUS`: `glnexus_cli --config <glnexus_yaml> --bed <regionBeds>` on all gVCFs, then `bcftools +fill-tags`, bgzip and tabix.
2. `MAKE_PEDFILE`, then VCF QC (`PEDDY`, `bcftools stats`).
3. Tool versions are written to `ucgd_versions.yml`.

## Launch

```
nextflow run ucgd_main.nf -c project.config -entry JGT -profile standard \
  --source_file /path/to/gvcf_list.txt -resume
```

## Outputs

`UCGD/GRCh38/VCF/Complete/<project>_<epoch>.unannotated.vcf.gz` (+ `.tbi`). The epoch timestamp makes each fresh run a new file, so older joint VCFs stay in place; downstream entries ([POST_PROCESS](./post_process), [MOSAIC](./mosaic)) pick the newest.

## Notes

`glnexus_yaml` is currently always `DeepVariant/DeepVariant_unfiltered.yml`, so the gVCFs should come from DeepVariant.
