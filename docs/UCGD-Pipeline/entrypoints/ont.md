---
sidebar_position: 3
title: ONT
---

# `-entry ONT`

:::tip Interactive view
See [`ONT` in the Pipeline explorer](/pipeline#ONT) for a clickable step diagram and launch-command builder.
:::

Oxford Nanopore long-read processing (`ONT_PROCESS`). Queued ONT projects reach this workflow through `-entry VAR --sequence_design ONT`; `-entry ONT` runs it directly.

## Steps

1. **PED file** (`MAKE_PEDFILE`), built once and shared by phasing, peddy and Straglr.
2. **Input preprocessing** (`INPUT_PREPROCESS`).
3. **Read QC** (`FASTPLONG`): `fastplong -i <fastq> -w <≤16> -j -h` per input file. Report only; reads are not changed.
4. **Alignment** (`MINIMAP`): for every input file, `minimap2 -a -x lr:hq -y -Y --eqx -K 5G -R <RG> <mini_index>` piped to `samtools sort`; several files are merged with `samtools merge`. The `lr:hq` preset matches the current `mini_index` (`…_ont_lrhq.mmi`); if the index is rebuilt with another preset, change `-x` to match.
5. **Lossless check** (`-noqual`) and **CRAM**. A lossless failure stops the run, and only validated BAMs become CRAMs.
6. **Alignment QC**: `CRAMINO` (`--karyotype`), `MOSDEPTH` (`--by 500 --no-per-base --use-median`) and `GOLEFT_INDEXCOV`. No alignstats.
7. **Variant calling**: DeepVariant (`ONT_R104` model, `mini_reference`) via FastQforward `BAM2GVCF`, then `GLNEXUS`.
8. **Phasing** (`WHATSHAP_WORKFLOW`): `WHATSHAP_PHASE` one task per contig in `ont_phase_contigs` plus one for all other contigs → `WHATSHAP_CONCAT` → `WHATSHAP_TAG` (haplotagged CRAMs).
9. **VCF QC**: peddy and `bcftools stats`.
10. **Long-read analyses, in parallel**:

| Process | What it does | Output |
| --- | --- | --- |
| `SNIFFLES_CALL` / `SNIFFLES_MERGE` | Sniffles2 SVs per sample, then merged | `VCF/Sniffles` |
| `MODKIT_PILEUP` | CpG methylation (`--cpg --combine-strands`); skipped when the first 10,000 reads have no MM/ML tags | `Data/Modkit` |
| `STRAGLR` | Repeat genotyping; runs only when `straglr_loci` is set | `VCF/Straglr` |

Methylation needs FASTQs that keep MM/ML tags from a modified-base basecalling model; minimap2 `-y` carries them into the BAM.

## Launch

```
nextflow run ucgd_main.nf -c project.config -params-file ucgd_post_params.yaml \
  -entry ONT --sequence_design ONT \
  -profile standard -resume
```

Pass `--sequence_design ONT` so the DeepVariant model, lossless check and later `POST_PROCESS`/`MOSAIC` VCF patterns (`*phased.vcf.gz`) are correct.

## Key parameters

| Param | Default | Meaning |
| --- | --- | --- |
| `source_file` | `External/source_files_ids.txt` | Required. |
| `ont_phase_contigs` | `chr1`–`chr22`, `chrX`, `chrY`, `chrM` | Contigs phased one per WhatsHap task. |
| `straglr_loci` | unset | Repeat loci BED (chrom, start, end, motif). Straglr is skipped when unset. |
| `sniffles_tandem_repeats` | pbsv TRF BED | Tandem-repeat BED for Sniffles2. |
| `mini_reference`, `mini_index` | no-alt masked FASTA + `lr:hq` `.mmi` | Alignment and DeepVariant reference. |

## Outputs

| Folder | Contents |
| --- | --- |
| `UCGD/GRCh38/Data/PolishedCrams` | `<sample>.cram` + `.crai` |
| `UCGD/GRCh38/Data/HaplotagCrams` | `<sample>_haplotag.cram` + `.crai` |
| `UCGD/GRCh38/VCF/Complete` | `<project>_<epoch>.unannotated.vcf.gz`, `<project>_<epoch>.phased.vcf.gz` |
| `UCGD/GRCh38/VCF/Sniffles` | `<sample>.sniffles.vcf.gz`, `<project>.sniffles.vcf.gz` |
| `UCGD/GRCh38/VCF/Straglr` | `<sample>.straglr.tsv/.bed` |
| `UCGD/GRCh38/Data/Modkit` | `<sample>.modkit.cpg.bed.gz` |
| `UCGD/GRCh38/Reports/stats`, `fastp`, `goleft`, `peddy` | cramino, mosdepth, fastplong and QC reports |

## Notes

- The ONT images (`srynobio/{whatshap,fastplong,cramino,sniffles,modkit,straglr}:latest`) must be built and pushed with `dockerfile/docker_builder.sh` before ONT runs.
- ONT projects upload no alignstats to Mosaic, and `POST_PROCESS` skips STRling (Straglr covers repeats).
