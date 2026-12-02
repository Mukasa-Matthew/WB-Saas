package com.wifibilling.assistant;

import com.wifibilling.config.SecurityConfig;
import com.wifibilling.repository.TenantRepository;
import com.wifibilling.repository.UserSessionRepository;
import com.wifibilling.security.JwtAuthenticationFilter;
import com.wifibilling.security.JwtService;
import com.wifibilling.security.TenantPrincipal;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Ask AirPairy over HTTP, through the real security filter chain. */
@WebMvcTest(controllers = AssistantController.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class})
class AssistantSecurityWebTest {

    @Autowired MockMvc mvc;
    @MockitoBean JwtService jwtService;
    @MockitoBean UserSessionRepository userSessionRepository;
    @MockitoBean TenantRepository tenantRepository;
    @MockitoBean AssistantService assistant;

    private static final String QUESTION = "{\"messages\":[{\"role\":\"user\",\"text\":\"How were sales today?\"}]}";

    private static UsernamePasswordAuthenticationToken as(long tenantId, String role) {
        TenantPrincipal p = new TenantPrincipal(tenantId, "user" + tenantId + "@example.test", "User", role, false);
        return new UsernamePasswordAuthenticationToken(p, null, List.of(new SimpleGrantedAuthority(role)));
    }

    @Test
    void anonymousRequestsAreRejected() throws Exception {
        mvc.perform(get("/api/assistant/status")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/assistant/chat").contentType(MediaType.APPLICATION_JSON).content(QUESTION))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(assistant);
    }

    @Test
    void thePlatformAdminHasNoBusinessToAskAbout() throws Exception {
        mvc.perform(post("/api/assistant/chat").with(authentication(as(1, "ROLE_SUPERADMIN")))
                        .contentType(MediaType.APPLICATION_JSON).content(QUESTION))
                .andExpect(status().isForbidden());
        verifyNoInteractions(assistant);
    }

    @Test
    void aBusinessOwnerAsksAboutTheirOwnBusiness() throws Exception {
        when(assistant.ask(any(), any())).thenReturn(new AssistantService.Answer("Sales were UGX 40,000.", 29));
        mvc.perform(post("/api/assistant/chat").with(authentication(as(7, "ROLE_ADMIN")))
                        .contentType(MediaType.APPLICATION_JSON).content(QUESTION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply").value("Sales were UGX 40,000."))
                .andExpect(jsonPath("$.remainingToday").value(29));
        verify(assistant).ask(argThat(p -> p.getTenantId() == 7L),
                argThat(turns -> turns.size() == 1 && "user".equals(turns.get(0).role())));
    }
}
