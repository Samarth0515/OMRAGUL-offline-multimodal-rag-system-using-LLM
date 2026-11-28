package com.omragul.knowledge.repository;

import com.omragul.knowledge.entity.TemporaryDocumentChunk;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Repository
public interface TemporaryDocumentChunkRepository extends JpaRepository<TemporaryDocumentChunk, UUID> {

    List<TemporaryDocumentChunk> findByDocumentIdOrderByChunkIndexAsc(UUID documentId);

    @Modifying
    @Transactional
    void deleteByDocumentId(UUID documentId);
}
