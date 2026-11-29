package com.omragul.identity.service.rbac;

import com.omragul.identity.dto.request.rbac.PromoteRoleRequestDto;
import com.omragul.identity.dto.response.rbac.RoleResponseDto;
import com.omragul.identity.dto.response.user.UserResponseDto;
import com.omragul.identity.entity.rbac.Role;
import com.omragul.identity.entity.rbac.UserRole;
import com.omragul.identity.entity.user.User;
import com.omragul.identity.enums.RoleType;
import com.omragul.identity.exception.IdentityException;
import com.omragul.identity.exception.NotAuthorizedException;
import com.omragul.identity.exception.ResourceNotFoundException;
import com.omragul.identity.mapper.RoleMapper;
import com.omragul.identity.mapper.UserMapper;
import com.omragul.identity.repository.RoleRepository;
import com.omragul.identity.repository.UserRepository;
import com.omragul.identity.repository.UserRoleRepository;
import com.omragul.identity.repository.UserSessionRepository;
import com.omragul.identity.service.security.RefreshTokenService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class UserRoleServiceImpl implements UserRoleService {

    private final UserRoleRepository userRoleRepository;
    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final RoleMapper roleMapper;
    private final UserMapper userMapper;
    private final RefreshTokenService refreshTokenService;
    private final UserSessionRepository userSessionRepository;

    @Override
    @Transactional
    public void assignRole(
            UUID userId,
            UUID roleId,
            UUID assignedBy
    ) {

        // 1. Check user
        User user = userRepository
                .findByUserIdAndIsDeletedFalse(userId)
                .orElseThrow(() ->
                        new ResourceNotFoundException(
                                "User not found with id: " + userId
                        )
                );

        // 2. Check role
        Role role = roleRepository
                .findById(roleId)
                .orElseThrow(() ->
                        new ResourceNotFoundException(
                                "Role not found with id: " + roleId
                        )
                );

        // 3. Prevent duplicate role assignment
        if (userRoleRepository
                .existsByUserUserIdAndRoleRoleId(userId, roleId)) {

            throw new IdentityException(
                    "Role is already assigned to this user"
            );
        }

        // 4. Create user-role mapping
        UserRole userRole = UserRole.builder()
                .user(user)
                .role(role)
                .assignedBy(assignedBy)
                .build();

        userRoleRepository.save(userRole);
    }

    @Override
    @Transactional
    public void revokeRole(
            UUID userId,
            UUID roleId
    ) {

        // 1. Check user
        userRepository
                .findByUserIdAndIsDeletedFalse(userId)
                .orElseThrow(() ->
                        new ResourceNotFoundException(
                                "User not found with id: " + userId
                        )
                );

        // 2. Check whether role is assigned
        if (!userRoleRepository
                .existsByUserUserIdAndRoleRoleId(userId, roleId)) {

            throw new ResourceNotFoundException(
                    "Role is not assigned to this user"
            );
        }

        // 3. Remove mapping
        userRoleRepository
                .deleteByUserUserIdAndRoleRoleId(
                        userId,
                        roleId
                );
    }

    @Override
    @Transactional(readOnly = true)
    public List<RoleResponseDto> getUserRoles(
            UUID userId
    ) {

        // 1. Check user
        userRepository
                .findByUserIdAndIsDeletedFalse(userId)
                .orElseThrow(() ->
                        new ResourceNotFoundException(
                                "User not found with id: " + userId
                        )
                );

        // 2. Get roles
        return userRoleRepository
                .findByUserUserId(userId)
                .stream()
                .map(UserRole::getRole)
                .map(roleMapper::toResponseDto)
                .toList();
    }

    @Override
    @Transactional
    public UserResponseDto promoteUserRole(
            UUID targetUserId,
            PromoteRoleRequestDto request,
            UUID adminUserId
    ) {
        if (adminUserId == null) {
            throw new NotAuthorizedException("Administrator authorization is required for role promotion");
        }
        if (adminUserId.equals(targetUserId)) {
            throw new IdentityException("Self-promotion or modifying own role is strictly prohibited");
        }

        User targetUser = userRepository
                .findByUserIdAndIsDeletedFalse(targetUserId)
                .orElseThrow(() ->
                        new ResourceNotFoundException(
                                "User not found with id: " + targetUserId
                        )
                );

        if (request == null || request.getTargetRole() == null || request.getTargetRole().isBlank()) {
            throw new IdentityException("Target role must be specified");
        }

        String targetRoleStr = request.getTargetRole().trim().toUpperCase().replace("ROLE_", "");
        if (!targetRoleStr.equals("CONTROLLER") && !targetRoleStr.equals("ADMIN")) {
            throw new IdentityException("Invalid target role: " + targetRoleStr + ". Allowed target roles are CONTROLLER or ADMIN");
        }

        // Determine current roles
        List<UserRole> existingRoles = userRoleRepository.findByUserUserId(targetUserId);
        boolean isCurrentAdmin = existingRoles.stream().anyMatch(ur -> ur.getRole() != null && ur.getRole().getRoleName() == RoleType.ADMIN);
        boolean isCurrentController = existingRoles.stream().anyMatch(ur -> ur.getRole() != null && ur.getRole().getRoleName() == RoleType.CONTROLLER);

        if (isCurrentAdmin) {
            throw new IdentityException("User is already ADMIN and cannot be promoted further");
        }

        if (isCurrentController && targetRoleStr.equals("CONTROLLER")) {
            throw new IdentityException("User is already a CONTROLLER");
        }

        // Target role entity
        RoleType targetRoleType = RoleType.valueOf(targetRoleStr);
        Role targetRoleEntity = roleRepository.findByRoleName(targetRoleType)
                .orElseThrow(() -> new ResourceNotFoundException("Role entity not found: " + targetRoleStr));

        // 1. Transactionally update role mapping
        userRoleRepository.deleteByUserUserId(targetUserId);
        UserRole newMapping = UserRole.builder()
                .user(targetUser)
                .role(targetRoleEntity)
                .assignedBy(adminUserId)
                .build();
        userRoleRepository.save(newMapping);

        // 2. Invalidate stale sessions & tokens for target user
        refreshTokenService.revokeAllUserTokens(targetUserId);
        var activeSessions = userSessionRepository.findByUserUserIdAndActiveTrue(targetUserId);
        for (var s : activeSessions) {
            s.setActive(false);
            s.setLogoutTime(Instant.now());
            s.setSessionStatus("ROLE_PROMOTED_REVOKED");
            userSessionRepository.save(s);
        }

        // 3. Record audit trail
        String auditReason = request.getReason() != null && !request.getReason().isBlank()
                ? request.getReason().trim()
                : "Administrative promotion";
        var auditSession = com.omragul.identity.entity.audit.UserSession.builder()
                .user(targetUser)
                .jwtId(UUID.randomUUID().toString())
                .selectedRole(targetRoleStr)
                .sessionStatus("ROLE_PROMOTED")
                .deviceName(auditReason.length() > 250 ? auditReason.substring(0, 250) : auditReason)
                .active(false)
                .loginTime(Instant.now())
                .logoutTime(Instant.now())
                .build();
        userSessionRepository.save(auditSession);

        // 4. Return updated response
        UserResponseDto dto = userMapper.toResponseDto(targetUser);
        dto.setRoles(List.of(targetRoleStr));
        dto.setAccountLocked(Boolean.TRUE.equals(targetUser.getAccountLocked()) || targetUser.getStatus() == com.omragul.identity.enums.UserStatus.LOCKED);
        dto.setLastLoginAt(targetUser.getLastLoginAt());
        dto.setLastLogoutAt(targetUser.getLastLogoutAt());
        dto.setCreatedAt(targetUser.getCreatedAt());
        return dto;
    }
}