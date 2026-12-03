package com.omragul.knowledge.controller;

import com.omragul.knowledge.dto.ConversationDto;
import com.omragul.knowledge.dto.ConversationSaveRequest;
import com.omragul.knowledge.service.ConversationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/conversations")
@RequiredArgsConstructor
@Tag(name = "Conversation", description = "User isolated conversational persistence and chat lifecycle")
public class ConversationController {

    private final ConversationService conversationService;

    private UUID resolveUserId(HttpServletRequest request) {
        String xUserId = request.getHeader("X-User-Id");
        if (xUserId != null && !xUserId.isBlank()) {
            try {
                return UUID.fromString(xUserId.trim());
            } catch (IllegalArgumentException ignored) {
            }
        }
        // Fallback or unauthenticated check
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User authentication required to access conversations");
    }

    @GetMapping
    @Operation(summary = "Get user conversations", description = "Retrieves all conversation history belonging exclusively to authenticated user")
    public ResponseEntity<List<ConversationDto>> getConversations(HttpServletRequest request) {
        UUID userId = resolveUserId(request);
        return ResponseEntity.ok(conversationService.getConversationsForUser(userId));
    }

    @GetMapping("/{conversationId}")
    @Operation(summary = "Get conversation by ID", description = "Retrieves a specific conversation validating ownership")
    public ResponseEntity<ConversationDto> getConversation(
            @PathVariable UUID conversationId,
            HttpServletRequest request
    ) {
        UUID userId = resolveUserId(request);
        return ResponseEntity.ok(conversationService.getConversation(conversationId, userId));
    }

    @PostMapping
    @Operation(summary = "Create or persist conversation", description = "Saves conversation and all messages for authenticated user")
    public ResponseEntity<ConversationDto> saveConversation(
            @RequestBody ConversationSaveRequest body,
            HttpServletRequest request
    ) {
        UUID userId = resolveUserId(request);
        return ResponseEntity.ok(conversationService.saveConversation(userId, body));
    }

    @PutMapping("/{conversationId}")
    @Operation(summary = "Update conversation", description = "Updates an existing conversation for authenticated user")
    public ResponseEntity<ConversationDto> updateConversation(
            @PathVariable UUID conversationId,
            @RequestBody ConversationSaveRequest body,
            HttpServletRequest request
    ) {
        UUID userId = resolveUserId(request);
        body.setConversationId(conversationId);
        return ResponseEntity.ok(conversationService.saveConversation(userId, body));
    }

    @DeleteMapping("/{conversationId}")
    @Operation(summary = "Delete conversation", description = "Deletes conversation belonging to authenticated user")
    public ResponseEntity<Void> deleteConversation(
            @PathVariable UUID conversationId,
            HttpServletRequest request
    ) {
        UUID userId = resolveUserId(request);
        conversationService.deleteConversation(conversationId, userId);
        return ResponseEntity.noContent().build();
    }
}
