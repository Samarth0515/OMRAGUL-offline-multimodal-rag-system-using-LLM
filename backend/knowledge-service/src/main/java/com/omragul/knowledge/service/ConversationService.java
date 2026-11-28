package com.omragul.knowledge.service;

import com.omragul.knowledge.dto.ConversationDto;
import com.omragul.knowledge.dto.ConversationSaveRequest;

import java.util.List;
import java.util.UUID;

public interface ConversationService {

    List<ConversationDto> getConversationsForUser(UUID userId);

    ConversationDto getConversation(UUID conversationId, UUID userId);

    ConversationDto saveConversation(UUID userId, ConversationSaveRequest request);

    void deleteConversation(UUID conversationId, UUID userId);
}
