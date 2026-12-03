package com.omragul.processing.client.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;
import java.util.Map;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonIgnoreProperties(ignoreUnknown = true)
public class SpeechResponseDto {
    private String text;
    private String language;
    private Double duration;

    @JsonProperty("has_speech")
    private Boolean hasSpeech;

    @JsonProperty("chunk_count")
    private Integer chunkCount;

    private List<Map<String, Object>> segments;
}
