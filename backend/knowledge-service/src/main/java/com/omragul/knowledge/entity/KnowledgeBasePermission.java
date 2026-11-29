package com.omragul.knowledge.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(
        name = "knowledge_base_permissions",
        indexes = {
                @Index(name = "idx_kb_permission_kb", columnList = "knowledge_base_id"),
                @Index(name = "idx_kb_permission_principal", columnList = "principal_id")
        },
        uniqueConstraints = {
                @UniqueConstraint(name = "uq_kb_permission", columnNames = {"knowledge_base_id", "principal_type", "principal_id", "permission"})
        }
)
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class KnowledgeBasePermission {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "knowledge_base_id", nullable = false)
    private UUID knowledgeBaseId;

    @Enumerated(EnumType.STRING)
    @Column(name = "principal_type", length = 20, nullable = false)
    private PrincipalType principalType;

    @Column(name = "principal_id", nullable = false)
    private UUID principalId;

    @Enumerated(EnumType.STRING)
    @Column(name = "permission", length = 20, nullable = false)
    private Permission permission;

    @Column(name = "granted_by")
    private UUID grantedBy;

    @Column(name = "granted_at", nullable = false)
    private LocalDateTime grantedAt;

    @Column(name = "expires_at")
    private LocalDateTime expiresAt;

    public enum PrincipalType {
        USER,
        ROLE
    }

    public enum Permission {
        READ,
        WRITE,
        MANAGE,
        SHARE,
        OWNER
    }
}
