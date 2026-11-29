package com.omragul.knowledge.repository;

import com.omragul.knowledge.entity.KnowledgeBasePermission;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface KnowledgeBasePermissionRepository extends JpaRepository<KnowledgeBasePermission, UUID> {

    List<KnowledgeBasePermission> findByKnowledgeBaseId(UUID knowledgeBaseId);

    List<KnowledgeBasePermission> findByPrincipalId(UUID principalId);

    Optional<KnowledgeBasePermission> findByKnowledgeBaseIdAndPrincipalTypeAndPrincipalIdAndPermission(
            UUID knowledgeBaseId,
            KnowledgeBasePermission.PrincipalType principalType,
            UUID principalId,
            KnowledgeBasePermission.Permission permission
    );

    boolean existsByKnowledgeBaseIdAndPrincipalIdAndPermission(
            UUID knowledgeBaseId,
            UUID principalId,
            KnowledgeBasePermission.Permission permission
    );

    void deleteByKnowledgeBaseId(UUID knowledgeBaseId);
}
