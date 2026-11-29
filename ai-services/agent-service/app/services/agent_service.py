import logging
import re
from typing import Dict, Any, List, Optional
import httpx
from langchain_ollama import ChatOllama

from app.config.settings import settings

logger = logging.getLogger(__name__)


def timestamp_to_seconds(ts_str: str) -> float:
    """Converts HH:MM:SS or MM:SS string into seconds float."""
    try:
        parts = [float(p) for p in ts_str.strip().split(":")]
        if len(parts) == 3:
            return parts[0] * 3600 + parts[1] * 60 + parts[2]
        elif len(parts) == 2:
            return parts[0] * 60 + parts[1]
        elif len(parts) == 1:
            return parts[0]
    except Exception:
        pass
    return 0.0


class AgentService:

    def __init__(self):
        self.llm = ChatOllama(
            base_url=settings.OLLAMA_BASE_URL,
            model=settings.OLLAMA_MODEL,
            temperature=0.1
        )

    async def search_rag(
        self,
        query: str,
        knowledge_base_id: Optional[str] = None,
        modalities: Optional[List[str]] = None,
        top_k: int = 5
    ) -> Dict[str, Any]:
        """Queries the RAG service for relevant indexed chunks with KB and modality filters."""
        payload: Dict[str, Any] = {
            "query": query,
            "top_k": top_k
        }
        if knowledge_base_id:
            payload["knowledge_base_id"] = str(knowledge_base_id).strip()
        if modalities:
            payload["modalities"] = [str(m).strip().upper() for m in modalities if str(m).strip()]

        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                response = await client.post(
                    f"{settings.RAG_SERVICE_URL}/api/v1/rag/search",
                    json=payload
                )
                response.raise_for_status()
                return response.json()
        except Exception as e:
            logger.error("Error communicating with RAG service: %s", str(e))
            return {"results": []}

    def parse_citations(self, rag_results: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Parses retrieved vector documents into structured citations with
        temporal audio and video metadata when available.
        """
        citations = []
        seen = set()

        for item in rag_results:
            score = float(item.get("score", 0.0))
            doc = item.get("document", {})
            text = doc.get("text", "")
            document_id = str(doc.get("document_id") or doc.get("documentId") or "")
            filename = doc.get("filename") or ""
            source_type = doc.get("modality") or doc.get("source_type") or "DOCUMENT"
            chunk_index = doc.get("chunk_index", 0)

            # Detect audio or video header inside chunk text
            match_video = re.search(r"Video:\s*([^\n]+)", text)
            match_audio = re.search(r"Audio:\s*([^\n]+)", text)
            if match_video:
                source_type = "VIDEO"
                if not filename:
                    filename = match_video.group(1).strip()
            elif match_audio:
                source_type = "AUDIO"
                if not filename:
                    filename = match_audio.group(1).strip()

            display_timestamp = None
            start_time = None
            end_time = None

            match_time = re.search(r"Time range:\s*(\d{1,2}:\d{2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2}:\d{2})", text)
            if match_time:
                start_str, end_str = match_time.group(1), match_time.group(2)
                display_timestamp = f"{start_str}–{end_str}"
                start_time = timestamp_to_seconds(start_str)
                end_time = timestamp_to_seconds(end_str)
                if not match_video and not match_audio and source_type not in ("VIDEO", "AUDIO"):
                    source_type = "VIDEO"

            # Build excerpt
            clean_lines = [
                line.strip() for line in text.splitlines()
                if line.strip() and not line.startswith("Video:") and not line.startswith("Audio:")
                and not line.startswith("Time range:") and not line.startswith("Transcription:")
            ]
            excerpt = " ".join(clean_lines)[:250] if clean_lines else text[:250]

            dedup_key = f"{document_id}_{display_timestamp or chunk_index}"
            if dedup_key in seen:
                continue
            seen.add(dedup_key)

            citation = {
                "document_id": document_id,
                "source_type": source_type,
                "filename": filename or "indexed_source",
                "score": round(score, 4),
                "chunk_id": f"chunk_{document_id}_{chunk_index}",
                "excerpt": excerpt
            }
            if display_timestamp:
                citation["display_timestamp"] = display_timestamp
                citation["start_time"] = start_time
                citation["end_time"] = end_time

            citations.append(citation)

        return citations

    async def chat(
        self,
        query: str,
        knowledge_base_id: Optional[str] = None,
        modalities: Optional[List[str]] = None,
        top_k: int = 6
    ) -> Dict[str, Any]:
        """
        Executes grounded RAG retrieval and generates model response with citations.
        """
        rag_data = await self.search_rag(
            query=query,
            knowledge_base_id=knowledge_base_id,
            modalities=modalities,
            top_k=top_k
        )
        results = rag_data.get("results", [])
        citations = self.parse_citations(results)

        if not results:
            kb_desc = f"knowledge base ({knowledge_base_id})" if knowledge_base_id else "active knowledge base"
            return {
                "response": f"I do not have enough information in the {kb_desc} to answer this question.",
                "sources": [],
                "knowledge_base_id": knowledge_base_id
            }

        context_blocks = []
        for idx, item in enumerate(results):
            doc = item.get("document", {})
            text = doc.get("text", "").strip()
            if text:
                context_blocks.append(f"--- Document Source [{idx + 1}] ---\n{text}")

        formatted_context = "\n\n".join(context_blocks)

        prompt = f"""You are the OMRAGUL offline multimodal retrieval-augmented generation assistant.

Answer the user's question accurately using ONLY the provided retrieved context below.
Guidelines:
1. Base your answer strictly on the facts present in the context.
2. When referencing information from videos or audio clips, cite the source filename and the exact timestamp range (e.g., [Training.mp4 at 00:01:00–00:01:30] or [speech.wav at 00:00:00–00:00:15]).
3. If the context does not contain enough information to answer the question, state clearly that you do not have sufficient information in the knowledge base.
4. Do not speculate or invent facts or timestamps.

Retrieved Context:
{formatted_context}

User Question:
{query}
"""

        try:
            response = await self.llm.ainvoke(prompt)
            content = response.content if hasattr(response, "content") else str(response)
        except Exception as e:
            logger.error("LLM invocation error: %s", str(e))
            content = f"Error generating grounded answer from local LLM: {str(e)}"

        return {
            "response": content,
            "sources": citations,
            "knowledge_base_id": knowledge_base_id
        }
