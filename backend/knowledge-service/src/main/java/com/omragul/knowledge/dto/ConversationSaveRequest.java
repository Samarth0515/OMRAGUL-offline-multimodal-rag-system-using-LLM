package com.omragul.knowledge.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;
import java.util.UUID;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ConversationSaveRequest {

    private UUID conversationId; // optional; if provided and exists for user, updates it
    private String title;
    private List<ConversationMessageDto> messages;
}
