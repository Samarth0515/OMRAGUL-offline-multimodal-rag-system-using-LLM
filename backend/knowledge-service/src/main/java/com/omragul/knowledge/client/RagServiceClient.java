package com.omragul.knowledge.client;

import java.util.List;
import java.util.UUID;

public interface RagServiceClient {

    int indexChunks(UUID documentId, UUID knowledgeBaseId, List<String> chunks);

    int indexChunks(UUID documentId, UUID knowledgeBaseId, String filename, String sourceType, List<String> chunks);

    boolean deleteChunks(UUID documentId);
}
