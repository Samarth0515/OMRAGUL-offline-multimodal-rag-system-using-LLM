package com.omragul.knowledge.repository;

import com.omragul.knowledge.entity.DocumentApprovalAudit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface DocumentApprovalAuditRepository extends JpaRepository<DocumentApprovalAudit, UUID> {

    List<DocumentApprovalAudit> findByDocumentIdOrderByDecisionTimestampDesc(UUID documentId);

    List<DocumentApprovalAudit> findAllByOrderByDecisionTimestampDesc();
}
