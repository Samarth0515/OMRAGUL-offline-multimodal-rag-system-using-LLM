package com.omragul.knowledge.service;

import com.omragul.knowledge.client.RagServiceClient;
import com.omragul.knowledge.dto.KnowledgeBaseCreateRequest;
import com.omragul.knowledge.dto.KnowledgeBasePermissionRequest;
import com.omragul.knowledge.dto.KnowledgeBasePermissionResponse;
import com.omragul.knowledge.dto.KnowledgeBaseResponse;
import com.omragul.knowledge.dto.KnowledgeBaseStatisticsResponse;
import com.omragul.knowledge.dto.KnowledgeBaseUpdateRequest;
import com.omragul.knowledge.entity.Document;
import com.omragul.knowledge.entity.KnowledgeBase;
import com.omragul.knowledge.entity.KnowledgeBasePermission;
import com.omragul.knowledge.mapper.KnowledgeBaseMapper;
import com.omragul.knowledge.repository.DocumentRepository;
import com.omragul.knowledge.repository.KnowledgeBasePermissionRepository;
import com.omragul.knowledge.repository.KnowledgeBaseRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Slf4j
@Service
@Transactional
@RequiredArgsConstructor
public class KnowledgeBaseService {

    private final KnowledgeBaseRepository knowledgeBaseRepository;
    private final DocumentRepository documentRepository;
    private final KnowledgeBasePermissionRepository permissionRepository;
    private final RagServiceClient ragServiceClient;

    public KnowledgeBaseResponse createFromDto(KnowledgeBaseCreateRequest request, UUID userId) {
        if (request == null) {
            throw new IllegalArgumentException("Request cannot be null");
        }
        if (request.getName() == null || request.getName().isBlank()) {
            throw new IllegalArgumentException("Knowledge base name is required");
        }

        UUID resolvedUser = userId != null ? userId : UUID.fromString("71d7427c-bc80-46d9-a3fb-e5ee7d21f915");

        String slug = request.getSlug();
        if (slug == null || slug.isBlank()) {
            slug = generateSlug(request.getName());
        } else {
            slug = slug.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9-]+", "-");
            if (knowledgeBaseRepository.existsBySlug(slug)) {
                throw new IllegalArgumentException("Knowledge base slug already exists: " + slug);
            }
        }

        KnowledgeBase.Visibility visibility = KnowledgeBase.Visibility.PRIVATE;
        if (request.getVisibility() != null && !request.getVisibility().isBlank()) {
            try {
                visibility = KnowledgeBase.Visibility.valueOf(request.getVisibility().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException ignored) {}
        }

        LocalDateTime now = LocalDateTime.now();
        KnowledgeBase kb = new KnowledgeBase();
        kb.setName(request.getName().trim());
        kb.setDescription(request.getDescription());
        kb.setSlug(slug);
        kb.setOwnerId(resolvedUser);
        kb.setVisibility(visibility);
        kb.setStatus(KnowledgeBase.Status.ACTIVE);
        kb.setTotalDocuments(0);
        kb.setTotalSizeBytes(0L);
        kb.setCreatedAt(now);
        kb.setUpdatedAt(now);
        kb.setCreatedBy(resolvedUser);
        kb.setUpdatedBy(resolvedUser);
        kb.setVersion(1);

        KnowledgeBase saved = knowledgeBaseRepository.save(kb);

        // Grant owner permission
        try {
            KnowledgeBasePermission ownerPerm = KnowledgeBasePermission.builder()
                    .knowledgeBaseId(saved.getId())
                    .principalType(KnowledgeBasePermission.PrincipalType.USER)
                    .principalId(resolvedUser)
                    .permission(KnowledgeBasePermission.Permission.OWNER)
                    .grantedBy(resolvedUser)
                    .grantedAt(now)
                    .build();
            permissionRepository.save(ownerPerm);
        } catch (Exception e) {
            log.warn("Could not save default owner permission for KB {}: {}", saved.getId(), e.getMessage());
        }

        return getKnowledgeBaseResponseWithStats(saved);
    }

