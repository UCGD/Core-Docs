---
sidebar_position: 8
title: SV
---

# `-entry SV`

:::tip Interactive view
See [`SV` in the Pipeline explorer](/pipeline#SV) for a clickable step diagram and launch-command builder.
:::

Short-read structural-variant calling on an existing project (`SV_PROCESS`). The same steps also run inside [VAR](./var) and [DGN](./dgn).

## Input

Every `*.cram` in `PolishedCrams` (`params.polishedCrams`), excluding `*_haplotag.cram`.

## Steps

1. `SMOOVE_CALL` per CRAM: `smoove call --genotype --exclude <exclude_file> -p 1`.
2. `SMOOVE_MERGE`: merge sites across samples.
3. `SMOOVE_GENOTYPE` per CRAM: `smoove genotype --duphold -x -p 2`.
4. `SMOOVE_PASTE`: square the per-sample VCFs.
5. `SMOOVE_ANNOTATE`: `smoove annotate --gff <gff3>` (Ensembl 113).
6. `MANTA` per CRAM, alongside smoove.

smoove steps are ignored on error; Manta retries.

## Launch

```
nextflow run ucgd_main.nf -c project.config -entry SV -profile standard -resume
```

## Outputs

| Folder | Contents |
| --- | --- |
| `UCGD/GRCh38/VCF/Smoove` | `<project>.smoove.square.anno.vcf.gz` |
| `UCGD/GRCh38/VCF/Manta` | `<sample>_{candidateSmallIndels,candidateSV,diploidSV}.vcf.gz` |

For ONT and PacBio projects, SVs come from Sniffles2 ([ONT](./ont)) and pbsv ([PACBIO](./pacbio)) instead.
