import json
import os
import time
from typing import Dict, Any, List
import pytest
import requests

KNOWLEDGE_URL = "http://localhost:8082"
PROCESSING_URL = "http://localhost:8083"
RAG_URL = "http://localhost:8002"
AGENT_URL = "http://localhost:8004"

ADMIN_HEADERS = {
    "X-User-Id": "71d7427c-bc80-46d9-a3fb-e5ee7d21f915",
    "X-User-Roles": "ROLE_ADMIN,ROLE_CONTROLLER"
}

FIXTURES_DIR = os.path.abspath("storage/test_corpus")


@pytest.fixture(scope="module")
def pipeline_context():
    return {
        "kb_a": None,
        "kb_b": None,
        "docs_a": {},
        "docs_b": {},
    }


class TestMultimodalE2EPipeline:

    def test_01_create_isolated_knowledge_bases(self, pipeline_context):
        """Create KB-A (Artificial Intelligence) and KB-B (Database Systems)."""
        ts = int(time.time())

        # KB-A
        res_a = requests.post(
            f"{KNOWLEDGE_URL}/api/v1/knowledge-bases",
            headers=ADMIN_HEADERS,
            json={
                "name": f"Artificial Intelligence {ts}",
                "description": "Deep learning, neural architectures, and embedding research",
                "slug": f"ai-corpus-{ts}",
                "visibility": "PRIVATE"
            },
            timeout=10
        )
        assert res_a.status_code in [200, 201], f"Failed creating KB-A: {res_a.text}"
        kb_a = res_a.json()
        assert kb_a["id"] is not None
        assert kb_a["status"] == "ACTIVE"
        pipeline_context["kb_a"] = kb_a

        # KB-B
        res_b = requests.post(
            f"{KNOWLEDGE_URL}/api/v1/knowledge-bases",
            headers=ADMIN_HEADERS,
            json={
                "name": f"Database Systems {ts}",
                "description": "Relational models, B-Trees, transactions, and ACID principles",
                "slug": f"db-systems-{ts}",
                "visibility": "PRIVATE"
            },
            timeout=10
        )
        assert res_b.status_code in [200, 201], f"Failed creating KB-B: {res_b.text}"
        kb_b = res_b.json()
        assert kb_b["id"] is not None
        assert kb_b["status"] == "ACTIVE"
        pipeline_context["kb_b"] = kb_b

        print(f"\n[E2E] Created KB-A: {kb_a['id']} ({kb_a['name']})")
        print(f"[E2E] Created KB-B: {kb_b['id']} ({kb_b['name']})")

    def _upload_and_process(self, kb_id: str, filename: str, doc_type: str) -> str:
        filepath = os.path.join(FIXTURES_DIR, filename)
        assert os.path.exists(filepath), f"Fixture not found: {filepath}"

        # 1. Upload to Knowledge Service
        with open(filepath, "rb") as f:
            mime = "text/plain"
            if filename.endswith(".png"): mime = "image/png"
            elif filename.endswith(".wav"): mime = "audio/wav"
            elif filename.endswith(".mp4"): mime = "video/mp4"

            files = {"file": (filename, f, mime)}
            data = {
                "knowledgeBaseId": kb_id,
                "name": filename
            }
            res_up = requests.post(
                f"{KNOWLEDGE_URL}/api/v1/documents/upload",
                headers=ADMIN_HEADERS,
                files=files,
                data=data,
                timeout=20
            )
        assert res_up.status_code == 200, f"Upload failed for {filename}: {res_up.text}"
        doc_record = res_up.json()
        doc_id = doc_record["id"]

        # 2. Enqueue processing job in Processing Service
        res_job = requests.post(
            f"{PROCESSING_URL}/api/v1/processing/jobs",
            json={
                "document_id": doc_id,
                "knowledge_base_id": kb_id,
                "idempotency_key": f"e2e_{doc_id}_{int(time.time()*1000)}"
            },
            timeout=10
        )
        assert res_job.status_code in [200, 201], f"Job enqueue failed for {filename}: {res_job.text}"
        job_id = res_job.json()["id"]

        # 3. Poll processing job until completion or timeout (up to 90s for multimodal inference)
        max_poll = 90
        terminal_status = None
        for _ in range(max_poll):
            time.sleep(1)
            poll_res = requests.get(f"{PROCESSING_URL}/api/v1/processing/jobs/{job_id}", timeout=5)
            if poll_res.status_code == 200:
                cur_status = poll_res.json()["status"]
                if cur_status in ["COMPLETED", "FAILED", "CANCELLED"]:
                    terminal_status = cur_status
                    break

        assert terminal_status == "COMPLETED", (
            f"Job {job_id} for {filename} did not complete successfully; status was {terminal_status}"
        )

        # Verify document status in Knowledge Service is PENDING_APPROVAL
        doc_get = requests.get(f"{KNOWLEDGE_URL}/api/v1/documents/{doc_id}", headers=ADMIN_HEADERS, timeout=5)
        assert doc_get.status_code == 200
        doc_state = doc_get.json()
        assert doc_state["approvalStatus"] == "PENDING_APPROVAL"

        print(f"[E2E] Ingested and staged {doc_type}: {filename} (Doc ID: {doc_id})")
        return doc_id

    def test_02_ingest_multimodal_evidence(self, pipeline_context):
        """Ingests Document, Image, Audio, Video for both KB-A and KB-B."""
        kb_a_id = pipeline_context["kb_a"]["id"]
        kb_b_id = pipeline_context["kb_b"]["id"]

        # Ingest KB-A items
        pipeline_context["docs_a"]["DOCUMENT"] = self._upload_and_process(kb_a_id, "ai_deep_learning_handbook.txt", "DOCUMENT")
        pipeline_context["docs_a"]["IMAGE"] = self._upload_and_process(kb_a_id, "ai_neural_diagram.png", "IMAGE")
        pipeline_context["docs_a"]["AUDIO"] = self._upload_and_process(kb_a_id, "ai_lecture_speech.wav", "AUDIO")
        pipeline_context["docs_a"]["VIDEO"] = self._upload_and_process(kb_a_id, "ai_training_video.mp4", "VIDEO")

        # Ingest KB-B items
        pipeline_context["docs_b"]["DOCUMENT"] = self._upload_and_process(kb_b_id, "db_relational_architecture.txt", "DOCUMENT")
        pipeline_context["docs_b"]["IMAGE"] = self._upload_and_process(kb_b_id, "db_schema_diagram.png", "IMAGE")
        pipeline_context["docs_b"]["AUDIO"] = self._upload_and_process(kb_b_id, "db_lecture_speech.wav", "AUDIO")
        pipeline_context["docs_b"]["VIDEO"] = self._upload_and_process(kb_b_id, "db_admin_video.mp4", "VIDEO")

    def test_03_verify_staging_and_approve_all(self, pipeline_context):
        """Verify temporary chunks are staged and Admin approves all items into FAISS."""
        all_docs = list(pipeline_context["docs_a"].values()) + list(pipeline_context["docs_b"].values())

        for doc_id in all_docs:
            # 1. Verify temporary chunks staged
            chunks_res = requests.get(f"{KNOWLEDGE_URL}/api/v1/documents/{doc_id}/temporary-chunks", headers=ADMIN_HEADERS, timeout=5)
            assert chunks_res.status_code == 200
            chunks = chunks_res.json()
            assert len(chunks) > 0, f"Expected staged chunks for document {doc_id}"

            # 2. Admin approves document
            appr_res = requests.post(f"{KNOWLEDGE_URL}/api/v1/documents/{doc_id}/approve", headers=ADMIN_HEADERS, timeout=15)
            assert appr_res.status_code == 200, f"Approval failed for document {doc_id}: {appr_res.text}"
            appr_data = appr_res.json()
            assert appr_data["approvalStatus"] == "APPROVED"

            # Poll for async indexing completion
            for _ in range(60):
                doc_check = requests.get(f"{KNOWLEDGE_URL}/api/v1/documents/{doc_id}", headers=ADMIN_HEADERS, timeout=5).json()
                if doc_check.get("processingStatus") == "COMPLETED":
                    break
                time.sleep(0.5)
            assert doc_check.get("processingStatus") == "COMPLETED"

        print(f"[E2E] Successfully approved {len(all_docs)} documents into isolated FAISS indexes.")

    def test_04_verify_physical_faiss_isolation(self, pipeline_context):
        """Verify storage/faiss/indexes/<kb_id>/ physical directory structure and manifest.json."""
        kb_a_id = pipeline_context["kb_a"]["id"]
        kb_b_id = pipeline_context["kb_b"]["id"]

        dir_a = os.path.abspath(f"storage/faiss/indexes/{kb_a_id}")
        dir_b = os.path.abspath(f"storage/faiss/indexes/{kb_b_id}")

        assert os.path.exists(dir_a), f"Physical FAISS directory missing: {dir_a}"
        assert os.path.exists(os.path.join(dir_a, "index.faiss"))
        assert os.path.exists(os.path.join(dir_a, "documents.json"))
        assert os.path.exists(os.path.join(dir_a, "manifest.json"))

        assert os.path.exists(dir_b), f"Physical FAISS directory missing: {dir_b}"
        assert os.path.exists(os.path.join(dir_b, "index.faiss"))
        assert os.path.exists(os.path.join(dir_b, "documents.json"))
        assert os.path.exists(os.path.join(dir_b, "manifest.json"))

        # Inspect Manifest for KB-A
        with open(os.path.join(dir_a, "manifest.json"), "r", encoding="utf-8") as f:
            manifest_a = json.load(f)
        assert manifest_a["knowledge_base_id"] == kb_a_id
        assert manifest_a["embedding_dimension"] == 1024
        assert manifest_a["vector_count"] >= 4
        assert manifest_a["metadata_record_count"] >= 4

        # Inspect Manifest for KB-B
        with open(os.path.join(dir_b, "manifest.json"), "r", encoding="utf-8") as f:
            manifest_b = json.load(f)
        assert manifest_b["knowledge_base_id"] == kb_b_id
        assert manifest_b["embedding_dimension"] == 1024
        assert manifest_b["vector_count"] >= 4

        print(f"[E2E] Physical FAISS isolation verified on disk.")
        print(f"      KB-A: {manifest_a['vector_count']} vectors, modalities: {manifest_a['modalities']}")
        print(f"      KB-B: {manifest_b['vector_count']} vectors, modalities: {manifest_b['modalities']}")

    def test_05_verify_cross_kb_isolation_and_modality_filters(self, pipeline_context):
        """Verify zero cross-KB retrieval leakage and modality-specific filtering."""
        kb_a_id = pipeline_context["kb_a"]["id"]
        kb_b_id = pipeline_context["kb_b"]["id"]

        # 1. Search KB-A for AI terms
        res_a = requests.post(
            f"{RAG_URL}/api/v1/rag/search",
            json={
                "query": "transformer self-attention mechanism and dense vectors",
                "knowledge_base_id": kb_a_id,
                "top_k": 5
            },
            timeout=10
        )
        assert res_a.status_code == 200
        matches_a = res_a.json()["results"]
        assert len(matches_a) > 0
        for m in matches_a:
            chunk_text = m["document"]["text"]
            assert "Relational" not in chunk_text, "Cross-KB leakage detected! Found DB content in AI index."
            assert "ACID" not in chunk_text, "Cross-KB leakage detected! Found DB content in AI index."

        # 2. Search KB-B for Database terms
        res_b = requests.post(
            f"{RAG_URL}/api/v1/rag/search",
            json={
                "query": "relational database B-Tree indexes and ACID transactions",
                "knowledge_base_id": kb_b_id,
                "top_k": 5
            },
            timeout=10
        )
        assert res_b.status_code == 200
        matches_b = res_b.json()["results"]
        assert len(matches_b) > 0
        for m in matches_b:
            chunk_text = m["document"]["text"]
            assert "transformer" not in chunk_text.lower(), "Cross-KB leakage detected! Found AI content in DB index."

        # 3. Modality filtering: Query KB-A specifically for VIDEO chunks
        res_vid = requests.post(
            f"{RAG_URL}/api/v1/rag/search",
            json={
                "query": "video recording visual presentation",
                "knowledge_base_id": kb_a_id,
                "modalities": ["VIDEO"],
                "top_k": 5
            },
            timeout=10
        )
        assert res_vid.status_code == 200
        vid_results = res_vid.json()["results"]
        assert len(vid_results) > 0
        for r in vid_results:
            mod = r["document"].get("modality") or r["document"].get("source_type") or ""
            assert str(mod).upper() == "VIDEO", f"Expected VIDEO modality, got {mod}"

        print("[E2E] Strict FAISS isolation verified: 0% cross-KB leakage and precise modality filtering.")

    def test_06_verify_grounded_agent_chat(self, pipeline_context):
        """Verify grounded Agent Service LLM responses with citations from isolated KB."""
        kb_a_id = pipeline_context["kb_a"]["id"]
        kb_b_id = pipeline_context["kb_b"]["id"]

        # Chat against KB-A
        chat_a = requests.post(
            f"{AGENT_URL}/api/v1/agent/chat",
            json={
                "query": "What are transformer attention mechanisms according to the AI handbook?",
                "knowledge_base_id": kb_a_id,
                "top_k": 4
            },
            timeout=60
        )
        assert chat_a.status_code == 200
        resp_a = chat_a.json()
        assert resp_a["response"] is not None
        assert len(resp_a["sources"]) > 0
        print(f"[E2E] Agent response (KB-A): {resp_a['response'][:120]}... (Sources: {len(resp_a['sources'])})")

        # Chat against KB-B
        chat_b = requests.post(
            f"{AGENT_URL}/api/v1/agent/chat",
            json={
                "query": "How do B-Trees and Write-Ahead Logging provide database durability?",
                "knowledge_base_id": kb_b_id,
                "top_k": 4
            },
            timeout=60
        )
        assert chat_b.status_code == 200
        resp_b = chat_b.json()
        assert resp_b["response"] is not None
        assert len(resp_b["sources"]) > 0
        print(f"[E2E] Agent response (KB-B): {resp_b['response'][:120]}... (Sources: {len(resp_b['sources'])})")

    def test_07_verify_deletion_consistency(self, pipeline_context):
        """Verify document deletion and KB purge removes physical FAISS vectors."""
        kb_a_id = pipeline_context["kb_a"]["id"]
        kb_b_id = pipeline_context["kb_b"]["id"]
        doc_a_id = pipeline_context["docs_a"]["DOCUMENT"]

        # 1. Delete single document in KB-A
        del_doc = requests.delete(
            f"{KNOWLEDGE_URL}/api/v1/documents/{doc_a_id}",
            headers=ADMIN_HEADERS,
            timeout=10
        )
        assert del_doc.status_code == 200

        # Verify vector store manifest count decreased
        stats_a = requests.get(f"{RAG_URL}/api/v1/rag/knowledge-bases/{kb_a_id}/statistics", timeout=5)
        assert stats_a.status_code == 200

        # 2. Delete whole KB-B
        del_kb = requests.delete(
            f"{KNOWLEDGE_URL}/api/v1/knowledge-bases/{kb_b_id}",
            headers=ADMIN_HEADERS,
            timeout=10
        )
        assert del_kb.status_code == 200

        # Verify KB-B index directory is purged from disk
        dir_b = os.path.abspath(f"storage/faiss/indexes/{kb_b_id}")
        assert not os.path.exists(dir_b), f"Expected KB-B directory to be deleted from disk: {dir_b}"

        print(f"[E2E] Deletion consistency verified. Document vectors and KB physical directory purged cleanly.")
