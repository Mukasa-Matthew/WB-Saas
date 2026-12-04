package com.wifibilling.assistant;

import com.anthropic.core.JsonValue;
import com.anthropic.core.ObjectMappers;
import com.anthropic.models.messages.Message;
import com.anthropic.models.messages.MessageCreateParams;
import com.anthropic.models.messages.OutputConfig;
import com.wifibilling.security.TenantPrincipal;
import com.wifibilling.service.ReportingClock;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AssistantServiceTest {

    private final ReportingClock clock = new ReportingClock(ZoneId.of("Africa/Kampala"),
            Clock.fixed(Instant.parse("2026-11-27T09:00:00Z"), ZoneOffset.UTC));
    private final TenantPrincipal owner = new TenantPrincipal(7L, "owner@example.test", "Kampala Hotspot", "ROLE_ADMIN", false);
    private final AssistantTools tools = mock(AssistantTools.class);
    private final FakeClaude claude = new FakeClaude();
    private final AtomicLong nanos = new AtomicLong();

    private AssistantService service(int dailyLimit) {
        return new AssistantService(claude, tools, clock, "claude-opus-5-5", OutputConfig.Effort.MEDIUM,
                dailyLimit, Duration.ofSeconds(25), nanos::get);
    }

    private static List<AssistantService.Turn> ask(String question) {
        return List.of(new AssistantService.Turn("user", question));
    }

    @Test
    void looksUpTheSignedInBusinessThenAnswers() {
        when(tools.run(eq("get_wallet"), any(), any())).thenReturn("{\"available\":125000}");
        claude.reply(toolUse("toolu_1", "get_wallet", "{}"));
        claude.reply(text("You have UGX 125,000 available to withdraw."));

        AssistantService.Answer a = service(30).ask(owner, ask("How much can I withdraw?"));

        assertEquals("You have UGX 125,000 available to withdraw.", a.reply());
        assertEquals(29, a.remainingToday());
        // The tool ran for the signed-in business, chosen by the server, not the model.
        verify(tools).run(eq("get_wallet"), eq(Map.of()), same(owner));
        // The second request carries the tool result back.
        String second = json(claude.requests.get(1).messages());
        assertTrue(second.contains("\"tool_result\""), second);
        assertTrue(second.contains("toolu_1"), second);
        assertTrue(second.contains("125000"), second);
    }

    @Test
    void requestUsesTheConfiguredModelFallbacksAndOnlyTheDeclaredTools() {
        when(tools.definitions()).thenReturn(List.of());
        claude.reply(text("Hello"));
        service(30).ask(owner, ask("Hi"));

        MessageCreateParams p = claude.requests.get(0);
        assertEquals("claude-opus-5-5", p.model().asString());
        assertEquals(JsonValue.from("default"), p._additionalBodyProperties().get("fallbacks"));
        assertEquals(List.of("server-side-fallback-2026-07-01"), p._additionalHeaders().values("anthropic-beta"));
        String system = json(p.system().orElseThrow());
        assertTrue(system.contains("Kampala Hotspot"), system);
        assertTrue(system.contains("2026-11-27"), system);
        assertTrue(system.contains("You answer questions only"), system);
    }

    @Test
    void aBadToolInputGoesBackToClaudeAsAnErrorInsteadOfFailing() {
        when(tools.run(any(), any(), any())).thenThrow(new AssistantTools.ToolInputException("to is before from"));
        claude.reply(toolUse("toolu_9", "get_wallet_statement", "{\"from\":\"2026-11-20\",\"to\":\"2026-11-01\"}"));
        claude.reply(text("Those dates are the wrong way round."));

        assertEquals("Those dates are the wrong way round.", service(30).ask(owner, ask("Statement?")).reply());
        String second = json(claude.requests.get(1).messages());
        assertTrue(second.contains("\"is_error\":true"), second);
        assertTrue(second.contains("to is before from"), second);
    }

    @Test
    void aRefusalGetsAFriendlyReply() {
        claude.reply("{\"id\":\"m\",\"type\":\"message\",\"role\":\"assistant\",\"model\":\"claude-opus-5-5\","
                + "\"content\":[],\"stop_reason\":\"refusal\",\"stop_sequence\":null,"
                + "\"stop_details\":{\"type\":\"refusal\",\"category\":null,\"explanation\":null},"
                + "\"usage\":{\"input_tokens\":3,\"output_tokens\":0}}");
        assertEquals(AssistantService.REFUSAL_REPLY, service(30).ask(owner, ask("something odd")).reply());
    }

    @Test
    void stopsWhenAQuestionNeedsTooManyLookups() {
        when(tools.run(any(), any(), any())).thenReturn("{}");
        for (int i = 0; i < AssistantService.MAX_ROUNDS; i++) claude.reply(toolUse("t" + i, "list_routers", "{}"));
        assertEquals(AssistantService.TOO_MANY_STEPS_REPLY, service(30).ask(owner, ask("Everything?")).reply());
        assertEquals(AssistantService.MAX_ROUNDS, claude.requests.size());
    }

    @Test
    void stopsStartingNewLookupsOnceTheTimeBudgetIsSpent() {
        when(tools.run(any(), any(), any())).thenAnswer(inv -> {
            nanos.addAndGet(Duration.ofSeconds(30).toNanos()); // a slow lookup
            return "{}";
        });
        claude.reply(toolUse("t1", "list_routers", "{}"));
        claude.reply(text("never sent"));
        assertEquals(AssistantService.TOO_MANY_STEPS_REPLY, service(30).ask(owner, ask("Routers?")).reply());
        assertEquals(1, claude.requests.size());
    }

    @Test
    void dailyLimitAndFailedQuestionsDoNotUseItUp() {
        AssistantService s = service(2);
        claude.reply(text("one"));
        s.ask(owner, ask("q1"));

        claude.failNext = true; // the API call fails: this question must not count
        assertThrows(RuntimeException.class, () -> s.ask(owner, ask("q2")));
        assertEquals(1, s.status(owner).remainingToday());

        claude.reply(text("two"));
        assertEquals(0, s.ask(owner, ask("q3")).remainingToday());

        ResponseStatusException e = assertThrows(ResponseStatusException.class, () -> s.ask(owner, ask("q4")));
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, e.getStatusCode());
        // Another business has its own allowance.
        TenantPrincipal other = new TenantPrincipal(8L, "b@example.test", "Other", "ROLE_ADMIN", false);
        assertEquals(2, s.status(other).remainingToday());
    }

    @Test
    void switchedOffWithoutAnApiKey() {
        claude.configured = false;
        ResponseStatusException e = assertThrows(ResponseStatusException.class, () -> service(30).ask(owner, ask("Hi")));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, e.getStatusCode());
        assertFalse(service(30).status(owner).enabled());
    }

    @Test
    void conversationMustAlternateAndEndWithTheOwnersQuestion() {
        assertThrows(ResponseStatusException.class, () -> AssistantService.validated(List.of()));
        assertThrows(ResponseStatusException.class, () -> AssistantService.validated(
                List.of(new AssistantService.Turn("assistant", "hi"))));
        assertThrows(ResponseStatusException.class, () -> AssistantService.validated(List.of(
                new AssistantService.Turn("user", "a"), new AssistantService.Turn("assistant", "b"))));
        assertThrows(ResponseStatusException.class, () -> AssistantService.validated(List.of(
                new AssistantService.Turn("user", "a"), new AssistantService.Turn("user", "b"))));
        assertThrows(ResponseStatusException.class, () -> AssistantService.validated(
                List.of(new AssistantService.Turn("user", "x".repeat(AssistantService.MAX_QUESTION_CHARS + 1)))));
        assertEquals(3, AssistantService.validated(List.of(
                new AssistantService.Turn("user", "a"), new AssistantService.Turn("assistant", "b"),
                new AssistantService.Turn("user", "c"))).size());
    }

    // ---------------------------------------------------------------- helpers

    private static String toolUse(String id, String name, String inputJson) {
        return "{\"id\":\"m\",\"type\":\"message\",\"role\":\"assistant\",\"model\":\"claude-opus-5-5\","
                + "\"content\":[{\"type\":\"tool_use\",\"id\":\"" + id + "\",\"name\":\"" + name + "\",\"input\":" + inputJson + "}],"
                + "\"stop_reason\":\"tool_use\",\"stop_sequence\":null,\"usage\":{\"input_tokens\":10,\"output_tokens\":5}}";
    }

    private static String text(String body) {
        return "{\"id\":\"m\",\"type\":\"message\",\"role\":\"assistant\",\"model\":\"claude-opus-5-5\","
                + "\"content\":[{\"type\":\"text\",\"text\":\"" + body + "\"}],"
                + "\"stop_reason\":\"end_turn\",\"stop_sequence\":null,\"usage\":{\"input_tokens\":10,\"output_tokens\":5}}";
    }

    private static String json(Object value) {
        try {
            return ObjectMappers.jsonMapper().writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    /** Replays canned Messages API responses and records every request. */
    static class FakeClaude implements ClaudeGateway {
        final List<MessageCreateParams> requests = new ArrayList<>();
        final Deque<String> replies = new ArrayDeque<>();
        boolean configured = true;
        boolean failNext;

        void reply(String messageJson) { replies.add(messageJson); }

        @Override public boolean configured() { return configured; }

        @Override
        public Message create(MessageCreateParams params) {
            requests.add(params);
            if (failNext) {
                failNext = false;
                throw new IllegalStateException("network down");
            }
            try {
                return ObjectMappers.jsonMapper().readValue(replies.removeFirst(), Message.class);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }
    }

    @org.junit.jupiter.api.Test
    void promptIntroducesPairy() {
        org.junit.jupiter.api.Assertions.assertTrue(AssistantService.SYSTEM_PROMPT.contains("You are \"Pairy\""));
        org.junit.jupiter.api.Assertions.assertFalse(AssistantService.SYSTEM_PROMPT.contains("Ask AirPairy"));
    }
}