    public KnowledgeBase create(KnowledgeBase knowledgeBase, UUID userId) {
        if (knowledgeBase == null) {
            throw new IllegalArgumentException("Knowledge base cannot be null");
        }
        UUID resolvedUser = userId != null ? userId : (knowledgeBase.getOwnerId() != null ? knowledgeBase.getOwnerId() : UUID.fromString("71d7427c-bc80-46d9-a3fb-e5ee7d21f915"));

        if (knowledgeBase.getName() == null || knowledgeBase.getName().isBlank()) {
            throw new IllegalArgumentException("Knowledge base name is required");
        }

        if (knowledgeBase.getSlug() == null || knowledgeBase.getSlug().isBlank()) {
            knowledgeBase.setSlug(generateSlug(knowledgeBase.getName()));
        } else if (knowledgeBaseRepository.existsBySlug(knowledgeBase.getSlug())) {
            throw new IllegalArgumentException("Knowledge base slug already exists");
        }

        LocalDateTime now = LocalDateTime.now();
        knowledgeBase.setOwnerId(resolvedUser);
        knowledgeBase.setCreatedBy(resolvedUser);
        knowledgeBase.setUpdatedBy(resolvedUser);
        knowledgeBase.setCreatedAt(now);
        knowledgeBase.setUpdatedAt(now);
        knowledgeBase.setStatus(KnowledgeBase.Status.ACTIVE);
        knowledgeBase.setVersion(1);
        knowledgeBase.setTotalDocuments(0);
        knowledgeBase.setTotalSizeBytes(0L);

        KnowledgeBase saved = knowledgeBaseRepository.save(knowledgeBase);

        try {
            KnowledgeBasePermission ownerPerm = KnowledgeBasePermission.builder()
                    .knowledgeBaseId(saved.getId())
                    .principalType(KnowledgeBasePermission.PrincipalType.USER)
                    .principalId(resolvedUser)
                    .permission(KnowledgeBasePermission.Permission.OWNER)
                    .grantedBy(resolvedUser)
                    .grantedAt(now)
                    .build();
            permissionRepository.save(ownerPerm);
        } catch (Exception e) {
            log.warn("Could not save default owner permission: {}", e.getMessage());
        }

        return saved;
    }

    @Transactional(readOnly = true)
    public KnowledgeBase getById(UUID id) {
        if (id == null) {
            throw new IllegalArgumentException("Knowledge base ID cannot be null");
        }
        return knowledgeBaseRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Knowledge base not found: " + id));
    }

    @Transactional(readOnly = true)
    public KnowledgeBase getActiveById(UUID id) {
        KnowledgeBase knowledgeBase = getById(id);
        if (knowledgeBase.getStatus() != KnowledgeBase.Status.ACTIVE) {
            throw new IllegalArgumentException("Knowledge base is not active: " + id);
        }
        return knowledgeBase;
    }

    @Transactional(readOnly = true)
    public KnowledgeBase getBySlug(String slug) {
        if (slug == null || slug.isBlank()) {
            throw new IllegalArgumentException("Slug cannot be null or blank");
        }
        return knowledgeBaseRepository.findBySlug(slug)
                .orElseThrow(() -> new IllegalArgumentException("Knowledge base not found with slug: " + slug));
    }

    @Transactional(readOnly = true)
    public List<KnowledgeBase> getByOwner(UUID ownerId) {
        if (ownerId == null) {
            throw new IllegalArgumentException("Owner ID cannot be null");
        }
        return knowledgeBaseRepository.findByOwnerIdAndStatus(ownerId, KnowledgeBase.Status.ACTIVE);
    }

    @Transactional(readOnly = true)
    public List<KnowledgeBaseResponse> listAccessibleResponses(UUID userId, String roles) {
        boolean isAdminOrController = roles != null &&
                (roles.toUpperCase(Locale.ROOT).contains("ADMIN") || roles.toUpperCase(Locale.ROOT).contains("CONTROLLER"));

        List<KnowledgeBase> list;
        if (isAdminOrController || userId == null) {
            list = knowledgeBaseRepository.findByStatusNot(KnowledgeBase.Status.DELETED);
        } else {
            // Find owned, public, shared
            List<KnowledgeBase> allActive = knowledgeBaseRepository.findByStatus(KnowledgeBase.Status.ACTIVE);
            list = allActive.stream()
                    .filter(kb -> kb.getOwnerId().equals(userId)
                            || kb.getVisibility() == KnowledgeBase.Visibility.PUBLIC
                            || kb.getVisibility() == KnowledgeBase.Visibility.SHARED)
                    .toList();
        }

        return list.stream()
                .map(this::getKnowledgeBaseResponseWithStats)
                .toList();
    }

