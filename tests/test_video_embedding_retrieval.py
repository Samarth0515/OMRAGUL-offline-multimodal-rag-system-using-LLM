import os
import sys
import tempfile
import importlib.util
import pytest
import numpy as np

# Load VectorStore from rag-service
sys.path.insert(0, os.path.abspath("ai-services/rag-service"))
from app.services.vector_store import VectorStore

# Load AgentService from agent-service without 'app' module collision
_agent_spec = importlib.util.spec_from_file_location(
    "agent_service_module",
    os.path.abspath("ai-services/agent-service/app/services/agent_service.py")
)
_agent_mod = importlib.util.module_from_spec(_agent_spec)
_agent_spec.loader.exec_module(_agent_mod)
AgentService = _agent_mod.AgentService
timestamp_to_seconds = _agent_mod.timestamp_to_seconds


class TestVideoEmbeddingRetrieval:

    @pytest.fixture
    def test_vector_store(self):
        """Creates an isolated temporary VectorStore with dimension 1024."""
        temp_dir = tempfile.mkdtemp()
        store = VectorStore(dimension=1024, storage_dir=temp_dir)
        yield store
        # Cleanup
        try:
            import shutil
            shutil.rmtree(temp_dir)
        except Exception:
            pass

    def test_emb_001_1024_dimensional_vector_validation(self, test_vector_store):
        """EMB-001: Video-derived chunk embedding produces valid 1024-dim vector."""
        vec = np.random.randn(1024).tolist()
        doc = {
            "text": "Video: system.mp4\nTime range: 00:00:00–00:00:30\nSpeech:\nSystem intro",
            "document_id": "doc-001",
            "source_type": "VIDEO",
            "filename": "system.mp4"
        }
        test_vector_store.add([vec], [doc])
        assert test_vector_store.index.ntotal == 1

    def test_emb_002_batch_embedding_addition(self, test_vector_store):
        """EMB-002: Batch chunk embeddings added successfully."""
        vecs = [np.random.randn(1024).tolist() for _ in range(5)]
        docs = [
            {"text": f"Chunk {i}", "document_id": "doc-batch", "chunk_index": i}
            for i in range(5)
        ]
        test_vector_store.add(vecs, docs)
        assert test_vector_store.index.ntotal == 5

    def test_emb_003_empty_chunk_rejection(self, test_vector_store):
        """EMB-003: Empty chunk list does not mutate index."""
        test_vector_store.add([], [])
        assert test_vector_store.index.ntotal == 0

    def test_emb_004_timestamp_metadata_preservation(self, test_vector_store):
        """EMB-005: Timestamp metadata preserved through vector storage and retrieval."""
        vec = np.random.randn(1024).tolist()
        doc = {
            "text": "Video: training.mp4\nTime range: 00:01:00–00:01:30\nSpeech: Workflow details",
            "document_id": "doc-vid-1",
            "filename": "training.mp4",
            "source_type": "VIDEO",
            "chunk_index": 2
        }
        test_vector_store.add([vec], [doc])

        # Search with the same vector
        results = test_vector_store.search(vec, top_k=1)
        assert len(results) == 1
        retrieved_doc = results[0]["document"]
        assert retrieved_doc["filename"] == "training.mp4"
        assert retrieved_doc["source_type"] == "VIDEO"
        assert "00:01:00–00:01:30" in retrieved_doc["text"]

    def test_emb_005_citation_parsing_video_modalities(self):
        """EMB-006 to EMB-009: Agent citation parsing recognizes video, timestamps, and excerpts."""
        agent = AgentService()
        rag_results = [
            {
                "score": 0.88,
                "document": {
                    "document_id": "doc-approval",
                    "filename": "approval-demo.mp4",
                    "source_type": "VIDEO",
                    "chunk_index": 1,
                    "text": (
                        "Video: approval-demo.mp4\n"
                        "Time range: 00:01:00–00:01:30\n\n"
                        "Speech:\nThe administrator reviews the pending document.\n\n"
                        "On-screen text:\nPending Approval, Approve, Reject\n\n"
                        "Visual context:\nAn administrator dashboard displays a list of pending documents."
                    )
                }
            }
        ]

        citations = agent.parse_citations(rag_results)
        assert len(citations) == 1
        cit = citations[0]
        assert cit["document_id"] == "doc-approval"
        assert cit["filename"] == "approval-demo.mp4"
        assert cit["source_type"] == "VIDEO"
        assert cit["display_timestamp"] == "00:01:00–00:01:30"
        assert cit["start_time"] == 60.0
        assert cit["end_time"] == 90.0
        assert "administrator" in cit["excerpt"].lower()

    def test_emb_006_timestamp_to_seconds_conversion(self):
        """EMB-012: Timestamp parsing converts standard time ranges accurately."""
        assert timestamp_to_seconds("00:00:30") == 30.0
        assert timestamp_to_seconds("00:01:30") == 90.0
        assert timestamp_to_seconds("01:00:00") == 3600.0
        assert timestamp_to_seconds("01:15:30") == 4530.0

    def test_emb_007_mixed_source_retrieval_compatibility(self, test_vector_store):
        """EMB-011: PDF, Image, Audio, and Video chunks coexist seamlessly in the same FAISS index."""
        # Add 4 modalities
        docs = [
            {"text": "PDF Document: Financial Report Q3", "document_id": "pdf-1", "source_type": "PDF"},
            {"text": "Image OCR: Receipt Total $450", "document_id": "img-1", "source_type": "IMAGE"},
            {"text": "Audio Transcript: Meeting discussion on budget", "document_id": "aud-1", "source_type": "AUDIO"},
            {"text": "Video: training.mp4\nTime range: 00:01:00–00:01:30\nSpeech: Budget overview", "document_id": "vid-1", "source_type": "VIDEO"}
        ]
        vecs = [np.random.randn(1024).tolist() for _ in range(4)]
        test_vector_store.add(vecs, docs)

        assert test_vector_store.index.ntotal == 4

        # Query retrieves the closest vector
        results = test_vector_store.search(vecs[3], top_k=2)
        assert len(results) == 2
        assert results[0]["document"]["source_type"] == "VIDEO"

    def test_emb_008_delete_by_document_id(self, test_vector_store):
        """EMB-010: Deleting a document removes its vectors and prevents duplicate indexing."""
        vecs = [np.random.randn(1024).tolist() for _ in range(3)]
        docs = [
            {"text": "Chunk 0", "document_id": "doc-delete-test"},
            {"text": "Chunk 1", "document_id": "doc-delete-test"},
            {"text": "Chunk 2", "document_id": "doc-keep"}
        ]
        test_vector_store.add(vecs, docs)
        assert test_vector_store.index.ntotal == 3

        deleted = test_vector_store.delete_by_document_id("doc-delete-test")
        assert deleted == 2
        assert test_vector_store.index.ntotal == 1
        assert test_vector_store.documents[0]["document_id"] == "doc-keep"
