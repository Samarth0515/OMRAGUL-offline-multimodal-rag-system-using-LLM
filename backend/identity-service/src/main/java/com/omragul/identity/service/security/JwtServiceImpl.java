package com.omragul.identity.service.security;

import com.omragul.identity.entity.rbac.UserRole;
import com.omragul.identity.entity.user.User;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jws;
import io.jsonwebtoken.Jwts;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.ResourceLoader;
import org.springframework.stereotype.Service;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.interfaces.RSAKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Date;
import java.util.List;
import java.util.UUID;

@Service
public class JwtServiceImpl implements JwtService {

    private static final String PRIVATE_KEY_PROPERTY = "identity.jwt.private-key";
    private static final String PUBLIC_KEY_PROPERTY = "identity.jwt.public-key";
    private static final String PRIVATE_KEY_ENV = "IDENTITY_JWT_PRIVATE_KEY_PATH";
    private static final String PUBLIC_KEY_ENV = "IDENTITY_JWT_PUBLIC_KEY_PATH";

    private static final String PKCS8_PRIVATE_HEADER = "-----BEGIN PRIVATE KEY-----";
    private static final String PKCS8_PRIVATE_FOOTER = "-----END PRIVATE KEY-----";
    private static final String PKCS1_PRIVATE_HEADER = "-----BEGIN RSA PRIVATE KEY-----";
    private static final String X509_PUBLIC_HEADER = "-----BEGIN PUBLIC KEY-----";
    private static final String X509_PUBLIC_FOOTER = "-----END PUBLIC KEY-----";

    private final PrivateKey privateKey;
    private final PublicKey publicKey;
    private final long expirationMinutes;
    private final String issuer;

    @Autowired
    public JwtServiceImpl(
            ResourceLoader resourceLoader,
            @Value("${identity.jwt.private-key}") String privateKeyLocation,
            @Value("${identity.jwt.public-key}") String publicKeyLocation,
            @Value("${identity.jwt.expiration-minutes}") long expirationMinutes,
            @Value("${identity.jwt.issuer}") String issuer
    ) {
        this(
                resolveResource(resourceLoader, privateKeyLocation, "private", PRIVATE_KEY_PROPERTY, PRIVATE_KEY_ENV),
                resolveResource(resourceLoader, publicKeyLocation, "public", PUBLIC_KEY_PROPERTY, PUBLIC_KEY_ENV),
                expirationMinutes,
                issuer
        );
    }

    public JwtServiceImpl(
            Resource privateKeyResource,
            Resource publicKeyResource,
            long expirationMinutes,
            String issuer
    ) {
        if (expirationMinutes <= 0) {
            throw new IllegalStateException("identity.jwt.expiration-minutes must be greater than 0");
        }
        if (issuer == null || issuer.isBlank()) {
            throw new IllegalStateException("identity.jwt.issuer must not be blank");
        }
        this.privateKey = loadPrivateKey(privateKeyResource);
        this.publicKey = loadPublicKey(publicKeyResource);
        validateKeyPairMatch(this.privateKey, this.publicKey);
        this.expirationMinutes = expirationMinutes;
        this.issuer = issuer;
    }

    @Override
    public String generateAccessToken(User user) {
        java.util.Set<String> permissions = new java.util.HashSet<>();
        if (user.getUserRoles() != null) {
            for (UserRole userRole : user.getUserRoles()) {
                if (userRole.getRole() != null && userRole.getRole().getRolePermissions() != null) {
                    try {
                        for (var rp : userRole.getRole().getRolePermissions()) {
                            if (rp.getPermission() != null && rp.getPermission().getPermissionName() != null) {
                                permissions.add(rp.getPermission().getPermissionName().name());
                            }
                        }
                    } catch (Exception ignored) {
                        // Lazy loading exception if outside transaction
                    }
                }
            }
        }
        return generateAccessToken(user, permissions);
    }

    @Override
    public String generateAccessToken(User user, java.util.Collection<String> permissions) {
        return generateAccessToken(user, permissions, null);
    }

    @Override
    public String generateAccessToken(User user, java.util.Collection<String> permissions, String selectedRole) {
        List<String> roles = user.getUserRoles() == null ? List.of() : user.getUserRoles()
                .stream()
                .map(UserRole::getRole)
                .filter(java.util.Objects::nonNull)
                .map(role -> role.getRoleName().name())
                .toList();

        return generateAccessToken(user, roles, permissions, selectedRole);
    }

    @Override
    public String generateAccessToken(User user, java.util.Collection<String> roles, java.util.Collection<String> permissions, String selectedRole) {
        Instant now = Instant.now();

        Instant expiration = now.plus(
                expirationMinutes,
                ChronoUnit.MINUTES
        );

        List<String> rolesList = roles == null ? List.of() : roles.stream()
                .filter(java.util.Objects::nonNull)
                .map(r -> r.toUpperCase().replace("ROLE_", ""))
                .distinct()
                .toList();

        List<String> permsList = permissions == null ? List.of() : new java.util.ArrayList<>(permissions);

        var builder = Jwts.builder()
                .subject(user.getUserId().toString())
                .issuer(issuer)
                .claim("username", user.getUsername())
                .claim("email", user.getEmail())
                .claim("roles", rolesList)
                .claim("permissions", permsList)
                .issuedAt(Date.from(now))
                .expiration(Date.from(expiration));

        if (selectedRole != null && !selectedRole.isBlank()) {
            builder.claim("selected_role", selectedRole.toUpperCase().replace("ROLE_", ""));
        }

        return builder
                .signWith(privateKey, Jwts.SIG.RS256)
                .compact();
    }

