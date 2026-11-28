-- ============================================================================
-- OMRAGUL Identity Service
-- V13: Add selected_role and session_status to user_sessions, and last_logout_at to users
-- ============================================================================

ALTER TABLE user_sessions
    ADD COLUMN IF NOT EXISTS selected_role VARCHAR(50),
    ADD COLUMN IF NOT EXISTS session_status VARCHAR(50) DEFAULT 'ACTIVE';

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS last_logout_at TIMESTAMP WITH TIME ZONE;
