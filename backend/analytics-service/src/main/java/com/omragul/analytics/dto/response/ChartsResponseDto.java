package com.omragul.analytics.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;

/**
 * Structured DTO containing complete telemetry datasets for all 13 Recharts components
 * in the Admin Analytics dashboard.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ChartsResponseDto {

    private List<IngestionTrendPoint> ingestionTrends;
    private List<ModalityPoint> modalityDistribution;
    private List<ApprovalTrendPoint> approvalTrends;
    private List<KnowledgeBasePoint> knowledgeBases;
    private List<FaissIndexPoint> faissAnalytics;
    private List<QueryTrendPoint> queryTrends;
    private List<QueryLatencyPoint> queryLatency;
    private List<TokenConsumptionPoint> tokenConsumption;
    private List<UserActivityPoint> userActivity;
    private List<RoleDistributionPoint> roleDistribution;
    private List<PipelineThroughputPoint> pipelineThroughput;
    private List<MicroservicePoint> microservices;
    private SystemResourcesPoint systemResources;

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class IngestionTrendPoint {
        private String date;
        private long uploaded;
        private long processed;
        private long indexed;
        private long failed;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class ModalityPoint {
        private String name;
        private long value;
        private long count;
        private long tokens;
        private String color;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class ApprovalTrendPoint {
        private String date;
        private long approved;
        private long rejected;
        private long pending;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class KnowledgeBasePoint {
        private String kbId;
        private String name;
        private long documents;
        private long chunks;
        private long vectors;
        private long tokens;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class FaissIndexPoint {
        private String kbId;
        private String name;
        private long vectorCount;
        private int dimension;
        private String metric;
        private long indexSizeKb;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class QueryTrendPoint {
        private String date;
        private long total;
        private long succeeded;
        private long failed;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class QueryLatencyPoint {
        private String metric;
        private double latencyMs;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class TokenConsumptionPoint {
        private String date;
        private long ingestion;
        private long embedding;
        private long llmPrompt;
        private long llmCompletion;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class UserActivityPoint {
        private String date;
        private long activeUsers;
        private long logins;
        private long queries;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class RoleDistributionPoint {
        private String role;
        private long count;
        private double percentage;
        private String color;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class PipelineThroughputPoint {
        private String stage;
        private long completed;
        private long failed;
        private long retried;
        private double avgDurationMs;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class MicroservicePoint {
        private String name;
        private int port;
        private String role;
        private double latencyMs;
        private String status;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class SystemResourcesPoint {
        private double cpuUsagePct;
        private double memoryUsagePct;
        private double diskUsagePct;
        private long jvmHeapMb;
        private long faissStorageMb;
        private long uptimeSeconds;
    }
}
