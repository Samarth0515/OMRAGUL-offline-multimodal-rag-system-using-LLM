package com.omragul.knowledge.repository;

import com.omragul.knowledge.entity.DocumentMetadata;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface DocumentMetadataRepository
        extends JpaRepository<DocumentMetadata, UUID> {
}