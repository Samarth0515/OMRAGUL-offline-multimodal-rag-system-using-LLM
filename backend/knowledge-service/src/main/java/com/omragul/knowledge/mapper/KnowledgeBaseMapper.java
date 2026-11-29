package com.omragul.knowledge.mapper;

import com.omragul.knowledge.dto.KnowledgeBasePermissionResponse;
import com.omragul.knowledge.dto.KnowledgeBaseResponse;
import com.omragul.knowledge.dto.KnowledgeBaseStatisticsResponse;
import com.omragul.knowledge.entity.KnowledgeBase;
import com.omragul.knowledge.entity.KnowledgeBasePermission;

import java.util.List;

public final class KnowledgeBaseMapper {

    private KnowledgeBaseMapper() {
    }

    public static KnowledgeBaseResponse toResponse(KnowledgeBase entity) {
        if (entity == null) {
            return null;
        }

        return KnowledgeBaseResponse.builder()
                .id(entity.getId())
                .name(entity.getName())
                .description(entity.getDescription())
                .slug(entity.getSlug())
                .ownerId(entity.getOwnerId())
                .visibility(entity.getVisibility() != null ? entity.getVisibility().name() : "PRIVATE")
                .status(entity.getStatus() != null ? entity.getStatus().name() : "ACTIVE")
                .totalDocuments(entity.getTotalDocuments() != null ? entity.getTotalDocuments() : 0)
                .totalSizeBytes(entity.getTotalSizeBytes() != null ? entity.getTotalSizeBytes() : 0L)
                .documentCount(0)
                .imageCount(0)
                .audioCount(0)
                .videoCount(0)
                .processingCount(0)
                .indexedCount(0)
                .pendingApprovalCount(0)
                .failedCount(0)
                .createdAt(entity.getCreatedAt())
                .updatedAt(entity.getUpdatedAt())
                .createdBy(entity.getCreatedBy())
                .updatedBy(entity.getUpdatedBy())
                .build();
    }

    public static KnowledgeBaseResponse toResponseWithStats(
            KnowledgeBase entity,
            int docCount, int imgCount, int audCount, int vidCount,
            int procCount, int idxCount, int pendApprCount, int failCount,
            int totalDocs, long totalBytes
    ) {
        if (entity == null) {
            return null;
        }

        return KnowledgeBaseResponse.builder()
                .id(entity.getId())
                .name(entity.getName())
                .description(entity.getDescription())
                .slug(entity.getSlug())
                .ownerId(entity.getOwnerId())
                .visibility(entity.getVisibility() != null ? entity.getVisibility().name() : "PRIVATE")
                .status(entity.getStatus() != null ? entity.getStatus().name() : "ACTIVE")
                .totalDocuments(totalDocs)
                .totalSizeBytes(totalBytes)
                .documentCount(docCount)
                .imageCount(imgCount)
                .audioCount(audCount)
                .videoCount(vidCount)
                .processingCount(procCount)
                .indexedCount(idxCount)
                .pendingApprovalCount(pendApprCount)
                .failedCount(failCount)
                .createdAt(entity.getCreatedAt())
                .updatedAt(entity.getUpdatedAt())
                .createdBy(entity.getCreatedBy())
                .updatedBy(entity.getUpdatedBy())
                .build();
    }

    public static List<KnowledgeBaseResponse> toResponseList(List<KnowledgeBase> entities) {
        if (entities == null) {
            return List.of();
        }
        return entities.stream()
                .map(KnowledgeBaseMapper::toResponse)
                .toList();
    }

    public static KnowledgeBaseStatisticsResponse toStatisticsResponse(
            KnowledgeBase entity,
            int docCount, int imgCount, int audCount, int vidCount,
            int procCount, int idxCount, int pendApprCount, int failCount,
            int totalDocs, long totalBytes
    ) {
        if (entity == null) {
            return null;
        }

        return KnowledgeBaseStatisticsResponse.builder()
                .knowledgeBaseId(entity.getId())
                .name(entity.getName())
                .status(entity.getStatus() != null ? entity.getStatus().name() : null)
                .visibility(entity.getVisibility() != null ? entity.getVisibility().name() : "PRIVATE")
                .totalDocuments(totalDocs)
                .totalSizeBytes(totalBytes)
                .documentCount(docCount)
                .imageCount(imgCount)
                .audioCount(audCount)
                .videoCount(vidCount)
                .processingCount(procCount)
                .indexedCount(idxCount)
                .pendingApprovalCount(pendApprCount)
                .failedCount(failCount)
                .build();
    }

    public static KnowledgeBasePermissionResponse toPermissionResponse(KnowledgeBasePermission perm) {
        if (perm == null) return null;
        return KnowledgeBasePermissionResponse.builder()
                .id(perm.getId())
                .knowledgeBaseId(perm.getKnowledgeBaseId())
                .principalType(perm.getPrincipalType().name())
                .principalId(perm.getPrincipalId())
                .permission(perm.getPermission().name())
                .grantedBy(perm.getGrantedBy())
                .grantedAt(perm.getGrantedAt())
                .expiresAt(perm.getExpiresAt())
                .build();
    }
}