    @Transactional(readOnly = true)
    public KnowledgeBaseStatisticsResponse getStatistics(UUID id) {
        KnowledgeBase kb = getById(id);
        return computeStatistics(kb);
    }

    @Transactional(readOnly = true)
    public KnowledgeBaseResponse getKnowledgeBaseResponseWithStats(KnowledgeBase kb) {
        UUID kbId = kb.getId();

        // Calculate modality counts
        long docCount = documentRepository.countByKnowledgeBaseIdAndDocumentTypeIgnoreCaseAndStatusNot(kbId, "DOCUMENT", Document.Status.DELETED)
                + documentRepository.countByKnowledgeBaseIdAndDocumentTypeIgnoreCaseAndStatusNot(kbId, "TEXT", Document.Status.DELETED)
                + documentRepository.countByKnowledgeBaseIdAndDocumentTypeIgnoreCaseAndStatusNot(kbId, "PDF", Document.Status.DELETED);
        long imgCount = documentRepository.countByKnowledgeBaseIdAndDocumentTypeIgnoreCaseAndStatusNot(kbId, "IMAGE", Document.Status.DELETED);
        long audCount = documentRepository.countByKnowledgeBaseIdAndDocumentTypeIgnoreCaseAndStatusNot(kbId, "AUDIO", Document.Status.DELETED);
        long vidCount = documentRepository.countByKnowledgeBaseIdAndDocumentTypeIgnoreCaseAndStatusNot(kbId, "VIDEO", Document.Status.DELETED);

        // Calculate lifecycle counts
        long totalDocs = documentRepository.countByKnowledgeBaseIdAndStatusNot(kbId, Document.Status.DELETED);
        long indexedCount = documentRepository.countByKnowledgeBaseIdAndApprovalStatusAndStatusNot(kbId, "APPROVED", Document.Status.DELETED);
        long pendingApprCount = documentRepository.countByKnowledgeBaseIdAndApprovalStatusAndStatusNot(kbId, "PENDING_APPROVAL", Document.Status.DELETED);
        long failCount = documentRepository.countByKnowledgeBaseIdAndProcessingStatusAndStatusNot(kbId, Document.ProcessingStatus.FAILED, Document.Status.DELETED);
        long procCount = documentRepository.countByKnowledgeBaseIdAndProcessingStatusAndStatusNot(kbId, Document.ProcessingStatus.PROCESSING, Document.Status.DELETED)
                + documentRepository.countByKnowledgeBaseIdAndProcessingStatusAndStatusNot(kbId, Document.ProcessingStatus.PENDING, Document.Status.DELETED)
                + documentRepository.countByKnowledgeBaseIdAndProcessingStatusAndStatusNot(kbId, Document.ProcessingStatus.UPLOADED, Document.Status.DELETED);

        Long totalBytesLong = documentRepository.sumFileSizeBytesByKnowledgeBaseId(kbId, Document.Status.DELETED);
        long totalBytes = totalBytesLong != null ? totalBytesLong : 0L;

        return KnowledgeBaseMapper.toResponseWithStats(
                kb,
                (int) docCount, (int) imgCount, (int) audCount, (int) vidCount,
                (int) procCount, (int) indexedCount, (int) pendingApprCount, (int) failCount,
                (int) totalDocs, totalBytes
        );
    }

