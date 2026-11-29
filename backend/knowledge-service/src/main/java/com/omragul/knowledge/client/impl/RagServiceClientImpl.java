package com.omragul.knowledge.client.impl;

import com.omragul.knowledge.client.RagServiceClient;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Component
public class RagServiceClientImpl implements RagServiceClient {

    private final RestClient restClient;

    public RagServiceClientImpl(
            @Value("${rag.service.url:http://localhost:8002}") String baseUrl
    ) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofMillis(5000));
        requestFactory.setReadTimeout(Duration.ofMillis(30000));

        this.restClient = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .build();
    }

    @Override
    public int indexChunks(UUID documentId, UUID knowledgeBaseId, List<String> chunks) {
        return indexChunks(documentId, knowledgeBaseId, null, null, chunks);
    }

    @Override
    public int indexChunks(UUID documentId, UUID knowledgeBaseId, String filename, String sourceType, List<String> chunks) {
        if (chunks == null || chunks.isEmpty()) {
            return 0;
        }

        log.info("Indexing {} approved chunks into permanent RAG vector store for document: {} (filename: {}, type: {})",
                chunks.size(), documentId, filename, sourceType);

        List<Map<String, Object>> chunkPayload = new ArrayList<>();
        for (int i = 0; i < chunks.size(); i++) {
            Map<String, Object> chunkMap = new HashMap<>();
            chunkMap.put("text", chunks.get(i));
            chunkMap.put("document_id", documentId.toString());
            chunkMap.put("chunk_index", i);
            if (knowledgeBaseId != null) {
                chunkMap.put("knowledge_base_id", knowledgeBaseId.toString());
            }
            if (filename != null && !filename.isBlank()) {
                chunkMap.put("filename", filename);
            }
            if (sourceType != null && !sourceType.isBlank()) {
                chunkMap.put("source_type", sourceType);
            }
            chunkPayload.add(chunkMap);
        }

        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> response = restClient.post()
                    .uri("/api/v1/rag/index")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("chunks", chunkPayload))
                    .retrieve()
                    .body(Map.class);

            int indexed = response != null && response.containsKey("indexed")
                    ? ((Number) response.get("indexed")).intValue()
                    : chunks.size();
            log.info("Successfully indexed {} chunks in permanent vector store for document: {}", indexed, documentId);
            return indexed;
        } catch (Exception e) {
            log.error("Failed to index chunks into permanent vector store for document {}: {}", documentId, e.getMessage());
            throw new RuntimeException("Permanent vector database insertion failed: " + e.getMessage(), e);
        }
    }

    @Override
    public boolean deleteChunks(UUID documentId) {
        if (documentId == null) {
            return false;
        }
        log.info("Deleting chunks from permanent RAG vector store for document: {}", documentId);
        try {
            restClient.delete()
                    .uri("/api/v1/rag/documents/{id}", documentId)
                    .retrieve()
                    .toBodilessEntity();
            log.info("Successfully deleted chunks from permanent vector store for document: {}", documentId);
            return true;
        } catch (Exception e) {
            log.warn("Non-fatal: could not purge RAG vector chunks for document {}: {}", documentId, e.getMessage());
            return false;
        }
    }
}
