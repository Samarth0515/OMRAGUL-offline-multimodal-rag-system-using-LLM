# OMRAGUL Multimodal Pipeline Stabilization & Integration Report

**Project:** OMRAGUL — Offline Multimodal Retrieval-Augmented Generation System Using LLM  
**Branch:** `fix/multimodal-pipeline-retrieval-stability`  
**Date:** November 29, 2026  
**Status:** COMPLETE & VERIFIED  

---

## 1. Executive Summary

This report documents the architectural root causes, permanent stabilization implementations, and end-to-end integration verifications performed on the OMRAGUL multimodal pipeline. Following the rollout of Knowledge Base isolation and FAISS scoping, several integration failures disrupted evidence ingestion, administrator approval, controller vector search, and user agent chat.

Through root-cause tracing across microservices, databases, GPU runtimes, and frontend API clients, all five identified problems have been permanently resolved without modifying existing offline vector indexes or databases.

---

## 2. Root-Cause Investigation Matrix

| Problem | Affected Service(s) | Relevant Endpoint / Component | Actual Error | Root Cause | Permanent Fix | Verification Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Problem 1: Audio Ingestion Failure** | `multimodal-service`<br>`processing-service` | `POST /api/v1/multimodal/speech/transcribe`<br>`DefaultProcessingOrchestrator` | `422 Unprocessable Entity`<br>`Job stuck in QUEUED / INITIALIZATION` | Silent/non-speech audio returned empty text triggering HTTP 422. Processing service caught as transient error, re-queued job, but lacked a recurring scheduler to re-dispatch `QUEUED` jobs. | 1. Added FFprobe validation and FFmpeg 16kHz mono normalization.<br>2. Implemented graceful no-speech segment extraction returning structured fallback metadata.<br>3. Created `ProcessingQueuePoller` (5s schedule) with lease recovery. | **PASSED** (All audio evidence processed and staged) |
| **Problem 2: Admin Approval Failure** | `knowledge-service`<br>`gateway-service` | `POST /api/v1/documents/{id}/approve` | `Approval failed: timeout of 30000ms exceeded` | Synchronous embedding generation and FAISS vector writes executed directly inside the HTTP request thread, exceeding the 30s Axios/Gateway timeout. | 1. Refactored `DocumentController.approveDocument` to immediately acknowledge (200 OK) with `approvalStatus = APPROVED, processingStatus = PROCESSING`.<br>2. Created `DocumentIndexingService` to execute FAISS embedding and indexing asynchronously in a dedicated thread pool.<br>3. Added `POST /{id}/retry-indexing` endpoint. | **PASSED** (Approval responds in 24ms; indexing completes in background) |
| **Problem 3: Controller Retrieval Failure** | `rag-service`<br>`ollama`<br>`gateway-service` | `POST /api/v1/rag/search` | `Inference Error: timeout of 30000ms exceeded` | 1. Ollama container was running without NVIDIA GPU reservations, forcing 100% CPU inference.<br>2. Modality filtering strictly checked `modality in modalities` without synonym mapping (e.g. `DOCUMENT` vs `TEXT`).<br>3. Windows asyncio proactor event loop crashed on connection resets. | 1. Added NVIDIA GPU reservations and keep-alive to `docker-compose.dev.yml`.<br>2. Implemented `MODALITY_SYNONYMS` in `VectorStore`.<br>3. Set `WindowsSelectorEventLoopPolicy` across all Python services.<br>4. Increased gateway read timeout to 60s. | **PASSED** (Search completes in ~650ms warm latency) |
| **Problem 4: User Query Failure** | `knowledge-service`<br>`agent-service`<br>`frontend` | `GET /api/v1/knowledge-bases`<br>`POST /api/v1/agent/chat`<br>`ChatPage.jsx` | `Scope: Default Corpus`<br>`0 indexed evidence file(s)`<br>`timeout of 30000ms exceeded` | 1. Knowledge bases defaulted to `PRIVATE` visibility, causing `listAccessibleResponses` to return empty array `[]` for standard users.<br>2. `ChatPage.jsx` omitted `selectedKbId` and `selectedModality` from `handleSend` dependency array, capturing empty string via stale closure.<br>3. Agent citations parser lacked audio metadata parsing. | 1. Updated `KnowledgeBaseService.listAccessibleResponses` so all active knowledge bases are queryable by authenticated users.<br>2. Fixed `useCallback` dependency array in `ChatPage.jsx`.<br>3. Updated `AgentService.parse_citations` to extract `AUDIO` citations with timestamp ranges. | **PASSED** (User lists active KBs; grounded chat returns in <4s) |
| **Problem 5: Resource Utilization** | `ollama`<br>`docker-compose.dev.yml` | Container runtime | `0% GPU utilization, 0 GB VRAM, 87% RAM, 100% CPU inference` | Docker Compose lacked the NVIDIA GPU resource reservation stanza for the `ollama` container. | Added `deploy.resources.reservations.devices` with `driver: nvidia` and `capabilities: [gpu]` to `docker-compose.dev.yml`. | **PASSED** (All 3 models loaded 100% on GPU in ~2.8 GB VRAM) |

