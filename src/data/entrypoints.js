/**
 * UCGD Pipeline entry workflows (ucgd_main.nf, pipeline version 4.30.152).
 * Drives the interactive explorer at /pipeline. Each entry has `stages`, run in order;
 * nodes inside one stage run side by side.
 */

export const PIPELINE_VERSION = '4.30.152';
export const PIPELINE_UPDATED = 'December 2026';
export const PIPELINE_UPDATED_ON = 'December 8, 2026';

const FQF_NOTE =
  'Runs under the FastQforward stall watchdog (scripts/fqf_watchdog.sh): no progress for fqf_stall_minutes (default 45) → killed, exit 75, Nextflow retries.';

// Shared step definitions ------------------------------------------------------------
const S = {
  preprocess: {
    doc: '/docs/UCGD-Projects/setup#samples-and-sample-files', id: 'preprocess', name: 'Input preprocess', tool: 'source_anatomize.py · all_prep.pl', kind: 'prep',
    desc: 'CHECK_SOURCE_FILE validates the source file and stops the run on error. RUN_ANATOMIZE writes all_path_input.txt; ALL_PREP writes one .align file per sample (Files=<fastqs>;RG=<read group>).',
    cmd: 'source_anatomize.py source_file_check\nsource_anatomize.py all_prep_input\nall_prep.pl --sample <line> -align_file',
  },
  ped: {
    doc: 'ont#steps', id: 'ped', name: 'PED file', tool: 'mosaicist.py', kind: 'prep',
    desc: 'MAKE_PEDFILE builds <project>.ped from Mosaic once per run; shared by phasing, peddy and Straglr/TRGT.',
    cmd: 'mosaicist.py generate_ped_file', out: ['Reports/<project>.ped'],
  },
  fastp: {
    doc: 'var#short-read-steps-var_process', id: 'fastp', name: 'fastp QC', tool: 'fastp', kind: 'qc',
    desc: 'Read QC only; trimmed reads are not used downstream. All samples finish argument prep before fastp starts.',
    cmd: 'fastp --thread 10 <args>', out: ['Reports/fastp/*.fastp.{json,html}'],
  },
  fqf_align: {
    doc: 'var#fastqforward-run-mode', id: 'fqf_align', name: 'FASTQ2BAM', tool: 'FastQforward · BWA-MEM2', kind: 'align', isNew: true,
    desc: 'Short-read alignment on the fqf label (4 nodes × 24 ranks). --fqf_mode module (default) runs the original ibrun FastQforward.pl from the fastqforward/master-dev module; --fqf_mode container runs it from srynobio/fastqforward:perl, copied to node-local $TMPDIR. ' + FQF_NOTE,
    cmd: 'ibrun FastQforward.pl fastq2bam -align_file <sample>.align \\\n  -ref <reference_masked> -bwa2 -<pcrLibrary> -hyperthread \\\n  -align_seed <align_seed> -outfile <sample>.bam',
    out: ['Scratch/BAMs/<sample>.bam'],
  },
  cram: {
    doc: 'var#short-read-steps-var_process', id: 'cram', name: 'Lossless + CRAM', tool: 'lossless_validator2.pl · samtools', kind: 'align', isNew: true,
    desc: 'Short reads only. LOSSLESS_VALIDATE compares each BAM with its FASTQs; a failure is retried 3 times, then stops the run. Only BAMs that pass become CRAMs.',
    cmd: 'lossless_validator2.pl <bam> <fastqs> -qual -id\nsamtools view -C -T <reference> && samtools index',
    out: ['Data/PolishedCrams/<sample>.cram'],
  },
  cramqc: {
    doc: 'var#short-read-steps-var_process', id: 'cramqc', name: 'CRAM QC', tool: 'alignstats · goleft', kind: 'qc', isNew: true,
    desc: 'ALIGNSTATS per CRAM and GOLEFT_INDEXCOV across all CRAM indexes. goleft is retried twice, then skipped; a skip is listed in the MultiQC report.',
    cmd: 'alignstats -j cram -T <reference> -t <regionBeds>\ngoleft indexcov --sex chrX,chrY',
    out: ['Reports/alignstats/*.alignstats.json', 'Reports/goleft/goleft-indexcov.*'],
  },
  dv: (model) => ({
    doc: 'var#fastqforward-run-mode', id: 'dv', name: 'BAM2GVCF', tool: `DeepVariant 1.6.1 · ${model}`, kind: 'call', isNew: true,
    desc: `Per-sample gVCF from the srynobio/fastqforward:deepvariant image (CPU, 4 nodes × 24 ranks under ibrun), copied to node-local $TMPDIR. A fake fips_enabled=0 is bound into the container for Redwood nodes. ${FQF_NOTE}`,
    cmd: `FastQforward.pl bam2gvcf -ref <reference> -i <bam> \\\n  -deepvariant ${model} -<pcrLibrary> -hyperthread`,
    out: ['VCF/GVCFs/<sample>.g.vcf.gz'],
  }),
  glnexus: {
    doc: 'jgt#steps', id: 'glnexus', name: 'GLnexus', tool: 'glnexus_cli · bcftools', kind: 'call',
    desc: 'Joint genotyping across all gVCFs, then fill-tags, bgzip and tabix. The epoch in the name makes every fresh run a new file.',
    cmd: 'glnexus_cli --config DeepVariant_unfiltered.yml --bed <regionBeds> *.g.vcf.gz \\\n  | bcftools +fill-tags | bgzip',
    out: ['VCF/Complete/<project>_<epoch>.unannotated.vcf.gz'],
  },
  vcfqc: {
    doc: 'var#short-read-steps-var_process', id: 'vcfqc', name: 'VCF QC', tool: 'peddy · bcftools stats', kind: 'qc', isNew: true,
    desc: 'PEDDY checks relatedness and sex (retried twice, then skipped and listed in the MultiQC report); FINAL_STATS runs bcftools stats with per-sample counts.',
    cmd: 'peddy --plot -p 10 --sites hg38\nbcftools stats -s -', out: ['Reports/peddy/', 'Reports/stats/<project>.stats'],
  },
  smoove: {
    doc: 'sv#steps', id: 'smoove', name: 'smoove', tool: 'smoove', kind: 'sv',
    desc: 'call → merge → genotype (duphold) → paste → annotate with the Ensembl 113 GFF3. Errors are ignored.',
    cmd: 'smoove call --genotype --exclude <exclude_file> -p 1\nsmoove genotype --duphold -x -p 2\nsmoove annotate --gff <gff3>',
    out: ['VCF/Smoove/<project>.smoove.square.anno.vcf.gz'],
  },
  manta: {
    doc: 'sv#steps', id: 'manta', name: 'Manta', tool: 'Manta', kind: 'sv',
    desc: 'Per-sample SV and small-indel candidates, alongside smoove. Retries on error.',
    out: ['VCF/Manta/<sample>_diploidSV.vcf.gz'],
  },
};

