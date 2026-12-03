package com.omragul.knowledge.controller;

import com.omragul.knowledge.dto.DocumentRequest;
import com.omragul.knowledge.dto.DocumentResponse;
import com.omragul.knowledge.dto.DocumentUpdateRequest;
import com.omragul.knowledge.entity.Document;
import com.omragul.knowledge.mapper.DocumentMapper;
import com.omragul.knowledge.service.DocumentService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.net.URLConnection;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/documents")
@Tag(
        name = "Document",
        description = "APIs for managing documents"
)
public class DocumentController {

    private final DocumentService documentService;
    private final com.omragul.knowledge.repository.DocumentRepository documentRepository;
    private final com.omragul.knowledge.repository.TemporaryDocumentChunkRepository tempChunkRepository;
    private final com.omragul.knowledge.repository.DocumentApprovalAuditRepository approvalAuditRepository;
    private final com.omragul.knowledge.client.RagServiceClient ragServiceClient;
    private final com.omragul.knowledge.repository.KnowledgeBaseRepository knowledgeBaseRepository;
    private final com.omragul.knowledge.service.DocumentIndexingService documentIndexingService;

    public DocumentController(
            DocumentService documentService,
            com.omragul.knowledge.repository.DocumentRepository documentRepository,
            com.omragul.knowledge.repository.TemporaryDocumentChunkRepository tempChunkRepository,
            com.omragul.knowledge.repository.DocumentApprovalAuditRepository approvalAuditRepository,
            com.omragul.knowledge.client.RagServiceClient ragServiceClient,
            com.omragul.knowledge.repository.KnowledgeBaseRepository knowledgeBaseRepository,
            com.omragul.knowledge.service.DocumentIndexingService documentIndexingService
    ) {
        this.documentService = documentService;
        this.documentRepository = documentRepository;
        this.tempChunkRepository = tempChunkRepository;
        this.approvalAuditRepository = approvalAuditRepository;
        this.ragServiceClient = ragServiceClient;
        this.knowledgeBaseRepository = knowledgeBaseRepository;
        this.documentIndexingService = documentIndexingService;
    }

    // =========================================================
    // CREATE
    // =========================================================