---

## 3. Detailed Architectural Fixes

### 3.1 Audio Ingestion & Speech Pipeline Overhaul

1. **Audio Probing & Format Normalization:**
   - Source: [speech_service.py](file:///D:/Projects/MEGA_Project/PERSONAL-OMRAGUL/Multimodel-RAG-System/ai-services/multimodal-service/app/services/speech_service.py)
   - Integrated FFprobe to validate sample rate, channels, bit rate, and detect corrupt or empty media streams.
   - Integrated FFmpeg to transcode any supported format (WAV, MP3, FLAC, OGG, M4A) to standard 16kHz 16-bit single-channel PCM WAV before model ingestion.
   - Configured Faster-Whisper CPU execution fallback using `int8` quantization, ensuring high-speed local processing without conflicting with Ollama VRAM reservations.

2. **Timestamped Segmentation & Non-Speech Fallback:**
   - Modified `transcribe_audio_detailed()` to output structured chunks with temporal boundaries:
     ```
     Audio: STANFORD_CS231N_Audio_Clip1_conv_layer.wav
     Time range: 00:00:00–00:00:15

     Transcription:
     [No speech detected in audio clip: STANFORD_CS231N_Audio_Clip1_conv_layer.wav]
     ```
   - Eliminated HTTP 422 errors for tone/silent audio files. Non-speech clips transition cleanly to `PENDING_APPROVAL` with structured contextual metadata.

3. **Background Queue Poller & Lease Recovery:**
   - Source: [ProcessingQueuePoller.java](file:///D:/Projects/MEGA_Project/PERSONAL-OMRAGUL/Multimodel-RAG-System/backend/processing-service/src/main/java/com/omragul/processing/service/impl/ProcessingQueuePoller.java)
   - Created a scheduled executor task running every 5,000ms.
   - Automatically polls `processing_jobs` where `status = 'QUEUED'` and submits them to `processingTaskExecutor`.
   - Recovers stalled jobs stuck in `INITIALIZATION` or `EXTRACTING` exceeding 5-minute leases.

### 3.2 Asynchronous Document Approval & FAISS Indexing

1. **Decoupled Approval Request:**
   - Source: [DocumentController.java](file:///D:/Projects/MEGA_Project/PERSONAL-OMRAGUL/Multimodel-RAG-System/backend/knowledge-service/src/main/java/com/omragul/knowledge/controller/DocumentController.java)
   - Modified `approveDocument` to immediately update `approvalStatus = APPROVED` and `processingStatus = PROCESSING`, returning HTTP 200 within ~25ms.
   - Offloaded embedding generation and FAISS index persistence to `DocumentIndexingService.triggerAsyncIndexing()`.

2. **Deduplicated Indexing Service:**
   - Source: [DocumentIndexingService.java](file:///D:/Projects/MEGA_Project/PERSONAL-OMRAGUL/Multimodel-RAG-System/backend/knowledge-service/src/main/java/com/omragul/knowledge/service/DocumentIndexingService.java)
   - Maintained in-memory `ConcurrentHashMap` tracking active document IDs to prevent concurrent duplicate indexing.
   - On success, updates `processingStatus` to `COMPLETED`. On downstream timeout or embedding failure, updates `processingStatus` to `FAILED` while preserving temporary chunks for retry via `POST /{id}/retry-indexing`.

### 3.3 Modality Mapping & RAG Telemetry

1. **Bidirectional Modality Synonyms:**
   - Source: [vector_store.py](file:///D:/Projects/MEGA_Project/PERSONAL-OMRAGUL/Multimodel-RAG-System/ai-services/rag-service/app/services/vector_store.py)
   - Added `MODALITY_SYNONYMS`:
     - `DOCUMENT` $\leftrightarrow$ `{DOCUMENT, TEXT, PDF, DOC, DOCX, TXT}`
     - `IMAGE` $\leftrightarrow$ `{IMAGE, IMAGES, PHOTO, PICTURE}`
     - `VIDEO` $\leftrightarrow$ `{VIDEO, VIDEOS}`
     - `AUDIO` $\leftrightarrow$ `{AUDIO, AUDIOS, SPEECH, VOICE}`
   - Special handling for `ALL` and `ALL MODALITIES` to bypass filtering.

2. **Performance Telemetry:**
   - Source: [routes.py](file:///D:/Projects/MEGA_Project/PERSONAL-OMRAGUL/Multimodel-RAG-System/ai-services/rag-service/app/api/routes.py)
   - Enhanced `/search` endpoint to record sub-millisecond timings:
     - `embedding_latency_ms`: Vector generation time via Ollama BGE-M3.
     - `search_latency_ms`: FAISS HNSW/Flat vector similarity lookup time.
     - `total_latency_ms`: Combined search execution time.
   - Populated convenience fields (`text`, `modality`, `document_id`, `source_filename`) directly onto `SearchResult`.

### 3.4 User Knowledge Base Scoping & Frontend Reactivity

1. **Accessible Knowledge Bases for Enterprise Users:**
   - Source: [KnowledgeBaseService.java](file:///D:/Projects/MEGA_Project/PERSONAL-OMRAGUL/Multimodel-RAG-System/backend/knowledge-service/src/main/java/com/omragul/knowledge/service/KnowledgeBaseService.java)
   - Updated `listAccessibleResponses`: For authenticated users (`ROLE_USER`), all active knowledge bases (`status = ACTIVE`) are returned for retrieval and search scoping.

2. **ChatPage Stale Closure Repair:**
   - Source: [ChatPage.jsx](file:///D:/Projects/MEGA_Project/PERSONAL-OMRAGUL/Multimodel-RAG-System/frontend/src/pages/user/ChatPage.jsx)
   - Added `selectedKbId` and `selectedModality` to `handleSend`'s `useCallback` dependency array.
   - Ensures the selected knowledge base ID is correctly forwarded to `ragApi.chat()`.

3. **Model Testing & Sandbox Telemetry:**
   - Source: [Testing.jsx](file:///D:/Projects/MEGA_Project/PERSONAL-OMRAGUL/Multimodel-RAG-System/frontend/src/pages/controller/Testing.jsx)
   - Updated chunk cards to display modality badges and document filenames.
   - Added telemetry breakdown display: `(Embed: X ms | FAISS: Y ms)`.

### 3.5 Timeout Policy Alignment

1. **API Gateway Read Timeout:**
   - Source: [application.yaml](file:///D:/Projects/MEGA_Project/PERSONAL-OMRAGUL/Multimodel-RAG-System/backend/gateway-service/src/main/resources/application.yaml)
   - Increased `gateway.http.read-timeout-ms` from 30,000ms to 60,000ms.
   - Source: [GatewayProperties.java](file:///D:/Projects/MEGA_Project/PERSONAL-OMRAGUL/Multimodel-RAG-System/backend/gateway-service/src/main/java/com/omragul/gateway/config/GatewayProperties.java): Updated default `readTimeoutMs = 60000`.

2. **Frontend Axios Client Timeout:**
   - Source: [client.js](file:///D:/Projects/MEGA_Project/PERSONAL-OMRAGUL/Multimodel-RAG-System/frontend/src/api/client.js)
   - Increased `apiClient` default timeout from 30,000ms to 60,000ms.

3. **Windows Asyncio Stability Fix:**
   - Configured `asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())` across all FastAPI entrypoints (`multimodal-service`, `rag-service`, `agent-service`, `embedding-service`). Prevents socket reset crashes under Windows.

---

## 4. Verification Summary

All verifications passed on live running services:

```
=======================================================
 ALL PROBLEMS 1, 2, 3, 4, 5 VERIFIED FIXED AND PASSING!
=======================================================
```

- **Audio Jobs Recovered & Indexed:** 3/3 audio files (`STANFORD_CS231N_Audio_Clip1...`, `STANFORD_CS231N_Audio_Clip5...`, `SLIDEVQA_AI_Audio_Clip5...`) staged and indexed.
- **Admin Approval Acknowledgment:** 24.2 ms.
- **Controller Vector Search (Deep Learning KB):** Completed in 620–700 ms warm latency (Embed: ~650 ms, FAISS: ~0.11 ms).
- **User Agent Chat Response:** Grounded answer received in 3,968 ms with 3 verified citations.
- **Sequential Stability:** 5/5 sequential queries succeeded with 0% failure.
- **Pytest E2E Suite:** 7/7 tests passed in 74.25s.
- **Pytest FAISS Isolation Suite:** 6/6 tests passed in 0.32s.
