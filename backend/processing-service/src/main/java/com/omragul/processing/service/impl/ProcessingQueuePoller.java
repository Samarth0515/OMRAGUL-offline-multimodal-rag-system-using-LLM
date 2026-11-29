package com.omragul.processing.service.impl;

import com.omragul.processing.entity.ProcessingJob;
import com.omragul.processing.enums.ProcessingStatus;
import com.omragul.processing.repository.ProcessingJobRepository;
import com.omragul.processing.service.ProcessingOrchestrator;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

@Slf4j
@Component
@RequiredArgsConstructor
public class ProcessingQueuePoller {

    private final ProcessingJobRepository repository;
    private final ProcessingOrchestrator orchestrator;

    private static final List<ProcessingStatus> ACTIVE_PROCESSING_STATUSES = List.of(
            ProcessingStatus.VALIDATING,
            ProcessingStatus.EXTRACTING,
            ProcessingStatus.CHUNKING,
            ProcessingStatus.EMBEDDING_INDEXING
    );

    private static final Duration STALLED_JOB_TIMEOUT = Duration.ofMinutes(5);

    @Scheduled(fixedDelayString = "${processing.poller.delay-ms:5000}")
    public void pollQueuedJobs() {
        try {
            List<ProcessingJob> queuedJobs = repository.findByStatusIn(List.of(ProcessingStatus.QUEUED));
            if (!queuedJobs.isEmpty()) {
                log.info("ProcessingQueuePoller: Found {} queued job(s); dispatching to worker pool", queuedJobs.size());
                for (ProcessingJob job : queuedJobs) {
                    try {
                        orchestrator.submitJob(job.getId());
                    } catch (Exception e) {
                        log.error("Failed to submit queued job {}: {}", job.getId(), e.getMessage());
                    }
                }
            }

            // Check for stalled active jobs exceeding lease timeout
            Instant cutoff = Instant.now().minus(STALLED_JOB_TIMEOUT);
            List<ProcessingJob> activeJobs = repository.findByStatusIn(ACTIVE_PROCESSING_STATUSES);
            for (ProcessingJob job : activeJobs) {
                Instant lastActivity = job.getUpdatedAt() != null ? job.getUpdatedAt() : job.getCreatedAt();
                if (lastActivity != null && lastActivity.isBefore(cutoff)) {
                    log.warn("Job {} has been stalled in status {} since {}; triggering recovery",
                            job.getId(), job.getStatus(), lastActivity);
                    if (orchestrator instanceof DefaultProcessingOrchestrator defOrch) {
                        defOrch.recoverSingleJob(job.getId());
                    }
                }
            }
        } catch (Exception e) {
            log.error("Error during processing queue poll: {}", e.getMessage(), e);
        }
    }
}
