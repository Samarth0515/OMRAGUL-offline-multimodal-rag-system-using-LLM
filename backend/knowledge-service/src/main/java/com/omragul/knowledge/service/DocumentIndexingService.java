package com.omragul.knowledge.service;

import com.omragul.knowledge.client.RagServiceClient;
import com.omragul.knowledge.entity.Document;
import com.omragul.knowledge.repository.DocumentRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Service
@RequiredArgsConstructor
public class DocumentIndexingService {

    private final RagServiceClient ragServiceClient;
    private final DocumentRepository documentRepository;
    private final Set<UUID> activeIndexingDocs = ConcurrentHashMap.newKeySet();

    public boolean isIndexingActive(UUID documentId) {
        return activeIndexingDocs.contains(documentId);
    }

    @Async("indexingTaskExecutor")
    public void indexApprovedDocumentAsync(
            UUID documentId,
            UUID knowledgeBaseId,
            String filename,
            String sourceType,
            List<String> chunkTexts
    ) {
        if (!activeIndexingDocs.add(documentId)) {
            log.info("Document {} is already being indexed in the background; skipping duplicate dispatch", documentId);
            return;
        }

        try {
            log.info("[Async Indexing] Starting vector indexing for document {} (kb: {}, chunks: {})",
                    documentId, knowledgeBaseId, chunkTexts.size());

            int indexedCount = ragServiceClient.indexChunks(documentId, knowledgeBaseId, filename, sourceType, chunkTexts);
            log.info("[Async Indexing] Successfully indexed {} chunks for document {}", indexedCount, documentId);

            documentRepository.findById(documentId).ifPresent(doc -> {
                doc.setProcessingStatus(Document.ProcessingStatus.COMPLETED);
                documentRepository.save(doc);
            });
        } catch (Exception e) {
            log.error("[Async Indexing] Failed to index chunks for document {}: {}", documentId, e.getMessage(), e);
            documentRepository.findById(documentId).ifPresent(doc -> {
                doc.setProcessingStatus(Document.ProcessingStatus.FAILED);
                documentRepository.save(doc);
            });
        } finally {
            activeIndexingDocs.remove(documentId);
        }
    }
}
