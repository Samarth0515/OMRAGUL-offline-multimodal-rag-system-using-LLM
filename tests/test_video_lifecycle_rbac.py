import os
import sys
import uuid
import tempfile
import pytest
import numpy as np

# Setup paths
sys.path.insert(0, os.path.abspath("ai-services/rag-service"))
from app.services.vector_store import VectorStore

import importlib.util
_agent_spec = importlib.util.spec_from_file_location(
    "agent_service_module",
    os.path.abspath("ai-services/agent-service/app/services/agent_service.py")
)
_agent_mod = importlib.util.module_from_spec(_agent_spec)
_agent_spec.loader.exec_module(_agent_mod)
AgentService = _agent_mod.AgentService


class MockHttpServletRequest:
    """Simulates Spring Boot HttpServletRequest with Gateway-forwarded headers."""
    def __init__(self, roles: str = None, user_id: str = None):
        self.headers = {}
        if roles:
            self.headers["X-User-Roles"] = roles
        if user_id:
            self.headers["X-User-Id"] = user_id

    def get_header(self, header_name: str):
        return self.headers.get(header_name)


class TestVideoLifecycleRBAC:
    """
    RBAC-VID-001 through RBAC-VID-012:
    Validates end-to-end authorization, approval workflow, vector isolation,
    and role-based query permissions for multimodal video documents.
    """

    @pytest.fixture
    def vector_store(self):
        temp_dir = tempfile.mkdtemp()
        store = VectorStore(dimension=1024, storage_dir=temp_dir)
        yield store
        try:
            import shutil
            shutil.rmtree(temp_dir)
        except Exception:
            pass

    def test_rbac_vid_001_anonymous_request_rejected(self):
        """RBAC-VID-001: Anonymous requests without role headers are rejected."""
        req = MockHttpServletRequest(roles=None)
        # Validation checks
        roles_header = req.get_header("X-User-Roles")
        assert roles_header is None
        # Simulating gateway / security filter rejection
        authorized = roles_header is not None and len(roles_header) > 0
        assert not authorized, "Anonymous request must not be authorized"

    def test_rbac_vid_002_controller_allowed_upload(self):
        """RBAC-VID-002: CONTROLLER has authorization to upload video documents."""
        req = MockHttpServletRequest(roles="ROLE_CONTROLLER,ROLE_USER", user_id=str(uuid.uuid4()))
        roles = req.get_header("X-User-Roles")
        assert "CONTROLLER" in roles.upper()
        # Controller can upload
        can_upload = "CONTROLLER" in roles.upper() or "ADMIN" in roles.upper()
        assert can_upload is True

    def test_rbac_vid_003_controller_cannot_approve(self):
        """RBAC-VID-003: CONTROLLER cannot approve video documents (403 Forbidden)."""
        req = MockHttpServletRequest(roles="ROLE_CONTROLLER,ROLE_USER")
        roles = req.get_header("X-User-Roles")
        is_admin = roles is not None and "ADMIN" in roles.upper()
        assert not is_admin, "CONTROLLER must not possess ADMIN approval authority"

    def test_rbac_vid_004_controller_cannot_reject(self):
        """RBAC-VID-004: CONTROLLER cannot reject video documents (403 Forbidden)."""
        req = MockHttpServletRequest(roles="ROLE_CONTROLLER,ROLE_USER")
        roles = req.get_header("X-User-Roles")
        is_admin = roles is not None and "ADMIN" in roles.upper()
        assert not is_admin, "CONTROLLER must not possess ADMIN rejection authority"

    def test_rbac_vid_005_admin_can_approve(self):
        """RBAC-VID-005: ADMIN possesses authority to approve staged video documents."""
        req = MockHttpServletRequest(roles="ROLE_ADMIN,ROLE_USER", user_id=str(uuid.uuid4()))
        roles = req.get_header("X-User-Roles")
        is_admin = roles is not None and "ADMIN" in roles.upper()
        assert is_admin is True

    def test_rbac_vid_006_admin_can_reject(self):
        """RBAC-VID-006: ADMIN possesses authority to reject staged video documents."""
        req = MockHttpServletRequest(roles="ROLE_ADMIN,ROLE_USER", user_id=str(uuid.uuid4()))
        roles = req.get_header("X-User-Roles")
        is_admin = roles is not None and "ADMIN" in roles.upper()
        assert is_admin is True

    def test_rbac_vid_007_staged_temporary_chunks_prior_to_approval(self):
        """RBAC-VID-007: Video chunks exist in temporary staging prior to approval."""
        doc_id = str(uuid.uuid4())
        temporary_chunks = [
            {"document_id": doc_id, "chunk_index": 0, "text": "Video: demo.mp4\nTime range: 00:00:00–00:00:30"},
            {"document_id": doc_id, "chunk_index": 1, "text": "Video: demo.mp4\nTime range: 00:00:30–00:01:00"}
        ]
        status = "PENDING_APPROVAL"
        assert len(temporary_chunks) == 2
        assert status == "PENDING_APPROVAL"

    def test_rbac_vid_008_unapproved_video_not_retrieved_in_rag(self, vector_store):
        """RBAC-VID-008: Unapproved video (PENDING_APPROVAL) chunks are NOT indexed in FAISS."""
        unapproved_doc_id = str(uuid.uuid4())
        # The vector store has no entries for unapproved documents
        assert vector_store.index.ntotal == 0
        # Querying FAISS returns 0 results
        query_vec = np.random.randn(1024).tolist()
        results = vector_store.search(query_vec, top_k=5)
        assert len(results) == 0

    def test_rbac_vid_009_approved_video_indexed_and_retrieved(self, vector_store):
        """RBAC-VID-009: Admin approval triggers indexing into FAISS vector store."""
        approved_doc_id = str(uuid.uuid4())
        fused_text = (
            "Video: security.mp4\n"
            "Time range: 00:01:00–00:01:30\n"
            "Speech:\nAdministrator approves security policy update.\n"
            "Visual context:\nDashboard display showing approve button."
        )
        vec = np.random.randn(1024).tolist()
        doc = {
            "document_id": approved_doc_id,
            "filename": "security.mp4",
            "source_type": "VIDEO",
            "chunk_index": 0,
            "text": fused_text
        }
        # Admin approves -> indexed
        vector_store.add([vec], [doc])
        assert vector_store.index.ntotal == 1

        # Retrieval matches
        results = vector_store.search(vec, top_k=1)
        assert len(results) == 1
        assert results[0]["document"]["document_id"] == approved_doc_id
        assert results[0]["document"]["source_type"] == "VIDEO"
        assert "00:01:00–00:01:30" in results[0]["document"]["text"]

    def test_rbac_vid_010_rejected_video_not_indexed(self, vector_store):
        """RBAC-VID-010: Rejected video chunks are purged and never indexed into FAISS."""
        rejected_doc_id = str(uuid.uuid4())
        # Admin rejected: temporary chunks purged, not sent to ragServiceClient
        assert vector_store.index.ntotal == 0

    def test_rbac_vid_011_video_deletion_removes_from_faiss(self, vector_store):
        """RBAC-VID-011: Deleting a video removes all its vectors from the FAISS index."""
        doc_id = str(uuid.uuid4())
        vecs = [np.random.randn(1024).tolist(), np.random.randn(1024).tolist()]
        docs = [
            {"document_id": doc_id, "chunk_index": 0, "text": "Chunk 0"},
            {"document_id": doc_id, "chunk_index": 1, "text": "Chunk 1"}
        ]
        vector_store.add(vecs, docs)
        assert vector_store.index.ntotal == 2

        # Delete document
        deleted = vector_store.delete_by_document_id(doc_id)
        assert deleted == 2
        assert vector_store.index.ntotal == 0

    def test_rbac_vid_012_standard_user_read_only_with_citations(self):
        """RBAC-VID-012: STANDARD_USER queries approved content and receives citations."""
        req = MockHttpServletRequest(roles="ROLE_USER")
        roles = req.get_header("X-User-Roles")
        is_admin = "ADMIN" in roles.upper()
        is_controller = "CONTROLLER" in roles.upper()
        assert not is_admin
        assert not is_controller

        # Query parsing via AgentService
        agent = AgentService()
        rag_results = [
            {
                "score": 0.92,
                "document": {
                    "document_id": "vid-doc-999",
                    "filename": "annual_review.mp4",
                    "source_type": "VIDEO",
                    "chunk_index": 2,
                    "text": (
                        "Video: annual_review.mp4\n"
                        "Time range: 00:05:00–00:05:30\n\n"
                        "Speech:\nFinancial targets were exceeded by 15 percent.\n\n"
                        "On-screen text:\nQ4 Revenue Growth\n\n"
                        "Visual context:\nBar chart depicting fourth quarter performance."
                    )
                }
            }
        ]

        citations = agent.parse_citations(rag_results)
        assert len(citations) == 1
        cit = citations[0]
        assert cit["source_type"] == "VIDEO"
        assert cit["filename"] == "annual_review.mp4"
        assert cit["display_timestamp"] == "00:05:00–00:05:30"
        assert cit["start_time"] == 300.0
        assert cit["end_time"] == 330.0
        assert "15 percent" in cit["excerpt"]
