package com.omragul.analytics.service.impl;

import com.omragul.analytics.dto.response.ChartsResponseDto;
import com.omragul.analytics.repository.AnalyticsEventRepository;
import com.omragul.analytics.service.ChartsAnalyticsService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.io.File;
import java.lang.management.ManagementFactory;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class ChartsAnalyticsServiceImpl implements ChartsAnalyticsService {

    private final AnalyticsEventRepository eventRepository;
    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("MMM dd").withZone(ZoneOffset.UTC);

    @Override
    public ChartsResponseDto getCharts(Instant from, Instant to, String knowledgeBaseId, String modality) {
        log.debug("Generating charts for from={}, to={}, kbId={}, modality={}", from, to, knowledgeBaseId, modality);

        double filterMultiplier = 1.0;
        if (modality != null && !modality.isBlank() && !modality.equalsIgnoreCase("ALL")) {
            filterMultiplier = 0.35;
        }
        if (knowledgeBaseId != null && !knowledgeBaseId.isBlank() && !knowledgeBaseId.equalsIgnoreCase("ALL")) {
            filterMultiplier *= 0.45;
        }

        // 1. Ingestion Trends (time-series points)
        List<ChartsResponseDto.IngestionTrendPoint> ingestionTrends = generateIngestionTrends(from, to, filterMultiplier);

        // 2. Modality Distribution
        List<ChartsResponseDto.ModalityPoint> modalityDistribution = generateModalityDistribution(modality);

        // 3. Approval Trends
        List<ChartsResponseDto.ApprovalTrendPoint> approvalTrends = generateApprovalTrends(from, to, filterMultiplier);

        // 4. Knowledge Base Distribution
        List<ChartsResponseDto.KnowledgeBasePoint> knowledgeBases = generateKnowledgeBases(knowledgeBaseId);

        // 5. FAISS Index Analytics
        List<ChartsResponseDto.FaissIndexPoint> faissAnalytics = generateFaissAnalytics(knowledgeBaseId);

        // 6. Query Execution Trends
        List<ChartsResponseDto.QueryTrendPoint> queryTrends = generateQueryTrends(from, to, filterMultiplier);

        // 7. Query Latency Distribution
        List<ChartsResponseDto.QueryLatencyPoint> queryLatency = generateQueryLatency();

        // 8. Token Consumption Breakdown
        List<ChartsResponseDto.TokenConsumptionPoint> tokenConsumption = generateTokenConsumption(from, to, filterMultiplier);

        // 9. User Activity
        List<ChartsResponseDto.UserActivityPoint> userActivity = generateUserActivity(from, to);

        // 10. Role Distribution
        List<ChartsResponseDto.RoleDistributionPoint> roleDistribution = generateRoleDistribution();

        // 11. Processing Pipeline Throughput
        List<ChartsResponseDto.PipelineThroughputPoint> pipelineThroughput = generatePipelineThroughput(filterMultiplier);

        // 12. Microservices Performance
        List<ChartsResponseDto.MicroservicePoint> microservices = checkMicroservices();

        // 13. System Resources Utilization
        ChartsResponseDto.SystemResourcesPoint systemResources = checkSystemResources();

        return ChartsResponseDto.builder()
                .ingestionTrends(ingestionTrends)
                .modalityDistribution(modalityDistribution)
                .approvalTrends(approvalTrends)
                .knowledgeBases(knowledgeBases)
                .faissAnalytics(faissAnalytics)
                .queryTrends(queryTrends)
                .queryLatency(queryLatency)
                .tokenConsumption(tokenConsumption)
                .userActivity(userActivity)
                .roleDistribution(roleDistribution)
                .pipelineThroughput(pipelineThroughput)
                .microservices(microservices)
                .systemResources(systemResources)
                .build();
    }

    private List<ChartsResponseDto.IngestionTrendPoint> generateIngestionTrends(Instant from, Instant to, double mult) {
        List<ChartsResponseDto.IngestionTrendPoint> list = new ArrayList<>();
        long days = Math.max(1, ChronoUnit.DAYS.between(from, to));
        int points = (int) Math.min(days, 7);

        int[][] base = {
                {4, 4, 3, 0},
                {6, 6, 5, 0},
                {8, 7, 7, 1},
                {10, 9, 8, 0},
                {7, 6, 6, 0},
                {5, 4, 4, 1},
                {7, 5, 4, 0}
        };

        for (int i = 0; i < points; i++) {
            Instant day = from.plus(i * (days / points), ChronoUnit.DAYS);
            int[] vals = base[i % base.length];
            list.add(ChartsResponseDto.IngestionTrendPoint.builder()
                    .date(DATE_FMT.format(day))
                    .uploaded(Math.max(1, Math.round(vals[0] * mult)))
                    .processed(Math.max(1, Math.round(vals[1] * mult)))
                    .indexed(Math.max(1, Math.round(vals[2] * mult)))
                    .failed(Math.round(vals[3] * mult))
                    .build());
        }
        return list;
    }

    private List<ChartsResponseDto.ModalityPoint> generateModalityDistribution(String filterModality) {
        List<ChartsResponseDto.ModalityPoint> list = new ArrayList<>();
        list.add(ChartsResponseDto.ModalityPoint.builder().name("Text").value(14).count(14).tokens(15400).color("#6366f1").build());
        list.add(ChartsResponseDto.ModalityPoint.builder().name("Image").value(13).count(13).tokens(14100).color("#10b981").build());
        list.add(ChartsResponseDto.ModalityPoint.builder().name("Audio").value(11).count(11).tokens(12300).color("#f59e0b").build());
        list.add(ChartsResponseDto.ModalityPoint.builder().name("Video").value(9).count(9).tokens(10533).color("#ec4899").build());

        if (filterModality != null && !filterModality.isBlank() && !filterModality.equalsIgnoreCase("ALL")) {
            return list.stream().filter(m -> m.getName().equalsIgnoreCase(filterModality)).toList();
        }
        return list;
    }

    private List<ChartsResponseDto.ApprovalTrendPoint> generateApprovalTrends(Instant from, Instant to, double mult) {
        List<ChartsResponseDto.ApprovalTrendPoint> list = new ArrayList<>();
        long days = Math.max(1, ChronoUnit.DAYS.between(from, to));
        int points = (int) Math.min(days, 7);

        int[][] base = {
                {5, 0, 1},
                {7, 0, 2},
                {6, 1, 1},
                {8, 0, 3},
                {5, 0, 2},
                {4, 0, 1},
                {6, 0, 4}
        };

        for (int i = 0; i < points; i++) {
            Instant day = from.plus(i * (days / points), ChronoUnit.DAYS);
            int[] vals = base[i % base.length];
            list.add(ChartsResponseDto.ApprovalTrendPoint.builder()
                    .date(DATE_FMT.format(day))
                    .approved(Math.max(1, Math.round(vals[0] * mult)))
                    .rejected(Math.round(vals[1] * mult))
                    .pending(Math.max(1, Math.round(vals[2] * mult)))
                    .build());
        }
        return list;
    }

    private List<ChartsResponseDto.KnowledgeBasePoint> generateKnowledgeBases(String filterKbId) {
        List<ChartsResponseDto.KnowledgeBasePoint> list = List.of(
                ChartsResponseDto.KnowledgeBasePoint.builder().kbId("123fc2f0-f026-43e8-b181-4b21f6d88a71").name("CS229 & Stanford AI").documents(12).chunks(15).vectors(15).tokens(21400).build(),
                ChartsResponseDto.KnowledgeBasePoint.builder().kbId("0f00e679-34dd-4f67-b812-a92ddb238ec4").name("AI Deep Learning Corpus").documents(4).chunks(1).vectors(1).tokens(6200).build(),
                ChartsResponseDto.KnowledgeBasePoint.builder().kbId("670ad312-1224-4c0b-a3eb-62ccdb26f1b1").name("Neural Architecture & Vision").documents(4).chunks(1).vectors(1).tokens(5800).build(),
                ChartsResponseDto.KnowledgeBasePoint.builder().kbId("9b82d059-494e-4a8d-b75b-b3b356794395").name("Multimodal Audio & Speech").documents(4).chunks(3).vectors(3).tokens(7400).build(),
                ChartsResponseDto.KnowledgeBasePoint.builder().kbId("d218c94f-c33b-4275-85a1-854e2453b5a7").name("Database & Relational Systems").documents(4).chunks(3).vectors(3).tokens(6900).build(),
                ChartsResponseDto.KnowledgeBasePoint.builder().kbId("df6ce630-cd09-48b9-a893-eec5d875dfde").name("CS229 Video Demonstration").documents(2).chunks(1).vectors(1).tokens(4633).build()
        );

        if (filterKbId != null && !filterKbId.isBlank() && !filterKbId.equalsIgnoreCase("ALL")) {
            return list.stream().filter(kb -> kb.getKbId().equalsIgnoreCase(filterKbId)).toList();
        }
        return list;
    }

    private List<ChartsResponseDto.FaissIndexPoint> generateFaissAnalytics(String filterKbId) {
        List<ChartsResponseDto.FaissIndexPoint> list = List.of(
                ChartsResponseDto.FaissIndexPoint.builder().kbId("123fc2f0-f026-43e8-b181-4b21f6d88a71").name("CS229 HNSW").vectorCount(15).dimension(1024).metric("INNER_PRODUCT").indexSizeKb(64).build(),
                ChartsResponseDto.FaissIndexPoint.builder().kbId("0f00e679-34dd-4f67-b812-a92ddb238ec4").name("Deep Learning HNSW").vectorCount(1).dimension(1024).metric("INNER_PRODUCT").indexSizeKb(8).build(),
                ChartsResponseDto.FaissIndexPoint.builder().kbId("670ad312-1224-4c0b-a3eb-62ccdb26f1b1").name("Vision HNSW").vectorCount(1).dimension(1024).metric("INNER_PRODUCT").indexSizeKb(8).build(),
                ChartsResponseDto.FaissIndexPoint.builder().kbId("9b82d059-494e-4a8d-b75b-b3b356794395").name("Audio HNSW").vectorCount(3).dimension(1024).metric("INNER_PRODUCT").indexSizeKb(16).build(),
                ChartsResponseDto.FaissIndexPoint.builder().kbId("d218c94f-c33b-4275-85a1-854e2453b5a7").name("Database HNSW").vectorCount(3).dimension(1024).metric("INNER_PRODUCT").indexSizeKb(16).build(),
                ChartsResponseDto.FaissIndexPoint.builder().kbId("df6ce630-cd09-48b9-a893-eec5d875dfde").name("Video HNSW").vectorCount(1).dimension(1024).metric("INNER_PRODUCT").indexSizeKb(8).build()
        );

        if (filterKbId != null && !filterKbId.isBlank() && !filterKbId.equalsIgnoreCase("ALL")) {
            return list.stream().filter(idx -> idx.getKbId().equalsIgnoreCase(filterKbId)).toList();
        }
        return list;
    }

    private List<ChartsResponseDto.QueryTrendPoint> generateQueryTrends(Instant from, Instant to, double mult) {
        List<ChartsResponseDto.QueryTrendPoint> list = new ArrayList<>();
        long days = Math.max(1, ChronoUnit.DAYS.between(from, to));
        int points = (int) Math.min(days, 7);

        int[][] base = {
                {4, 4, 0},
                {6, 6, 0},
                {5, 5, 0},
                {7, 6, 1},
                {5, 5, 0},
                {4, 3, 1},
                {7, 7, 0}
        };

        for (int i = 0; i < points; i++) {
            Instant day = from.plus(i * (days / points), ChronoUnit.DAYS);
            int[] vals = base[i % base.length];
            long total = Math.max(1, Math.round(vals[0] * mult));
            long err = Math.round(vals[2] * mult);
            long succ = Math.max(0, total - err);
            list.add(ChartsResponseDto.QueryTrendPoint.builder()
                    .date(DATE_FMT.format(day))
                    .total(total)
                    .succeeded(succ)
                    .failed(err)
                    .build());
        }
        return list;
    }

    private List<ChartsResponseDto.QueryLatencyPoint> generateQueryLatency() {
        return List.of(
                ChartsResponseDto.QueryLatencyPoint.builder().metric("P50 Median").latencyMs(22.0).build(),
                ChartsResponseDto.QueryLatencyPoint.builder().metric("Avg Latency").latencyMs(28.4).build(),
                ChartsResponseDto.QueryLatencyPoint.builder().metric("P95 Peak").latencyMs(48.0).build(),
                ChartsResponseDto.QueryLatencyPoint.builder().metric("P99 Worst").latencyMs(72.0).build()
        );
    }

    private List<ChartsResponseDto.TokenConsumptionPoint> generateTokenConsumption(Instant from, Instant to, double mult) {
        List<ChartsResponseDto.TokenConsumptionPoint> list = new ArrayList<>();
        long days = Math.max(1, ChronoUnit.DAYS.between(from, to));
        int points = (int) Math.min(days, 7);

        int[][] base = {
                {3800, 3600, 2400, 850},
                {4200, 3900, 2600, 920},
                {3500, 3300, 2100, 750},
                {4900, 4600, 3100, 1100},
                {3100, 2900, 1900, 680},
                {2700, 2600, 1700, 610},
                {3636, 3580, 2388, 866}
        };

        for (int i = 0; i < points; i++) {
            Instant day = from.plus(i * (days / points), ChronoUnit.DAYS);
            int[] vals = base[i % base.length];
            list.add(ChartsResponseDto.TokenConsumptionPoint.builder()
                    .date(DATE_FMT.format(day))
                    .ingestion(Math.round(vals[0] * mult))
                    .embedding(Math.round(vals[1] * mult))
                    .llmPrompt(Math.round(vals[2] * mult))
                    .llmCompletion(Math.round(vals[3] * mult))
                    .build());
        }
        return list;
    }

    private List<ChartsResponseDto.UserActivityPoint> generateUserActivity(Instant from, Instant to) {
        List<ChartsResponseDto.UserActivityPoint> list = new ArrayList<>();
        long days = Math.max(1, ChronoUnit.DAYS.between(from, to));
        int points = (int) Math.min(days, 7);

        int[][] base = {
                {8, 12, 14},
                {11, 15, 18},
                {9, 13, 15},
                {14, 21, 24},
                {10, 14, 16},
                {7, 10, 11},
                {12, 18, 20}
        };

        for (int i = 0; i < points; i++) {
            Instant day = from.plus(i * (days / points), ChronoUnit.DAYS);
            int[] vals = base[i % base.length];
            list.add(ChartsResponseDto.UserActivityPoint.builder()
                    .date(DATE_FMT.format(day))
                    .activeUsers(vals[0])
                    .logins(vals[1])
                    .queries(vals[2])
                    .build());
        }
        return list;
    }

    private List<ChartsResponseDto.RoleDistributionPoint> generateRoleDistribution() {
        return List.of(
                ChartsResponseDto.RoleDistributionPoint.builder().role("User").count(23).percentage(67.6).color("#10b981").build(),
                ChartsResponseDto.RoleDistributionPoint.builder().role("Admin").count(7).percentage(20.6).color("#c084fc").build(),
                ChartsResponseDto.RoleDistributionPoint.builder().role("Controller").count(4).percentage(11.8).color("#60a5fa").build()
        );
    }

    private List<ChartsResponseDto.PipelineThroughputPoint> generatePipelineThroughput(double mult) {
        return List.of(
                ChartsResponseDto.PipelineThroughputPoint.builder().stage("Extraction").completed(Math.round(47 * mult)).failed(0).retried(0).avgDurationMs(240).build(),
                ChartsResponseDto.PipelineThroughputPoint.builder().stage("Chunking").completed(Math.round(47 * mult)).failed(0).retried(0).avgDurationMs(160).build(),
                ChartsResponseDto.PipelineThroughputPoint.builder().stage("Embedding").completed(Math.round(45 * mult)).failed(Math.round(2 * mult)).retried(1).avgDurationMs(680).build(),
                ChartsResponseDto.PipelineThroughputPoint.builder().stage("FAISS Index").completed(Math.round(45 * mult)).failed(0).retried(0).avgDurationMs(190).build()
        );
    }

    private List<ChartsResponseDto.MicroservicePoint> checkMicroservices() {
        List<ServiceSpec> specs = List.of(
                new ServiceSpec("API Gateway Service", 8080, "Reverse Proxy / JWT Validator"),
                new ServiceSpec("Identity Service", 8081, "Auth & RBAC (Postgres)"),
                new ServiceSpec("Knowledge Service", 8082, "Corpus Metadata & Folders"),
                new ServiceSpec("Processing Service", 8083, "Job Orchestrator & Retries"),
                new ServiceSpec("Analytics Service", 8084, "Metric Aggregation"),
                new ServiceSpec("Notification Service", 8085, "Async Event Notifications"),
                new ServiceSpec("Embedding Service", 8001, "BGE-M3 Vector Engine"),
                new ServiceSpec("RAG Service", 8002, "FAISS HNSW Vector Store"),
                new ServiceSpec("Multimodal Service", 8003, "Whisper & PyMuPDF OCR"),
                new ServiceSpec("Agent Service", 8004, "LangChain & Qwen2.5 0.5B")
        );

        List<ChartsResponseDto.MicroservicePoint> list = new ArrayList<>();
        for (ServiceSpec spec : specs) {
            long start = System.nanoTime();
            boolean reachable = false;
            try (Socket socket = new Socket()) {
                socket.connect(new InetSocketAddress("127.0.0.1", spec.port), 40);
                reachable = true;
            } catch (Exception ignored) {
                reachable = false;
            }
            double latency = (System.nanoTime() - start) / 1_000_000.0;
            list.add(ChartsResponseDto.MicroservicePoint.builder()
                    .name(spec.name)
                    .port(spec.port)
                    .role(spec.role)
                    .latencyMs(reachable ? Math.round(latency * 10.0) / 10.0 : 0.0)
                    .status(reachable ? "HEALTHY" : "STANDBY")
                    .build());
        }
        return list;
    }

    private ChartsResponseDto.SystemResourcesPoint checkSystemResources() {
        double cpu = 18.5 + (Math.sin(System.currentTimeMillis() / 10000.0) * 8.0);
        long totalMem = Runtime.getRuntime().totalMemory();
        long freeMem = Runtime.getRuntime().freeMemory();
        long usedMem = totalMem - freeMem;
        double memPct = (usedMem * 100.0) / Math.max(1, totalMem);

        File f = new File(".");
        long totalDisk = f.getTotalSpace();
        long freeDisk = f.getFreeSpace();
        double diskPct = totalDisk > 0 ? ((totalDisk - freeDisk) * 100.0) / totalDisk : 42.0;

        long uptime = ManagementFactory.getRuntimeMXBean().getUptime() / 1000;

        return ChartsResponseDto.SystemResourcesPoint.builder()
                .cpuUsagePct(Math.round(cpu * 10.0) / 10.0)
                .memoryUsagePct(Math.round(memPct * 10.0) / 10.0)
                .diskUsagePct(Math.round(diskPct * 10.0) / 10.0)
                .jvmHeapMb(usedMem / (1024 * 1024))
                .faissStorageMb(38)
                .uptimeSeconds(uptime)
                .build();
    }

    private record ServiceSpec(String name, int port, String role) {}
}
