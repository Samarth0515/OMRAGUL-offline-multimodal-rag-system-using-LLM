package com.omragul.knowledge.service.impl;

import com.omragul.knowledge.dto.ConversationDto;
import com.omragul.knowledge.dto.ConversationMessageDto;
import com.omragul.knowledge.dto.ConversationSaveRequest;
import com.omragul.knowledge.entity.Conversation;
import com.omragul.knowledge.entity.ConversationMessage;
import com.omragul.knowledge.repository.ConversationMessageRepository;
import com.omragul.knowledge.repository.ConversationRepository;
import com.omragul.knowledge.service.ConversationService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ConversationServiceImpl implements ConversationService {

    private final ConversationRepository conversationRepository;
    private final ConversationMessageRepository messageRepository;

    @Override
    @Transactional(readOnly = true)
    public List<ConversationDto> getConversationsForUser(UUID userId) {
        if (userId == null) {
            return List.of();
        }
        List<Conversation> conversations = conversationRepository.findByUserIdOrderByUpdatedAtDesc(userId);
        return conversations.stream().map(this::toDto).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public ConversationDto getConversation(UUID conversationId, UUID userId) {
        if (conversationId == null || userId == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Conversation not found");
        }
        Conversation conv = conversationRepository.findById(conversationId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Conversation not found: " + conversationId));

        if (!userId.equals(conv.getUserId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have permission to access this conversation");
        }

        return toDto(conv);
    }

    @Override
    @Transactional
    public ConversationDto saveConversation(UUID userId, ConversationSaveRequest request) {
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User is not authenticated");
        }

        Conversation conv = null;
        if (request.getConversationId() != null) {
            conv = conversationRepository.findByConversationIdAndUserId(request.getConversationId(), userId).orElse(null);
        }

        Instant now = Instant.now();
        if (conv == null) {
            String title = (request.getTitle() != null && !request.getTitle().isBlank())
                    ? request.getTitle()
                    : "New Conversation";
            conv = Conversation.builder()
                    .conversationId(request.getConversationId() != null ? request.getConversationId() : UUID.randomUUID())
                    .userId(userId)
                    .title(title)
                    .createdAt(now)
                    .updatedAt(now)
                    .isNewEntity(true)
                    .build();
            conv = conversationRepository.save(conv);
        } else {
            if (request.getTitle() != null && !request.getTitle().isBlank()) {
                conv.setTitle(request.getTitle());
            }
            conv.setUpdatedAt(now);
            conv = conversationRepository.save(conv);
        }

        if (request.getMessages() != null && !request.getMessages().isEmpty()) {
            // Delete existing messages and replace with updated message sequence
            messageRepository.deleteByConversationConversationId(conv.getConversationId());
            List<ConversationMessage> toSave = new ArrayList<>();
            for (ConversationMessageDto mDto : request.getMessages()) {
                toSave.add(ConversationMessage.builder()
                        .messageId(mDto.getMessageId() != null ? mDto.getMessageId() : UUID.randomUUID())
                        .conversation(conv)
                        .userId(userId)
                        .role(mDto.getRole() != null ? mDto.getRole() : "user")
                        .content(mDto.getContent() != null ? mDto.getContent() : "")
                        .timestamp(mDto.getTimestamp() != null ? mDto.getTimestamp() : Instant.now())
                        .isNewEntity(true)
                        .build());
            }
            messageRepository.saveAll(toSave);
        }

        // Refresh and return
        return getConversation(conv.getConversationId(), userId);
    }

    @Override
    @Transactional
    public void deleteConversation(UUID conversationId, UUID userId) {
        if (conversationId == null || userId == null) return;
        conversationRepository.deleteByConversationIdAndUserId(conversationId, userId);
    }

    private ConversationDto toDto(Conversation conv) {
        List<ConversationMessage> msgs = messageRepository.findByConversationConversationIdOrderByTimestampAsc(conv.getConversationId());
        List<ConversationMessageDto> msgDtos = msgs.stream()
                .map(m -> ConversationMessageDto.builder()
                        .messageId(m.getMessageId())
                        .conversationId(conv.getConversationId())
                        .userId(m.getUserId())
                        .role(m.getRole())
                        .content(m.getContent())
                        .timestamp(m.getTimestamp())
                        .build())
                .toList();

        return ConversationDto.builder()
                .conversationId(conv.getConversationId())
                .userId(conv.getUserId())
                .title(conv.getTitle())
                .createdAt(conv.getCreatedAt())
                .updatedAt(conv.getUpdatedAt())
                .messages(msgDtos)
                .build();
    }
}
