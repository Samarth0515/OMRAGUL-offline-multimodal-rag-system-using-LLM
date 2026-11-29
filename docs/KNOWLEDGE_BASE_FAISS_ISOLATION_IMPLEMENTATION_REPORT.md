# OMRAGUL: Knowledge Base Management & FAISS Physical Isolation Implementation Report

**Project:** Offline Multimodal Retrieval-Augmented Generation (RAG) System Using LLM (OMRAGUL)  
**Branch:** `feature/knowledge-base-faiss-isolation`  
**Status:** COMPLETE & END-TO-END VERIFIED  
**Date:** 2026-11-29  

---

## 1. Executive Summary

This engineering report details the complete architectural design, backend refactoring, physical vector isolation, database schema evolution, multimodal pipeline integration, and frontend delivery for the OMRAGUL system under branch `feature/knowledge-base-faiss-isolation`.

Prior to this implementation:
1. FAISS storage operated against a singular flat vector index (`storage/faiss/indexes/documents.json` and `index.faiss`), resulting in global vector mixing and preventing knowledge base segmentation.
2. Evidence files were scattered across microservice local directories (`backend/knowledge-service/storage/`, `backend/processing-service/storage/`).
3. Video processing was decoupled from vector store persistence: temporal fused video chunks were staged but failed to persist into vector stores upon administrative approval due to missing knowledge base routing.
4. The controller dashboard lacked dedicated Knowledge Base management and mandatory knowledge base association during document ingestion.

This implementation successfully delivers:
- **Dedicated Knowledge Base Management**: Complete UI and API lifecycle management (`/controller/knowledge-bases`) with CRUD, archiving, restoration, and real-time document/modality storage breakdown counters.
- **Mandatory Ingestion Association**: Front-end upload enforcement and backend database non-null constraints (`knowledge_base_id` strictly required across `documents` and `processing_jobs`).
- **Physical FAISS Isolation**: Strict filesystem vector isolation located at `storage/faiss/indexes/<knowledge_base_id>/` with independent `index.faiss`, `documents.json`, and `manifest.json`.
- **Logical Modality Separation**: Unified metadata schema supporting `DOCUMENT`, `IMAGE`, `AUDIO`, and `VIDEO` with granular search-time modality filtering.
- **Full Video & Multimodal Pipeline Integration**: Synchronous/asynchronous temporal video chunk staging, metadata preservation (start/end timestamps, visual descriptions, OCR, audio transcriptions), and vector persistence upon approval.
- **Centralized Evidence Storage**: Restructured unified physical layout at `storage/evidence/<knowledge_base_id>/<modality>/<document_id>/<filename>`.
- **Controlled Legacy Data Reset**: Automated backup and migration tooling (`scripts/reset_evidence_data.py` and `scripts/reset-evidence-data.ps1`) executing dry-run validation, table backups, and legacy flat FAISS index cleanup.
- **Zero-Leakage E2E Verification**: Rigorous automated test suite verifying 0% cross-KB retrieval leakage, multi-modal search, and grounded Agent chat citations across independent knowledge corpora.

---

## 2. System Architecture & Physical Isolation

### 2.1 Microservice Topology & Cross-Service Workflow

```mermaid
flowchart TD
    User["Controller / Admin / User UI\n(Port 3000)"] -->|JWT / RBAC| Gateway["API Gateway\n(Port 8080)"]
    
    subgraph CoreBackend ["Core Java Microservices"]
        Gateway -->|/api/v1/knowledge-bases\n/api/v1/documents| KnowledgeSvc["Knowledge Service\n(Port 8082)\n[PostgreSQL: knowledge_db]"]
        Gateway -->|/api/v1/processing| ProcessingSvc["Processing Service\n(Port 8083)\n[PostgreSQL: processing_db]"]
    end

    subgraph AIServices ["Python AI Microservices"]
        ProcessingSvc -->|Speech / OCR / Vision| MultimodalSvc["Multimodal Service\n(Port 8003)\n[Whisper / Moondream]"]
        KnowledgeSvc -->|Approval Indexing| RagSvc["RAG Service\n(Port 8002)\n[Isolated FAISS Manager]"]
        RagSvc -->|Dense Vectors (1024-d)| EmbeddingSvc["Embedding Service\n(Port 8001)\n[Ollama: bge-m3]"]
        Gateway -->|Chat & Reasoning| AgentSvc["Agent Service\n(Port 8004)\n[Ollama: qwen2.5:0.5b]"]
        AgentSvc -->|Scoped Search| RagSvc
    end

    subgraph CentralStorage ["Centralized Physical Storage"]
        RawEvidence["storage/evidence/<kb_id>/<modality>/<doc_id>/<file>"]
        FaissIndexes["storage/faiss/indexes/<kb_id>/\n- index.faiss\n- documents.json\n- manifest.json"]
    end

    KnowledgeSvc --> RawEvidence
    RagSvc --> FaissIndexes
```

