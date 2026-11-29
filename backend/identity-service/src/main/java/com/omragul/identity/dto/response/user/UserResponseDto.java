package com.omragul.identity.dto.response.user;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.omragul.identity.enums.UserStatus;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class UserResponseDto {

    private UUID userId;

    private String username;

    private String email;

    private UserStatus status;

    private Boolean emailVerified;

    private Boolean accountLocked;

    private java.util.List<String> roles;

    private java.time.Instant lastLoginAt;

    private java.time.Instant lastLogoutAt;

    private java.time.Instant createdAt;

    private UserProfileResponseDto profile;

    @JsonProperty("id")
    public UUID getId() {
        return userId;
    }

    @JsonProperty("full_name")
    public String getFullName() {
        if (profile != null) {
            String fn = profile.getFirstName() != null ? profile.getFirstName() : "";
            String ln = profile.getLastName() != null ? profile.getLastName() : "";
            String full = (fn + " " + ln).trim();
            if (!full.isEmpty()) return full;
        }
        return username;
    }
}