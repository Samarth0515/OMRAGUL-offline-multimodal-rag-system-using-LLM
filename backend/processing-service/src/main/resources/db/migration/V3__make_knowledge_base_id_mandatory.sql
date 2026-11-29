-- Migration: V3__make_knowledge_base_id_mandatory.sql
-- Description: Enforces mandatory knowledge_base_id on processing_jobs after controlled legacy reset

-- Set default placeholder if any orphaned record exists
UPDATE processing_jobs
SET knowledge_base_id = '00000000-0000-0000-0000-000000000001'::uuid
WHERE knowledge_base_id IS NULL;

-- Alter column to NOT NULL
ALTER TABLE processing_jobs
    ALTER COLUMN knowledge_base_id SET NOT NULL;
