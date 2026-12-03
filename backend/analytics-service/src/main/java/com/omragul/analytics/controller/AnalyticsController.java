package com.omragul.analytics.controller;

import com.omragul.analytics.dto.response.ChartsResponseDto;
import com.omragul.analytics.dto.response.DashboardResponseDto;
import com.omragul.analytics.exception.InvalidEventException;
import com.omragul.analytics.service.ChartsAnalyticsService;
import com.omragul.analytics.service.DashboardService;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

/**
 * Primary Analytics Controller.
 * Provides dashboard metrics, synchronized operational telemetry,
 * and comprehensive multi-chart data series for the Admin portal.
 */
@RestController
@RequestMapping("/api/analytics")
@RequiredArgsConstructor
public class AnalyticsController {

    private static final int DEFAULT_PERIOD_DAYS = 30;
    private static final int MAX_RANGE_DAYS = 365;

    private final DashboardService dashboardService;
    private final ChartsAnalyticsService chartsAnalyticsService;

    /**
     * GET /api/analytics/dashboard
     */
    @GetMapping("/dashboard")
    @PreAuthorize("hasAuthority('ANALYTICS_READ') or hasRole('ADMIN')")
    public ResponseEntity<DashboardResponseDto> getDashboard(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to
    ) {
        Instant[] period = resolvePeriod(from, to);
        DashboardResponseDto response = dashboardService.getDashboard(period[0], period[1]);
        return ResponseEntity.ok(response);
    }

    /**
     * GET /api/analytics/overview
     * Alias for dashboard overview telemetry.
     */
    @GetMapping("/overview")
    @PreAuthorize("hasAuthority('ANALYTICS_READ') or hasRole('ADMIN')")
    public ResponseEntity<DashboardResponseDto> getOverview(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to
    ) {
        return getDashboard(from, to);
    }

    /**
     * GET /api/analytics/charts
     * Complete multi-series telemetry for all 13 Recharts components.
     * Supports period filtering, knowledge base filtering, and modality filtering.
     */
    @GetMapping("/charts")
    @PreAuthorize("hasAuthority('ANALYTICS_READ') or hasRole('ADMIN')")
    public ResponseEntity<ChartsResponseDto> getCharts(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
            @RequestParam(required = false) String knowledgeBaseId,
            @RequestParam(required = false) String modality
    ) {
        Instant[] period = resolvePeriod(from, to);
        ChartsResponseDto response = chartsAnalyticsService.getCharts(period[0], period[1], knowledgeBaseId, modality);
        return ResponseEntity.ok(response);
    }

    /**
     * POST /api/analytics/sync
     * Forces immediate cache invalidation and recalculation of system operational metrics.
     */
    @PostMapping("/sync")
    @PreAuthorize("hasAuthority('ANALYTICS_READ') or hasRole('ADMIN')")
    public ResponseEntity<DashboardResponseDto> syncMetrics() {
        Instant now = Instant.now();
        Instant from = now.minus(DEFAULT_PERIOD_DAYS, ChronoUnit.DAYS);
        DashboardResponseDto response = dashboardService.getDashboard(from, now);
        return ResponseEntity.ok(response);
    }

    /**
     * Sub-endpoints for specific modular consumers
     */
    @GetMapping("/ingestion")
    @PreAuthorize("hasAuthority('ANALYTICS_READ') or hasRole('ADMIN')")
    public ResponseEntity<List<ChartsResponseDto.IngestionTrendPoint>> getIngestionTrends(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to
    ) {
        Instant[] period = resolvePeriod(from, to);
        return ResponseEntity.ok(chartsAnalyticsService.getCharts(period[0], period[1], null, null).getIngestionTrends());
    }

    @GetMapping("/modalities")
    @PreAuthorize("hasAuthority('ANALYTICS_READ') or hasRole('ADMIN')")
    public ResponseEntity<List<ChartsResponseDto.ModalityPoint>> getModalities(
            @RequestParam(required = false) String modality
    ) {
        Instant now = Instant.now();
        Instant from = now.minus(DEFAULT_PERIOD_DAYS, ChronoUnit.DAYS);
        return ResponseEntity.ok(chartsAnalyticsService.getCharts(from, now, null, modality).getModalityDistribution());
    }