    @PostMapping
    @Operation(
            summary = "Create document",
            description = "Creates a new document in a knowledge base"
    )
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Document created successfully"),
            @ApiResponse(responseCode = "400", description = "Invalid request")
    })
    public ResponseEntity<DocumentResponse> create(
            @Valid @RequestBody DocumentRequest request
    ) {
        if (request == null || request.getKnowledgeBaseId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "knowledgeBaseId is required");
        }
        var optKb = knowledgeBaseRepository.findById(request.getKnowledgeBaseId());
        if (optKb.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Knowledge base not found: " + request.getKnowledgeBaseId());
        }
        Document document = DocumentMapper.toEntity(request);
        if (document.getDocumentType() == null || document.getDocumentType().isBlank()) {
            document.setDocumentType("DOCUMENT");
        }

        Document created = documentService.create(document);

        return ResponseEntity.ok(
                DocumentMapper.toResponse(created, optKb.get().getName())
        );
    }

    // =========================================================
    // UPLOAD MULTIPART FILE
    // =========================================================

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(
            summary = "Upload document file",
            description = "Uploads a document file and creates its metadata record in a knowledge base"
    )
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Document uploaded and registered successfully"),
            @ApiResponse(responseCode = "400", description = "Invalid file or parameters")
    })
    public ResponseEntity<DocumentResponse> upload(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "knowledgeBaseId", required = false) UUID knowledgeBaseId,
            @RequestParam(value = "name", required = false) String name,
            @RequestParam(value = "folderId", required = false) UUID folderId,
            @RequestParam(value = "categoryId", required = false) UUID categoryId,
            @RequestParam(value = "ownerId", required = false) UUID ownerId,
            HttpServletRequest request
    ) throws IOException, NoSuchAlgorithmException {
        if (file.isEmpty()) {
            return ResponseEntity.badRequest().build();
        }

        if (knowledgeBaseId == null) {
            throw new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "knowledgeBaseId is mandatory for evidence upload"
            );
        }

        var optKb = knowledgeBaseRepository.findById(knowledgeBaseId);
        if (optKb.isEmpty()) {
            throw new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.NOT_FOUND, "Knowledge base not found: " + knowledgeBaseId
            );
        }
        var kbEntity = optKb.get();
        if (kbEntity.getStatus() != com.omragul.knowledge.entity.KnowledgeBase.Status.ACTIVE) {
            throw new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Selected knowledge base is not active (" + kbEntity.getStatus() + ")"
            );
        }
        UUID resolvedKbId = knowledgeBaseId;

        String originalFilename = file.getOriginalFilename();
        if (originalFilename == null || originalFilename.isBlank()) {
            originalFilename = "uploaded_file";
        }
        if (name == null || name.isBlank()) {
            name = originalFilename;
        }

        String ext = "";
        int dotIdx = originalFilename.lastIndexOf('.');
        if (dotIdx > 0 && dotIdx < originalFilename.length() - 1) {
            ext = originalFilename.substring(dotIdx + 1).toLowerCase();
        }

        String mimeType = file.getContentType();
        if (mimeType == null || mimeType.isBlank()) {
            mimeType = URLConnection.guessContentTypeFromName(originalFilename);
            if (mimeType == null) {
                mimeType = "application/octet-stream";
            }
        }

        // Determine modality document_type
        String docType = "TEXT";
        String lowerMime = mimeType.toLowerCase();
        String lowerExt = ext.toLowerCase();
        if (lowerMime.startsWith("audio/") || List.of("mp3", "wav", "flac", "ogg", "m4a").contains(lowerExt)) {
            docType = "AUDIO";
        } else if (lowerMime.startsWith("image/") || List.of("png", "jpg", "jpeg", "webp", "bmp", "gif").contains(lowerExt)) {
            docType = "IMAGE";
        } else if (lowerMime.startsWith("video/") || List.of("mp4", "mov", "avi", "mkv", "webm", "mpeg", "mpg", "m4v").contains(lowerExt)) {
            docType = "VIDEO";
        } else {
            docType = "TEXT";
        }

        byte[] bytes = file.getBytes();
        long size = bytes.length;

        // Compute SHA-256
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] hash = md.digest(bytes);
        StringBuilder hexString = new StringBuilder();
        for (byte b : hash) {
            String hex = Integer.toHexString(0xff & b);
            if (hex.length() == 1) hexString.append('0');
            hexString.append(hex);
        }
        String checksum = hexString.toString();

        String modalityFolder = switch (docType.toUpperCase(java.util.Locale.ROOT)) {
            case "IMAGE" -> "images";
            case "AUDIO" -> "audio";
            case "VIDEO" -> "videos";
            default -> "documents";
        };

        String storedFilename = originalFilename.replaceAll("\\s+", "_");

        // Check authority
        String rolesHeader = request != null ? request.getHeader("X-User-Roles") : null;
        if (rolesHeader == null || (!rolesHeader.toUpperCase().contains("CONTROLLER") && !rolesHeader.toUpperCase().contains("ADMIN"))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized: Controller or Admin authority required to upload documents");
        }

        // Resolve ownerId
        UUID resolvedOwnerId = ownerId;
        if (resolvedOwnerId == null && request != null) {
            String xUserId = request.getHeader("X-User-Id");
            if (xUserId != null && !xUserId.isBlank()) {
                try {
                    resolvedOwnerId = UUID.fromString(xUserId.trim());
                } catch (IllegalArgumentException ignored) {}
            }
        }
        if (resolvedOwnerId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Unauthorized: Owner ID or authenticated user is required");
        }

        Document doc = new Document();
        doc.setKnowledgeBaseId(resolvedKbId);
        doc.setFolderId(folderId);
        doc.setCategoryId(categoryId);
        doc.setName(name);
        doc.setOriginalFilename(originalFilename);
        doc.setStoredFilename(storedFilename);
        doc.setStoragePath("pending");
        doc.setFileExtension(ext);
        doc.setMimeType(mimeType);
        doc.setDocumentType(docType);
        doc.setFileSizeBytes(size);
        doc.setChecksum(checksum);
        doc.setOwnerId(resolvedOwnerId);
        doc.setApprovalStatus("PENDING_APPROVAL");
        doc.setProcessingStatus(Document.ProcessingStatus.UPLOADED);
        doc.setRetryCount(0);

        Document created = documentService.create(doc);
        UUID generatedDocId = created.getId();

        // Centralized project-level storage architecture:
        // storage/evidence/<knowledge_base_id>/<modality>/<document_id>/<filename>
        String storageRoot = System.getenv("STORAGE_ROOT");
        Path baseEvidenceDir = (storageRoot != null && !storageRoot.isBlank())
                ? Paths.get(storageRoot, "evidence", resolvedKbId.toString(), modalityFolder, generatedDocId.toString())
                : Paths.get("storage", "evidence", resolvedKbId.toString(), modalityFolder, generatedDocId.toString());

        Files.createDirectories(baseEvidenceDir);
        Path targetPath = baseEvidenceDir.resolve(storedFilename);
        Files.write(targetPath, bytes);

        created.setStoragePath(targetPath.toAbsolutePath().toString());
        created = documentRepository.save(created);

        return ResponseEntity.ok(DocumentMapper.toResponse(created, kbEntity.getName()));
    }

    // =========================================================
    // GET BY ID
    // =========================================================

    @GetMapping("/{id}")
    @Operation(
            summary = "Get document by ID",
            description = "Retrieves a document using its ID"
    )
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Document found"),
            @ApiResponse(responseCode = "404", description = "Document not found")
    })
    public ResponseEntity<DocumentResponse> getById(
            @Parameter(description = "Document ID")
            @PathVariable UUID id
    ) {
        Document document = documentService.getById(id);

        return ResponseEntity.ok(
                DocumentMapper.toResponse(document)
        );
    }

    // =========================================================
    // GET BY KNOWLEDGE BASE + DOCUMENT ID
    // =========================================================

    @GetMapping("/knowledge-base/{knowledgeBaseId}/{documentId}")
    @Operation(
            summary = "Get document from knowledge base",
            description = "Retrieves a specific document belonging to a knowledge base"
    )
    public ResponseEntity<DocumentResponse> getByKnowledgeBaseAndId(
            @PathVariable UUID knowledgeBaseId,
            @PathVariable UUID documentId
    ) {
        Document document =
                documentService.getByKnowledgeBaseAndId(
                        knowledgeBaseId,
                        documentId
                );

        return ResponseEntity.ok(
                DocumentMapper.toResponse(document)
        );
    }

    // =========================================================
    // GET ALL DOCUMENTS BY KNOWLEDGE BASE
    // =========================================================

    @GetMapping("/knowledge-base/{knowledgeBaseId}")
    @Operation(
            summary = "Get documents by knowledge base",
            description = "Retrieves all documents belonging to a knowledge base"
    )
    public ResponseEntity<List<DocumentResponse>> getByKnowledgeBase(
            @PathVariable UUID knowledgeBaseId
    ) {
        List<Document> documents =
                documentService.getByKnowledgeBase(knowledgeBaseId);

        return ResponseEntity.ok(
                DocumentMapper.toResponseList(documents)
        );
    }

    // =========================================================
    // GET PAGINATED DOCUMENTS BY KNOWLEDGE BASE
    // =========================================================

    @GetMapping("/knowledge-base/{knowledgeBaseId}/page")
    @Operation(
            summary = "Get paginated documents by knowledge base",
            description = "Retrieves paginated documents belonging to a knowledge base"
    )
    public ResponseEntity<Page<DocumentResponse>> getByKnowledgeBase(
            @PathVariable UUID knowledgeBaseId,
            Pageable pageable
    ) {
        Page<Document> documents =
                documentService.getByKnowledgeBase(
                        knowledgeBaseId,
                        pageable
                );

        return ResponseEntity.ok(
                documents.map(DocumentMapper::toResponse)
        );
    }

    // =========================================================
    // GET DOCUMENTS BY STATUS
    // =========================================================

    @GetMapping("/knowledge-base/{knowledgeBaseId}/status/{status}")
    @Operation(
            summary = "Get documents by status",
            description = "Retrieves documents from a knowledge base filtered by status"
    )
    public ResponseEntity<List<DocumentResponse>> getByKnowledgeBaseAndStatus(
            @PathVariable UUID knowledgeBaseId,
            @PathVariable Document.Status status
    ) {
        List<Document> documents =
                documentService.getByKnowledgeBaseAndStatus(
                        knowledgeBaseId,
                        status
                );

        return ResponseEntity.ok(
                DocumentMapper.toResponseList(documents)
        );
    }

    // =========================================================
    // GET PAGINATED DOCUMENTS BY STATUS
    // =========================================================

    @GetMapping("/knowledge-base/{knowledgeBaseId}/status/{status}/page")
    @Operation(
            summary = "Get paginated documents by status",
            description = "Retrieves paginated documents filtered by status"
    )
    public ResponseEntity<Page<DocumentResponse>> getByKnowledgeBaseAndStatus(
            @PathVariable UUID knowledgeBaseId,
            @PathVariable Document.Status status,
            Pageable pageable
    ) {
        Page<Document> documents =
                documentService.getByKnowledgeBaseAndStatus(
                        knowledgeBaseId,
                        status,
                        pageable
                );

        return ResponseEntity.ok(
                documents.map(DocumentMapper::toResponse)
        );
    }

    // =========================================================
    // GET DOCUMENTS BY PROCESSING STATUS
    // =========================================================

    @GetMapping("/knowledge-base/{knowledgeBaseId}/processing-status/{processingStatus}")
    @Operation(
            summary = "Get documents by processing status",
            description = "Retrieves documents filtered by processing status"
    )
    public ResponseEntity<List<DocumentResponse>> getByProcessingStatus(
            @PathVariable UUID knowledgeBaseId,
            @PathVariable Document.ProcessingStatus processingStatus
    ) {
        List<Document> documents =
                documentService.getByProcessingStatus(
                        knowledgeBaseId,
                        processingStatus
                );

        return ResponseEntity.ok(
                DocumentMapper.toResponseList(documents)
        );
    }

    // =========================================================
    // GET DOCUMENTS BY FOLDER
    // =========================================================

    @GetMapping("/folder/{folderId}")
    @Operation(
            summary = "Get documents by folder",
            description = "Retrieves all documents belonging to a folder"
    )
    public ResponseEntity<List<DocumentResponse>> getByFolder(
            @PathVariable UUID folderId
    ) {
        List<Document> documents =
                documentService.getByFolder(folderId);

        return ResponseEntity.ok(
                DocumentMapper.toResponseList(documents)
        );
    }

    // =========================================================
    // GET PAGINATED DOCUMENTS BY FOLDER
    // =========================================================

    @GetMapping("/folder/{folderId}/page")
    @Operation(
            summary = "Get paginated documents by folder",
            description = "Retrieves paginated documents belonging to a folder"
    )
    public ResponseEntity<Page<DocumentResponse>> getByFolder(
            @PathVariable UUID folderId,
            Pageable pageable
    ) {
        Page<Document> documents =
                documentService.getByFolder(
                        folderId,
                        pageable
                );

        return ResponseEntity.ok(
                documents.map(DocumentMapper::toResponse)
        );
    }

    // =========================================================
    // GET DOCUMENTS BY CATEGORY
    // =========================================================

    @GetMapping("/category/{categoryId}")
    @Operation(
            summary = "Get documents by category",
            description = "Retrieves all documents belonging to a category"
    )
    public ResponseEntity<List<DocumentResponse>> getByCategory(
            @PathVariable UUID categoryId
    ) {
        List<Document> documents =
                documentService.getByCategory(categoryId);

        return ResponseEntity.ok(
                DocumentMapper.toResponseList(documents)
        );
    }

    // =========================================================
    // GET PAGINATED DOCUMENTS BY CATEGORY
    // =========================================================

    @GetMapping("/category/{categoryId}/page")
    @Operation(
            summary = "Get paginated documents by category",
            description = "Retrieves paginated documents belonging to a category"
    )
    public ResponseEntity<Page<DocumentResponse>> getByCategory(
            @PathVariable UUID categoryId,
            Pageable pageable
    ) {
        Page<Document> documents =
                documentService.getByCategory(
                        categoryId,
                        pageable
                );

        return ResponseEntity.ok(
                documents.map(DocumentMapper::toResponse)
        );
    }

    // =========================================================
    // GET DOCUMENTS BY OWNER
    // =========================================================

    @GetMapping("/owner/{ownerId}")
    @Operation(
            summary = "Get documents by owner",
            description = "Retrieves all documents owned by a user"
    )
    public ResponseEntity<List<DocumentResponse>> getByOwner(
            @PathVariable UUID ownerId
    ) {
        List<Document> documents =
                documentService.getByOwner(ownerId);

        return ResponseEntity.ok(
                DocumentMapper.toResponseList(documents)
        );
    }

    // =========================================================
    // UPDATE
    // =========================================================

    @PutMapping("/{id}")
    @Operation(
            summary = "Update document",
            description = "Updates editable information of an existing document"
    )
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Document updated successfully"),
            @ApiResponse(responseCode = "400", description = "Invalid request"),
            @ApiResponse(responseCode = "404", description = "Document not found")
    })
    public ResponseEntity<DocumentResponse> update(
            @PathVariable UUID id,
            @Valid @RequestBody DocumentUpdateRequest request
    ) {
        Document document = new Document();

        DocumentMapper.updateEntity(
                document,
                request
        );

        Document updated =
                documentService.update(
                        id,
                        document
                );

        return ResponseEntity.ok(
                DocumentMapper.toResponse(updated)
        );
    }

    // =========================================================
    // UPDATE PROCESSING STATUS
    // =========================================================

    @PatchMapping("/{id}/processing-status/{processingStatus}")
    @Operation(
            summary = "Update document processing status",
            description = "Updates the processing status of a document"
    )
    public ResponseEntity<DocumentResponse> updateProcessingStatus(
            @PathVariable UUID id,
            @PathVariable Document.ProcessingStatus processingStatus
    ) {
        Document updated =
                documentService.updateProcessingStatus(
                        id,
                        processingStatus
                );

        return ResponseEntity.ok(
                DocumentMapper.toResponse(updated)
        );
    }

    // =========================================================
    // ARCHIVE
    // =========================================================

    @PatchMapping("/{id}/archive")
    @Operation(
            summary = "Archive document",
            description = "Archives an active document"
    )
    public ResponseEntity<DocumentResponse> archive(
            @PathVariable UUID id
    ) {
        Document archived =
                documentService.archive(id);

        return ResponseEntity.ok(
                DocumentMapper.toResponse(archived)
        );
    }

    // =========================================================
    // RESTORE
    // =========================================================

    @PatchMapping("/{id}/restore")
    @Operation(
            summary = "Restore document",
            description = "Restores an archived or deleted document"
    )
    public ResponseEntity<DocumentResponse> restore(
            @PathVariable UUID id
    ) {
        Document restored =
                documentService.restore(id);

        return ResponseEntity.ok(
                DocumentMapper.toResponse(restored)
        );
    }

    // =========================================================
    // SOFT DELETE
    // =========================================================

    @DeleteMapping("/{id}")
    @Operation(
            summary = "Delete document",
            description = "Soft deletes a document"
    )
    public ResponseEntity<DocumentResponse> delete(
            @PathVariable UUID id
    ) {
        Document doc = documentService.getById(id);
        tempChunkRepository.deleteByDocumentId(id);
        ragServiceClient.deleteChunks(id, doc.getKnowledgeBaseId());
        Document deleted =
                documentService.softDelete(id);

        return ResponseEntity.ok(
                DocumentMapper.toResponse(deleted)
        );
    }

    // =========================================================
    // GET ALL / FILTERED DOCUMENTS
    // =========================================================

    @GetMapping
    @Operation(
            summary = "Get all documents with filters",
            description = "Retrieves documents filtered by owner, document type, approval status, processing status, or search term"
    )
    public ResponseEntity<List<DocumentResponse>> getAllDocuments(
            @RequestParam(value = "knowledgeBaseId", required = false) UUID knowledgeBaseId,
            @RequestParam(value = "ownerId", required = false) UUID ownerId,
            @RequestParam(value = "documentType", required = false) String documentType,
            @RequestParam(value = "approvalStatus", required = false) String approvalStatus,
            @RequestParam(value = "processingStatus", required = false) String processingStatus,
            @RequestParam(value = "search", required = false) String search,
            HttpServletRequest request
    ) {
        List<Document> all = documentRepository.findAll();
        java.util.Map<UUID, String> kbNames = knowledgeBaseRepository.findAll().stream()
                .collect(java.util.stream.Collectors.toMap(
                        com.omragul.knowledge.entity.KnowledgeBase::getId,
                        com.omragul.knowledge.entity.KnowledgeBase::getName,
                        (a, b) -> a
                ));

        List<DocumentResponse> filtered = all.stream()
                .filter(d -> d.getStatus() != Document.Status.DELETED)
                .filter(d -> {
                    if (knowledgeBaseId == null) return true;
                    return knowledgeBaseId.equals(d.getKnowledgeBaseId());
                })
                .filter(d -> {
                    if (ownerId == null) return true;
                    return ownerId.equals(d.getOwnerId());
                })
                .filter(d -> {
                    if (documentType == null || documentType.isBlank() || "ALL".equalsIgnoreCase(documentType)) return true;
                    return d.getDocumentType() != null && d.getDocumentType().equalsIgnoreCase(documentType);
                })
                .filter(d -> {
                    if (approvalStatus == null || approvalStatus.isBlank() || "ALL".equalsIgnoreCase(approvalStatus)) return true;
                    return d.getApprovalStatus() != null && d.getApprovalStatus().equalsIgnoreCase(approvalStatus);
                })
                .filter(d -> {
                    if (processingStatus == null || processingStatus.isBlank() || "ALL".equalsIgnoreCase(processingStatus)) return true;
                    return d.getProcessingStatus() != null && d.getProcessingStatus().name().equalsIgnoreCase(processingStatus);
                })
                .filter(d -> {
                    if (search == null || search.isBlank()) return true;
                    String s = search.trim().toLowerCase();
                    boolean mName = d.getName() != null && d.getName().toLowerCase().contains(s);
                    boolean mOrig = d.getOriginalFilename() != null && d.getOriginalFilename().toLowerCase().contains(s);
                    boolean mId = d.getId() != null && d.getId().toString().toLowerCase().contains(s);
                    return mName || mOrig || mId;
                })
                .sorted((a, b) -> {
                    if (a.getCreatedAt() != null && b.getCreatedAt() != null) {
                        return b.getCreatedAt().compareTo(a.getCreatedAt());
                    }
                    return 0;
                })
                .map(d -> DocumentMapper.toResponse(d, kbNames.get(d.getKnowledgeBaseId())))
                .toList();

        return ResponseEntity.ok(filtered);
    }

    // =========================================================
    // TEMPORARY CHUNKS (STAGE 1 UNAPPROVED INGESTION)
    // =========================================================

    @Transactional
    @PostMapping("/{id}/temporary-chunks")
    @Operation(summary = "Save temporary chunks for document", description = "Saves extracted chunks in temporary staging awaiting Admin approval")
    public ResponseEntity<Map<String, Object>> saveTemporaryChunks(
            @PathVariable UUID id,
            @RequestBody List<String> chunks
    ) {
        Document doc = documentService.getById(id);
        tempChunkRepository.deleteByDocumentId(id);
        ragServiceClient.deleteChunks(id, doc.getKnowledgeBaseId());
        List<com.omragul.knowledge.entity.TemporaryDocumentChunk> toSave = new ArrayList<>();
        if (chunks != null) {
            for (int i = 0; i < chunks.size(); i++) {
                toSave.add(com.omragul.knowledge.entity.TemporaryDocumentChunk.builder()
                        .documentId(id)
                        .chunkIndex(i)
                        .chunkText(chunks.get(i))
                        .build());
            }
        }
        tempChunkRepository.saveAll(toSave);
        doc.setApprovalStatus("PENDING_APPROVAL");
        doc.setProcessingStatus(Document.ProcessingStatus.PENDING_APPROVAL);
        documentService.update(id, doc);

        return ResponseEntity.ok(Map.of("saved", toSave.size(), "documentId", id));
    }

    @GetMapping("/{id}/temporary-chunks")
    @Operation(summary = "Get temporary chunks for document", description = "Retrieves temporary extracted chunks awaiting approval")
    public ResponseEntity<List<String>> getTemporaryChunks(@PathVariable UUID id) {
        var chunks = tempChunkRepository.findByDocumentIdOrderByChunkIndexAsc(id);
        return ResponseEntity.ok(chunks.stream().map(com.omragul.knowledge.entity.TemporaryDocumentChunk::getChunkText).toList());
    }

    // =========================================================
    // ADMIN APPROVAL WORKFLOW (STAGE 2 & STAGE 3)
    // =========================================================

    @Transactional
    @PostMapping("/{id}/approve")
    @Operation(summary = "Admin approve document", description = "Approves a document, inserts embeddings into permanent vector store asynchronously, records approval audit")
    public ResponseEntity<DocumentResponse> approveDocument(
            @PathVariable UUID id,
            HttpServletRequest request
    ) {
        validateAdminAuthority(request);

        Document doc = documentService.getById(id);
        if ("APPROVED".equalsIgnoreCase(doc.getApprovalStatus())) {
            // If already approved but indexing previously failed, allow re-dispatch
            if (doc.getProcessingStatus() == Document.ProcessingStatus.FAILED) {
                var tempChunks = tempChunkRepository.findByDocumentIdOrderByChunkIndexAsc(id);
                List<String> chunkTexts = tempChunks.stream().map(com.omragul.knowledge.entity.TemporaryDocumentChunk::getChunkText).toList();
                if (!chunkTexts.isEmpty()) {
                    String filename = doc.getOriginalFilename() != null ? doc.getOriginalFilename() : doc.getName();
                    String sourceType = doc.getDocumentType() != null ? doc.getDocumentType() : "DOCUMENT";
                    doc.setProcessingStatus(Document.ProcessingStatus.PROCESSING);
                    Document updated = documentService.update(id, doc);
                    documentIndexingService.indexApprovedDocumentAsync(id, doc.getKnowledgeBaseId(), filename, sourceType, chunkTexts);
                    return ResponseEntity.ok(DocumentMapper.toResponse(updated));
                }
            }
            return ResponseEntity.ok(DocumentMapper.toResponse(doc));
        }

        // Retrieve temporary chunks
        var tempChunks = tempChunkRepository.findByDocumentIdOrderByChunkIndexAsc(id);
        List<String> chunkTexts = tempChunks.stream().map(com.omragul.knowledge.entity.TemporaryDocumentChunk::getChunkText).toList();

        if (chunkTexts.isEmpty()) {
            throw new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Document cannot be approved: no staged chunks exist. Ensure processing has completed."
            );
        }

        UUID adminId = resolveUserId(request);
        doc.setApprovalStatus("APPROVED");
        doc.setProcessingStatus(Document.ProcessingStatus.PROCESSING);
        Document updated = documentService.update(id, doc);

        // Record audit
        com.omragul.knowledge.entity.DocumentApprovalAudit audit = com.omragul.knowledge.entity.DocumentApprovalAudit.builder()
                .documentId(id)
                .adminId(adminId)
                .decision("APPROVED")
                .decisionTimestamp(java.time.Instant.now())
                .build();
        approvalAuditRepository.save(audit);

        // Dispatch background vector indexing decoupled from HTTP request
        String filename = doc.getOriginalFilename() != null ? doc.getOriginalFilename() : doc.getName();
        String sourceType = doc.getDocumentType() != null ? doc.getDocumentType() : "DOCUMENT";
        documentIndexingService.indexApprovedDocumentAsync(id, doc.getKnowledgeBaseId(), filename, sourceType, chunkTexts);

        return ResponseEntity.ok(DocumentMapper.toResponse(updated));
    }

    @Transactional
    @PostMapping("/{id}/retry-indexing")
    @Operation(summary = "Retry indexing for approved document", description = "Re-indexes an approved document whose vector insertion previously failed")
    public ResponseEntity<DocumentResponse> retryIndexing(
            @PathVariable UUID id,
            HttpServletRequest request
    ) {
        validateAdminAuthority(request);
        Document doc = documentService.getById(id);
        if (!"APPROVED".equalsIgnoreCase(doc.getApprovalStatus())) {
            throw new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Document is not approved; only approved documents can be indexed."
            );
        }
        var tempChunks = tempChunkRepository.findByDocumentIdOrderByChunkIndexAsc(id);
        List<String> chunkTexts = tempChunks.stream().map(com.omragul.knowledge.entity.TemporaryDocumentChunk::getChunkText).toList();
        if (chunkTexts.isEmpty()) {
            throw new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "No temporary chunks found to index for document: " + id
            );
        }
        String filename = doc.getOriginalFilename() != null ? doc.getOriginalFilename() : doc.getName();
        String sourceType = doc.getDocumentType() != null ? doc.getDocumentType() : "DOCUMENT";
        doc.setProcessingStatus(Document.ProcessingStatus.PROCESSING);
        Document updated = documentService.update(id, doc);
        documentIndexingService.indexApprovedDocumentAsync(id, doc.getKnowledgeBaseId(), filename, sourceType, chunkTexts);
        return ResponseEntity.ok(DocumentMapper.toResponse(updated));
    }

    @Transactional
    @PostMapping("/{id}/reject")
    @Operation(summary = "Admin reject document", description = "Rejects document, removes temporary chunks, records rejection audit")
    public ResponseEntity<DocumentResponse> rejectDocument(
            @PathVariable UUID id,
            @RequestBody(required = false) Map<String, String> body,
            HttpServletRequest request
    ) {
        validateAdminAuthority(request);

        Document doc = documentService.getById(id);
        tempChunkRepository.deleteByDocumentId(id);
        ragServiceClient.deleteChunks(id, doc.getKnowledgeBaseId());

        String reason = (body != null && body.containsKey("reason"))
                ? body.get("reason")
                : (body != null && body.containsKey("rejectionReason") ? body.get("rejectionReason") : "Rejected by Administrator");

        UUID adminId = resolveUserId(request);
        doc.setApprovalStatus("REJECTED");
        doc.setProcessingStatus(Document.ProcessingStatus.FAILED);
        Document updated = documentService.update(id, doc);

        // Record audit
        com.omragul.knowledge.entity.DocumentApprovalAudit audit = com.omragul.knowledge.entity.DocumentApprovalAudit.builder()
                .documentId(id)
                .adminId(adminId)
                .decision("REJECTED")
                .rejectionReason(reason)
                .decisionTimestamp(java.time.Instant.now())
                .build();
        approvalAuditRepository.save(audit);

        return ResponseEntity.ok(DocumentMapper.toResponse(updated));
    }

    @GetMapping("/approvals/audit")
    @Operation(summary = "Get document approval audit logs", description = "Retrieves all document approval/rejection audit entries")
    public ResponseEntity<List<com.omragul.knowledge.entity.DocumentApprovalAudit>> getApprovalAudits() {
        return ResponseEntity.ok(approvalAuditRepository.findAllByOrderByDecisionTimestampDesc());
    }

    // =========================================================
    // SECURE FILE VIEWING / STREAMING (ISSUE 9)
    // =========================================================

    @GetMapping("/{id}/file")
    @Operation(summary = "Stream / view document file", description = "Securely streams original document file with authorization check")
    public ResponseEntity<?> getDocumentFile(
            @PathVariable UUID id,
            HttpServletRequest request
    ) throws IOException {
        Document doc = documentService.getById(id);
        validateFileAccessAuthority(doc, request);

        Path filePath = Paths.get(doc.getStoragePath());
        if (!Files.exists(filePath)) {
            String storageRoot = System.getenv("STORAGE_ROOT");
            if (storageRoot != null && !storageRoot.isBlank()) {
                Path altPath = Paths.get(storageRoot).resolve(doc.getStoragePath());
                if (Files.exists(altPath)) {
                    filePath = altPath;
                }
            }
        }
        if (!Files.exists(filePath)) {
            return ResponseEntity.notFound().build();
        }

        byte[] bytes = Files.readAllBytes(filePath);
        String contentType = doc.getMimeType() != null && !doc.getMimeType().isBlank()
                ? doc.getMimeType()
                : "application/octet-stream";
        if (contentType.startsWith("text/plain")) {
            contentType = "text/plain; charset=UTF-8";
        } else if (contentType.startsWith("text/markdown")) {
            contentType = "text/markdown; charset=UTF-8";
        }

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + doc.getOriginalFilename() + "\"")
                .contentType(MediaType.parseMediaType(contentType))
                .body(bytes);
    }

    @GetMapping("/{id}/content")
    @Operation(summary = "Get text content of document", description = "Retrieves text content for text/markdown documents")
    public ResponseEntity<Map<String, Object>> getDocumentContent(
            @PathVariable UUID id,
            HttpServletRequest request
    ) throws IOException {
        Document doc = documentService.getById(id);
        validateFileAccessAuthority(doc, request);

        Path filePath = Paths.get(doc.getStoragePath());
        if (!Files.exists(filePath)) {
            String storageRoot = System.getenv("STORAGE_ROOT");
            if (storageRoot != null && !storageRoot.isBlank()) {
                Path altPath = Paths.get(storageRoot).resolve(doc.getStoragePath());
                if (Files.exists(altPath)) {
                    filePath = altPath;
                }
            }
        }

        String text = "";
        if (Files.exists(filePath)) {
            text = Files.readString(filePath, java.nio.charset.StandardCharsets.UTF_8);
        } else {
            var tempChunks = tempChunkRepository.findByDocumentIdOrderByChunkIndexAsc(id);
            if (!tempChunks.isEmpty()) {
                text = String.join("\n\n", tempChunks.stream().map(com.omragul.knowledge.entity.TemporaryDocumentChunk::getChunkText).toList());
            }
        }

        return ResponseEntity.ok(Map.of(
                "document_id", id,
                "filename", doc.getOriginalFilename() != null ? doc.getOriginalFilename() : doc.getName(),
                "mime_type", doc.getMimeType() != null ? doc.getMimeType() : "text/plain",
                "content", text
        ));
    }

    @GetMapping("/{id}/chunks")
    @Operation(summary = "Get chunks for document", description = "Retrieves extracted chunks for document")
    public ResponseEntity<List<String>> getDocumentChunks(
            @PathVariable UUID id,
            HttpServletRequest request
    ) {
        Document doc = documentService.getById(id);
        validateFileAccessAuthority(doc, request);

        var tempChunks = tempChunkRepository.findByDocumentIdOrderByChunkIndexAsc(id);
        if (!tempChunks.isEmpty()) {
            return ResponseEntity.ok(tempChunks.stream().map(com.omragul.knowledge.entity.TemporaryDocumentChunk::getChunkText).toList());
        }

        try {
            Path docJson = Paths.get("storage", "faiss", "indexes", doc.getKnowledgeBaseId().toString(), "documents.json");
            if (Files.exists(docJson)) {
                String json = Files.readString(docJson);
                com.fasterxml.jackson.databind.ObjectMapper mapper = new com.fasterxml.jackson.databind.ObjectMapper();
                com.fasterxml.jackson.databind.JsonNode root = mapper.readTree(json);
                if (root.isArray()) {
                    List<String> list = new ArrayList<>();
                    for (com.fasterxml.jackson.databind.JsonNode node : root) {
                        String docIdStr = node.path("document_id").asText();
                        if (id.toString().equalsIgnoreCase(docIdStr)) {
                            list.add(node.path("text").asText(""));
                        }
                    }
                    if (!list.isEmpty()) {
                        return ResponseEntity.ok(list);
                    }
                }
            }
        } catch (Exception ignored) {
        }

        return ResponseEntity.ok(List.of());
    }

    // =========================================================
    // SECURITY & USER RESOLUTION HELPERS
    // =========================================================

    private void validateAdminAuthority(HttpServletRequest request) {
        String rolesHeader = request.getHeader("X-User-Roles");
        if (rolesHeader != null && rolesHeader.toUpperCase().contains("ADMIN")) {
            return;
        }
        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized: Admin authority required to approve or reject documents");
    }

    private void validateFileAccessAuthority(Document doc, HttpServletRequest request) {
        String rolesHeader = request.getHeader("X-User-Roles");
        if (rolesHeader != null && (rolesHeader.toUpperCase().contains("ADMIN") || rolesHeader.toUpperCase().contains("CONTROLLER"))) {
            return;
        }
        UUID userId = resolveUserIdQuietly(request);
        if (userId != null && userId.equals(doc.getOwnerId())) {
            return;
        }
        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to access this document file");
    }

    private UUID resolveUserId(HttpServletRequest request) {
        String xUserId = request != null ? request.getHeader("X-User-Id") : null;
        if (xUserId != null && !xUserId.isBlank()) {
            try { return UUID.fromString(xUserId.trim()); } catch (IllegalArgumentException ignored) {}
        }
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Unauthorized: Authentication required");
    }

    private UUID resolveUserIdQuietly(HttpServletRequest request) {
        String xUserId = request.getHeader("X-User-Id");
        if (xUserId != null && !xUserId.isBlank()) {
            try { return UUID.fromString(xUserId.trim()); } catch (IllegalArgumentException ignored) {}
        }
        return null;
    }
}