    private KnowledgeBaseStatisticsResponse computeStatistics(KnowledgeBase kb) {
        UUID kbId = kb.getId();

        long docCount = documentRepository.countByKnowledgeBaseIdAndDocumentTypeIgnoreCaseAndStatusNot(kbId, "DOCUMENT", Document.Status.DELETED)
                + documentRepository.countByKnowledgeBaseIdAndDocumentTypeIgnoreCaseAndStatusNot(kbId, "TEXT", Document.Status.DELETED)
                + documentRepository.countByKnowledgeBaseIdAndDocumentTypeIgnoreCaseAndStatusNot(kbId, "PDF", Document.Status.DELETED);
        long imgCount = documentRepository.countByKnowledgeBaseIdAndDocumentTypeIgnoreCaseAndStatusNot(kbId, "IMAGE", Document.Status.DELETED);
        long audCount = documentRepository.countByKnowledgeBaseIdAndDocumentTypeIgnoreCaseAndStatusNot(kbId, "AUDIO", Document.Status.DELETED);
        long vidCount = documentRepository.countByKnowledgeBaseIdAndDocumentTypeIgnoreCaseAndStatusNot(kbId, "VIDEO", Document.Status.DELETED);

        long totalDocs = documentRepository.countByKnowledgeBaseIdAndStatusNot(kbId, Document.Status.DELETED);
        long indexedCount = documentRepository.countByKnowledgeBaseIdAndApprovalStatusAndStatusNot(kbId, "APPROVED", Document.Status.DELETED);
        long pendingApprCount = documentRepository.countByKnowledgeBaseIdAndApprovalStatusAndStatusNot(kbId, "PENDING_APPROVAL", Document.Status.DELETED);
        long failCount = documentRepository.countByKnowledgeBaseIdAndProcessingStatusAndStatusNot(kbId, Document.ProcessingStatus.FAILED, Document.Status.DELETED);
        long procCount = documentRepository.countByKnowledgeBaseIdAndProcessingStatusAndStatusNot(kbId, Document.ProcessingStatus.PROCESSING, Document.Status.DELETED)
                + documentRepository.countByKnowledgeBaseIdAndProcessingStatusAndStatusNot(kbId, Document.ProcessingStatus.PENDING, Document.Status.DELETED)
                + documentRepository.countByKnowledgeBaseIdAndProcessingStatusAndStatusNot(kbId, Document.ProcessingStatus.UPLOADED, Document.Status.DELETED);

        Long totalBytesLong = documentRepository.sumFileSizeBytesByKnowledgeBaseId(kbId, Document.Status.DELETED);
        long totalBytes = totalBytesLong != null ? totalBytesLong : 0L;

        return KnowledgeBaseMapper.toStatisticsResponse(
                kb,
                (int) docCount, (int) imgCount, (int) audCount, (int) vidCount,
                (int) procCount, (int) indexedCount, (int) pendingApprCount, (int) failCount,
                (int) totalDocs, totalBytes
        );
    }

    public KnowledgeBase update(UUID id, String name, String description, String slug, UUID userId) {
        KnowledgeBase knowledgeBase = getActiveById(id);

        if (name != null && !name.isBlank()) {
            knowledgeBase.setName(name.trim());
        }
        if (description != null) {
            knowledgeBase.setDescription(description);
        }
        if (slug != null && !slug.isBlank() && !slug.equals(knowledgeBase.getSlug())) {
            String sanitizedSlug = slug.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9-]+", "-");
            if (knowledgeBaseRepository.existsBySlug(sanitizedSlug)) {
                throw new IllegalArgumentException("Knowledge base slug already exists: " + sanitizedSlug);
            }
            knowledgeBase.setSlug(sanitizedSlug);
        }

        knowledgeBase.setUpdatedBy(userId);
        knowledgeBase.setUpdatedAt(LocalDateTime.now());
        knowledgeBase.setVersion(knowledgeBase.getVersion() + 1);

