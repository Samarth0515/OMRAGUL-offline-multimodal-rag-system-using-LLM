-- ============================================================================
-- OMRAGUL Knowledge Service
-- V13: Knowledge Base Permissions and Knowledge-Base Scoped Performance Indexes
-- ============================================================================

-- 1. Create knowledge_base_permissions table
CREATE TABLE IF NOT EXISTS knowledge_base_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    knowledge_base_id UUID NOT NULL REFERENCES knowledge_bases(id) ON DELETE CASCADE,
    principal_type VARCHAR(20) NOT NULL CHECK (principal_type IN ('USER', 'ROLE')),
    principal_id UUID NOT NULL,
    permission VARCHAR(20) NOT NULL CHECK (permission IN ('READ', 'WRITE', 'MANAGE', 'SHARE', 'OWNER')),
    granted_by UUID,
    granted_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP WITHOUT TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_kb_permission_kb ON knowledge_base_permissions(knowledge_base_id);
CREATE INDEX IF NOT EXISTS idx_kb_permission_principal ON knowledge_base_permissions(principal_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_kb_permission ON knowledge_base_permissions(knowledge_base_id, principal_type, principal_id, permission);

-- 2. Additional composite indexes for Knowledge-Base scoped document queries
CREATE INDEX IF NOT EXISTS idx_documents_kb_status ON documents(knowledge_base_id, status);
CREATE INDEX IF NOT EXISTS idx_documents_kb_approval ON documents(knowledge_base_id, approval_status);
CREATE INDEX IF NOT EXISTS idx_documents_kb_type ON documents(knowledge_base_id, document_type);

-- 3. Composite index for ordered chunk retrieval
CREATE INDEX IF NOT EXISTS idx_temp_chunks_doc_chunk ON temporary_document_chunks(document_id, chunk_index);
