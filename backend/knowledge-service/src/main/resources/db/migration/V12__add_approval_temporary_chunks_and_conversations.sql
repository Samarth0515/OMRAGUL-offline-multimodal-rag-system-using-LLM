-- ============================================================================
-- OMRAGUL Knowledge Service
-- V12: Add document approval fields, temporary chunks, approval audits, and conversations
-- ============================================================================

-- 1. Update documents table
ALTER TABLE documents
    ADD COLUMN IF NOT EXISTS document_type VARCHAR(50),
    ADD COLUMN IF NOT EXISTS approval_status VARCHAR(30) DEFAULT 'PENDING_APPROVAL',
    ADD COLUMN IF NOT EXISTS retry_count INT DEFAULT 0;

-- Drop obsolete processing status check constraint to support all pipeline statuses
ALTER TABLE documents DROP CONSTRAINT IF EXISTS documents_processing_status_check;

-- Create indexes for document approval and owner queries
CREATE INDEX IF NOT EXISTS idx_documents_approval_status ON documents(approval_status);
CREATE INDEX IF NOT EXISTS idx_documents_document_type ON documents(document_type);

-- 2. Create temporary_document_chunks table for Stage 1 unapproved extraction
CREATE TABLE IF NOT EXISTS temporary_document_chunks (
    chunk_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    chunk_index INT NOT NULL,
    chunk_text TEXT NOT NULL,
    metadata_json TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_temp_chunks_doc_id ON temporary_document_chunks(document_id);

-- 3. Create document_approval_audits table
CREATE TABLE IF NOT EXISTS document_approval_audits (
    approval_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    admin_id UUID NOT NULL,
    decision VARCHAR(30) NOT NULL,
    rejection_reason TEXT,
    decision_timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_approval_audits_doc_id ON document_approval_audits(document_id);
CREATE INDEX IF NOT EXISTS idx_approval_audits_admin_id ON document_approval_audits(admin_id);

-- 4. Create conversations table
CREATE TABLE IF NOT EXISTS conversations (
    conversation_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    title VARCHAR(500) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_conversations_user_id ON conversations(user_id);
CREATE INDEX IF NOT EXISTS idx_conversations_updated_at ON conversations(updated_at);

-- 5. Create conversation_messages table
CREATE TABLE IF NOT EXISTS conversation_messages (
    message_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations(conversation_id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    role VARCHAR(50) NOT NULL,
    content TEXT NOT NULL,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_conv_messages_conv_id ON conversation_messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_conv_messages_user_id ON conversation_messages(user_id);
