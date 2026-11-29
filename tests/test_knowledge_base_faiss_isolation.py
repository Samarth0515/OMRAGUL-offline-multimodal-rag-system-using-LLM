import json
import os
import shutil
import sys
import tempfile
import pytest

sys.path.insert(0, os.path.abspath("ai-services/rag-service"))
from app.services.vector_store import VectorStore
from app.services.faiss_index_manager import FaissIndexManager


class TestKnowledgeBaseFaissIsolation:

    @pytest.fixture
    def temp_base_dir(self):
        tmp_dir = tempfile.mkdtemp(prefix="omragul_kb_faiss_")
        yield tmp_dir
        shutil.rmtree(tmp_dir, ignore_errors=True)

    @pytest.fixture
    def manager(self, temp_base_dir):
        return FaissIndexManager(dimension=1024, base_dir=temp_base_dir)

    def test_kb_physical_isolation(self, manager, temp_base_dir):
        kb_a = "kb-ai-001"
        kb_b = "kb-db-002"

        store_a = manager.get_or_create_index(kb_a)
        store_b = manager.get_or_create_index(kb_b)

        # Add vectors to KB-A
        vec_a = [0.1] * 1024
        doc_a = {
            "text": "Deep Learning and Neural Networks",
            "document_id": "doc-ai-1",
            "knowledge_base_id": kb_a,
            "modality": "DOCUMENT"
        }
        store_a.add([vec_a], [doc_a])

        # Add vectors to KB-B
        vec_b = [0.9] * 1024
        doc_b = {
            "text": "Relational Database Normalization and SQL",
            "document_id": "doc-db-1",
            "knowledge_base_id": kb_b,
            "modality": "DOCUMENT"
        }
        store_b.add([vec_b], [doc_b])

        # Verify physical directories
        dir_a = os.path.join(temp_base_dir, kb_a)
        dir_b = os.path.join(temp_base_dir, kb_b)

        assert os.path.exists(dir_a)
        assert os.path.exists(os.path.join(dir_a, "index.faiss"))
        assert os.path.exists(os.path.join(dir_a, "documents.json"))
        assert os.path.exists(os.path.join(dir_a, "manifest.json"))

        assert os.path.exists(dir_b)
        assert os.path.exists(os.path.join(dir_b, "index.faiss"))
        assert os.path.exists(os.path.join(dir_b, "documents.json"))
        assert os.path.exists(os.path.join(dir_b, "manifest.json"))

        # Verify manifest content
        manifest_a = store_a.get_manifest()
        assert manifest_a["knowledge_base_id"] == kb_a
        assert manifest_a["vector_count"] == 1
        assert manifest_a["metadata_record_count"] == 1
        assert manifest_a["embedding_dimension"] == 1024
        assert manifest_a["modalities"]["DOCUMENT"] == 1

    def test_zero_cross_knowledge_base_leakage(self, manager):
        kb_ai = "kb-artificial-intelligence"
        kb_db = "kb-database-systems"

        store_ai = manager.get_or_create_index(kb_ai)
        store_db = manager.get_or_create_index(kb_db)

        # Vector for AI
        vec_ai = [0.05] * 1024
        doc_ai = {
            "text": "Transformers and Attention Mechanisms in AI",
            "document_id": "doc-ai-01",
            "knowledge_base_id": kb_ai,
            "modality": "DOCUMENT"
        }
        store_ai.add([vec_ai], [doc_ai])

        # Vector for DB
        vec_db = [0.8] * 1024
        doc_db = {
            "text": "PostgreSQL Indexing B-Trees and WAL Logs",
            "document_id": "doc-db-01",
            "knowledge_base_id": kb_db,
            "modality": "DOCUMENT"
        }
        store_db.add([vec_db], [doc_db])

        # Query AI store with DB vector
        results_in_ai = store_ai.search(vec_db, top_k=5)
        for r in results_in_ai:
            assert r["document"]["knowledge_base_id"] == kb_ai
            assert "PostgreSQL" not in r["document"]["text"]

        # Query DB store with AI vector
        results_in_db = store_db.search(vec_ai, top_k=5)
        for r in results_in_db:
            assert r["document"]["knowledge_base_id"] == kb_db
            assert "Transformers" not in r["document"]["text"]

    def test_modality_logical_separation(self, manager):
        kb = "kb-multimodal-test"
        store = manager.get_or_create_index(kb)

        vec_doc = [0.1] * 1024
        vec_img = [0.2] * 1024
        vec_aud = [0.3] * 1024
        vec_vid = [0.4] * 1024

        docs = [
            {"text": "Text doc chunk", "modality": "DOCUMENT", "chunk_index": 0},
            {"text": "Image diagram OCR", "modality": "IMAGE", "chunk_index": 1},
            {"text": "Audio lecture speech", "modality": "AUDIO", "chunk_index": 2},
            {"text": "Video: scene at 00:01:00", "modality": "VIDEO", "chunk_index": 3}
        ]

        store.add([vec_doc, vec_img, vec_aud, vec_vid], docs)
        assert store.count() == 4

        # Search specifically for VIDEO
        results_video = store.search(vec_vid, top_k=5, modalities=["VIDEO"])
        assert len(results_video) == 1
        assert results_video[0]["document"]["modality"] == "VIDEO"

        # Search specifically for AUDIO
        results_audio = store.search(vec_aud, top_k=5, modalities=["AUDIO"])
        assert len(results_audio) == 1
        assert results_audio[0]["document"]["modality"] == "AUDIO"

        # Search for DOCUMENT and IMAGE
        results_doc_img = store.search(vec_doc, top_k=5, modalities=["DOCUMENT", "IMAGE"])
        assert len(results_doc_img) == 2
        modalities_found = {r["document"]["modality"] for r in results_doc_img}
        assert modalities_found == {"DOCUMENT", "IMAGE"}

    def test_lazy_loading_and_empty_handling(self, manager):
        non_existent = manager.get_index("non-existent-kb-id")
        assert non_existent is None

        # Statistics on non-existent KB
        stats = manager.get_statistics("non-existent-kb-id")
        assert stats["vector_count"] == 0
        assert stats["status"] == "NOT_FOUND"

    def test_document_deletion_within_kb(self, manager):
        kb = "kb-delete-test"
        store = manager.get_or_create_index(kb)

        vecs = [[0.1] * 1024, [0.2] * 1024, [0.3] * 1024]
        docs = [
            {"text": "c1", "document_id": "doc-to-delete", "modality": "DOCUMENT"},
            {"text": "c2", "document_id": "doc-to-delete", "modality": "DOCUMENT"},
            {"text": "c3", "document_id": "doc-to-keep", "modality": "DOCUMENT"},
        ]
        store.add(vecs, docs)
        assert store.count() == 3

        deleted = manager.delete_document("doc-to-delete", knowledge_base_id=kb)
        assert deleted == 2
        assert store.count() == 1
        assert store.documents[0]["document_id"] == "doc-to-keep"

    def test_knowledge_base_purge(self, manager, temp_base_dir):
        kb = "kb-purge-test"
        store = manager.get_or_create_index(kb)
        store.add([[0.5] * 1024], [{"text": "purge me", "modality": "DOCUMENT"}])

        kb_dir = os.path.join(temp_base_dir, kb)
        assert os.path.exists(kb_dir)

        purged = manager.delete_kb_index(kb)
        assert purged is True
        assert not os.path.exists(kb_dir)