// ONT and PacBio: no lossless check (lossless_validator2.pl supports short reads only).
S.cramLong = {
  doc: 'ont#steps', id: 'cram', name: 'CRAM', tool: 'samtools', kind: 'align', isNew: true,
  desc: 'No lossless check: lossless_validator2.pl supports short reads only, so every merged BAM goes straight to CRAM.',
  cmd: 'samtools view -C -T <reference> && samtools index',
  out: ['Data/PolishedCrams/<sample>.cram'],
};

const SHORT_READ = [
  [S.preprocess],
  [S.fastp, S.fqf_align],
  [S.cram, S.dv('WGS | WES')],
  [S.cramqc, S.smoove, S.manta, S.glnexus],
  [S.vcfqc],
];

// Entries -----------------------------------------------------------------------------
export const ENTRIES = [
  {
    anchors: {steps: 'var#short-read-steps-var_process', params: 'var#key-parameters', outputs: 'var#outputs', notes: 'var#troubleshooting'},
    id: 'VAR', group: 'primary', color: 'blue', isNew: true,
    title: 'Standard variant calling',
    summary: 'The entry UCGDPipeline launches for every DNA project. Dispatches on sequence_design: ONT → ONT, PACBIO → PACBIO, anything else → the short-read workflow below.',
    input: '--source_file', profile: 'standard', docs: 'var',
    dispatch: [{when: 'ONT', to: 'ONT'}, {when: 'PACBIO', to: 'PACBIO'}, {when: 'WGS / WES', to: 'VAR_PROCESS'}],
    stages: SHORT_READ,
    options: ['sequence_design', 'fqf_mode', 'fqf_stall_minutes'],
    outputs: ['Data/PolishedCrams', 'VCF/GVCFs', 'VCF/Complete', 'VCF/Smoove', 'VCF/Manta', 'Reports/'],
    notes: ['Short-read runs currently get --sequence_design VAR from UCGDPipeline, so exomes use the WGS model until the real design is passed.'],
  },
  {
    anchors: {steps: 'var#short-read-steps-var_process', params: 'dgn#input', outputs: 'dgn#outputs', notes: 'dgn#what-it-does'},
    id: 'DGN', group: 'primary', color: 'blue',
    title: 'Diagnostic',
    summary: 'Always runs the short-read workflow (VAR_PROCESS), whatever sequence_design says. Scope DGN is queued on VAR; launch -entry DGN when you need the diagnostic path explicitly.',
    input: '--source_file', profile: 'standard', docs: 'dgn',
    stages: SHORT_READ,
    options: ['sequence_design', 'fqf_mode', 'fqf_stall_minutes'],
    outputs: ['Data/PolishedCrams', 'VCF/GVCFs', 'VCF/Complete', 'VCF/Smoove', 'VCF/Manta', 'Reports/'],
  },
  {
    anchors: {steps: 'ont#steps', params: 'ont#key-parameters', outputs: 'ont#outputs', notes: 'ont#notes'},
    id: 'ONT', group: 'primary', color: 'green', isNew: true,
    title: 'Oxford Nanopore',
    summary: 'Long-read alignment with minimap2 (lr:hq), DeepVariant ONT_R104, per-chromosome WhatsHap phasing and haplotagging, plus Sniffles2 SVs, modkit CpG methylation and Straglr repeats.',
    input: '--source_file', profile: 'standard', docs: 'ont', fixedDesign: 'ONT',
    stages: [
      [S.ped, S.preprocess],
      [
        {id: 'fastplong', name: 'fastplong', tool: 'fastplong', kind: 'qc', desc: 'Report only, once per input file; reads are not changed.', cmd: 'fastplong -i <fastq> -w <≤16> -j -h', out: ['Reports/fastp/<sample>.<n>.fastplong.json']},
        {doc: 'ont#steps', id: 'minimap', name: 'minimap2', tool: 'minimap2 · samtools', kind: 'align', isNew: true, desc: 'Every input file is aligned with its own read group and sorted; several files are merged. -x lr:hq matches the new …_ont_lrhq.mmi index; -y carries MM/ML methylation tags.', cmd: 'minimap2 -a -x lr:hq -y -Y --eqx -K 5G -R <RG> <mini_index> \\\n  | samtools sort -m 2G', out: ['Scratch/BAMs/<sample>.bam']},
      ],
      [S.cramLong, S.dv('ONT_R104')],
      [
        {id: 'cramino', name: 'cramino + mosdepth', tool: 'cramino · mosdepth · goleft', kind: 'qc', desc: 'Replaces alignstats for ONT, so no alignstats are uploaded to Mosaic.', cmd: 'cramino --karyotype\nmosdepth --by 500 --no-per-base --use-median', out: ['Reports/stats/<sample>.cramino.txt']},
        S.glnexus,
        {id: 'sniffles', name: 'Sniffles2', tool: 'sniffles', kind: 'sv', desc: 'SVs per sample, then merged across the project.', cmd: 'sniffles --reference <mini_reference> --tandem-repeats <bed> --snf', out: ['VCF/Sniffles/<project>.sniffles.vcf.gz']},
        {id: 'modkit', name: 'modkit', tool: 'modkit pileup', kind: 'sv', desc: 'CpG methylation. Skipped when the first 10,000 reads carry no MM/ML tags.', cmd: 'modkit pileup --ref <mini_reference> --cpg --combine-strands', out: ['Data/Modkit/<sample>.modkit.cpg.bed.gz']},
        {doc: 'ont#key-parameters', id: 'straglr', name: 'Straglr', tool: 'straglr.py', kind: 'sv', isNew: true, desc: 'Tandem-repeat genotyping at known disease loci (the STRchive BED by default), with sex from the PED. Runs for every ONT project; the run stops at start-up if the loci BED is unset or missing.', cmd: 'straglr.py --loci STRchive-disease-loci.hg38.straglr.bed --genotype_in_size --sex m|f', out: ['VCF/Straglr/<sample>.straglr.tsv']},
      ],
      [{doc: 'ont#steps', id: 'whatshap', name: 'WhatsHap', tool: 'whatshap · bcftools', kind: 'call', desc: 'WHATSHAP_PHASE runs one task per contig in ont_phase_contigs plus one for the rest; WHATSHAP_CONCAT joins the shards; WHATSHAP_TAG haplotags every CRAM.', cmd: 'whatshap phase --ped <ped> --reference <reference>\nwhatshap haplotag --tag-supplementary', out: ['VCF/Complete/<project>_<epoch>.phased.vcf.gz', 'Data/HaplotagCrams/<sample>_haplotag.cram']}],
      [S.vcfqc],
    ],
    options: ['straglr_loci', 'ont_phase_contigs'],
    outputs: ['Data/PolishedCrams', 'Data/HaplotagCrams', 'Data/Modkit', 'VCF/Complete', 'VCF/Sniffles', 'VCF/Straglr', 'Reports/stats'],
    notes: ['Every ONT image is pinned: BioContainers for fastplong and Straglr, digest-pinned UCGD images for cramino, Sniffles2, modkit and WhatsHap (recipes in containers/).', 'POST_PROCESS skips STRling for ONT; Straglr covers repeats.'],
  },
  {
    anchors: {steps: 'pacbio#steps', params: 'pacbio#key-parameters', outputs: 'pacbio#outputs', notes: 'pacbio#notes'},
    id: 'PACBIO', group: 'primary', color: 'purple',
    title: 'PacBio HiFi',
    summary: 'pbmm2 alignment, DeepVariant PACBIO model, pbsv SVs, HiPhase joint phasing, then HiFiCNV, Paraphase, TRGT and CpG scores on the haplotagged BAMs.',
    input: '--source_file', profile: 'standard', docs: 'pacbio', fixedDesign: 'PACBIO',
    stages: [
      [S.ped, S.preprocess],
      [
        {doc: 'pacbio#steps', id: 'fastplong', name: 'fastplong', tool: 'fastplong', kind: 'qc', isNew: true, desc: 'HiFi read QC, report only; replaces fastp for PacBio. Non-FASTQ inputs are skipped.', out: ['Reports/fastp/']},
        {id: 'pbmm2', name: 'pbmm2', tool: 'pbmm2 · samtools', kind: 'align', desc: 'One alignment per read group, then merged and indexed.', cmd: 'pbmm2 align --preset HIFI --sort --unmapped --rg <RG>', out: ['Data/HiFiBams/<sample>.hifi_reads.bam']},
      ],
      [S.cramLong, S.dv('PACBIO')],
      [S.cramqc, S.glnexus, {id: 'pbsv', name: 'pbsv', tool: 'pbsv', kind: 'sv', desc: 'Discover per sample, then call jointly.', cmd: 'pbsv discover --hifi --tandem-repeats <pbsv_bed>\npbsv call --hifi --min-sv-length 20', out: ['VCF/PBSV/<project>.joint.pbsv.vcf.gz']}],
      [{id: 'hiphase', name: 'HiPhase', tool: 'hiphase', kind: 'call', desc: 'Joint phasing of the GLnexus VCF and haplotagging of every BAM.', out: ['VCF/HiPhase/*.unannotated.phased.vcf.gz', 'Scratch/BAMs/*.haplotagged.bam']}],
      [
        S.vcfqc,
        {id: 'hificnv', name: 'HiFiCNV', tool: 'hificnv', kind: 'sv', desc: 'CNVs using the phased VCF for allele frequency.', cmd: 'hificnv --maf <phased VCF> --exclude <hificnv_exclude>', out: ['VCF/HiPhase/', 'Reports/HiPhase/']},
        {id: 'paraphase', name: 'Paraphase', tool: 'paraphase', kind: 'sv', desc: 'Paralog and segmental-duplication genes per BAM.', out: ['VCF/ParaPhase/']},
        {id: 'trgt', name: 'TRGT', tool: 'trgt', kind: 'sv', desc: 'Tandem-repeat genotyping; karyotype from PED sex (1 = XY, otherwise XX).', cmd: 'trgt genotype --repeats <trgt_set> --karyotype XY|XX', out: ['VCF/TRGT/']},
        {id: 'cpg', name: 'CpG scores', tool: 'aligned_bam_to_cpg_scores', kind: 'qc', desc: 'Methylation scores plus mosdepth depth summaries.', cmd: 'aligned_bam_to_cpg_scores --pileup-mode model --min-mapq 1 --min-coverage 10', out: ['Reports/stats/']},
      ],
    ],
    options: [],
    outputs: ['Data/HiFiBams', 'Data/PolishedCrams', 'VCF/Complete', 'VCF/PBSV', 'VCF/HiPhase', 'VCF/ParaPhase', 'VCF/TRGT', 'Reports/HiPhase'],
    notes: ['PacBio runs do not yet write ucgd_versions.yml.'],
  },
  {
    anchors: {steps: 'rna#steps', params: 'rna#key-parameters', outputs: 'rna#outputs', notes: 'rna#notes'},
    id: 'RNA', group: 'primary', color: 'red', isNew: true,
    title: 'Bulk RNA-seq',
    summary: 'DiagnosticRNASeq analysis (STAR, OUTRIDER, LeafCutterMD, SPOT, RNA variant calling, allelic imbalance, HPO-aware gene ranking) side by side with UCGD QC (fastp, RNA-SeQC, kallisto, MultiQC).',
    input: '--source_file', profile: 'rna', docs: 'rna',
    stages: [
      [{id: 'resources', name: 'Load resources', tool: 'samtools · GATK · STAR', kind: 'prep', isNew: true, doc: 'rna#control-cohort', desc: 'ParseSourceFile builds the reads list; the FASTA is indexed, a GATK dictionary built and the STAR index loaded (or built if missing). The run stops here if the control cohort folder is missing or has no gene-count or junction files. Reference files are no longer copied into the run folder.'}],
      [
        {id: 'star', name: 'Trim + STAR', tool: 'Trim Galore · STAR', kind: 'align', isNew: true, doc: 'rna#outputs', desc: 'TrimFastQ (when trim_reads) → RunSTAR → SortBam → IndexBam → merged gene counts with matched controls, IGV junction BEDs and bigWigs. Published alignments are stored as CRAM, checked to read back with the same record count as the BAM. MergeCounts checks every patient and control count file against the expected strandedness (reversestrand by default) and stops the run on a mismatch.', cmd: 'trim_galore --length 15\nSTAR --quantMode GeneCounts', out: ['RNASeq/Analysis/preprocessing/alignment/*_Aligned.sortedByCoord.out.cram', 'RNASeq/Analysis/preprocessing/gene_counts/', 'RNASeq/Analysis/preprocessing/qc/strand_check.tsv']},
        {doc: 'rna#ucgd-qc-and-reporting', id: 'rnaqc', name: 'UCGD RNA QC', tool: 'fastp · RNA-SeQC · kallisto', kind: 'qc', isNew: true, desc: 'fastp and RNA-SeQC 2.4.2 on the STAR BAMs, plus kallisto with --genomebam for paired or single-end reads; its log is kept for MultiQC. RNA alignstats was removed (RNA-SeQC covers RNA alignment QC). The kallisto pseudoalignment stays BAM because CRAM cannot store it.', cmd: 'kallisto quant --bias -b 100 --genomebam', out: ['RNASeq/Reports/', 'RNASeq/Data/Kallisto/*_pseudoalignments.bam']},
      ],
      [
        {doc: 'rna#aberrant-expression-outrider', id: 'outrider', name: 'OUTRIDER', tool: 'OUTRIDER', kind: 'call', isNew: true, desc: 'Aberrant expression against the selected controls. Genes are kept when FPKM > outrider_fpkm_cutoff (1), using gene lengths from the GTF. Writes all genes × samples, a DNA-first candidates table (with --candidate_genes_path) and an outlier-burden flag per sample.', out: ['RNASeq/Analysis/aberrant_expression/outrider/', 'outrider_candidates.tsv', 'outrider_outlier_burden.tsv']},
        {id: 'leafcutter', name: 'LeafCutterMD', tool: 'LeafCutter', kind: 'call', desc: 'BamToJunc → control subset → intron clustering → LeafcutterMD → per-sample outlier tables.', out: ['RNASeq/Analysis/aberrant_splicing/leafcuttermd/']},
        {id: 'spot', name: 'SPOT', tool: 'SPOT', kind: 'call', desc: 'Splicing outliers on the intron clusters.', out: ['RNASeq/Analysis/aberrant_splicing/spot/']},
        {doc: 'rna#steps', id: 'rnaprep', name: 'Split + MarkDup', tool: 'GATK SplitNCigarReads · MarkDuplicates', kind: 'align', isNew: true, desc: 'SplitNCigarReads → ReplaceReadGroup → MarkDuplicates on the STAR alignments. Always runs: allelic imbalance reads these alignments whichever VCF it uses. The alignments are kept as CRAM.', out: ['RNASeq/Analysis/preprocessing/alignment/*_cigarfixed.cram', 'RNASeq/Analysis/preprocessing/alignment/*_mrkdup.cram']},
        
      ],
      [
        {doc: 'rna#prior-wgs-project', alt: true, id: 'rnagt', name: 'RNA genotyping', tool: 'GATK HaplotypeCaller', kind: 'call', isNew: true, cond: 'rna_genotyping', condLabel: {on: 'runs: no prior WGS VCF', off: 'skipped: prior WGS VCF set'}, desc: 'HaplotypeCaller → CombineGVCFs → GenotypeGVCF on the MarkDuplicates alignments, with GATK’s RNA-seq settings and every core on the node. Runs only when no Prior WGS project is set; otherwise the prior WGS VCF is used instead.', cmd: 'gatk HaplotypeCaller --dont-use-soft-clipped-bases \\\n  --standard-min-confidence-threshold-for-calling 20 \\\n  --native-pair-hmm-threads $SLURM_CPUS_ON_NODE', out: ['RNASeq/Analysis/allelic_imbalance/rna_variants/*_gatk_unfilt.vcf.gz']},
        {doc: 'rna#prior-wgs-project', alt: true, id: 'checkvcf', name: 'Check DNA VCF', tool: 'CheckGenomicVcf', kind: 'qc', isNew: true, cond: 'prior_wgs', condLabel: {on: 'runs: prior WGS VCF set', off: 'skipped: no prior WGS VCF'}, desc: 'Runs only with a Prior WGS project. Stops the run if any RNA sample is missing from the DNA VCF (and names them) or if no contig names match the reference.', out: ['RNASeq/Analysis/preprocessing/qc/genomic_vcf_check.txt']},
      ],
      [
        {doc: 'rna#prior-wgs-project', id: 'ase', name: 'Allelic imbalance', tool: 'GATK ASEReadCounter', kind: 'call', isNew: true, inputFrom: {key: 'prior_wgs', on: 'DNA VCF (prior WGS)', off: 'RNA VCF (GATK)'}, desc: 'Always runs, whichever VCF is used. It reads the MarkDuplicates alignments and uses the prior WGS joint VCF when a Prior WGS project is set (FILTERed calls such as DeepVariant RefCall are dropped), otherwise the RNA VCF. Sites need depth ≥ min_depth.', out: ['RNASeq/Analysis/allelic_imbalance/ase/']},
      ],
      [
        {id: 'rank', name: 'Gene ranking', tool: 'ToolsIntegration · HpoInterpolation', kind: 'post', desc: 'Joins OUTRIDER, LeafCutter and allelic imbalance into ranked genes; re-ranks by HPO match when target_hpo_terms_path is set.', out: ['RNASeq/Analysis/candidate_genes/*_gene_ranks.tsv.gz']},
        {doc: 'rna#ucgd-qc-and-reporting', id: 'rnamultiqc', name: 'RNA MultiQC', tool: 'MultiQC · mosaicist.py', kind: 'qc', isNew: true, desc: 'Waits for OUTRIDER, fastp, RNA-SeQC and kallisto, then scans RNASeq/Reports and the run folder’s preprocessing/qc (FastQC, Trim Galore, STAR). The report is registered as a Mosaic project file when mosaic_upload_multiqc is on.', out: ['RNASeq/Reports/<project>.RNA.multiqc.report.html']},
      ],
    ],
    options: ['control_cohort', 'genomic_vcf_path', 'target_hpo_terms_path', 'mosaic_upload_multiqc', 'cohort_prep'],
    outputs: ['RNASeq/Analysis/run_info.txt', 'RNASeq/Analysis/preprocessing/', 'RNASeq/Analysis/aberrant_expression/', 'RNASeq/Analysis/aberrant_splicing/', 'RNASeq/Analysis/allelic_imbalance/', 'RNASeq/Analysis/candidate_genes/', 'RNASeq/Reports/', 'RNASeq/Data/Kallisto/'],
    notes: ['The control cohort comes from the Mosaic attribute “RNA control cohort”; UCGDPipeline won’t launch an RNA project without it.', 'Set the Mosaic attribute “Prior WGS project” to use an earlier WGS project’s DNA variant calls instead of calling variants from the RNA. Sample IDs must match.', 'Each run writes run_info.txt in Analysis/: commit, parameters, cohort, controls, references and containers.', 'Results go to a fixed Analysis/ folder, so a rerun writes into the same place (override with --main_output_dir).', 'With -profile rna,rna_control_cohort_prep the entry builds a new control cohort instead of a diagnostic analysis.'],
  },
  {
    anchors: {steps: 'post_process#switches', params: 'post_process#switches', outputs: 'post_process#switches', notes: 'post_process#notes'},
    id: 'POST_PROCESS', group: 'followon', color: 'blue',
    title: 'Post-processing',
    summary: 'Runs on a finished project. Each step runs only when its switch is on: MultiQC, STRling, VEP and Calypso.',
    input: 'finished project', profile: 'standard', docs: 'post_process',
    stages: [
      [
        {doc: 'post_process#switches', id: 'multiqc', name: 'MultiQC', tool: 'multiqc · ucgd_mqc_prep.py', kind: 'qc', cond: 'multiqc', isNew: true, desc: 'Project QC report. ucgd_mqc_prep.py adds UCGD content (alignstats, cramino, fastplong, HiPhase), a “Failed or skipped steps” table from the trace files, software versions and pass/warn/fail General Statistics columns.', cmd: 'ucgd_mqc_prep.py …\nmultiqc -c scripts/multiqc/multiqc_config.yaml <reports>', out: ['Reports/<project>.multiqc.report.html']},
        {doc: 'post_process#switches', id: 'strling', name: 'STRling', tool: 'UCGD/STRling-nf', kind: 'sv', cond: 'run_strling', desc: 'Short tandem repeats on PolishedCrams. Skipped for ONT. Errors ignored.', out: ['Reports/strling/']},
        {doc: 'post_process#vep-steps', id: 'vep', name: 'VEP', tool: 'VEP 104.3', kind: 'post', cond: 'vep_annotate', desc: 'Newest joint VCF split into 20 Mb shards (10 Mb for large sample lists; callableBed for WES), annotated with CADD, SpliceAI, MaxEntScan, dbscSNV, GeneSplicer and more, then concatenated.', cmd: 'vep --offline --everything --fork 10', out: ['VCF/Complete/<project>_<epoch>.vep.vcf.gz']},
        {doc: 'calypso#which-vcf-is-used', id: 'calypso_pp', name: 'Calypso', tool: 'UCGD/calypso-ucgd', kind: 'post', cond: 'calypso_annotate', desc: 'Runs the CALYPSO entry on the newest unannotated VCF.', out: ['VCF/Complete/*_calypso_final.vcf.gz']},
      ],
      [
        {doc: 'post_process#switches', id: 'mqc_mosaic', name: 'Report → Mosaic', tool: 'mosaicist.py', kind: 'post', cond: 'mosaic_upload_multiqc', isNew: true, desc: 'MULTIQC_TO_MOSAIC registers the finished report as a Mosaic project file, skipping it if it is already there. Retried twice, then skipped.', cmd: 'mosaicist.py add_data_file_to_project --skip_existing'},
      ],
    ],
    options: ['sequence_design', 'multiqc', 'mosaic_upload_multiqc', 'run_strling', 'vep_annotate', 'calypso_annotate'],
    outputs: ['Reports/', 'VCF/Complete', 'Mosaic project files'],
    notes: ['Uses the newest *unannotated.vcf.gz (or *phased.vcf.gz for ONT) in VCF/Complete. Move older VCFs aside if needed.'],
  },
  {
    anchors: {steps: 'mosaic#steps', params: 'mosaic#input', outputs: 'mosaic#steps', notes: 'mosaic#notes'},
    id: 'MOSAIC', group: 'followon', color: 'purple',
    title: 'Mosaic upload',
    summary: 'Pushes samples, pedigree, CRAM and VCF stats, and peddy/alignstats files to the project in Mosaic.',
    input: 'CRAMs, newest VCF, peddy, alignstats', profile: 'standard', docs: 'mosaic',
    stages: [
      [{id: 'pedigree', name: 'Pedigree', tool: 'mosaicist.py', kind: 'prep', desc: 'GENERATE_SAMPLE_FILE and PUSH_PEDIGREE. *_haplotag.cram files are ignored.'}],
      [
        {id: 'cramstats', name: 'CRAM stats', tool: 'mosaic bam', kind: 'qc', desc: 'Per-CRAM stats.', cmd: 'mosaic bam -r 38'},
        {id: 'vcfstats', name: 'VCF stats', tool: 'mosaic', kind: 'qc', desc: 'Stats on the joint VCF.'},
      ],
      [{doc: 'mosaic#steps', id: 'push', name: 'Gather + post', tool: 'mosaic post', kind: 'post', desc: 'MOSAIC_GATHER_STATS → gathered.mosaic.json.gz, then MOSAIC_PUSH.', cmd: 'mosaic post -c <mosaic_config>', out: ['Reports/mosaic/']}],
      [{doc: 'mosaic#production-vs-staging', id: 'attach', name: 'Attach + integrate', tool: 'mosaicist.py · public-utils', kind: 'post', desc: 'Attaches peddy HTML and alignstats JSON (not for ONT) to samples and runs the integrations so they show in Mosaic.'}],
    ],
    options: ['sequence_design'],
    outputs: ['Mosaic project', 'Reports/mosaic'],
    notes: ['localterm sets ext.args = "--prod". Comment it out in ucgd.master.config to target staging.', 'VCF and index are globbed separately; keep only the intended VCF in VCF/Complete.'],
  },
  {
    anchors: {steps: 'sv#steps', params: 'sv#input', outputs: 'sv#outputs', notes: 'sv#steps'},
    id: 'SV', group: 'followon', color: 'green',
    title: 'Structural variants',
    summary: 'Reruns short-read SV calling on every CRAM in PolishedCrams. The same steps run inside VAR and DGN.',
    input: 'PolishedCrams/*.cram', profile: 'standard', docs: 'sv',
    stages: [[S.smoove, S.manta]],
    options: [],
    outputs: ['VCF/Smoove', 'VCF/Manta'],
  },
  {
    anchors: {steps: 'jgt#steps', params: 'jgt#input', outputs: 'jgt#outputs', notes: 'jgt#notes'},
    id: 'JGT', group: 'followon', color: 'red',
    title: 'Joint genotyping',
    summary: 'Re-joint-calls existing DeepVariant gVCFs, for example with added background samples.',
    input: '--source_file (gVCF path in column 2)', profile: 'standard', docs: 'jgt',
    stages: [[S.glnexus], [S.ped], [S.vcfqc]],
    options: ['jgt_source'],
    outputs: ['VCF/Complete'],
  },
  {
    anchors: {steps: 'calypso#which-vcf-is-used', params: 'calypso#parameters', outputs: 'calypso#output', notes: 'calypso#which-vcf-is-used'},
    id: 'CALYPSO', group: 'followon', color: 'purple', isNew: true,
    title: 'Calypso',
    summary: 'Runs the external UCGD/calypso-ucgd pipeline on the newest unannotated VCF, or on an explicit --vcf in GeneKids mode.',
    input: 'newest unannotated VCF, or --vcf', profile: 'standard', docs: 'calypso',
    stages: [[{doc: 'calypso#parameters', id: 'calypso', name: 'RUN_CALYPSO', tool: 'UCGD/calypso-ucgd', kind: 'post', desc: 'Passes trio, HPO terms and the Mosaic project ID to Calypso.', out: ['VCF/Complete/*_calypso_final.vcf.gz']}]],
    options: ['genekids'],
    outputs: ['VCF/Complete'],
  },
];

