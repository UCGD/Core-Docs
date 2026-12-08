---
title: Project setup
---

# Project setup

Every UCGD project starts in [Mosaic](https://mosaic.chpc.utah.edu/#/projects) and is then built, checked, processed and delivered automatically by the UCGD orchestrator, `UCGDPipeline`. This page follows a project from creation to completion: what you do, what UCGD does for you, and what each status means.

:::tip At a glance
1. Create the project in Mosaic and pick its **scope of work**.
2. UCGD builds the project space on CHPC (status **built**).
3. Add samples, upload files and fill in the required attributes.
4. Complete the **Submit for processing** task (status **queue**).
5. UCGD writes the run configuration and launches Nextflow (status **processing**).
6. Results are pushed to Mosaic and post-processed (status **complete**).
:::

## Before you start

| You need | Where to get it |
|----------|-----------------|
| A CHPC account with Protected Environment (PE) access | [Getting started at CHPC](/docs/CHPC_Guide/Getting_Started_at_CHPC) |
| An approved University of Utah IRB that covers the data | U of U IRB system; the IRB number is a required project attribute |
| A Mosaic account | [Request a user account](https://redcap.link/ucgd_users) |
| A billing account and a UCGD analyst contact | Required project attributes for every scope of work |

Only users whose Mosaic account is linked to a CHPC account get file access to the project (see [Access and permissions](#access-and-permissions)).

## 1. Create the project in Mosaic

Start a new project from [Mosaic → New project](https://mosaic.chpc.utah.edu/#/projects/new). Creating it sends a `project_created` activity to the UCGD webhook, which puts the project on the `new_projects` queue with status **new_project**.

### Choose a scope of work

The scope of work decides which attribute form the project gets, which files it accepts and how it is processed.

| Scope | Name | Accepted sample files | Processing |
|-------|------|-----------------------|------------|
| `VAR` | Standard variant calling | BAM, CRAM, FASTQ | [`VAR`](/docs/UCGD-Pipeline/entrypoints/var) entry; ONT and PacBio projects are dispatched by `sequence_design` |
| `DGN` | Diagnostic | BAM, CRAM, FASTQ | Same queue as `VAR`; STRling is switched on in post-processing |
| `JGT` | Joint genotyping | VCF (gVCF) | [`JGT`](/docs/UCGD-Pipeline/entrypoints/jgt) entry |
| `VRC` | Variant recalling / re-joint genotyping | VCF | `VRC` queue (VCF uploads) |
| `RNA` | RNA-seq | FASTQ | [`RNA`](/docs/UCGD-Pipeline/entrypoints/rna) entry |
| `ANL` | Data analysis only | — | Not processed by the pipeline |
| `SEQ` | Sequencing only | — | Not processed by the pipeline |
| `STG` | Data storage only | — | Project space is built and the project is set to **complete** straight away |

### Required attributes by scope

Each scope attaches its own attribute form. Attributes marked ✓ are required before the project can be submitted; ○ is optional.

| Attribute | VAR | DGN | JGT | VRC | RNA | ANL | SEQ | STG |
|-----------|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| PI first name, last name, email | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Billing account | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| IRB number | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| UCGD analyst | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | | |
| VCF annotations | ✓ | ✓ | ✓ | ✓ | | ✓ | | |
| Sequence design (WGS, WES, ONT, PacBio, …) | ✓ | ✓ | ✓ | ✓ | ✓ | | | |
| Molecule type | ✓ | ✓ | ✓ | ✓ | ✓ | | | |
| Tissue type | ✓ | ✓ | ✓ | ✓ | ✓ | | | |
| Library PCR (PCR-based or PCR-free) | ✓ | ✓ | | ✓ | | | | |
| Diagnostic type | | ✓ | | | | | | |
| RNA control cohort | | | | | ✓ | | | |
| Prior WGS project (optional) | | | | | ○ | | | |

Several of these attributes change how the data is processed:

| Attribute | Effect on processing |
|-----------|----------------------|
| Sequence design | Picks the workflow and DeepVariant model. `ONT` and `PacBio` run the long-read workflows; anything else runs the short-read workflow. WGS projects use the UCGD WGS region BED; other designs use the genic region BED. |
| Library PCR | `PCR-based` → FastQforward runs with `-pcr`; otherwise `-nopcr`. |
| Tissue type | `Saliva` → alignment seed 26; anything else → 19. |
| RNA control cohort | The control cohort OUTRIDER and LeafCutterMD compare against, for example `whole_blood_local` or `fibroblasts_gtex`; it names a folder of control data and must match the samples' tissue. An RNA project is not launched until it is set. See [available control cohorts](/docs/UCGD-Pipeline/entrypoints/rna#available-control-cohorts). |
| Prior WGS project | Optional. The Mosaic project ID of an earlier WGS project for the same individual(s), for example `12345`. When set, the RNA run uses that project's DNA variant calls instead of calling variants from the RNA; when blank, variants are called from the RNA with GATK. Sample IDs must match between the two projects. See [Prior WGS project](/docs/UCGD-Pipeline/entrypoints/rna#prior-wgs-project). |
| Reference | `GRCh38` turns on FastQforward annotations (`fqfAnnos = all`). |
| Pedigree and HPO terms (sample level) | A trio and HPO terms are detected automatically and passed to Calypso. |

## 2. UCGD builds the project space

The `new_projects` step runs on CHPC and, for each new project:

1. **Adds the UCGD core users** to the Mosaic project with their default roles.
2. **Creates the project folders** under the project's data path (the `data_path` attribute), including every results folder the pipeline can write to:

```
<data_path>/
├── External/                      shared with project users (ACL-controlled)
│   ├── Analysis/
│   └── <project_id>_sample_template.tsv
├── Scratch -> <common_scratch>/<project_id>/Scratch
│   ├── BAMs/  Fastqs/  VCFs/
│   └── nextflow/                  run folder: config, params, logs, work/
└── UCGD/GRCh38/
    ├── Data/      PolishedCrams, HaplotagCrams, HiFiBams, Modkit
    ├── VCF/       Complete, GVCFs, Smoove, Manta, Sniffles, Straglr, PBSV, HiPhase, ParaPhase, TRGT
    ├── Reports/   fastp, alignstats, goleft, peddy, stats, strling, mosaic, runlogs, hiPhase
    └── RNASeq/    Data/Kallisto and Reports (fastp, alignstats, kallisto, rnaqc); RNA runs add Analysis/
```

3. **Sets permissions** on the project (`extra-acl` for the UCGD service accounts) and on `External/` for every project member, based on their Mosaic role.
4. **Creates a ubox (Globus) space** and posts its link to the Mosaic project.
5. **Uploads a sample template** (`UCGD_Sample_Template.tsv`) to the project.
6. **Writes `ucgd_post_params.yaml`** and links the production pipeline code into `Scratch/nextflow/` (see [step 5](#5-ucgd-configures-and-launches-the-run)).
7. **Sets the status to built** and moves the project to the `built_projects` queue. `STG` projects are set straight to **complete**.

If the project folder already exists, build-out is skipped and the request is logged for review.

## 3. Add samples, files and attributes

### Samples and sample files

Add your samples to the Mosaic project, then attach each sample's data files. The sample template lists one row per sample:

| Column | Meaning |
|--------|---------|
| `file_path` | Full CHPC path of the file, written as `file://<data_path>/External/<file>` |
| `file_sample_name` | Sample name as it appears in Mosaic |
| `sample_id` | Mosaic sample ID (pre-filled) |

Add a row for every file; a sample with several FASTQs has several rows. Put the files in the project's `External/` folder (by [Globus](/docs/CHPC_Guide/Globus) or another [transfer method](/docs/CHPC_Guide/Transfering_Data)) so the paths match.

Only file types accepted by the scope are used (see the [scope table](#choose-a-scope-of-work)). If any sample has no files, UCGD opens an **Add files for samples** task and the project waits.

### Attributes and tasks

UCGD checks the project automatically on every pass of the `built_projects` queue:

- **Attributes:** every required attribute must have a value. Attributes with a fixed list of allowed values are validated; a wrong value re-opens a **Set project attribute value** task with a message naming the attribute.
- **Tasks:** every Mosaic task on the project must be complete.
- **Samples:** the project must have at least one sample, and every sample at least one file.

Projects can wait in `built_projects` as long as needed. Every 10 days the queue message is refreshed so the project is never dropped.

## 4. Submit for processing

When attributes, tasks and sample files all pass, UCGD:

1. Adds a **Submit for processing** task to the project.
2. Emails the UCGD core users that the project is ready.
3. Sets the status to **queue** and moves the project to `queued_projects`.

Complete the **Submit for processing** task in Mosaic when you want processing to start. Until then the project stays queued, and every check runs again on each pass.

## 5. UCGD configures and launches the run

Once the task is complete, `queued_projects` prepares the run in `Scratch/nextflow/`:

| File | Contents |
|------|----------|
| `External/source_files_ids.txt` | One line per accepted file: `<sample name><TAB><CHPC path>`. This is the `--source_file` for the run. |
| `project.config` | `includeConfig './ucgd.master.config'`, then every project param: output folders, project name, Mosaic ID, `sequence_design`, `pcrLibrary`, `align_seed`, `fqfAnnos`, `regionBeds`, `glnexus_yaml`, `trio`, `hpo`, the trace file and `workDir = Scratch/nextflow/work`. |
| `ucgd_post_params.yaml` | Post-processing switches: `multiqc`, `mosaic` and `vep_annotate` are on; `calypso_annotate` is on for `VAR`, `DGN`, `JGT` and `VRC`; `run_strling` is on for `DGN`. |
| `ucgd_main.nf`, `ucgd.master.config`, `modules/`, `subworkflows/`, `workflows/`, `scripts/`, `bin/` | Links to the production pipeline copy. |

The project is then sent to its scope-of-work queue (`VAR` and `DGN` → `VAR`; `JGT`, `VRC` and `RNA` → their own queue) and its status is set to **processing**.

`process_projects` takes it from there. It reads the Mosaic sequence design (`ONT` → `--sequence_design ONT`, `PacBio` → `PACBIO`, anything else → `VAR`). For RNA projects it also reads **RNA control cohort** and adds `--control_cohort <value>`; if that attribute is empty, the project is not launched, and the reason is logged and posted to the UCGD notification channel. If **Prior WGS project** is set, it finds that project's newest joint VCF and adds `--genomic_vcf_path <VCF>`; if the value can't be used (not a project ID, or no VCF found), the project is not launched either. Then it launches:

```
nextflow -log <QUEUE>.log run Scratch/nextflow/ucgd_main.nf \
  -c project.config -params-file ucgd_post_params.yaml \
  -entry <QUEUE> --sequence_design <VAR|ONT|PACBIO> \
  -with-trace UCGD_<QUEUE>_Trace_Report.txt -with-report <QUEUE>_project_report.html \
  -profile <standard|rna> -resume [--control_cohort <value>] [--genomic_vcf_path <VCF>]
```

What each entry does is described in [Entry workflows](/docs/UCGD-Pipeline/entrypoints) and shown step by step in the [Pipeline explorer](/pipeline).

## 6. Mosaic upload, post-processing and completion

A successful run moves through two more queues:

1. **`MOSAIC`** — runs the [`MOSAIC`](/docs/UCGD-Pipeline/entrypoints/mosaic) entry: pedigree, CRAM and VCF stats, and peddy and alignstats files are pushed to the project.
2. **`POST_PROCESS`** — runs the [`POST_PROCESS`](/docs/UCGD-Pipeline/entrypoints/post_process) entry with the switches in `ucgd_post_params.yaml` (MultiQC, VEP, Calypso, STRling). The MultiQC report is registered as a file on the Mosaic project. RNA projects register their own RNA MultiQC report during the RNA run.
3. **`complete_projects`** — status is set to **complete** and the UCGD core users are emailed for review.

Every launch, success and failure is also posted to the UCGD notification channel.

## Project status reference

| Status | Queue | Meaning | What happens next |
|--------|-------|---------|-------------------|
| **new_project** | `new_projects` | Created in Mosaic, not yet built | UCGD builds the project space |
| **built** | `built_projects` | Project space exists; waiting for samples, files, attributes or tasks | Fix any open tasks in Mosaic |
| **queue** | `queued_projects` | Ready; waiting for the owner to submit | Complete **Submit for processing** |
| **processing** | scope queue → `processing` → `MOSAIC` → `POST_PROCESS` | Nextflow is running | Results appear in the project folders and Mosaic |
| **complete** | `complete_projects` | Processing and post-processing finished (or `STG` project) | Review results |

## Access and permissions

Project access follows Mosaic roles:

- **Adding a user** to the Mosaic project triggers a `user_add` activity. If the user has a CHPC account, UCGD links the project into their UCGD projects folder and grants access to `External/`.
- **Removing a user** triggers `user_remove`, which removes the project link and rebuilds the `External/` permissions.
- `External/` permissions follow each member's Mosaic role: roles that can edit get read-write (`rwx`); read-only roles get read-only (`r--`).
- Users without a CHPC account are skipped; add them again once their account exists.
- A nightly job re-syncs Mosaic roles and resets permissions.

## Behind the scenes

### AWS webhook and queues

| Component | Production | Development | Role |
|-----------|-----------|-------------|------|
| API Gateway | `prod_ucgd_api` | `dev_ucgd_api` | Receives Mosaic activity webhooks |
| Lambda | `activity_update` | `dev_activity_update` | Splits activities by type (new project, user add/remove, task completed, attributes, other) onto the right queue |
| Lambda | `activity_process` | `dev_activity_process` | New projects: data path, Globus link, default roles, status `new_project`; user activities → `user_add`/`user_remove` |

| Queue | Holds |
|-------|-------|
| `activity_update` (+ `activity_update_dl` dead letter) | Raw activities from the API |
| `new_projects`, `built_projects`, `queued_projects` | Projects moving through setup |
| `VAR`, `VRC`, `JGT`, `RNA`, `MOSAIC`, `POST_PROCESS` | Projects waiting for that processing step |
| `processing`, `complete_projects` | Running and finished projects |
| `task_complete`, `user_add`, `user_remove`, `experiment`, `catchall` | Other Mosaic activities |

### Operator commands

`UCGDPipeline` runs on a schedule, and operators can call any step by hand:

| Command | Use |
|---------|-----|
| `UCGDPipeline build_out_project` | Build the project space for one Mosaic project |
| `UCGDPipeline check_project_form_attributes` | Check a project's required attributes |
| `UCGDPipeline new_projects` / `built_projects` / `queued_projects` / `process_projects` | Run one stage of the lifecycle |
| `UCGDPipeline puker` | Show a queue's raw messages without deleting them |
| `UCGDPipeline delete_message` | Remove one queue message |
| `UCGDPipeline list_queues` / `create_queue` / `purge_queue` | Queue maintenance |

To rerun or resume a project by hand, see [Entry workflows](/docs/UCGD-Pipeline/entrypoints).

### Moving from development to production

| Task | Steps |
|------|-------|
| AWS Lambda | Download the dev Lambda code as a zip, upload it to the production function, and change `dev_env = True` to `dev_env = False`. |
| Pipeline code on CHPC | Add `--prod` to `UCGDPipeline` commands. |
| `ucgd.master.config` | Keep `ext.args = "--prod"` on the `localterm` label to target production Mosaic; comment it out for staging. |
