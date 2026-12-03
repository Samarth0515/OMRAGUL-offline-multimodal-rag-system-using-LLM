package com.omragul.identity.service.security;

import com.omragul.identity.entity.user.User;
import io.jsonwebtoken.Claims;

import java.util.Collection;
import java.util.UUID;

public interface JwtService {

    String generateAccessToken(User user);

    String generateAccessToken(User user, Collection<String> permissions);

    String generateAccessToken(User user, Collection<String> permissions, String selectedRole);

    String generateAccessToken(User user, Collection<String> roles, Collection<String> permissions, String selectedRole);

    Claims extractClaims(String token);

    UUID extractUserId(String token);

    boolean isTokenValid(String token);
}
