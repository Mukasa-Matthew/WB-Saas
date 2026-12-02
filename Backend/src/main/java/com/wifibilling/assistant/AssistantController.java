package com.wifibilling.assistant;

import com.wifibilling.security.TenantPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** Ask AirPairy: business owners ask questions about their own business. Read-only. */
@RestController
@RequestMapping("/api/assistant")
@RequiredArgsConstructor
public class AssistantController {

    private final AssistantService assistant;

    public record ChatRequest(List<AssistantService.Turn> messages) {}

    @GetMapping("/status")
    public AssistantService.Status status(@AuthenticationPrincipal TenantPrincipal p) {
        return assistant.status(p);
    }

    @PostMapping("/chat")
    public AssistantService.Answer chat(@AuthenticationPrincipal TenantPrincipal p, @RequestBody ChatRequest body) {
        return assistant.ask(p, body == null ? null : body.messages());
    }
}
