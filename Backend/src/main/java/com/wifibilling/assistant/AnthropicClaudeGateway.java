package com.wifibilling.assistant;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.models.messages.Message;
import com.anthropic.models.messages.MessageCreateParams;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * Talks to the Claude API with the key in {@code ANTHROPIC_API_KEY} (Backend/.env on the
 * server). Without a key the assistant reports itself switched off instead of failing.
 */
@Component
public class AnthropicClaudeGateway implements ClaudeGateway {

    private final AnthropicClient client;

    public AnthropicClaudeGateway(@Value("${assistant.api-key:}") String apiKey,
                                  @Value("${assistant.request-timeout-seconds:40}") long timeoutSeconds) {
        this.client = apiKey == null || apiKey.isBlank() ? null : AnthropicOkHttpClient.builder()
                .apiKey(apiKey)
                // One request must finish well inside nginx's 60 s proxy timeout.
                .timeout(Duration.ofSeconds(timeoutSeconds))
                .maxRetries(1)
                .build();
    }

    @Override
    public boolean configured() {
        return client != null;
    }

    @Override
    public Message create(MessageCreateParams params) {
        if (client == null) throw new IllegalStateException("The assistant has no API key configured");
        return client.messages().create(params);
    }
}