        return knowledgeBaseRepository.save(knowledgeBase);
    }

    public KnowledgeBase updateFromDto(UUID id, KnowledgeBaseUpdateRequest request, UUID userId) {
        KnowledgeBase knowledgeBase = getActiveById(id);

        if (request.getName() != null && !request.getName().isBlank()) {
            knowledgeBase.setName(request.getName().trim());
        }
        if (request.getDescription() != null) {
            knowledgeBase.setDescription(request.getDescription());
        }
        if (request.getVisibility() != null && !request.getVisibility().isBlank()) {
            try {
                knowledgeBase.setVisibility(KnowledgeBase.Visibility.valueOf(request.getVisibility().toUpperCase(Locale.ROOT)));
            } catch (IllegalArgumentException ignored) {}
        }
        if (request.getSlug() != null && !request.getSlug().isBlank() && !request.getSlug().equals(knowledgeBase.getSlug())) {
            String sanitizedSlug = request.getSlug().trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9-]+", "-");
            if (knowledgeBaseRepository.existsBySlug(sanitizedSlug)) {
                throw new IllegalArgumentException("Knowledge base slug already exists: " + sanitizedSlug);
            }
            knowledgeBase.setSlug(sanitizedSlug);
        }
        if (request.getStatus() != null && !request.getStatus().isBlank()) {
            try {
                knowledgeBase.setStatus(KnowledgeBase.Status.valueOf(request.getStatus().toUpperCase(Locale.ROOT)));
            } catch (IllegalArgumentException ignored) {}
        }

        knowledgeBase.setUpdatedBy(userId);
        knowledgeBase.setUpdatedAt(LocalDateTime.now());
        knowledgeBase.setVersion(knowledgeBase.getVersion() + 1);

        return knowledgeBaseRepository.save(knowledgeBase);
    }

    public KnowledgeBase archive(UUID id, UUID userId) {
        KnowledgeBase knowledgeBase = getActiveById(id);
        knowledgeBase.setStatus(KnowledgeBase.Status.ARCHIVED);
        knowledgeBase.setUpdatedBy(userId);
        knowledgeBase.setUpdatedAt(LocalDateTime.now());
        knowledgeBase.setVersion(knowledgeBase.getVersion() + 1);
        return knowledgeBaseRepository.save(knowledgeBase);
    }

    public KnowledgeBase delete(UUID id, UUID userId) {
        KnowledgeBase knowledgeBase = getById(id);
        LocalDateTime now = LocalDateTime.now();

        knowledgeBase.setStatus(KnowledgeBase.Status.DELETED);
        knowledgeBase.setDeletedAt(now);
        knowledgeBase.setUpdatedBy(userId);
        knowledgeBase.setUpdatedAt(now);
        knowledgeBase.setVersion(knowledgeBase.getVersion() + 1);

        KnowledgeBase saved = knowledgeBaseRepository.save(knowledgeBase);

        // Coordinated deletion: cascade delete FAISS physical index
        try {
            ragServiceClient.deleteKnowledgeBaseIndex(id);
        } catch (Exception e) {
            log.warn("Non-fatal error notifying RAG service of KB index deletion: {}", e.getMessage());
        }

        return saved;
    }

    public KnowledgeBase restore(UUID id) {
        KnowledgeBase knowledgeBase = knowledgeBaseRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Knowledge base not found: " + id));

        if (knowledgeBase.getStatus() != KnowledgeBase.Status.ARCHIVED) {
            throw new IllegalArgumentException("Only archived knowledge bases can be restored");
        }

        knowledgeBase.setStatus(KnowledgeBase.Status.ACTIVE);
        knowledgeBase.setDeletedAt(null);
        knowledgeBase.setUpdatedAt(LocalDateTime.now());
        knowledgeBase.setVersion(knowledgeBase.getVersion() + 1);

        return knowledgeBaseRepository.save(knowledgeBase);
    }

    // ---------- Permissions Management ----------

    @Transactional(readOnly = true)
    public List<KnowledgeBasePermissionResponse> getPermissions(UUID kbId) {
        return permissionRepository.findByKnowledgeBaseId(kbId).stream()
                .map(KnowledgeBaseMapper::toPermissionResponse)
                .toList();
    }

    public KnowledgeBasePermissionResponse addPermission(UUID kbId, KnowledgeBasePermissionRequest req, UUID grantedBy) {
        getById(kbId);

        KnowledgeBasePermission.PrincipalType pType = KnowledgeBasePermission.PrincipalType.valueOf(req.getPrincipalType().toUpperCase(Locale.ROOT));
        KnowledgeBasePermission.Permission perm = KnowledgeBasePermission.Permission.valueOf(req.getPermission().toUpperCase(Locale.ROOT));

        var existing = permissionRepository.findByKnowledgeBaseIdAndPrincipalTypeAndPrincipalIdAndPermission(
                kbId, pType, req.getPrincipalId(), perm
        );
        if (existing.isPresent()) {
            return KnowledgeBaseMapper.toPermissionResponse(existing.get());
        }

        KnowledgeBasePermission newPerm = KnowledgeBasePermission.builder()
                .knowledgeBaseId(kbId)
                .principalType(pType)
                .principalId(req.getPrincipalId())
                .permission(perm)
                .grantedBy(grantedBy)
                .grantedAt(LocalDateTime.now())
                .expiresAt(req.getExpiresAt())
                .build();

        KnowledgeBasePermission saved = permissionRepository.save(newPerm);
        return KnowledgeBaseMapper.toPermissionResponse(saved);
    }

    public boolean removePermission(UUID permId) {
        if (permissionRepository.existsById(permId)) {
            permissionRepository.deleteById(permId);
            return true;
        }
        return false;
    }

    // ---------- Helper Slug Generator ----------

    private String generateSlug(String name) {
        String base = name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
        if (base.isBlank()) {
            base = "kb-" + UUID.randomUUID().toString().substring(0, 8);
        }
        String candidate = base;
        int counter = 1;
        while (knowledgeBaseRepository.existsBySlug(candidate)) {
            candidate = base + "-" + counter++;
        }
        return candidate;
    }
}
