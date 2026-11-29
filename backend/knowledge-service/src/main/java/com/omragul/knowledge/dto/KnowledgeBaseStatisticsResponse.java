package com.omragul.knowledge.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.UUID;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class KnowledgeBaseStatisticsResponse {

    private UUID knowledgeBaseId;
    private String name;
    private String status;
    private String visibility;
    private Integer totalDocuments;
    private Long totalSizeBytes;

    // Modality breakdown
    private Integer documentCount;
    private Integer imageCount;
    private Integer audioCount;
    private Integer videoCount;

    // Lifecycle breakdown
    private Integer processingCount;
    private Integer indexedCount;
    private Integer pendingApprovalCount;
    private Integer failedCount;
}
