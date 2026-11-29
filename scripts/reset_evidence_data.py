#!/usr/bin/env python3
"""
OMRAGUL Controlled Development Environment Legacy Data Reset Script
Safely purges legacy evidence records, processing jobs, staged chunks,
and legacy FAISS indexes while preserving auth, users, roles, migrations,
models, and test fixtures.
"""

import argparse
import logging
import os
import shutil
import subprocess
import sys
from datetime import datetime, timezone

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("reset-evidence-data")


def run_psql(db_name: str, sql: str) -> str:
    """Executes SQL in PostgreSQL via docker exec or local psql."""
    # Try docker exec first
    cmd = ["docker", "exec", "-i", "postgres", "psql", "-U", "postgres", "-d", db_name, "-t", "-c", sql]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
        return proc.stdout.strip()
    except Exception:
        # Fallback to local psql
        cmd_local = ["psql", "-U", "postgres", "-d", db_name, "-t", "-c", sql]
        proc = subprocess.run(cmd_local, capture_output=True, text=True, check=True)
        return proc.stdout.strip()


def reset_knowledge_database(dry_run: bool = False):
    logger.info("Inspecting knowledge_db records...")
    try:
        doc_count = int(run_psql("knowledge_db", "SELECT count(*) FROM documents;") or "0")
        chunk_count = int(run_psql("knowledge_db", "SELECT count(*) FROM temporary_document_chunks;") or "0")
        audit_count = int(run_psql("knowledge_db", "SELECT count(*) FROM document_approval_audits;") or "0")

        logger.info(
            "Found %d documents, %d temporary chunks, %d approval audits in knowledge_db",
            doc_count, chunk_count, audit_count
        )

        if dry_run:
            logger.info("[DRY RUN] Would backup and delete %d documents and related tables", doc_count)
            return

        ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        backup_sql = f"""
            CREATE TABLE IF NOT EXISTS documents_backup_{ts} AS SELECT * FROM documents;
            CREATE TABLE IF NOT EXISTS temp_chunks_backup_{ts} AS SELECT * FROM temporary_document_chunks;
            CREATE TABLE IF NOT EXISTS audits_backup_{ts} AS SELECT * FROM document_approval_audits;
        """
        run_psql("knowledge_db", backup_sql)
        logger.info("Created backup tables with suffix _backup_%s", ts)

        purge_sql = """
            DELETE FROM document_tags;
            DELETE FROM document_permissions;
            DELETE FROM document_shares;
            DELETE FROM document_metadata;
            DELETE FROM document_versions;
            DELETE FROM temporary_document_chunks;
            DELETE FROM document_approval_audits;
            DELETE FROM documents;
            UPDATE knowledge_bases SET total_documents = 0, total_size_bytes = 0, updated_at = NOW();
        """
        run_psql("knowledge_db", purge_sql)
        logger.info("Successfully purged legacy evidence in knowledge_db and reset KB counters to 0")

    except Exception as e:
        logger.error("Error resetting knowledge_db: %s", str(e))
        raise


def reset_processing_database(dry_run: bool = False):
    logger.info("Inspecting processing_db records...")
    try:
        job_count = int(run_psql("processing_db", "SELECT count(*) FROM processing_jobs;") or "0")
        logger.info("Found %d processing jobs in processing_db", job_count)

        if dry_run:
            logger.info("[DRY RUN] Would backup and purge %d processing jobs", job_count)
            return

        ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        backup_sql = f"CREATE TABLE IF NOT EXISTS processing_jobs_backup_{ts} AS SELECT * FROM processing_jobs;"
        run_psql("processing_db", backup_sql)

        purge_sql = "DELETE FROM processing_jobs;"
        run_psql("processing_db", purge_sql)
        logger.info("Successfully purged processing jobs in processing_db")

    except Exception as e:
        logger.error("Error resetting processing_db: %s", str(e))
        raise


def purge_storage_directories(dry_run: bool = False):
    dirs_to_purge = [
        "storage/evidence",
        "storage/processed",
        "storage/corpus",
        "storage/uploads",
        "storage/faiss/indexes",
        "ai-services/rag-service/faiss/indexes",
    ]

    for d in dirs_to_purge:
        abs_path = os.path.abspath(d)
        if os.path.exists(abs_path):
            if dry_run:
                logger.info("[DRY RUN] Would purge contents of directory: %s", abs_path)
            else:
                for item in os.listdir(abs_path):
                    item_path = os.path.join(abs_path, item)
                    try:
                        if os.path.isdir(item_path):
                            shutil.rmtree(item_path, ignore_errors=True)
                        else:
                            os.remove(item_path)
                    except Exception as e:
                        logger.warning("Could not delete %s: %s", item_path, str(e))
                logger.info("Purged contents of directory: %s", abs_path)


def main():
    parser = argparse.ArgumentParser(description="OMRAGUL Controlled Legacy Evidence Reset")
    parser.add_argument("--confirm", action="store_true", help="Explicit confirmation to execute reset")
    parser.add_argument("--dry-run", action="store_true", help="Simulate reset without altering data")

    args = parser.parse_args()

    if not args.confirm and not args.dry_run:
        logger.error("Execution halted: You must pass either --dry-run or --confirm.")
        sys.exit(1)

    logger.info("=== OMRAGUL Legacy Evidence Reset Started (dry_run=%s) ===", args.dry_run)
    reset_knowledge_database(args.dry_run)
    reset_processing_database(args.dry_run)
    purge_storage_directories(args.dry_run)
    logger.info("=== OMRAGUL Legacy Evidence Reset Completed Successfully ===")


if __name__ == "__main__":
    main()
