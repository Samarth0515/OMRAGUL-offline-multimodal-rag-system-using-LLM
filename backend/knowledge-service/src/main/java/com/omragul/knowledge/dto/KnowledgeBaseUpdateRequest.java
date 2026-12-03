package com.omragul.knowledge.dto;

import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class KnowledgeBaseUpdateRequest {

    @Size(max = 150, message = "Name must not exceed 150 characters")
    private String name;

    private String description;

    private String visibility;

    private String slug;

    private String status;
}
