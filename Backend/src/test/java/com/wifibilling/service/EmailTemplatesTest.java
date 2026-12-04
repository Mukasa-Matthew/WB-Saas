package com.wifibilling.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class EmailTemplatesTest {

    private final EmailTemplates templates = new EmailTemplates();

    @Test
    void codeEmailShowsTheCodeExpiryAndPreviewLine() {
        String html = templates.otpEmail("Zone8 WiFi", "482913", 10, "Enter it on the sign-in page.");
        assertTrue(html.contains(">482913<"), "code shown on its own");
        assertTrue(html.contains("10 minutes"));
        assertTrue(html.contains("Enter it on the sign-in page."));
        assertTrue(html.contains("display:none"), "hidden preview line for the inbox list");
        assertTrue(html.contains("Your sign-in code is 482913"), "preview line carries the code");
    }

    @Test
    void namesAndTextAreEscaped() {
        String html = templates.tenantWelcomeEmail("<script>x</script> & Co", "a@b.test", "Temp\"Pw<1>", "https://app.example.test/login?a=1&b=2");
        assertFalse(html.contains("<script>x</script>"));
        assertTrue(html.contains("&lt;script&gt;x&lt;/script&gt; &amp; Co"));
        assertTrue(html.contains("Temp&quot;Pw&lt;1&gt;"));
        assertTrue(html.contains("href=\"https://app.example.test/login?a=1&amp;b=2\""));
    }

    @Test
    void buttonWorksInOutlookAndEverywhereElse() {
        String html = templates.tenantWelcomeEmail("Zone8", "a@b.test", "pw", "https://app.airpairy.com/login");
        assertTrue(html.contains("v:roundrect"), "VML button for Outlook");
        assertTrue(html.contains("xmlns:v=\"urn:schemas-microsoft-com:vml\""));
        assertTrue(html.contains(">Sign in to AirPairy<"));
    }

    @Test
    void everyEmailHasTheBrandHeaderAndSignedFooter() {
        for (String html : new String[]{
                templates.otpEmail("Zone8", "1", 5, "x"),
                templates.passwordResetEmail("Zone8", "1", 5),
                templates.tenantWelcomeEmail("Zone8", "a@b.test", "pw", "https://x.test"),
                templates.schoolItAccountEmail("Amina", "Synergy Institute", "a@b.test", "pw", "https://x.test"),
                templates.shell("Router Offline Notice", "<p>Body</p>", "")}) {
            assertTrue(html.contains(EmailTemplates.MARK_URL), "brand mark in the header");
            assertTrue(html.contains(">AirPairy<"), "product name in the header");
            assertTrue(html.contains(EmailTemplates.THEWTON_LOGO_URL), "Thewton logo in the footer");
            assertTrue(html.contains("Thewton Technologies"));
            assertTrue(html.contains("max-width:600px"));
            assertTrue(html.contains("<meta name=\"viewport\""));
        }
    }

    @Test
    void shellKeepsCallerHtmlAndTitle() {
        String html = templates.shell("Subscription payment confirmed", "<p id=\"receipt\">Paid</p>", "");
        assertTrue(html.contains("<p id=\"receipt\">Paid</p>"));
        assertTrue(html.contains(">Subscription payment confirmed<"));
    }

    @Test
    void credentialsAreShownAsDetailsRows() {
        String html = templates.schoolItAccountEmail("Amina", "Synergy Institute", "it@synergy.test", "Tmp-123", "https://schools.example.test");
        assertTrue(html.contains(">it@synergy.test<"));
        assertTrue(html.contains(">Tmp-123<"));
        assertTrue(html.contains("Synergy Institute"));
        assertTrue(html.contains(">Open the school dashboard<"));
    }
}
