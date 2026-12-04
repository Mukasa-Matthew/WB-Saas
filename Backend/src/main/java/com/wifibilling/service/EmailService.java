package com.wifibilling.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.util.List;
import java.util.Map;

/**
 * Transactional email via Brevo (formerly Sendinblue) HTTP API.
 * If no API key is configured the email content is logged instead — keeps local
 * development usable without a mail account while never pretending to send.
 */
@Slf4j
@Service
public class EmailService {

    private final RestTemplate rest;

    /** A file sent with an email (e.g. a PDF receipt). */
    public record Attachment(String name, byte[] content) {}

    public EmailService() { this(new RestTemplate()); }

    EmailService(RestTemplate rest) { this.rest = rest; }

    @Value("${brevo.api-key:}")
    private String apiKey;
    @Value("${brevo.sender-email:no-reply@airpairy.com}")
    private String senderEmail;
    @Value("${brevo.sender-name:AirPairy}")
    private String senderName;

    public boolean configured() { return apiKey != null && !apiKey.isBlank(); }

    public void send(String toEmail, String subject, String htmlContent) {
        send(toEmail, subject, htmlContent, List.of());
    }

    /** Sends an email with files attached (Brevo takes them base64-encoded with their file names). */
    public void send(String toEmail, String subject, String htmlContent, List<Attachment> attachments) {
        if (!configured()) {
            log.warn("Email not sent — BREVO_API_KEY not configured. To={} Subject={}", toEmail, subject);
            return;
        }
        try {
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            headers.set("api-key", apiKey);
            Map<String, Object> payload = new java.util.LinkedHashMap<>();
            payload.put("sender", Map.of("email", senderEmail, "name", senderName));
            payload.put("to", List.of(Map.of("email", toEmail)));
            payload.put("subject", subject);
            payload.put("htmlContent", htmlContent);
            if (attachments != null && !attachments.isEmpty()) {
                payload.put("attachment", attachments.stream()
                        .map(a -> Map.of("name", a.name(), "content", java.util.Base64.getEncoder().encodeToString(a.content())))
                        .toList());
            }
            rest.postForEntity("https://api.brevo.com/v3/smtp/email",
                    new HttpEntity<>(payload, headers), String.class);
        } catch (Exception e) {
            // Never leak the API key; callers decide whether email failure is fatal.
            log.error("Brevo send failed for {}: {}", toEmail, e.getMessage());
            throw new EmailDeliveryException("Could not deliver email");
        }
    }

    public static class EmailDeliveryException extends RuntimeException {
        public EmailDeliveryException(String message) { super(message); }
    }
}
