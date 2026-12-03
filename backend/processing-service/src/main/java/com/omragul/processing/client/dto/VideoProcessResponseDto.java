package com.omragul.processing.client.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;
import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonIgnoreProperties(ignoreUnknown = true)
public class VideoProcessResponseDto {

    @JsonProperty("document_id")
    private String documentId;

    private String filename;

    @JsonProperty("combined_text")
    private String combinedText;

    @JsonProperty("chunk_texts")
    private List<String> chunkTexts;

    @JsonProperty("frames_extracted")
    private Integer framesExtracted;

    @JsonProperty("scenes_detected")
    private Integer scenesDetected;

    @JsonProperty("has_audio")
    private Boolean hasAudio;

    @JsonProperty("audio_language")
    private String audioLanguage;

    @JsonProperty("vision_status")
    private String visionStatus;

    @JsonProperty("overall_status")
    private String overallStatus;

    @JsonProperty("processing_duration_seconds")
    private Double processingDurationSeconds;

    private Map<String, Object> metadata;
}
