package com.omragul.knowledge.dto;

import jakarta.validation.constraints.NotNull;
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
public class KnowledgeBasePermissionRequest {

    @NotNull(message = "Principal type is required (USER or ROLE)")
    private String principalType;

    @NotNull(message = "Principal ID is required")
    private UUID principalId;

    @NotNull(message = "Permission is required (READ, WRITE, MANAGE, SHARE, OWNER)")
    private String permission;

    private LocalDateTime expiresAt;
}
