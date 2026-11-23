package com.omragul.identity.service.security;

import com.omragul.identity.entity.rbac.Role;
import com.omragul.identity.entity.rbac.UserRole;
import com.omragul.identity.entity.user.User;
import com.omragul.identity.enums.RoleType;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.core.io.FileSystemResource;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JwtServiceImplTest {

    private static final String ISSUER = "http://localhost:8080";

    @TempDir
    Path tempDir;

    @Test
    void loadsFileResourcesAndGeneratesVerifiableRs256Jwt() throws Exception {
        KeyPair keyPair = generateRsaKeyPair();
        Path privateKeyPath = writePem(tempDir.resolve("private_key.pem"), "PRIVATE KEY", keyPair.getPrivate().getEncoded());
        Path publicKeyPath = writePem(tempDir.resolve("public_key.pem"), "PUBLIC KEY", keyPair.getPublic().getEncoded());

        JwtServiceImpl jwtService = new JwtServiceImpl(
                new DefaultResourceLoader(),
                privateKeyPath.toUri().toString(),
                publicKeyPath.toUri().toString(),
                15,
                ISSUER
        );

        UUID userId = UUID.randomUUID();
        User user = buildTestUser(userId, "alice", "alice@example.com", RoleType.USER);

        String token = jwtService.generateAccessToken(user);

        assertThat(jwtService.isTokenValid(token)).isTrue();
        assertThat(jwtService.extractUserId(token)).isEqualTo(userId);

        Claims claims = jwtService.extractClaims(token);
        assertThat(claims.getIssuer()).isEqualTo(ISSUER);
        assertThat(claims.get("username", String.class)).isEqualTo("alice");
        assertThat(claims.get("email", String.class)).isEqualTo("alice@example.com");
        assertThat(claims.get("roles", List.class)).containsExactly("USER");
        assertThat(claims.get("permissions", List.class)).isNotNull();

        String tokenWithPerms = jwtService.generateAccessToken(user, List.of("ANALYTICS_READ"));
        Claims permsClaims = jwtService.extractClaims(tokenWithPerms);
        assertThat(permsClaims.get("permissions", List.class)).containsExactly("ANALYTICS_READ");

        // Independently verify using the same X.509 public key parsing logic used by downstream services.
        PublicKey parsedPublicKey = KeyFactory.getInstance("RSA")
                .generatePublic(new X509EncodedKeySpec(keyPair.getPublic().getEncoded()));
        Claims downstreamClaims = Jwts.parser()
                .verifyWith(parsedPublicKey)
                .requireIssuer(ISSUER)
                .build()
                .parseSignedClaims(token)
                .getPayload();
        assertThat(downstreamClaims.getSubject()).isEqualTo(userId.toString());
    }

    @Test
    void loadsBareFilesystemPathsWithoutFilePrefix() throws Exception {
        KeyPair keyPair = generateRsaKeyPair();
        Path privateKeyPath = writePem(tempDir.resolve("bare_private.pem"), "PRIVATE KEY", keyPair.getPrivate().getEncoded());
        Path publicKeyPath = writePem(tempDir.resolve("bare_public.pem"), "PUBLIC KEY", keyPair.getPublic().getEncoded());

        JwtServiceImpl jwtService = new JwtServiceImpl(
                new DefaultResourceLoader(),
                privateKeyPath.toString(),
                publicKeyPath.toString(),
                15,
                ISSUER
        );

        User user = buildTestUser(UUID.randomUUID(), "bob", "bob@example.com", RoleType.ADMIN);
        String token = jwtService.generateAccessToken(user);
        assertThat(jwtService.isTokenValid(token)).isTrue();
    }

    @Test
    void failsWithActionableErrorWhenPrivateKeyIsMissing() throws Exception {
        KeyPair keyPair = generateRsaKeyPair();
        Path missingPrivateKeyPath = tempDir.resolve("missing_private_key.pem");
        Path publicKeyPath = writePem(tempDir.resolve("public_key.pem"), "PUBLIC KEY", keyPair.getPublic().getEncoded());

        assertThatThrownBy(() -> new JwtServiceImpl(
                new DefaultResourceLoader(),
                missingPrivateKeyPath.toUri().toString(),
                publicKeyPath.toUri().toString(),
                15,
                ISSUER
        ))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("RSA private key resource not found")
                .hasMessageContaining("IDENTITY_JWT_PRIVATE_KEY_PATH");
    }

    @Test
    void failsWithActionableErrorWhenPublicKeyIsMissing() throws Exception {
        KeyPair keyPair = generateRsaKeyPair();
        Path privateKeyPath = writePem(tempDir.resolve("private_key.pem"), "PRIVATE KEY", keyPair.getPrivate().getEncoded());
        Path missingPublicKeyPath = tempDir.resolve("missing_public_key.pem");

        assertThatThrownBy(() -> new JwtServiceImpl(
                new FileSystemResource(privateKeyPath),
                new FileSystemResource(missingPublicKeyPath),
                15,
                ISSUER
        ))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("RSA public key resource not found")
                .hasMessageContaining("IDENTITY_JWT_PUBLIC_KEY_PATH");
    }

    @Test
    void failsClearlyOnPkcs1PrivateKeyFormat() throws Exception {
        KeyPair keyPair = generateRsaKeyPair();
        Path pkcs1Path = tempDir.resolve("pkcs1_private.pem");
        Files.writeString(pkcs1Path, "-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----\n", StandardCharsets.UTF_8);
        Path publicKeyPath = writePem(tempDir.resolve("public_key.pem"), "PUBLIC KEY", keyPair.getPublic().getEncoded());

        assertThatThrownBy(() -> new JwtServiceImpl(
                new FileSystemResource(pkcs1Path),
                new FileSystemResource(publicKeyPath),
                15,
                ISSUER
        ))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("PKCS#8");
    }

    @Test
    void failsFastWhenPrivateAndPublicKeysDoNotMatch() throws Exception {
        KeyPair keyPairA = generateRsaKeyPair();
        KeyPair keyPairB = generateRsaKeyPair();
        Path privateKeyPath = writePem(tempDir.resolve("private_a.pem"), "PRIVATE KEY", keyPairA.getPrivate().getEncoded());
        Path publicKeyPath = writePem(tempDir.resolve("public_b.pem"), "PUBLIC KEY", keyPairB.getPublic().getEncoded());

        assertThatThrownBy(() -> new JwtServiceImpl(
                new FileSystemResource(privateKeyPath),
                new FileSystemResource(publicKeyPath),
                15,
                ISSUER
        ))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("do not form a matching key pair");
    }

    private static KeyPair generateRsaKeyPair() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        return generator.generateKeyPair();
    }

    private static Path writePem(Path path, String type, byte[] encoded) throws Exception {
        String base64 = Base64.getMimeEncoder(64, "\n".getBytes(StandardCharsets.UTF_8))
                .encodeToString(encoded);
        String pem = "-----BEGIN " + type + "-----\n" + base64 + "\n-----END " + type + "-----\n";
        Files.writeString(path, pem, StandardCharsets.UTF_8);
        return path;
    }

    private static User buildTestUser(UUID userId, String username, String email, RoleType roleType) {
        Role role = Role.builder()
                .roleId(UUID.randomUUID())
                .roleName(roleType)
                .build();
        User user = User.builder()
                .userId(userId)
                .username(username)
                .email(email)
                .passwordHash("hashed")
                .build();
        UserRole userRole = UserRole.builder()
                .userRoleId(UUID.randomUUID())
                .user(user)
                .role(role)
                .build();
        user.setUserRoles(Set.of(userRole));
        return user;
    }
}
