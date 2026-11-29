-- V4: Widen current_step and error_code columns to prevent truncation errors
ALTER TABLE processing_jobs ALTER COLUMN current_step TYPE VARCHAR(255);
ALTER TABLE processing_jobs ALTER COLUMN error_code TYPE VARCHAR(255);
