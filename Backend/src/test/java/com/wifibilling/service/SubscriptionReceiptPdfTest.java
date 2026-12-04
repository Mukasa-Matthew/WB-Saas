package com.wifibilling.service;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;

import static org.junit.jupiter.api.Assertions.*;

class SubscriptionReceiptPdfTest {

    private final SubscriptionReceiptPdf pdf = new SubscriptionReceiptPdf();

    private SubscriptionReceiptPdf.Receipt receipt(String tenantName, String method, String payerPhone) {
        return new SubscriptionReceiptPdf.Receipt(
                77L, OffsetDateTime.of(2026, 12, 4, 16, 20, 0, 0, ZoneOffset.UTC),
                tenantName, "trent@example.com", "+256700000001",
                "Standard", 1, LocalDate.of(2026, 12, 4), LocalDate.of(2027, 1, 4),
                50_000L, method, payerPhone, "SUB-REF-123", "MP-998877");
    }

    private static String text(byte[] bytes) throws Exception {
        try (PDDocument doc = Loader.loadPDF(bytes)) {
            return new PDFTextStripper().getText(doc);
        }
    }

    @Test
    void receiptNumberIsStableAndReadable() {
        assertEquals("AP-R-2026-000077", receipt("Trent Hotspot", "MOBILE_MONEY", "+256700000002").number());
    }

    @Test
    void mobileMoneyReceiptHasEverythingTheTenantNeedsOnOneA4Page() throws Exception {
        byte[] bytes = pdf.render(receipt("Trent Hotspot", "MOBILE_MONEY", "+256700000002"));
        assertEquals("%PDF", new String(bytes, 0, 4));
        try (PDDocument doc = Loader.loadPDF(bytes)) {
            assertEquals(1, doc.getNumberOfPages());
            assertEquals(PDRectangle.A4.getWidth(), doc.getPage(0).getMediaBox().getWidth(), 0.5);
        }
        String t = text(bytes);
        for (String expected : new String[]{
                "RECEIPT", "AP-R-2026-000077", "PAID", "4 December 2026",
                "Thewton Technologies", "info@thewtontech.com", "+256 755 032 436",
                "Trent Hotspot", "trent@example.com",
                "AirPairy Standard subscription", "1 month", "4 Dec 2026", "4 Jan 2027",
                "50,000", "UGX 50,000", "Mobile money", "SUB-REF-123", "MP-998877",
                "active until 4 January 2027", "computer-generated"}) {
            assertTrue(t.contains(expected), "receipt should contain: " + expected + "\n---\n" + t);
        }
    }

    @Test
    void payerPhoneIsPartlyHidden() throws Exception {
        String t = text(pdf.render(receipt("Trent Hotspot", "MOBILE_MONEY", "+256700123456")));
        assertFalse(t.contains("700123456"), "full payer number must not be printed");
        assertTrue(t.contains("0700") && t.contains("456"), "start and end of the number help the tenant recognise it");
    }

    @Test
    void walletPaymentSaysWalletAndShowsNoPhone() throws Exception {
        String t = text(pdf.render(receipt("Trent Hotspot", "WALLET", null)));
        assertTrue(t.contains("AirPairy wallet"));
        assertFalse(t.contains("Paid from"));
    }

    @Test
    void unusualCharactersAndVeryLongNamesNeverBreakTheReceipt() throws Exception {
        String odd = "Café Ünïcode 📶 无线 Hotspot";
        String t = text(pdf.render(receipt(odd, "MOBILE_MONEY", "+256700000002")));
        assertTrue(t.contains("Café"), "Latin accents survive");
        assertTrue(t.contains("Hotspot"));

        String longName = "The Very Long Name Of A Hotspot Business That Keeps Going ".repeat(4);
        byte[] bytes = pdf.render(receipt(longName, "MOBILE_MONEY", "+256700000002"));
        try (PDDocument doc = Loader.loadPDF(bytes)) { assertEquals(1, doc.getNumberOfPages()); }
        assertTrue(text(bytes).contains("…"), "long names are shortened, not run off the page");
    }
}
