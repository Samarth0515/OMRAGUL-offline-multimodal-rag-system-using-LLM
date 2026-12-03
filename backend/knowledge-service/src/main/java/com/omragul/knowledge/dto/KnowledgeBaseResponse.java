package com.omragul.knowledge.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;
import java.util.UUID;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class KnowledgeBaseResponse {

    private UUID id;
    private String name;
    private String description;
    private String slug;
    private UUID ownerId;
    private String visibility;
    private String status;
    private Integer totalDocuments;
    private Long totalSizeBytes;

    // Modality-specific breakdown
    private Integer documentCount;
    private Integer imageCount;
    private Integer audioCount;
    private Integer videoCount;

    // Processing & approval lifecycle breakdown
    private Integer processingCount;
    private Integer indexedCount;
    private Integer pendingApprovalCount;
    private Integer failedCount;

    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private UUID createdBy;
    private UUID updatedBy;
}
