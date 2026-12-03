package com.omragul.knowledge.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ConversationDto {

    private UUID conversationId;
    private UUID userId;
    private String title;
    private Instant createdAt;
    private Instant updatedAt;
    private List<ConversationMessageDto> messages;
}
