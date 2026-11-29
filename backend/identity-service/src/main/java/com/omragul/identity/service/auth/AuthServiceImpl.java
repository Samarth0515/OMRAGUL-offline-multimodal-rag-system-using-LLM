package com.omragul.identity.service.auth;

import com.omragul.identity.dto.request.auth.LoginRequestDto;
import com.omragul.identity.dto.request.auth.SignupRequestDto;
import com.omragul.identity.dto.response.auth.LoginResponseDto;
import com.omragul.identity.dto.response.auth.SignupResponseDto;
import com.omragul.identity.dto.response.auth.TokenResponseDto;
import com.omragul.identity.dto.response.user.UserResponseDto;
import com.omragul.identity.entity.auth.RefreshToken;
import com.omragul.identity.entity.rbac.Role;
import com.omragul.identity.entity.rbac.UserRole;
import com.omragul.identity.entity.user.User;
import com.omragul.identity.enums.RoleType;
import com.omragul.identity.enums.UserStatus;
import com.omragul.identity.exception.IdentityException;
import com.omragul.identity.exception.UserAlreadyExistsException;
import com.omragul.identity.exception.UserLockedException;
import com.omragul.identity.mapper.UserMapper;
import com.omragul.identity.repository.RoleRepository;
import com.omragul.identity.repository.UserRoleRepository;
import com.omragul.identity.service.security.JwtService;
import com.omragul.identity.service.security.LoginAttemptService;
import com.omragul.identity.service.security.PasswordService;
import com.omragul.identity.service.security.RefreshTokenService;
import com.omragul.identity.service.user.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AuthServiceImpl implements AuthService {

    private final UserService userService;
    private final PasswordService passwordService;
    private final UserMapper userMapper;
    private final JwtService jwtService;
    private final RefreshTokenService refreshTokenService;
    private final LoginAttemptService loginAttemptService;

    private final UserRoleRepository userRoleRepository;
    private final RoleRepository roleRepository;
    private final com.omragul.identity.repository.UserRepository userRepository;
    private final com.omragul.identity.repository.UserSessionRepository userSessionRepository;
    private final com.omragul.identity.repository.RefreshTokenRepository refreshTokenRepository;
    private final com.omragul.identity.service.security.RbacAuthorizationService rbacAuthorizationService;

    @Value("${identity.jwt.expiration-minutes}")
    private long jwtExpirationMinutes;

    @Override
    @Transactional
    public SignupResponseDto signup(SignupRequestDto request) {

        // 1. Check whether username already exists
        if (userService.existsByUsername(request.getUsername())) {
            throw new UserAlreadyExistsException(
                    "Username already exists: " + request.getUsername()
            );
        }

        // 2. Check whether email already exists
        if (userService.existsByEmail(request.getEmail())) {
            throw new UserAlreadyExistsException(
                    "Email already exists: " + request.getEmail()
            );
        }

        // 3. Hash password
        String passwordHash =
                passwordService.hashPassword(request.getPassword());

        // 4. Create user + profile
        User user = userService.createUser(
                request.getUsername(),
                request.getEmail(),
                passwordHash,
                request.getProfile()
        );

        // 5. Assign default USER role
        Role userRole = roleRepository
                .findByRoleName(RoleType.USER)
                .orElseThrow(() ->
                        new IdentityException(
                                "Default USER role not found"
                        )
                );

        UserRole userRoleMapping = UserRole.builder()
                .user(user)
                .role(userRole)
                .assignedBy(null)
                .build();

        userRoleRepository.save(userRoleMapping);

        // 6. Convert user entity to response
        UserResponseDto userResponse =
                userMapper.toResponseDto(user);

        return new SignupResponseDto(
                "User registered successfully",
                userResponse
        );
    }

    @Override
    @Transactional
    public LoginResponseDto login(LoginRequestDto request) {

        User user;

        // 1. Find user by username or email
        if (request.getIdentifier().contains("@")) {

            user = userService.getUserEntityByEmail(
                    request.getIdentifier()
            );

        } else {

            user = userService.getUserEntityByUsername(
                    request.getIdentifier()
            );
        }

        // 2. Check whether account is locked
        if (Boolean.TRUE.equals(user.getAccountLocked())
                || user.getStatus() == UserStatus.LOCKED) {

            throw new UserLockedException(
                    "User account is locked"
            );
        }

        // 3. Check account status
        if (user.getStatus() != UserStatus.ACTIVE) {

            throw new IdentityException(
                    "User account is not active"
            );
        }

        // 4. Verify password
        boolean passwordMatches = passwordService.matches(
                request.getPassword(),
                user.getPasswordHash()
        );

        if (!passwordMatches) {

            loginAttemptService.recordFailedLoginAttempt(
                    user.getUserId()
            );

            throw new IdentityException(
                    "Invalid username/email or password"
            );
        }

        Instant loginNow = Instant.now();
        user.setFailedLoginAttempts(0);
        user.setLastLoginAt(loginNow);
        user = userRepository.save(user);

        // 5. Determine active role and validate role selection if provided
        java.util.List<UserRole> assignedRoles = userRoleRepository.findByUserUserId(user.getUserId());
        String selectedRole;
        if (request.getSelectedRole() != null && !request.getSelectedRole().isBlank()) {
            selectedRole = request.getSelectedRole().trim().toUpperCase().replace("ROLE_", "");
            String roleToCheck = selectedRole;
            boolean hasAuthority = assignedRoles.stream()
                    .filter(ur -> ur.getRole() != null && ur.getRole().getRoleName() != null)
                    .anyMatch(ur -> ur.getRole().getRoleName().name().equalsIgnoreCase(roleToCheck));
            if (!hasAuthority) {
                throw new com.omragul.identity.exception.NotAuthorizedException("Not authorized");
            }
        } else {
            if (!assignedRoles.isEmpty() && assignedRoles.get(0).getRole() != null) {
                selectedRole = assignedRoles.get(0).getRole().getRoleName().name();
            } else {
                selectedRole = "USER";
            }
        }

        // 6. Record active session (login timestamp already saved by loginAttemptService.recordSuccessfulLogin)
        com.omragul.identity.entity.audit.UserSession session = com.omragul.identity.entity.audit.UserSession.builder()
                .user(user)
                .jwtId(UUID.randomUUID().toString())
                .selectedRole(selectedRole)
                .sessionStatus("ACTIVE")
                .active(true)
                .loginTime(Instant.now())
                .build();
        userSessionRepository.save(session);

        // 7. Generate access token with permissions and selectedRole
        java.util.Set<String> permissions = rbacAuthorizationService.getUserPermissions(user.getUserId());
        String accessToken =
                jwtService.generateAccessToken(user, permissions, selectedRole);

        // 8. Generate refresh token
        String refreshToken =
                refreshTokenService.createToken(
                        user.getUserId(),
                        null,
                        null,
                        null
                );

        // 9. Map user to response DTO with roles and timestamps
        UserResponseDto userResponse =
                userMapper.toResponseDto(user);
        userResponse.setAccountLocked(Boolean.TRUE.equals(user.getAccountLocked()) || user.getStatus() == UserStatus.LOCKED);
        userResponse.setLastLoginAt(user.getLastLoginAt());
        userResponse.setLastLogoutAt(user.getLastLogoutAt());
        userResponse.setCreatedAt(user.getCreatedAt());
        userResponse.setRoles(assignedRoles.stream()
                .filter(ur -> ur.getRole() != null && ur.getRole().getRoleName() != null)
                .map(ur -> ur.getRole().getRoleName().name())
                .distinct()
                .toList());

        // 10. Build login response
        return new LoginResponseDto(
                accessToken,
                refreshToken,
                "Bearer",
                jwtExpirationMinutes * 60L,
                userResponse
        );
    }

    @Override
    @Transactional
    public TokenResponseDto refreshAccessToken(String refreshToken) {

        // <----Refresh token rotation--->//
        // 1.Validate the refresh token
        RefreshToken storedRefreshToken = refreshTokenService.validateToken(refreshToken);

        // 2.Get the user associated with the refresh token
        User user = storedRefreshToken.getUser();

        // 3.Generate new JWT access token with permissions
        java.util.Set<String> permissions = rbacAuthorizationService.getUserPermissions(user.getUserId());
        String accessToken = jwtService.generateAccessToken(user, permissions);

        // 4.Revoke the old refresh token
        refreshTokenService.revokeToken(refreshToken);

        // 5.Generate a new refresh token
        String newRefreshToken =
                refreshTokenService.createToken(
                        user.getUserId(),
                        storedRefreshToken.getDeviceName(),
                        storedRefreshToken.getIpAddress(),
                        storedRefreshToken.getUserAgent()
                );

        // 6.Return both new tokens
        return new TokenResponseDto(
                accessToken,
                newRefreshToken,
                "Bearer",
                jwtExpirationMinutes * 60L
        );
    }

    @Override
    @Transactional
    public void logout(String refreshToken) {
        if (refreshToken != null && !refreshToken.isBlank()) {
            try {
                RefreshToken storedToken = refreshTokenService.validateToken(refreshToken);
                if (storedToken != null && storedToken.getUser() != null) {
                    User user = storedToken.getUser();
                    user.setLastLogoutAt(Instant.now());
                    userRepository.save(user);

                    var activeSessions = userSessionRepository.findByUserUserIdAndActiveTrue(user.getUserId());
                    for (var s : activeSessions) {
                        s.setActive(false);
                        s.setLogoutTime(Instant.now());
                        s.setSessionStatus("TERMINATED");
                        userSessionRepository.save(s);
                    }
                }
            } catch (Exception e) {
                // If token was already expired or revoked, try to find user by token hash to record logout
                try {
                    java.security.MessageDigest digest = java.security.MessageDigest.getInstance("SHA-256");
                    byte[] hash = digest.digest(refreshToken.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    String tokenHash = java.util.HexFormat.of().formatHex(hash);
                    var optToken = refreshTokenRepository.findByTokenHash(tokenHash);
                    if (optToken.isPresent() && optToken.get().getUser() != null) {
                        User user = optToken.get().getUser();
                        user.setLastLogoutAt(Instant.now());
                        userRepository.save(user);
                    }
                } catch (Exception ignored) {
                }
            }
            try {
                refreshTokenService.revokeToken(refreshToken);
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    @Transactional
    public void logoutAll(UUID userId) {
        try {
            userRepository.findById(userId).ifPresent(u -> {
                u.setLastLogoutAt(Instant.now());
                userRepository.save(u);
            });
            var activeSessions = userSessionRepository.findByUserUserIdAndActiveTrue(userId);
            for (var s : activeSessions) {
                s.setActive(false);
                s.setLogoutTime(Instant.now());
                s.setSessionStatus("TERMINATED");
                userSessionRepository.save(s);
            }
        } catch (Exception ignored) {
        }
        refreshTokenService.revokeAllUserTokens(userId);
    }
}