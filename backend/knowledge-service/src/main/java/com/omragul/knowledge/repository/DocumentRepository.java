package com.omragul.knowledge.repository;

import com.omragul.knowledge.entity.Document;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface DocumentRepository extends JpaRepository<Document, UUID> {

    // ---------- Knowledge Base ----------

    List<Document> findByKnowledgeBaseId(UUID knowledgeBaseId);

    Page<Document> findByKnowledgeBaseId(UUID knowledgeBaseId, Pageable pageable);

    List<Document> findByKnowledgeBaseIdAndStatus(UUID knowledgeBaseId, Document.Status status);

    List<Document> findByKnowledgeBaseIdAndStatusNot(UUID knowledgeBaseId, Document.Status status);

    Page<Document> findByKnowledgeBaseIdAndStatus(UUID knowledgeBaseId, Document.Status status, Pageable pageable);

    Page<Document> findByKnowledgeBaseIdAndStatusNot(UUID knowledgeBaseId, Document.Status status, Pageable pageable);

    // ---------- Processing ----------

    List<Document> findByKnowledgeBaseIdAndProcessingStatus(
            UUID knowledgeBaseId,
            Document.ProcessingStatus processingStatus
    );

    // ---------- Folder ----------

    List<Document> findByFolderId(UUID folderId);

    Page<Document> findByFolderId(UUID folderId, Pageable pageable);

    // ---------- Category ----------

    List<Document> findByCategoryId(UUID categoryId);

    Page<Document> findByCategoryId(UUID categoryId, Pageable pageable);

    // ---------- Owner ----------

    List<Document> findByOwnerId(UUID ownerId);

    // ---------- Lookup ----------

    Optional<Document> findByKnowledgeBaseIdAndId(UUID knowledgeBaseId, UUID documentId);

    Optional<Document> findByChecksum(String checksum);

    // ---------- Existence ----------

    boolean existsByChecksum(String checksum);

    boolean existsByKnowledgeBaseIdAndName(UUID knowledgeBaseId, String name);

    // ---------- Counts & Aggregations ----------

    long countByKnowledgeBaseId(UUID knowledgeBaseId);

    long countByKnowledgeBaseIdAndStatus(UUID knowledgeBaseId, Document.Status status);

    long countByKnowledgeBaseIdAndStatusNot(UUID knowledgeBaseId, Document.Status status);

    long countByKnowledgeBaseIdAndDocumentTypeIgnoreCaseAndStatusNot(
            UUID knowledgeBaseId,
            String documentType,
            Document.Status status
    );

    long countByKnowledgeBaseIdAndProcessingStatusAndStatusNot(
            UUID knowledgeBaseId,
            Document.ProcessingStatus processingStatus,
            Document.Status status
    );

    long countByKnowledgeBaseIdAndApprovalStatusAndStatusNot(
            UUID knowledgeBaseId,
            String approvalStatus,
            Document.Status status
    );

    @Query("SELECT COALESCE(SUM(d.fileSizeBytes), 0) FROM Document d WHERE d.knowledgeBaseId = :kbId AND d.status <> :deletedStatus")
    Long sumFileSizeBytesByKnowledgeBaseId(
            @Param("kbId") UUID kbId,
            @Param("deletedStatus") Document.Status deletedStatus
    );

    long countByFolderIdAndStatus(UUID folderId, Document.Status status);

    long countByCategoryIdAndStatus(UUID categoryId, Document.Status status);
}
