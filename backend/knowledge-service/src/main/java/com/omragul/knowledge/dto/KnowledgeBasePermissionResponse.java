package com.omragul.knowledge.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;
import java.util.UUID;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class KnowledgeBasePermissionResponse {

    private UUID id;
    private UUID knowledgeBaseId;
    private String principalType;
    private UUID principalId;
    private String permission;
    private UUID grantedBy;
    private LocalDateTime grantedAt;
    private LocalDateTime expiresAt;
}
