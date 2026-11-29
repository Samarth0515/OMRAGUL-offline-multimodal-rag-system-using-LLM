package com.omragul.analytics.service;

import com.omragul.analytics.dto.response.ChartsResponseDto;

import java.time.Instant;

public interface ChartsAnalyticsService {

    ChartsResponseDto getCharts(Instant from, Instant to, String knowledgeBaseId, String modality);
}
