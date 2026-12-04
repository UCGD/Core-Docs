---
sidebar_position: 10
title: CALYPSO
---

# `-entry CALYPSO`

:::tip Interactive view
See [`CALYPSO` in the Pipeline explorer](/pipeline#CALYPSO) for a clickable step diagram and launch-command builder.
:::

Runs the external `UCGD/calypso-ucgd` pipeline (`RUN_CALYPSO`) on a project's joint VCF. It is also run from [POST_PROCESS](./post_process) with `--calypso_annotate true`.

## Which VCF is used

| Mode | VCF |
| --- | --- |
| Default | The newest `VCF/Complete/*unannotated.vcf.gz` (by modification time). The run stops with an error if none is found. |
| `--genekids true` | The VCF given with `--vcf`. |

## Launch

```
nextflow run ucgd_main.nf -c project.config -entry CALYPSO -profile standard -resume
```

GeneKids, with an explicit VCF:

```
nextflow run ucgd_main.nf -c project.config -entry CALYPSO -profile standard \
  --genekids true --vcf /path/to/project.vcf.gz -resume
```

## Parameters

| Param | Meaning |
| --- | --- |
| `trio` | Trio setting passed to Calypso (written into `project.config`). |
| `hpo` | HPO terms passed to Calypso (written into `project.config`). |
| `mosaic_project_id` | Mosaic project used by Calypso. |
| `genekids`, `vcf` | Use an explicit VCF instead of the newest unannotated one. |
| `complete` | Output folder (`VCF/Complete`). |

## Output

`UCGD/GRCh38/VCF/Complete/*_calypso_final.vcf.gz`
