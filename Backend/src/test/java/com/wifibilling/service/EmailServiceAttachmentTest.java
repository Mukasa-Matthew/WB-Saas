package com.wifibilling.service;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestTemplate;

import java.util.Base64;
import java.util.List;

import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class EmailServiceAttachmentTest {

    @Test
    void attachmentsGoToBrevoAsBase64WithTheirFileName() {
        RestTemplate rest = new RestTemplate();
        MockRestServiceServer brevo = MockRestServiceServer.bindTo(rest).build();
        EmailService email = new EmailService(rest);
        ReflectionTestUtils.setField(email, "apiKey", "test-key");
        ReflectionTestUtils.setField(email, "senderEmail", "no-reply@airpairy.com");
        ReflectionTestUtils.setField(email, "senderName", "AirPairy");
        byte[] pdf = "%PDF-1.7 test".getBytes();

        brevo.expect(requestTo("https://api.brevo.com/v3/smtp/email"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("api-key", "test-key"))
                .andExpect(jsonPath("$.to[0].email").value("trent@example.com"))
                .andExpect(jsonPath("$.attachment[0].name").value("AirPairy-receipt-AP-R-2026-000077.pdf"))
                .andExpect(jsonPath("$.attachment[0].content").value(Base64.getEncoder().encodeToString(pdf)))
                .andRespond(withSuccess("{\"messageId\":\"x\"}", MediaType.APPLICATION_JSON));

        email.send("trent@example.com", "Your AirPairy receipt", "<p>hi</p>",
                List.of(new EmailService.Attachment("AirPairy-receipt-AP-R-2026-000077.pdf", pdf)));
        brevo.verify();
    }

    @Test
    void plainEmailsCarryNoAttachmentField() {
        RestTemplate rest = new RestTemplate();
        MockRestServiceServer brevo = MockRestServiceServer.bindTo(rest).build();
        EmailService email = new EmailService(rest);
        ReflectionTestUtils.setField(email, "apiKey", "test-key");
        ReflectionTestUtils.setField(email, "senderEmail", "no-reply@airpairy.com");
        ReflectionTestUtils.setField(email, "senderName", "AirPairy");
        brevo.expect(requestTo("https://api.brevo.com/v3/smtp/email"))
                .andExpect(jsonPath("$.attachment").doesNotExist())
                .andRespond(withSuccess("{}", MediaType.APPLICATION_JSON));
        email.send("a@b.test", "s", "<p>x</p>");
        brevo.verify();
    }
}
