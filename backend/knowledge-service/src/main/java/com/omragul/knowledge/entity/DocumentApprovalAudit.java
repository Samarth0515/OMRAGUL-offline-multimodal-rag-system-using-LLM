package com.omragul.knowledge.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "document_approval_audits")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class DocumentApprovalAudit {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "approval_id", nullable = false, updatable = false)
    private UUID approvalId;

    @Column(name = "document_id", nullable = false)
    private UUID documentId;

    @Column(name = "admin_id", nullable = false)
    private UUID adminId;

    @Column(name = "decision", nullable = false, length = 30)
    private String decision; // 'APPROVED' or 'REJECTED'

    @Column(name = "rejection_reason", columnDefinition = "TEXT")
    private String rejectionReason;

    @Column(name = "decision_timestamp", nullable = false)
    @Builder.Default
    private Instant decisionTimestamp = Instant.now();
}
