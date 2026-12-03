package com.omragul.knowledge.controller;

import com.omragul.knowledge.dto.DocumentResponse;
import com.omragul.knowledge.dto.KnowledgeBaseCreateRequest;
import com.omragul.knowledge.dto.KnowledgeBasePermissionRequest;
import com.omragul.knowledge.dto.KnowledgeBasePermissionResponse;
import com.omragul.knowledge.dto.KnowledgeBaseResponse;
import com.omragul.knowledge.dto.KnowledgeBaseStatisticsResponse;
import com.omragul.knowledge.dto.KnowledgeBaseUpdateRequest;
import com.omragul.knowledge.entity.Document;
import com.omragul.knowledge.entity.KnowledgeBase;
import com.omragul.knowledge.mapper.DocumentMapper;
import com.omragul.knowledge.mapper.KnowledgeBaseMapper;
import com.omragul.knowledge.service.DocumentService;
import com.omragul.knowledge.service.KnowledgeBaseService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping({"/api/v1/knowledge-bases", "/knowledge-bases"})
@Tag(
        name = "Knowledge Base",
        description = "APIs for creating, listing, modifying, and managing multimodal knowledge bases"
)
public class KnowledgeBaseController {

    private final KnowledgeBaseService knowledgeBaseService;
    private final DocumentService documentService;

    public KnowledgeBaseController(
            KnowledgeBaseService knowledgeBaseService,
            DocumentService documentService
    ) {
        this.knowledgeBaseService = knowledgeBaseService;
        this.documentService = documentService;
    }

    private UUID resolveUserId(HttpServletRequest request, UUID headerUserId) {
        if (headerUserId != null) {
            return headerUserId;
        }
        if (request != null) {
            String xUserId = request.getHeader("X-User-Id");
            if (xUserId != null && !xUserId.isBlank()) {
                try {
                    return UUID.fromString(xUserId.trim());
                } catch (IllegalArgumentException ignored) {}
            }
        }
        throw new org.springframework.web.server.ResponseStatusException(HttpStatus.UNAUTHORIZED, "Unauthorized: Authentication required");
    }

    private String resolveUserRoles(HttpServletRequest request) {
        if (request != null) {
            String roles = request.getHeader("X-User-Roles");
            if (roles != null && !roles.isBlank()) {
                return roles;
            }
        }
        return "";
    }

    private void validateControllerOrAdminAuthority(HttpServletRequest request) {
        String roles = resolveUserRoles(request);
        if (roles.toUpperCase().contains("CONTROLLER") || roles.toUpperCase().contains("ADMIN")) {
            return;
        }
        throw new org.springframework.web.server.ResponseStatusException(HttpStatus.FORBIDDEN, "Access denied: Controller or Admin authority required");
    }

    // =========================================================
    // CREATE
    // =========================================================

