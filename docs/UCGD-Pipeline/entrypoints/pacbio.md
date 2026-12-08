---
sidebar_position: 4
title: PACBIO
---

# `-entry PACBIO`

:::tip Interactive view
See [`PACBIO` in the Pipeline explorer](/pipeline#PACBIO) for a clickable step diagram and launch-command builder.
:::

PacBio HiFi processing (`PACBIO_PROCESS`). Queued PacBio projects reach this workflow through `-entry VAR --sequence_design PACBIO`; `-entry PACBIO` runs it directly.

## Steps

1. **PED file** and **input preprocessing**.
2. **Read QC** (`FASTPLONG`): `fastplong -i <fastq> -w <≤16> -j -h` per input file, the long-read build of fastp (it replaced PacBio fastp on December 7). Report only; reads are not changed, and non-FASTQ inputs are skipped.
3. **Alignment** (`PBMM2`): `pbmm2 align --preset HIFI --sort --unmapped --rg <RG>` per read group, then `samtools merge` and index → `<sample>.hifi_reads.bam`.
4. **CRAM** (`CRAMER`), then **CRAM QC**. There is no lossless check: `lossless_validator2.pl` supports short reads only.
5. **Variant calling**: DeepVariant (`PACBIO` model, `pacbio_reference`) via FastQforward `BAM2GVCF`, then `GLNEXUS`.
6. **Structural variants**: `PBSV_DISCOVER` per sample (`--hifi --tandem-repeats <pbsv_bed>`) → `PBSV_CALL` (`--hifi --min-sv-length 20`).
7. **Phasing** (`HIPHASE`): joint phasing of the GLnexus VCF and haplotagging of every BAM.
8. **VCF QC**.
9. **Extras on haplotagged BAMs**:

| Process | What it does | Output folder |
| --- | --- | --- |
| `MOSDEPTH` | Depth summaries | `Reports/stats` |
| `CPG_SCORES` | `aligned_bam_to_cpg_scores --pileup-mode model` | `Reports/stats` |
| `HIFICNV` | CNVs using the phased VCF for MAF | `VCF/HiPhase`, `Reports/HiPhase` |
| `PARAPHASE` | Paralog/segmental-duplication genes | `VCF/ParaPhase` |
| `TRGT` | Tandem-repeat genotyping (`--karyotype XY/XX` from PED sex) | `VCF/TRGT` |

## Launch

```
nextflow run ucgd_main.nf -c project.config -params-file ucgd_post_params.yaml \
  -entry PACBIO --sequence_design PACBIO \
  -profile standard -resume
```

## Key parameters

| Param | Meaning |
| --- | --- |
| `source_file` | Required. |
| `pacbio_reference`, `pacbio_index` | No-alt masked FASTA used by every PacBio tool. |
| `pbsv_bed`, `hificnv_exclude`, `trgt_set` | Tandem-repeat BED, HiFiCNV exclude regions, TRGT v0.3.4 repeat catalog. |

## Outputs

| Folder | Contents |
| --- | --- |
| `UCGD/GRCh38/Data/HiFiBams` | `<sample>.hifi_reads.bam` |
| `UCGD/GRCh38/Data/PolishedCrams` | `<sample>.cram` + `.crai` |
| `UCGD/GRCh38/VCF/Complete` | `<project>_<epoch>.unannotated.vcf.gz` |
| `UCGD/GRCh38/VCF/PBSV` | `<project>.joint.pbsv.vcf.gz` |
| `UCGD/GRCh38/VCF/HiPhase` | `*.unannotated.phased.vcf.gz`, HiFiCNV VCFs |
| `UCGD/GRCh38/VCF/ParaPhase`, `VCF/TRGT` | Paraphase and TRGT results |
| `UCGD/GRCh38/Reports/HiPhase` | HiPhase and HiFiCNV stats |

## Notes

- PacBio runs do not yet write `ucgd_versions.yml`.
- `paraphase` and `trgt` bind the host `/bin/date` into their containers.