// RNA control cohorts (folders under DiagnosticRNASeq/control_cohort/) -----------------
export const CONTROL_COHORTS = {
  whole_blood_local: 'Whole blood · 143 controls sequenced in-house at UCGD. Closest match to UCGD samples.',
  whole_blood_gtex: 'Whole blood · about 453 controls from the GTEx project. Larger, but another lab’s protocol.',
  fibroblasts_local: 'Cultured skin fibroblasts · 36 controls sequenced in-house at UCGD.',
  fibroblasts_gtex: 'Cultured skin fibroblasts · about 304 controls from the GTEx project.',
  muscle_sra: 'Skeletal muscle · about 35 public controls from NCBI’s Sequence Read Archive.',
};

export const KINDS = {
  prep: 'Prep',
  qc: 'QC',
  align: 'Align',
  call: 'Call',
  sv: 'SV / extras',
  post: 'Annotate / upload',
};

// "Which entry do I need?" ------------------------------------------------------------
export const CHOOSER = [
  {q: 'New short-read WGS or WES project', a: 'VAR'},
  {q: 'Short reads, force the diagnostic path', a: 'DGN'},
  {q: 'Oxford Nanopore reads', a: 'ONT'},
  {q: 'PacBio HiFi reads', a: 'PACBIO'},
  {q: 'RNA-seq outlier analysis', a: 'RNA'},
  {q: 'Add VEP, MultiQC or STRling to a finished project', a: 'POST_PROCESS'},
  {q: 'Push results into Mosaic', a: 'MOSAIC'},
  {q: 'Rerun SV calling only', a: 'SV'},
  {q: 'Re-joint-call gVCFs', a: 'JGT'},
  {q: 'Run Calypso prioritisation', a: 'CALYPSO'},
];

