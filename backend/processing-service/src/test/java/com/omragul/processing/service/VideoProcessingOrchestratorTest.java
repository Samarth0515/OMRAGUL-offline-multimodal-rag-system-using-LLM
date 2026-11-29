package com.omragul.processing.service;

import com.omragul.processing.client.EmbeddingServiceClient;
import com.omragul.processing.client.KnowledgeServiceClient;
import com.omragul.processing.client.MultimodalServiceClient;
import com.omragul.processing.client.RagServiceClient;
import com.omragul.processing.client.dto.DocumentDto;
import com.omragul.processing.entity.ProcessingJob;
import com.omragul.processing.enums.ProcessingStage;
import com.omragul.processing.enums.ProcessingStatus;
import com.omragul.processing.exception.DownstreamServiceException;
import com.omragul.processing.repository.ProcessingJobRepository;
import com.omragul.processing.service.impl.DefaultProcessingOrchestrator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Executor;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class VideoProcessingOrchestratorTest {

    @Mock
    private ProcessingJobRepository repository;

    @Mock
    private KnowledgeServiceClient knowledgeServiceClient;

    @Mock
    private MultimodalServiceClient multimodalServiceClient;

    @Mock
    private EmbeddingServiceClient embeddingServiceClient;

    @Mock
    private RagServiceClient ragServiceClient;

    @Mock
    private Executor taskExecutor;

    private DefaultProcessingOrchestrator orchestrator;

    @BeforeEach
    void setUp() {
        orchestrator = new DefaultProcessingOrchestrator(
                repository,
                knowledgeServiceClient,
                multimodalServiceClient,
                embeddingServiceClient,
                ragServiceClient,
                taskExecutor
        );
    }

    @Test
    @DisplayName("Should successfully orchestrate video document processing through temporary chunks and approval staging")
    void testSuccessfulVideoPipelineExecution() {
        UUID jobId = UUID.randomUUID();
        UUID docId = UUID.randomUUID();
        UUID kbId = UUID.randomUUID();

        ProcessingJob job = ProcessingJob.builder()
                .id(jobId)
                .documentId(docId)
                .knowledgeBaseId(kbId)
                .status(ProcessingStatus.QUEUED)
                .attemptCount(0)
                .maxAttempts(3)
                .build();

        when(repository.findById(jobId)).thenReturn(Optional.of(job));
        when(repository.save(any(ProcessingJob.class))).thenAnswer(inv -> inv.getArgument(0));

        DocumentDto videoDoc = DocumentDto.builder()
                .id(docId)
                .name("security_overview.mp4")
                .mimeType("video/mp4")
                .fileExtension(".mp4")
                .status("PROCESSING")
                .storagePath("storage/uploads/security_overview.mp4")
                .build();

        String fusedVideoText = "Video: security_overview.mp4\n"
                + "Time range: 00:00:00–00:00:30\n"
                + "Speech:\nSystem login and RBAC credentials overview.\n\n"
                + "---\n\n"
                + "Video: security_overview.mp4\n"
                + "Time range: 00:00:30–00:01:00\n"
                + "Speech:\nApproval workflow demonstration.\n";

        List<String> expectedChunks = List.of(
                "Video: security_overview.mp4\nTime range: 00:00:00–00:00:30\nSpeech:\nSystem login and RBAC credentials overview.",
                "Video: security_overview.mp4\nTime range: 00:00:30–00:01:00\nSpeech:\nApproval workflow demonstration."
        );

        when(knowledgeServiceClient.getDocument(docId)).thenReturn(Optional.of(videoDoc));
        when(multimodalServiceClient.extractText(videoDoc)).thenReturn(fusedVideoText);
        when(multimodalServiceClient.createChunks(fusedVideoText)).thenReturn(expectedChunks);

        orchestrator.processJobPipeline(jobId);

        // Verify status sync with Knowledge Service
        verify(knowledgeServiceClient, times(1)).updateDocumentProcessingStatus(docId, "PROCESSING");
        verify(knowledgeServiceClient, times(1)).saveTemporaryChunks(docId, expectedChunks);
        verify(knowledgeServiceClient, times(1)).updateDocumentProcessingStatus(docId, "PENDING_APPROVAL");

        // Verify terminal state
        assertEquals(ProcessingStatus.COMPLETED, job.getStatus());
        assertEquals(ProcessingStage.COMPLETED, job.getStage());
        assertNotNull(job.getCompletedAt());
    }

    @Test
    @DisplayName("Should handle video downstream service failure and retry according to policy")
    void testVideoProcessingDownstreamFailure() {
        UUID jobId = UUID.randomUUID();
        UUID docId = UUID.randomUUID();
        UUID kbId = UUID.randomUUID();

        ProcessingJob job = ProcessingJob.builder()
                .id(jobId)
                .documentId(docId)
                .knowledgeBaseId(kbId)
                .status(ProcessingStatus.QUEUED)
                .attemptCount(0)
                .maxAttempts(3)
                .build();

        when(repository.findById(jobId)).thenReturn(Optional.of(job));
        when(repository.save(any(ProcessingJob.class))).thenAnswer(inv -> inv.getArgument(0));

        DocumentDto videoDoc = DocumentDto.builder()
                .id(docId)
                .name("large_meeting.mp4")
                .mimeType("video/mp4")
                .fileExtension(".mp4")
                .status("PROCESSING")
                .storagePath("storage/uploads/large_meeting.mp4")
                .build();

        when(knowledgeServiceClient.getDocument(docId)).thenReturn(Optional.of(videoDoc));
        when(multimodalServiceClient.extractText(videoDoc))
                .thenThrow(new DownstreamServiceException("multimodal-service", "Multimodal video processing timed out", new RuntimeException()));

        orchestrator.processJobPipeline(jobId);

        // In DefaultProcessingOrchestrator, retryable exceptions result in RETRYING or FAILED based on maxAttempts
        assertNotEquals(ProcessingStatus.COMPLETED, job.getStatus());
        assertTrue(job.getAttemptCount() > 0);
    }
}
