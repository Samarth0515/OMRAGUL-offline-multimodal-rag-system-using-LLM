package com.omragul.identity.dto.request.rbac;

import com.fasterxml.jackson.annotation.JsonAlias;
import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PromoteRoleRequestDto {

    @NotBlank(message = "Target role is required")
    @JsonAlias({"target_role", "targetRole"})
    private String targetRole;

    private String reason;
}