export const WHATS_NEW = [
  {t: 'RNA: use a prior WGS project’s DNA variant calls (Mosaic “Prior WGS project”)', to: '/docs/UCGD-Pipeline/entrypoints/rna#prior-wgs-project'},
  {t: 'RNA: OUTRIDER FPKM filter, candidate and outlier-burden tables, strand check', to: '/docs/UCGD-Pipeline/entrypoints/rna#changes-in-december'},
  {t: 'RNA: faster HaplotypeCaller with GATK RNA-seq settings', to: '/docs/UCGD-Pipeline/entrypoints/rna#changes-in-december'},
  {t: 'RNA: fixed Analysis/ folder, CRAM outputs, control cohort from Mosaic', to: '/docs/UCGD-Pipeline/entrypoints/rna#changes-in-december'},
  {t: 'MultiQC: UCGD QC content, failed-step table, upload to Mosaic', to: '/docs/UCGD-Pipeline/entrypoints/post_process#multiqc-report'},
  {t: 'Lossless check: short reads only, stops the run on failure', to: '/docs/UCGD-Pipeline/entrypoints/var#short-read-steps-var_process'},
  {t: 'Every container image pinned; recipes in containers/', to: '/docs/UCGD-Pipeline/entrypoints#containers'},
  {t: 'ONT, PACBIO and CALYPSO entries; VAR dispatches on sequence_design', to: '/docs/UCGD-Pipeline/entrypoints#release-notes'},
  {t: '--fqf_mode and the FastQforward stall watchdog', to: '/docs/UCGD-Pipeline/entrypoints/var#fastqforward-run-mode'},
];

