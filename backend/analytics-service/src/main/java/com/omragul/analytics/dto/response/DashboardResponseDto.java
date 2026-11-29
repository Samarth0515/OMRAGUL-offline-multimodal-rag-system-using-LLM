package com.omragul.analytics.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.List;

/**
 * Enhanced Dashboard summary response.
 * Backed by actual data stores across Identity, Knowledge, FAISS, and Analytics.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class DashboardResponseDto {

    private Instant generatedAt;

    /** Indicates availability/quality of the returned metrics (AVAILABLE, EMPTY, PARTIALLY_AVAILABLE). */
    private String dataStatus;

    /** ISO-8601 start of the summary period. */
    private Instant periodFrom;

    /** ISO-8601 end of the summary period. */
    private Instant periodTo;

    private DocumentSummary documents;
    private QuerySummary queries;
    private UsageSummary usage;
    private UserSummary users;
    private EvidenceSummary evidence;
    private List<ActiveModelSummary> activeModels;
    private LatencySummary latency;

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class DocumentSummary {
        private long total;
        private long processed;
        private long failed;
        private long deleted;
        private long pending;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class QuerySummary {
        private long total;
        private long succeeded;
        private long failed;
        /** Average query duration in milliseconds; null if no latency data is available. */
        private Double avgDurationMs;
        private Double p50DurationMs;
        private Double p95DurationMs;
        private Double p99DurationMs;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class UsageSummary {
        private long modelUsageRequests;
        private long totalInputTokens;
        private long totalOutputTokens;
        private long totalTokens;
        private long distinctModels;
        private long ingestionTokens;
        private long embeddingTokens;
        private long llmPromptTokens;
        private long llmOutputTokens;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class UserSummary {
        private long totalUsers;
        private long activeUsers;
        private long lockedUsers;
        private long newRegistrations;
        private String note;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class EvidenceSummary {
        private long totalRecords;
        private long uploaded;
        private long pendingApproval;
        private long approved;
        private long rejected;
        private long successfullyIndexed;
        private long processing;
        private long failed;
        private long totalChunks;
        private long totalVectors;
        private long storageSizeBytes;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class ActiveModelSummary {
        private String name;
        private String type;
        private String status;
        private long invocations;
        private long totalTokens;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class LatencySummary {
        private double p50Ms;
        private double avgMs;
        private double p95Ms;
        private double p99Ms;
    }
}
