import logging
import time
from typing import Optional
from fastapi import APIRouter, HTTPException, Query

from app.models.schemas import (
    IndexRequest,
    IndexResponse,
    QueryEmbeddingResponse,
    QueryRequest,
    SearchRequest,
    SearchResponse,
    SearchResult,
)
from app.services.embedding_client import EmbeddingClient
from app.services.vector_store_instance import faiss_manager, vector_store

logger = logging.getLogger(__name__)

router = APIRouter()


@router.get("/health")
async def health():
    return {
        "status": "UP",
        "service": "rag-service"
    }


@router.post(
    "/query/embedding",
    response_model=QueryEmbeddingResponse
)
async def generate_query_embedding(
    request: QueryRequest
):
    try:
        if not request.query.strip():
            raise HTTPException(
                status_code=400,
                detail="Query cannot be empty"
            )

        embedding = await EmbeddingClient.generate_embedding(
            request.query
        )

        return QueryEmbeddingResponse(
            query=request.query,
            embedding=embedding,
            dimensions=len(embedding)
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.error("Failed to generate query embedding: %s", str(e))
        raise HTTPException(
            status_code=502,
            detail="Unable to generate query embedding"
        )


@router.post("/index", response_model=IndexResponse)
async def index_chunks(request: IndexRequest):
    try:
        if not request.chunks:
            raise HTTPException(
                status_code=400,
                detail="Chunks cannot be empty"
            )

        # Resolve knowledge base ID from request or first chunk
        kb_id = request.knowledge_base_id
        if not kb_id:
            for chunk in request.chunks:
                candidate_kb = chunk.get("knowledge_base_id") or chunk.get("knowledgeBaseId")
                if candidate_kb:
                    kb_id = str(candidate_kb).strip()
                    break

        kb_id = kb_id or "default"
        target_store = faiss_manager.get_or_create_index(kb_id)

        embeddings = []
        documents = []

        for chunk in request.chunks:
            text = chunk.get("text")
            if not text:
                continue

            # Ensure knowledge_base_id is attached to chunk
            chunk["knowledge_base_id"] = kb_id

            embedding = await EmbeddingClient.generate_embedding(text)
            embeddings.append(embedding)
            documents.append(chunk)

        if not embeddings:
            raise HTTPException(
                status_code=400,
                detail="No valid chunks with text found"
            )

        target_store.add(
            embeddings,
            documents
        )

        logger.info(
            "Successfully indexed %d chunks for knowledge base %s (total vectors: %d)",
            len(documents), kb_id, target_store.count()
        )

        return IndexResponse(
            indexed=len(documents),
            knowledge_base_id=kb_id
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.error("Error indexing chunks into knowledge base %s: %s", request.knowledge_base_id, str(e))
        raise HTTPException(
            status_code=500,
            detail=f"Unable to index chunks: {str(e)}"
        )


def _format_search_result(r: dict) -> SearchResult:
    doc = r.get("document", {})
    return SearchResult(
        score=float(r.get("score", 0.0)),
        document=doc,
        text=doc.get("text") or doc.get("content") or doc.get("chunk_text"),
        modality=(doc.get("modality") or doc.get("source_type") or "DOCUMENT").strip().upper(),
        document_id=str(doc.get("document_id") or doc.get("documentId") or ""),
        source_filename=doc.get("filename") or doc.get("original_filename") or doc.get("name"),
        chunk_index=doc.get("chunk_index")
    )


@router.post(
    "/search",
    response_model=SearchResponse
)
async def search(request: SearchRequest):
    try:
        if not request.query.strip():
            raise HTTPException(
                status_code=400,
                detail="Query cannot be empty"
            )

        if request.top_k <= 0:
            raise HTTPException(
                status_code=400,
                detail="top_k must be greater than 0"
            )

        start_time = time.perf_counter()
        query_embedding = await EmbeddingClient.generate_embedding(
            request.query
        )
        embed_time = time.perf_counter()
        embedding_latency_ms = round((embed_time - start_time) * 1000, 2)

        search_start = time.perf_counter()

        # If knowledge base is specified, search strictly within that isolated index
        if request.knowledge_base_id:
            kb_id = str(request.knowledge_base_id).strip()
            target_store = faiss_manager.get_index(kb_id)

            search_end = time.perf_counter()
            search_latency_ms = round((search_end - search_start) * 1000, 2)
            total_latency_ms = round((search_end - start_time) * 1000, 2)

            if not target_store or target_store.count() == 0:
                logger.info("Knowledge base %s has no vectors indexed; returning empty search results", kb_id)
                return SearchResponse(
                    results=[],
                    knowledge_base_id=kb_id,
                    total_found=0,
                    embedding_latency_ms=embedding_latency_ms,
                    search_latency_ms=search_latency_ms,
                    total_latency_ms=total_latency_ms
                )

            raw_results = target_store.search(
                query_embedding=query_embedding,
                top_k=request.top_k,
                modalities=request.modalities
            )

            search_end = time.perf_counter()
            search_latency_ms = round((search_end - search_start) * 1000, 2)
            total_latency_ms = round((search_end - start_time) * 1000, 2)

            results = [_format_search_result(r) for r in raw_results]

            return SearchResponse(
                results=results,
                knowledge_base_id=kb_id,
                total_found=len(results),
                embedding_latency_ms=embedding_latency_ms,
                search_latency_ms=search_latency_ms,
                total_latency_ms=total_latency_ms
            )

        # Fallback if no KB is specified: search across all active knowledge bases and merge
        all_kbs = faiss_manager.list_knowledge_bases()
        all_results = []

        if not all_kbs:
            # Try default index
            default_store = faiss_manager.get_index("default")
            if default_store and default_store.count() > 0:
                raw_results = default_store.search(
                    query_embedding=query_embedding,
                    top_k=request.top_k,
                    modalities=request.modalities
                )
                all_results = [_format_search_result(r) for r in raw_results]
        else:
            for kb_info in all_kbs:
                curr_kb_id = kb_info.get("knowledge_base_id")
                store = faiss_manager.get_index(curr_kb_id)
                if store and store.count() > 0:
                    raw_results = store.search(
                        query_embedding=query_embedding,
                        top_k=request.top_k,
                        modalities=request.modalities
                    )
                    for r in raw_results:
                        all_results.append(_format_search_result(r))

            # Sort globally by score descending and take top_k
            all_results.sort(key=lambda x: x.score, reverse=True)
            all_results = all_results[:request.top_k]

        search_end = time.perf_counter()
        search_latency_ms = round((search_end - search_start) * 1000, 2)
        total_latency_ms = round((search_end - start_time) * 1000, 2)

        return SearchResponse(
            results=all_results,
            knowledge_base_id=None,
            total_found=len(all_results),
            embedding_latency_ms=embedding_latency_ms,
            search_latency_ms=search_latency_ms,
            total_latency_ms=total_latency_ms
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.error("Unable to search vector store: %s", str(e))
        raise HTTPException(
            status_code=500,
            detail=f"Unable to search vector store: {str(e)}"
        )


@router.delete("/documents/{document_id}")
async def delete_document_chunks(
    document_id: str,
    knowledge_base_id: Optional[str] = Query(None)
):
    try:
        deleted = faiss_manager.delete_document(document_id, knowledge_base_id)
        return {
            "document_id": document_id,
            "knowledge_base_id": knowledge_base_id,
            "deleted_chunks": deleted,
            "status": "SUCCESS"
        }
    except Exception as e:
        logger.error("Unable to delete document chunks: %s", str(e))
        raise HTTPException(
            status_code=500,
            detail=f"Unable to delete document chunks: {str(e)}"
        )


@router.delete("/knowledge-bases/{knowledge_base_id}/documents/{document_id}")
async def delete_knowledge_base_document_chunks(
    knowledge_base_id: str,
    document_id: str
):
    try:
        deleted = faiss_manager.delete_document(document_id, knowledge_base_id)
        return {
            "document_id": document_id,
            "knowledge_base_id": knowledge_base_id,
            "deleted_chunks": deleted,
            "status": "SUCCESS"
        }
    except Exception as e:
        logger.error("Unable to delete document %s from knowledge base %s: %s", document_id, knowledge_base_id, str(e))
        raise HTTPException(
            status_code=500,
            detail=f"Unable to delete document from knowledge base: {str(e)}"
        )


@router.delete("/knowledge-bases/{knowledge_base_id}")
async def delete_knowledge_base_index(knowledge_base_id: str):
    try:
        purged = faiss_manager.delete_kb_index(knowledge_base_id)
        return {
            "knowledge_base_id": knowledge_base_id,
            "purged": purged,
            "status": "SUCCESS"
        }
    except Exception as e:
        logger.error("Unable to purge knowledge base index %s: %s", knowledge_base_id, str(e))
        raise HTTPException(
            status_code=500,
            detail=f"Unable to delete knowledge base index: {str(e)}"
        )


@router.get("/knowledge-bases/{knowledge_base_id}/statistics")
async def get_knowledge_base_statistics(knowledge_base_id: str):
    try:
        stats = faiss_manager.get_statistics(knowledge_base_id)
        return stats
    except Exception as e:
        logger.error("Unable to get statistics for knowledge base %s: %s", knowledge_base_id, str(e))
        raise HTTPException(
            status_code=500,
            detail=f"Unable to get statistics: {str(e)}"
        )


@router.get("/knowledge-bases")
async def list_knowledge_bases():
    try:
        kbs = faiss_manager.list_knowledge_bases()
        return {
            "knowledge_bases": kbs,
            "total": len(kbs)
        }
    except Exception as e:
        logger.error("Unable to list knowledge bases: %s", str(e))
        raise HTTPException(
            status_code=500,
            detail=f"Unable to list knowledge bases: {str(e)}"
        )
