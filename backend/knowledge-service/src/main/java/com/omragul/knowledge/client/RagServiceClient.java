package com.omragul.knowledge.client;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public interface RagServiceClient {

    int indexChunks(UUID documentId, UUID knowledgeBaseId, List<String> chunks);

    int indexChunks(UUID documentId, UUID knowledgeBaseId, String filename, String sourceType, List<String> chunks);

    int indexChunksWithMetadata(UUID documentId, UUID knowledgeBaseId, List<Map<String, Object>> chunks);

    boolean deleteChunks(UUID documentId);

    boolean deleteChunks(UUID documentId, UUID knowledgeBaseId);

    boolean deleteKnowledgeBaseIndex(UUID knowledgeBaseId);
}
