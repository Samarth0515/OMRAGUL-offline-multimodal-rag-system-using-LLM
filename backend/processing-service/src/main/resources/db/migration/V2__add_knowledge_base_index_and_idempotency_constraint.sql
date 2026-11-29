-- ============================================================================
-- OMRAGUL Processing Service
-- V2: Add Knowledge Base Indexes and Unique Idempotency Constraint
-- ============================================================================

-- 1. Index on knowledge_base_id for scoped job queries
CREATE INDEX IF NOT EXISTS idx_processing_jobs_knowledge_base_id ON processing_jobs (knowledge_base_id);

-- 2. Composite index for knowledge base and status filtering
CREATE INDEX IF NOT EXISTS idx_processing_jobs_kb_status ON processing_jobs (knowledge_base_id, status);

-- 3. Replace non-unique idempotency key index with unique partial index
DROP INDEX IF EXISTS idx_processing_jobs_idempotency_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_processing_jobs_idempotency ON processing_jobs (idempotency_key) WHERE idempotency_key IS NOT NULL;
