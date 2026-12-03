package com.omragul.gateway.config;

import com.omragul.gateway.security.JwtAccessDeniedHandler;
import com.omragul.gateway.security.JwtAuthenticationEntryPoint;
import com.omragul.gateway.security.JwtAuthenticationFilter;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

/**
 * Spring Security configuration for the API Gateway.
 * Configures stateless JWT authentication, CORS, and role-based access control.
 */
@Configuration
@EnableWebSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final JwtAuthenticationEntryPoint jwtAuthenticationEntryPoint;
    private final JwtAccessDeniedHandler jwtAccessDeniedHandler;
    private final GatewayProperties gatewayProperties;

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .csrf(csrf -> csrf.disable())
                .headers(headers -> headers.frameOptions(frame -> frame.sameOrigin()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint(jwtAuthenticationEntryPoint)
                        .accessDeniedHandler(jwtAccessDeniedHandler)
                )
                .authorizeHttpRequests(auth -> auth
                        // Preflight requests
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        // Gateway liveness/readiness
                        .requestMatchers(HttpMethod.GET, "/health").permitAll()
                        // Public authentication routes (aligned with Identity Service)
                        .requestMatchers(HttpMethod.POST,
                                "/api/v1/auth/signup",
                                "/api/v1/auth/login",
                                "/api/v1/auth/refresh"
                        ).permitAll()

                        // Admin-only operations: user governance, role promotion, evidence approval
                        .requestMatchers("/api/v1/users/**", "/api/v1/users").hasRole("ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/v1/documents/pending-approvals").hasRole("ADMIN")
                        .requestMatchers(HttpMethod.POST, "/api/v1/documents/*/approval").hasRole("ADMIN")
                        .requestMatchers(HttpMethod.POST, "/api/v1/documents/*/reject").hasRole("ADMIN")

                        // Controller & Admin operations: analytics telemetry, processing pipeline, KB & document mutation
                        .requestMatchers("/api/analytics/**").hasAnyRole("CONTROLLER", "ADMIN")
                        .requestMatchers("/api/v1/processing/**").hasAnyRole("CONTROLLER", "ADMIN")
                        .requestMatchers(HttpMethod.POST, "/api/v1/documents/upload", "/api/v1/documents").hasAnyRole("CONTROLLER", "ADMIN")
                        .requestMatchers(HttpMethod.PUT, "/api/v1/documents/**").hasAnyRole("CONTROLLER", "ADMIN")
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/documents/**").hasAnyRole("CONTROLLER", "ADMIN")
                        .requestMatchers(HttpMethod.POST, "/knowledge-bases", "/api/v1/knowledge-bases").hasAnyRole("CONTROLLER", "ADMIN")
                        .requestMatchers(HttpMethod.PUT, "/knowledge-bases/**", "/api/v1/knowledge-bases/**").hasAnyRole("CONTROLLER", "ADMIN")
                        .requestMatchers(HttpMethod.PATCH, "/knowledge-bases/**", "/api/v1/knowledge-bases/**").hasAnyRole("CONTROLLER", "ADMIN")
                        .requestMatchers(HttpMethod.DELETE, "/knowledge-bases/**", "/api/v1/knowledge-bases/**").hasAnyRole("CONTROLLER", "ADMIN")

                        // Accessible authenticated operations for User, Controller, and Admin
                        .requestMatchers(HttpMethod.GET, "/knowledge-bases", "/knowledge-bases/**", "/api/v1/knowledge-bases/**").hasAnyRole("USER", "CONTROLLER", "ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/v1/documents", "/api/v1/documents/**").hasAnyRole("USER", "CONTROLLER", "ADMIN")
                        .requestMatchers("/api/v1/rag/**").hasAnyRole("USER", "CONTROLLER", "ADMIN")
                        .requestMatchers("/api/v1/agent/**").hasAnyRole("USER", "CONTROLLER", "ADMIN")
                        .requestMatchers("/api/v1/conversations", "/api/v1/conversations/**").hasAnyRole("USER", "CONTROLLER", "ADMIN")
                        .requestMatchers("/api/notifications/**").hasAnyRole("USER", "CONTROLLER", "ADMIN")
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/logout", "/api/v1/auth/logout-all").authenticated()

                        // All other APIs require a valid JWT
                        .anyRequest().authenticated()
                )
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOrigins(List.of(gatewayProperties.getCors().getAllowedOrigin()));
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS", "HEAD"));
        configuration.setAllowedHeaders(List.of("*"));
        configuration.setAllowCredentials(true);
        configuration.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }
}
