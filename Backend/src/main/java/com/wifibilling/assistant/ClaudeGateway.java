package com.wifibilling.assistant;

import com.anthropic.models.messages.Message;
import com.anthropic.models.messages.MessageCreateParams;

/** One Claude API call. An interface so tests can answer with canned replies. */
public interface ClaudeGateway {

    /** False when no API key is configured: the assistant is then switched off. */
    boolean configured();

    Message create(MessageCreateParams params);
}