    @PostMapping
    @Operation(summary = "Create knowledge base", description = "Creates a new knowledge base with automatic slug, UUID, and audit fields")
    public ResponseEntity<KnowledgeBaseResponse> create(
            @Valid @RequestBody(required = false) KnowledgeBaseCreateRequest requestDto,
            @RequestHeader(value = "X-User-Id", required = false) UUID headerUserId,
            HttpServletRequest request
    ) {
        validateControllerOrAdminAuthority(request);
        UUID userId = resolveUserId(request, headerUserId);
        KnowledgeBaseCreateRequest dto = requestDto != null ? requestDto : new KnowledgeBaseCreateRequest();
        KnowledgeBaseResponse response = knowledgeBaseService.createFromDto(dto, userId);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    // =========================================================
    // LIST ACCESSIBLE KNOWLEDGE BASES
    // =========================================================

    @GetMapping
    @Operation(summary = "List knowledge bases", description = "Lists accessible knowledge bases with real dynamic evidence statistics")
    public ResponseEntity<List<KnowledgeBaseResponse>> list(
            @RequestHeader(value = "X-User-Id", required = false) UUID headerUserId,
            HttpServletRequest request
    ) {
        UUID userId = resolveUserId(request, headerUserId);
        String roles = resolveUserRoles(request);
        List<KnowledgeBaseResponse> responses = knowledgeBaseService.listAccessibleResponses(userId, roles);
        return ResponseEntity.ok(responses);
    }

    // =========================================================
    // GET BY ID
    // =========================================================

    @GetMapping("/{id}")
    @Operation(summary = "Get knowledge base by ID", description = "Retrieves knowledge base details with real-time statistics")
    public ResponseEntity<KnowledgeBaseResponse> getById(@PathVariable UUID id) {
        KnowledgeBase kb = knowledgeBaseService.getById(id);
        KnowledgeBaseResponse response = knowledgeBaseService.getKnowledgeBaseResponseWithStats(kb);
        return ResponseEntity.ok(response);
    }

    // =========================================================
    // GET BY SLUG
    // =========================================================

    @GetMapping("/slug/{slug}")
    @Operation(summary = "Get knowledge base by slug")
    public ResponseEntity<KnowledgeBaseResponse> getBySlug(@PathVariable String slug) {
        KnowledgeBase kb = knowledgeBaseService.getBySlug(slug);
        KnowledgeBaseResponse response = knowledgeBaseService.getKnowledgeBaseResponseWithStats(kb);
        return ResponseEntity.ok(response);
    }

    // =========================================================
    // UPDATE
    // =========================================================

    @PutMapping("/{id}")
    @Operation(summary = "Update knowledge base details")
    public ResponseEntity<KnowledgeBaseResponse> updatePut(
            @PathVariable UUID id,
            @RequestBody(required = false) KnowledgeBaseUpdateRequest requestDto,
            @RequestParam(required = false) String name,
            @RequestParam(required = false) String description,
            @RequestParam(required = false) String slug,
            @RequestHeader(value = "X-User-Id", required = false) UUID headerUserId,
            HttpServletRequest request
    ) {
        validateControllerOrAdminAuthority(request);
        UUID userId = resolveUserId(request, headerUserId);
        KnowledgeBase updated;
        if (requestDto != null) {
            updated = knowledgeBaseService.updateFromDto(id, requestDto, userId);
        } else {
            updated = knowledgeBaseService.update(id, name, description, slug, userId);
        }
        return ResponseEntity.ok(knowledgeBaseService.getKnowledgeBaseResponseWithStats(updated));
    }

    @PatchMapping("/{id}")
    @Operation(summary = "Patch knowledge base details")
    public ResponseEntity<KnowledgeBaseResponse> updatePatch(
            @PathVariable UUID id,
            @RequestBody KnowledgeBaseUpdateRequest requestDto,
            @RequestHeader(value = "X-User-Id", required = false) UUID headerUserId,
            HttpServletRequest request
    ) {
        validateControllerOrAdminAuthority(request);
        UUID userId = resolveUserId(request, headerUserId);
        KnowledgeBase updated = knowledgeBaseService.updateFromDto(id, requestDto, userId);
        return ResponseEntity.ok(knowledgeBaseService.getKnowledgeBaseResponseWithStats(updated));
    }

    // =========================================================
    // ARCHIVE & RESTORE
    // =========================================================

    @PostMapping("/{id}/archive")
    @Operation(summary = "Archive knowledge base")
    public ResponseEntity<KnowledgeBaseResponse> archivePost(
            @PathVariable UUID id,
            @RequestHeader(value = "X-User-Id", required = false) UUID headerUserId,
            HttpServletRequest request
    ) {
        validateControllerOrAdminAuthority(request);
        UUID userId = resolveUserId(request, headerUserId);
        KnowledgeBase archived = knowledgeBaseService.archive(id, userId);
        return ResponseEntity.ok(knowledgeBaseService.getKnowledgeBaseResponseWithStats(archived));
    }

    @PatchMapping("/{id}/archive")
    @Operation(summary = "Archive knowledge base (PATCH alias)")
    public ResponseEntity<KnowledgeBaseResponse> archivePatch(
            @PathVariable UUID id,
            @RequestHeader(value = "X-User-Id", required = false) UUID headerUserId,
            HttpServletRequest request
    ) {
        return archivePost(id, headerUserId, request);
    }

    @PostMapping("/{id}/restore")
    @Operation(summary = "Restore archived knowledge base")
    public ResponseEntity<KnowledgeBaseResponse> restorePost(
            @PathVariable UUID id,
            HttpServletRequest request
    ) {
        validateControllerOrAdminAuthority(request);
        KnowledgeBase restored = knowledgeBaseService.restore(id);
        return ResponseEntity.ok(knowledgeBaseService.getKnowledgeBaseResponseWithStats(restored));
    }

    @PatchMapping("/{id}/restore")
    @Operation(summary = "Restore archived knowledge base (PATCH alias)")
    public ResponseEntity<KnowledgeBaseResponse> restorePatch(
            @PathVariable UUID id,
            HttpServletRequest request
    ) {
        return restorePost(id, request);
    }

    // =========================================================
    // DELETE
    // =========================================================

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete knowledge base", description = "Performs coordinated deletion of knowledge base and notifies RAG service to purge FAISS index")
    public ResponseEntity<KnowledgeBaseResponse> delete(
            @PathVariable UUID id,
            @RequestHeader(value = "X-User-Id", required = false) UUID headerUserId,
            HttpServletRequest request
    ) {
        validateControllerOrAdminAuthority(request);
        UUID userId = resolveUserId(request, headerUserId);
        KnowledgeBase deleted = knowledgeBaseService.delete(id, userId);
        return ResponseEntity.ok(KnowledgeBaseMapper.toResponse(deleted));
    }

    // =========================================================
    // DOCUMENTS IN KNOWLEDGE BASE
    // =========================================================

    @GetMapping("/{id}/documents")
    @Operation(summary = "List documents in knowledge base")
    public ResponseEntity<List<DocumentResponse>> getDocumentsInKb(@PathVariable UUID id) {
        List<Document> docs = documentService.getByKnowledgeBase(id);
        return ResponseEntity.ok(
                docs.stream().map(DocumentMapper::toResponse).toList()
        );
    }

    // =========================================================
    // STATISTICS
    // =========================================================

    @GetMapping("/{id}/statistics")
    @Operation(summary = "Get detailed knowledge base statistics with modality breakdown")
    public ResponseEntity<KnowledgeBaseStatisticsResponse> getStatistics(@PathVariable UUID id) {
        KnowledgeBaseStatisticsResponse stats = knowledgeBaseService.getStatistics(id);
        return ResponseEntity.ok(stats);
    }

    // =========================================================
    // PERMISSIONS
    // =========================================================

    @GetMapping("/{id}/permissions")
    @Operation(summary = "Get knowledge base permissions")
    public ResponseEntity<List<KnowledgeBasePermissionResponse>> getPermissions(@PathVariable UUID id) {
        return ResponseEntity.ok(knowledgeBaseService.getPermissions(id));
    }

    @PostMapping("/{id}/permissions")
    @Operation(summary = "Grant knowledge base permission")
    public ResponseEntity<KnowledgeBasePermissionResponse> addPermission(
            @PathVariable UUID id,
            @Valid @RequestBody KnowledgeBasePermissionRequest requestDto,
            @RequestHeader(value = "X-User-Id", required = false) UUID headerUserId,
            HttpServletRequest request
    ) {
        validateControllerOrAdminAuthority(request);
        UUID grantedBy = resolveUserId(request, headerUserId);
        KnowledgeBasePermissionResponse created = knowledgeBaseService.addPermission(id, requestDto, grantedBy);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @DeleteMapping("/{id}/permissions/{permId}")
    @Operation(summary = "Revoke knowledge base permission")
    public ResponseEntity<Void> removePermission(
            @PathVariable UUID id,
            @PathVariable UUID permId,
            HttpServletRequest request
    ) {
        validateControllerOrAdminAuthority(request);
        boolean removed = knowledgeBaseService.removePermission(permId);
        return removed ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }
}