    @Override
    public Claims extractClaims(String token) {

        Jws<Claims> claimsJws = Jwts.parser()
                .verifyWith(publicKey)
                .requireIssuer(issuer)
                .build()
                .parseSignedClaims(token);

        return claimsJws.getPayload();
    }

    @Override
    public UUID extractUserId(String token) {

        String subject = extractClaims(token)
                .getSubject();

        return UUID.fromString(subject);
    }

    @Override
    public boolean isTokenValid(String token) {

        try {
            extractClaims(token);
            return true;

        } catch (Exception exception) {
            return false;
        }
    }

    private static Resource resolveResource(
            ResourceLoader resourceLoader,
            String location,
            String keyLabel,
            String propertyName,
            String envVarName
    ) {
        if (location == null || location.isBlank()) {
            throw new IllegalStateException(
                    "RSA " + keyLabel + " key location is not configured. Set "
                            + propertyName + " (or " + envVarName + ")."
            );
        }

        String trimmed = location.trim();
        if (trimmed.startsWith("classpath:") || trimmed.startsWith("file:")) {
            return resourceLoader.getResource(trimmed);
        }

        // Allow bare filesystem paths (e.g. /run/secrets/... or secrets/certs/...) in addition to file:/classpath: URIs.
        Path fsPath = Path.of(trimmed);
        if (Files.isRegularFile(fsPath)) {
            return new FileSystemResource(fsPath);
        }

        Resource resource = resourceLoader.getResource(trimmed);
        if (resource.exists()) {
            return resource;
        }

        if (fsPath.isAbsolute() || trimmed.contains("/") || trimmed.contains("\\")) {
            return new FileSystemResource(fsPath);
        }

        return resource;
    }

    private PrivateKey loadPrivateKey(Resource resource) {

        try {
            byte[] decodedKey = readPemBytes(
                    resource,
                    "private",
                    PKCS8_PRIVATE_HEADER,
                    PKCS8_PRIVATE_FOOTER,
                    PRIVATE_KEY_PROPERTY,
                    PRIVATE_KEY_ENV
            );

            PKCS8EncodedKeySpec keySpec = new PKCS8EncodedKeySpec(decodedKey);
            KeyFactory keyFactory = KeyFactory.getInstance("RSA");
            return keyFactory.generatePrivate(keySpec);

        } catch (IllegalStateException exception) {
            throw exception;
        } catch (Exception exception) {
            String description = resource != null ? resource.getDescription() : "null";
            throw new IllegalStateException(
                    "Failed to load RSA private key from " + description,
                    exception
            );
        }
    }

    private PublicKey loadPublicKey(Resource resource) {

        try {
            byte[] decodedKey = readPemBytes(
                    resource,
                    "public",
                    X509_PUBLIC_HEADER,
                    X509_PUBLIC_FOOTER,
                    PUBLIC_KEY_PROPERTY,
                    PUBLIC_KEY_ENV
            );

            X509EncodedKeySpec keySpec = new X509EncodedKeySpec(decodedKey);
            KeyFactory keyFactory = KeyFactory.getInstance("RSA");
            return keyFactory.generatePublic(keySpec);

        } catch (IllegalStateException exception) {
            throw exception;
        } catch (Exception exception) {
            String description = resource != null ? resource.getDescription() : "null";
            throw new IllegalStateException(
                    "Failed to load RSA public key from " + description,
                    exception
            );
        }
    }

    private byte[] readPemBytes(
            Resource resource,
            String keyLabel,
            String expectedHeader,
            String expectedFooter,
            String propertyName,
            String envVarName
    ) throws Exception {
        if (resource == null || !resource.exists()) {
            String description = resource != null ? resource.getDescription() : "null";
            throw new IllegalStateException(
                    "RSA " + keyLabel + " key resource not found: " + description
                            + ". Configure " + propertyName + " (or environment variable " + envVarName
                            + ") to point to an existing PEM file (e.g. file:/run/secrets/... or classpath:certs/...)."
            );
        }

        String key;
        try (InputStream inputStream = resource.getInputStream()) {
            key = new String(inputStream.readAllBytes(), StandardCharsets.UTF_8);
        }

        if (key.isBlank()) {
            throw new IllegalStateException(
                    "RSA " + keyLabel + " key resource is empty: " + resource.getDescription()
            );
        }

        if ("private".equals(keyLabel) && key.contains(PKCS1_PRIVATE_HEADER)) {
            throw new IllegalStateException(
                    "Unsupported PKCS#1 RSA private key format in " + resource.getDescription()
                            + ". Convert it to PKCS#8 (" + PKCS8_PRIVATE_HEADER + ")."
            );
        }

        if (!key.contains(expectedHeader) || !key.contains(expectedFooter)) {
            throw new IllegalStateException(
                    "Invalid PEM format for RSA " + keyLabel + " key in " + resource.getDescription()
                            + "; expected " + expectedHeader
            );
        }

        String normalized = key
                .replace(expectedHeader, "")
                .replace(expectedFooter, "")
                .replaceAll("\\s+", "");

        return Base64.getDecoder().decode(normalized);
    }

    private static void validateKeyPairMatch(PrivateKey privateKey, PublicKey publicKey) {
        if (privateKey instanceof RSAKey rsaPrivate && publicKey instanceof RSAKey rsaPublic) {
            if (!rsaPrivate.getModulus().equals(rsaPublic.getModulus())) {
                throw new IllegalStateException(
                        "Configured RSA private key and public key do not form a matching key pair"
                );
            }
        }
    }
}
