---
sidebar_position: 7
title: MOSAIC
---

# `-entry MOSAIC`

:::tip Interactive view
See [`MOSAIC` in the Pipeline explorer](/pipeline#MOSAIC) for a clickable step diagram and launch-command builder.
:::

Pushes a finished project's samples, pedigree, stats and QC files to Mosaic (`MOSAIC_PROCESS`).

## Input

Collected from the project's folders:

| Input | Source |
| --- | --- |
| CRAMs | `PolishedCrams/*.cram`; `*_haplotag.cram` files are ignored. The run stops if no CRAMs are found. |
| VCF and index | `VCF/Complete/*phased.vcf.gz` for ONT, otherwise `*unannotated.vcf.gz` (+ `.tbi`) |
| peddy | `Reports/peddy/*_<n>.html` |
| alignstats | `Reports/alignstats/*.alignstats.json` (skipped for ONT, which uses cramino/mosdepth) |

## Steps

1. `GENERATE_SAMPLE_FILE`, `PUSH_PEDIGREE`: build and upload the PED file.
2. `MOSAIC_CRAM_STATS` per CRAM (`mosaic bam -r 38`) and `MOSAIC_VCF_STATS` on the joint VCF.
3. `MOSAIC_GATHER_STATS` → `gathered.mosaic.json.gz`; `MOSAIC_PUSH` (`mosaic post -c <mosaic_config>`).
4. `PEDDY_ADD`, `ALIGNSTATS_ADD`: `mosaicist.py add_data_file_to_sample` attaches peddy HTML and alignstats JSON.
5. `PEDDY_INTEGRATE`, `ALIGNSTATS_INTEGRATE`: Frameshift public-utils integrations so the data shows in Mosaic.

## Launch

```
nextflow run ucgd_main.nf -c project.config -params-file ucgd_post_params.yaml \
  -entry MOSAIC -profile standard --sequence_design WGS -resume
```

## Production vs staging

The `localterm` label sets `ext.args = "--prod"`, which targets production Mosaic. Comment it out in `ucgd.master.config` to push to staging.

## Notes

- Mosaic steps ignore errors; check the trace file for failed or ignored tasks.
- The VCF and its index are found with two separate patterns, so with several VCFs in `VCF/Complete` the stats can run on an older VCF or a mismatched index. Keep only the intended VCF there.