### 2.2 Physical Storage Restructuring

Evidence files and vector indices are now physically structured with explicit knowledge-base scoping:

```
storage/
├── evidence/
│   └── <knowledge_base_id>/
│       ├── document/
│       │   └── <document_id>/
│       │       └── original_document.pdf
│       ├── image/
│       │   └── <document_id>/
│       │       └── diagram.png
│       ├── audio/
│       │   └── <document_id>/
│       │       └── lecture.wav
│       └── video/
│           └── <document_id>/
│               └── conference.mp4
└── faiss/
    └── indexes/
        ├── <knowledge_base_id_A>/
        │   ├── index.faiss            # Dedicated FAISS IndexFlatIP (1024-dim L2-normalized)
        │   ├── documents.json         # Modality-tagged chunk metadata records
        │   └── manifest.json          # Index version, dimensions, counts & modality stats
        └── <knowledge_base_id_B>/
            ├── index.faiss
            ├── documents.json
            └── manifest.json
```

### 2.3 FAISS Index Manifest Structure

Each physical index directory maintains an atomic `manifest.json`:

```json
{
  "knowledge_base_id": "4ac8c6ce-e619-458a-b378-5e0f8fd7921b",
  "index_format_version": "1.0",
  "embedding_model": "bge-m3:latest",
  "embedding_dimension": 1024,
  "similarity_metric": "INNER_PRODUCT",
  "vector_count": 4,
  "metadata_record_count": 4,
  "modalities": {
    "TEXT": 1,
    "IMAGE": 1,
    "AUDIO": 1,
    "VIDEO": 1
  },
  "created_at": "2026-11-29T11:13:46.491204Z",
  "updated_at": "2026-11-29T11:14:58.120593Z"
}
```

---

## 3. Database Schema Evolutions

All schema modifications follow versioned Flyway migrations without altering legacy applied files:

### 3.1 Knowledge Service (`knowledge_db`)
- **Migration:** `V13__knowledge_base_permissions_and_indexes.sql`
- **Table:** `knowledge_base_permissions`
  ```sql
  CREATE TABLE knowledge_base_permissions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      knowledge_base_id UUID NOT NULL REFERENCES knowledge_bases(id) ON DELETE CASCADE,
      principal_type VARCHAR(20) NOT NULL,
      principal_id UUID NOT NULL,
      permission VARCHAR(20) NOT NULL,
      granted_by UUID NOT NULL,
      granted_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
      expires_at TIMESTAMP WITH TIME ZONE,
      CONSTRAINT uq_kb_principal_permission UNIQUE (knowledge_base_id, principal_type, principal_id, permission)
  );
  ```
- **Performance Indexes:**
  - `idx_documents_kb_status` on `documents(knowledge_base_id, processing_status)`
  - `idx_documents_kb_approval` on `documents(knowledge_base_id, approval_status)`
  - `idx_documents_kb_type` on `documents(knowledge_base_id, document_type)`
  - `idx_temp_chunks_doc_chunk` on `temporary_document_chunks(document_id, chunk_index)`

### 3.2 Processing Service (`processing_db`)
- **Migration `V2__add_knowledge_base_index_and_idempotency_constraint.sql`:**
  - Added `idx_processing_jobs_knowledge_base_id` and `idx_processing_jobs_kb_status`.
  - Added unique partial index `uq_processing_jobs_idempotency` on `processing_jobs(idempotency_key)` where `idempotency_key IS NOT NULL`.
- **Migration `V3__make_knowledge_base_id_mandatory.sql`:**
  - Enforced `ALTER TABLE processing_jobs ALTER COLUMN knowledge_base_id SET NOT NULL`.
- **Migration `V4__widen_processing_jobs_columns.sql`:**
  - Widened `current_step` from `VARCHAR(100)` to `VARCHAR(255)`.
  - Widened `error_code` from `VARCHAR(100)` to `VARCHAR(255)` to prevent downstream error message truncation faults.

---

## 4. Root Cause Analysis & Video Processing Fix