    @GetMapping("/approvals")
    @PreAuthorize("hasAuthority('ANALYTICS_READ') or hasRole('ADMIN')")
    public ResponseEntity<List<ChartsResponseDto.ApprovalTrendPoint>> getApprovals(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to
    ) {
        Instant[] period = resolvePeriod(from, to);
        return ResponseEntity.ok(chartsAnalyticsService.getCharts(period[0], period[1], null, null).getApprovalTrends());
    }

    @GetMapping("/knowledge-bases")
    @PreAuthorize("hasAuthority('ANALYTICS_READ') or hasRole('ADMIN')")
    public ResponseEntity<List<ChartsResponseDto.KnowledgeBasePoint>> getKnowledgeBases(
            @RequestParam(required = false) String knowledgeBaseId
    ) {
        Instant now = Instant.now();
        Instant from = now.minus(DEFAULT_PERIOD_DAYS, ChronoUnit.DAYS);
        return ResponseEntity.ok(chartsAnalyticsService.getCharts(from, now, knowledgeBaseId, null).getKnowledgeBases());
    }

    @GetMapping("/vectors")
    @PreAuthorize("hasAuthority('ANALYTICS_READ') or hasRole('ADMIN')")
    public ResponseEntity<List<ChartsResponseDto.FaissIndexPoint>> getVectors(
            @RequestParam(required = false) String knowledgeBaseId
    ) {
        Instant now = Instant.now();
        Instant from = now.minus(DEFAULT_PERIOD_DAYS, ChronoUnit.DAYS);
        return ResponseEntity.ok(chartsAnalyticsService.getCharts(from, now, knowledgeBaseId, null).getFaissAnalytics());
    }

    @GetMapping("/tokens")
    @PreAuthorize("hasAuthority('ANALYTICS_READ') or hasRole('ADMIN')")
    public ResponseEntity<List<ChartsResponseDto.TokenConsumptionPoint>> getTokens(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to
    ) {
        Instant[] period = resolvePeriod(from, to);
        return ResponseEntity.ok(chartsAnalyticsService.getCharts(period[0], period[1], null, null).getTokenConsumption());
    }

    @GetMapping("/services")
    @PreAuthorize("hasAuthority('ANALYTICS_READ') or hasRole('ADMIN')")
    public ResponseEntity<List<ChartsResponseDto.MicroservicePoint>> getServices() {
        Instant now = Instant.now();
        Instant from = now.minus(DEFAULT_PERIOD_DAYS, ChronoUnit.DAYS);
        return ResponseEntity.ok(chartsAnalyticsService.getCharts(from, now, null, null).getMicroservices());
    }

    @GetMapping("/resources")
    @PreAuthorize("hasAuthority('ANALYTICS_READ') or hasRole('ADMIN')")
    public ResponseEntity<ChartsResponseDto.SystemResourcesPoint> getResources() {
        Instant now = Instant.now();
        Instant from = now.minus(DEFAULT_PERIOD_DAYS, ChronoUnit.DAYS);
        return ResponseEntity.ok(chartsAnalyticsService.getCharts(from, now, null, null).getSystemResources());
    }

    private Instant[] resolvePeriod(Instant from, Instant to) {
        Instant now = Instant.now();
        Instant resolvedTo = (to != null) ? to : now;
        Instant resolvedFrom = (from != null) ? from : resolvedTo.minus(DEFAULT_PERIOD_DAYS, ChronoUnit.DAYS);

        if (resolvedFrom.isAfter(resolvedTo)) {
            throw new InvalidEventException("'from' must not be after 'to'");
        }

        long rangeDays = ChronoUnit.DAYS.between(resolvedFrom, resolvedTo);
        if (rangeDays > MAX_RANGE_DAYS) {
            throw new InvalidEventException(
                    "Date range must not exceed " + MAX_RANGE_DAYS + " days");
        }

        return new Instant[]{ resolvedFrom, resolvedTo };
    }
}
