import logging
import os
import shutil
import threading
from typing import Dict, List, Optional

from app.services.vector_store import VectorStore

logger = logging.getLogger(__name__)


def resolve_storage_base_dir() -> str:
    env_dir = os.environ.get("FAISS_STORAGE_BASE_DIR")
    if env_dir:
        return os.path.abspath(env_dir)

    curr = os.path.abspath(os.getcwd())
    if os.path.exists(os.path.join(curr, "storage")):
        return os.path.abspath(os.path.join(curr, "storage", "faiss", "indexes"))

    # Walk up to 4 parents searching for a repository root with storage/ directory
    candidate = curr
    for _ in range(4):
        parent = os.path.abspath(os.path.join(candidate, ".."))
        if parent == candidate:
            break
        candidate = parent
        if os.path.exists(os.path.join(candidate, "storage")):
            return os.path.abspath(os.path.join(candidate, "storage", "faiss", "indexes"))

    return os.path.abspath(os.path.join(curr, "storage", "faiss", "indexes"))


class FaissIndexManager:

    def __init__(self, dimension: int = 1024, base_dir: Optional[str] = None):
        self.dimension = dimension
        self.base_dir = base_dir or resolve_storage_base_dir()
        os.makedirs(self.base_dir, exist_ok=True)
        self._indexes: Dict[str, VectorStore] = {}
        self._manager_lock = threading.RLock()
        logger.info("Initialized FaissIndexManager with base directory: %s", self.base_dir)

    def get_or_create_index(self, knowledge_base_id: Optional[str] = None) -> VectorStore:
        kb_id = (str(knowledge_base_id).strip() if knowledge_base_id else "default")
        with self._manager_lock:
            if kb_id in self._indexes:
                return self._indexes[kb_id]

            kb_dir = os.path.join(self.base_dir, kb_id)
            os.makedirs(kb_dir, exist_ok=True)
            store = VectorStore(
                dimension=self.dimension,
                storage_dir=kb_dir,
                knowledge_base_id=kb_id
            )
            self._indexes[kb_id] = store
            return store

    def get_index(self, knowledge_base_id: Optional[str] = None) -> Optional[VectorStore]:
        kb_id = (str(knowledge_base_id).strip() if knowledge_base_id else "default")
        with self._manager_lock:
            if kb_id in self._indexes:
                return self._indexes[kb_id]

            kb_dir = os.path.join(self.base_dir, kb_id)
            if os.path.exists(os.path.join(kb_dir, "index.faiss")) or os.path.exists(os.path.join(kb_dir, "documents.json")):
                store = VectorStore(
                    dimension=self.dimension,
                    storage_dir=kb_dir,
                    knowledge_base_id=kb_id
                )
                self._indexes[kb_id] = store
                return store
            return None

    def delete_kb_index(self, knowledge_base_id: str) -> bool:
        kb_id = str(knowledge_base_id).strip()
        with self._manager_lock:
            store = self._indexes.pop(kb_id, None)
            if store:
                store.clear()

            kb_dir = os.path.join(self.base_dir, kb_id)
            if os.path.exists(kb_dir):
                shutil.rmtree(kb_dir, ignore_errors=True)
                logger.info("Purged physical FAISS index directory for knowledge base: %s", kb_id)
                return True
            return False

    def delete_document(self, document_id: str, knowledge_base_id: Optional[str] = None) -> int:
        if knowledge_base_id:
            store = self.get_index(knowledge_base_id)
            return store.delete_by_document_id(document_id) if store else 0

        total_deleted = 0
        with self._manager_lock:
            if os.path.exists(self.base_dir):
                for entry in os.listdir(self.base_dir):
                    full_path = os.path.join(self.base_dir, entry)
                    if os.path.isdir(full_path):
                        store = self.get_or_create_index(entry)
                        total_deleted += store.delete_by_document_id(document_id)
        return total_deleted

    def list_knowledge_bases(self) -> List[dict]:
        results = []
        with self._manager_lock:
            if not os.path.exists(self.base_dir):
                return results
            for entry in os.listdir(self.base_dir):
                full_path = os.path.join(self.base_dir, entry)
                if os.path.isdir(full_path):
                    store = self.get_or_create_index(entry)
                    manifest = store.get_manifest()
                    results.append(manifest)
        return results

    def get_statistics(self, knowledge_base_id: str) -> dict:
        store = self.get_index(knowledge_base_id)
        if store:
            return store.get_manifest()
        return {
            "knowledge_base_id": str(knowledge_base_id),
            "vector_count": 0,
            "metadata_record_count": 0,
            "document_count": 0,
            "modalities": {},
            "status": "NOT_FOUND"
        }
