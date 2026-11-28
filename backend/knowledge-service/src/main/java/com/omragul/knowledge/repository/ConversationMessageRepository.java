package com.omragul.knowledge.repository;

import com.omragul.knowledge.entity.ConversationMessage;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Repository
public interface ConversationMessageRepository extends JpaRepository<ConversationMessage, UUID> {

    List<ConversationMessage> findByConversationConversationIdOrderByTimestampAsc(UUID conversationId);

    @Modifying
    @Transactional
    void deleteByConversationConversationId(UUID conversationId);
}