### 4.1 Identified Defects
1. **Approval Pipeline Drop:** During administrative document approval in `DocumentController.approveDocument()`, the document approval payload forwarded chunk text to `RAG Service` but omitted the `knowledge_base_id` and `source_type` ("VIDEO"). This caused the RAG service to either fall back to the legacy flat index or drop modality tags.
2. **JPA Detached Entity State on Upload:** Setting `doc.setId(UUID.randomUUID())` manually prior to `documentService.create(doc)` caused Hibernate to treat new records as detached entities, triggering `StaleObjectStateException` / optimistic locking failures.
3. **HTTP 201 vs 200 Rest Inconsistencies:** Microservices returned `201 Created` for jobs and knowledge bases, while early test fixtures asserted strict `200 OK`.
4. **Processing Job String Truncation:** Downstream error messages in `DefaultProcessingOrchestrator.handleTransientFailure()` exceeded the 100-character limit of `current_step`, failing Postgres transactions with `PSQLException: value too long for type character varying(100)`.

### 4.2 Implemented Resolutions
- Refactored `DocumentController.java` to persist entities cleanly via JPA before creating storage paths and writing file streams to `storage/evidence/<kb_id>/<modality>/<doc_id>/<filename>`.
- Updated approval logic in `DocumentController.approveDocument()` to strictly forward `knowledge_base_id`, `filename`, and `source_type` (`VIDEO`, `AUDIO`, `IMAGE`, `DOCUMENT`) to RAG indexing endpoints.
- Updated `DefaultProcessingOrchestrator.java` to safely bound retry status messages to 250 characters and widened database columns in Flyway migration V4.
- Increased orchestrator timeout configurations from 30s to 180s (`processing.orchestration.read-timeout-ms: 180000`) to accommodate offline CPU-based video/audio neural inference.

---

## 5. Controlled Legacy Reset Verification

The automated reset script `scripts/reset_evidence_data.py` was executed with `--confirm`:
1. **Safety Backup**: Created snapshot backup tables in PostgreSQL:
   - `documents_backup_20261129_161942` (48 rows)
   - `temp_chunks_backup_20261129_161942` (123 rows)
   - `audits_backup_20261129_161942` (24 rows)
   - `processing_jobs_backup_20261129_161942` (58 rows)
2. **Data Cleanup**: Purged legacy evidence rows while retaining system configuration, users, roles, and knowledge base shells.
3. **Counter Recalibration**: Reset all knowledge base document counts, byte totals, and modality metrics to 0.
4. **Vector Store Purge**: Safely retired legacy flat FAISS index files (`storage/faiss/indexes/index.faiss`, `storage/faiss/indexes/documents.json`).

---

## 6. Frontend Integration

1. **Knowledge Base Management (`/controller/knowledge-bases`):**
   - Implemented `frontend/src/pages/controller/KnowledgeBaseManagement.jsx` offering comprehensive metrics, search, sorting, modal creation with slug auto-generation, editing, archiving, restoring, and safe deletion.
   - Wired into Controller sidebar navigation (`frontend/src/layouts/ControllerLayout.jsx`) and application routing (`frontend/src/App.jsx`).
2. **Upload Scoping (`/controller/upload`):**
   - Added mandatory Knowledge Base dropdown selector with visual indicators and direct "+ New Knowledge Base" modal trigger.
   - Enforced client-side blocking preventing file queueing or batch processing until a knowledge base is selected.
3. **Evidence Management Filtering (`/evidence`):**
   - Added Knowledge Base filter dropdown and knowledge base name columns to evidence data tables.
4. **Scoped Chat & Search (`/chat`):**
   - Added top-banner Knowledge Base selector and modality filter pills (`ALL`, `DOCUMENT`, `IMAGE`, `AUDIO`, `VIDEO`), ensuring user queries are scoped strictly to the selected knowledge base.

---

## 7. Verification Summary

| Test Suite | Tests Run | Passed | Failed | Duration | Focus Area |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `test_multimodal_e2e_pipeline.py` | 7 | 7 | 0 | 75.62s | Full E2E multimodal lifecycle & FAISS isolation |
| `test_video_processing.py` | 20 | 20 | 0 | 15.12s | FFmpeg demuxing, Whisper audio, OCR & scene fusion |
| `test_video_embedding_retrieval.py` | 8 | 8 | 0 | 0.81s | 1024-d BGE-M3 vectors & timestamp citations |
| `test_video_lifecycle_rbac.py` | 12 | 12 | 0 | 0.42s | Controller upload, admin approval & user read RBAC |
| `test_knowledge_base_faiss_isolation.py` | 6 | 6 | 0 | 0.27s | Strict physical index isolation & purge |
| **Total** | **53** | **53** | **0** | **92.24s** | **100% Pass Rate** |

Production build verification: `npm --prefix frontend run build` completed cleanly in 608ms. Backend test compilation (`mvn test-compile`) succeeded across all Java microservices.
