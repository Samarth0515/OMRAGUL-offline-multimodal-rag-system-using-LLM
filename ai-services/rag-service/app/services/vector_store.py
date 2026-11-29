import json
import logging
import os
import threading
from datetime import datetime, timezone
from typing import Dict, List, Optional
import faiss
import numpy as np

logger = logging.getLogger(__name__)

MODALITY_SYNONYMS = {
    "DOCUMENT": {"DOCUMENT", "TEXT", "PDF", "DOC", "DOCX", "TXT"},
    "TEXT": {"DOCUMENT", "TEXT", "PDF", "DOC", "DOCX", "TXT"},
    "PDF": {"DOCUMENT", "TEXT", "PDF", "DOC", "DOCX", "TXT"},
    "IMAGE": {"IMAGE", "IMAGES", "PHOTO", "PICTURE"},
    "IMAGES": {"IMAGE", "IMAGES", "PHOTO", "PICTURE"},
    "VIDEO": {"VIDEO", "VIDEOS"},
    "VIDEOS": {"VIDEO", "VIDEOS"},
    "AUDIO": {"AUDIO", "AUDIOS", "SPEECH", "VOICE"},
    "SPEECH": {"AUDIO", "AUDIOS", "SPEECH", "VOICE"},
}


class VectorStore:

    def __init__(
        self,
        dimension: int = 1024,
        storage_dir: str = "faiss/indexes",
        knowledge_base_id: Optional[str] = None
    ):
        self.dimension = dimension
        self.storage_dir = os.path.abspath(storage_dir)
        self.knowledge_base_id = knowledge_base_id
        self.index_file = os.path.join(self.storage_dir, "index.faiss")
        self.docs_file = os.path.join(self.storage_dir, "documents.json")
        self.manifest_file = os.path.join(self.storage_dir, "manifest.json")

        self._lock = threading.Lock()
        self.documents: List[dict] = []
        self._load()

    def _load(self):
        with self._lock:
            if os.path.exists(self.index_file) and os.path.exists(self.docs_file):
                try:
                    self.index = faiss.read_index(self.index_file)
                    with open(self.docs_file, "r", encoding="utf-8") as f:
                        self.documents = json.load(f)
                    logger.info(
                        "Loaded vector index from %s (%d vectors, %d docs)",
                        self.storage_dir, self.index.ntotal, len(self.documents)
                    )
                except Exception as e:
                    logger.error("Failed loading index from %s, initializing empty: %s", self.storage_dir, str(e))
                    self.index = faiss.IndexFlatIP(self.dimension)
                    self.documents = []
            else:
                self.index = faiss.IndexFlatIP(self.dimension)
                self.documents = []

    def _build_manifest(self) -> dict:
        modality_counts: Dict[str, int] = {}
        unique_docs = set()
        for doc in self.documents:
            mod = (doc.get("modality") or doc.get("source_type") or "DOCUMENT").strip().upper()
            modality_counts[mod] = modality_counts.get(mod, 0) + 1
            doc_id = doc.get("document_id") or doc.get("documentId")
            if doc_id:
                unique_docs.add(str(doc_id))

        kb_id = self.knowledge_base_id or (
            self.documents[0].get("knowledge_base_id") if self.documents and self.documents[0].get("knowledge_base_id") else "default"
        )

        return {
            "knowledge_base_id": str(kb_id),
            "index_format_version": "1.0",
            "embedding_model": "bge-m3:latest",
            "embedding_dimension": self.dimension,
            "similarity_metric": "INNER_PRODUCT",
            "vector_count": self.index.ntotal,
            "metadata_record_count": len(self.documents),
            "document_count": len(unique_docs),
            "modalities": modality_counts,
            "last_updated_at": datetime.now(timezone.utc).isoformat()
        }

    def _save(self):
        try:
            os.makedirs(self.storage_dir, exist_ok=True)
            tmp_index = os.path.join(self.storage_dir, "index.faiss.tmp")
            tmp_docs = os.path.join(self.storage_dir, "documents.json.tmp")
            tmp_manifest = os.path.join(self.storage_dir, "manifest.json.tmp")

            faiss.write_index(self.index, tmp_index)
            with open(tmp_docs, "w", encoding="utf-8") as f:
                json.dump(self.documents, f, ensure_ascii=False, indent=2)

            manifest_data = self._build_manifest()
            with open(tmp_manifest, "w", encoding="utf-8") as f:
                json.dump(manifest_data, f, ensure_ascii=False, indent=2)

            # Atomic file swap
            if os.path.exists(self.index_file):
                os.replace(tmp_index, self.index_file)
            else:
                os.rename(tmp_index, self.index_file)

            if os.path.exists(self.docs_file):
                os.replace(tmp_docs, self.docs_file)
            else:
                os.rename(tmp_docs, self.docs_file)

            if os.path.exists(self.manifest_file):
                os.replace(tmp_manifest, self.manifest_file)
            else:
                os.rename(tmp_manifest, self.manifest_file)

        except Exception as e:
            logger.error("Error saving vector store in %s: %s", self.storage_dir, str(e))

    def add(
        self,
        embeddings: List[List[float]],
        documents: List[dict]
    ):
        if not embeddings or len(embeddings) == 0:
            return

        with self._lock:
            vectors = np.array(embeddings, dtype="float32")
            faiss.normalize_L2(vectors)
            self.index.add(vectors)
            self.documents.extend(documents)
            self._save()

    def search(
        self,
        query_embedding: List[float],
        top_k: int = 5,
        modalities: Optional[List[str]] = None
    ) -> List[dict]:
        with self._lock:
            if self.index.ntotal == 0:
                return []

            query_vector = np.array([query_embedding], dtype="float32")
            faiss.normalize_L2(query_vector)

            norm_modalities = None
            if modalities:
                raw_set = {m.strip().upper() for m in modalities if m and m.strip()}
                if "ALL" in raw_set or "ALL MODALITIES" in raw_set:
                    norm_modalities = None
                else:
                    norm_modalities = set()
                    for m in raw_set:
                        synonyms = MODALITY_SYNONYMS.get(m, {m})
                        norm_modalities.update(synonyms)

            search_k = min(self.index.ntotal, max(top_k * 5, 50)) if norm_modalities else min(self.index.ntotal, top_k)
            scores, indices = self.index.search(query_vector, search_k)

            results = []
            for score, index in zip(scores[0], indices[0]):
                if index == -1 or index >= len(self.documents):
                    continue

                doc = self.documents[index]
                if norm_modalities:
                    doc_modality = (doc.get("modality") or doc.get("source_type") or "DOCUMENT").strip().upper()
                    doc_synonyms = MODALITY_SYNONYMS.get(doc_modality, {doc_modality})
                    if not (norm_modalities & doc_synonyms):
                        continue

                results.append({
                    "score": float(score),
                    "document": doc
                })
                if len(results) >= top_k:
                    break

            return results

    def delete_by_document_id(self, document_id: str) -> int:
        if not document_id or not self.documents:
            return 0

        with self._lock:
            doc_id_str = str(document_id).strip()
            indices_to_remove = [
                i for i, doc in enumerate(self.documents)
                if str(doc.get("document_id") or doc.get("documentId") or "").strip() == doc_id_str
            ]

            if not indices_to_remove:
                return 0

            remove_arr = np.array(indices_to_remove, dtype="int64")
            self.index.remove_ids(remove_arr)

            remove_set = set(indices_to_remove)
            self.documents = [doc for i, doc in enumerate(self.documents) if i not in remove_set]
            self._save()
            return len(indices_to_remove)

    def clear(self):
        with self._lock:
            self.index = faiss.IndexFlatIP(self.dimension)
            self.documents = []
            self._save()

    def count(self) -> int:
        with self._lock:
            return self.index.ntotal

    def get_manifest(self) -> dict:
        with self._lock:
            if os.path.exists(self.manifest_file):
                try:
                    with open(self.manifest_file, "r", encoding="utf-8") as f:
                        return json.load(f)
                except Exception:
                    pass
            return self._build_manifest()