// Homepage cards ---------------------------------------------------------------------
export const HOME_CARDS = {
  VAR: {blurb: 'Short-read WGS and WES, or ONT/PacBio by sequence_design.', tools: ['FastQforward', 'BWA-MEM2', 'DeepVariant', 'GLnexus']},
  DGN: {blurb: 'The short-read path for diagnostic projects, with STRling in post-processing.', tools: ['FastQforward', 'DeepVariant', 'smoove', 'Manta']},
  ONT: {blurb: 'Nanopore reads with phasing, SVs, CpG methylation and repeats.', tools: ['minimap2 lr:hq', 'WhatsHap', 'Sniffles2', 'modkit']},
  PACBIO: {blurb: 'HiFi reads with joint phasing, SVs, CNVs and tandem repeats.', tools: ['pbmm2', 'HiPhase', 'pbsv', 'TRGT']},
  RNA: {blurb: 'Expression and splicing outliers ranked against a control cohort.', tools: ['STAR', 'OUTRIDER', 'LeafCutterMD', 'SPOT']},
  POST_PROCESS: {blurb: 'Switchable MultiQC, STRling, VEP and Calypso on a finished project.', tools: ['VEP 104', 'MultiQC', 'STRling']},
  MOSAIC: {blurb: 'Pedigree, stats and QC files pushed into the Mosaic project.', tools: ['mosaic CLI', 'mosaicist.py']},
  SV: {blurb: 'Rerun short-read structural-variant calling on existing CRAMs.', tools: ['smoove', 'Manta']},
  JGT: {blurb: 'Re-joint-call DeepVariant gVCFs, e.g. with background samples.', tools: ['GLnexus', 'peddy']},
  CALYPSO: {blurb: 'Variant prioritisation on the newest joint VCF.', tools: ['calypso-ucgd']},
};

export const DATA_TYPES = ['Short-read WGS / WES', 'Oxford Nanopore', 'PacBio HiFi', 'Bulk RNA-seq'];
