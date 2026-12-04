package com.wifibilling.service;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDDocumentInformation;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.GregorianCalendar;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Draws the A4 PDF receipt a tenant gets when they pay their AirPairy subscription.
 *
 * Layout: Thewton letterhead (logo, contacts) and RECEIPT title with number and date; a green
 * "PAID" status band; Billed to / Payment details columns; the line item (plan, period, amount);
 * a navy Total paid block; notes; a footer saying it is computer-generated. Thewton is not VAT
 * registered and has no TIN, so only the total is shown. Pure and stateless.
 */
public class SubscriptionReceiptPdf {

    /** Everything printed on one receipt. {@code method} is MOBILE_MONEY or WALLET; payerPhone may be null. */
    public record Receipt(Long paymentId, OffsetDateTime paidAt, String tenantName, String tenantEmail, String tenantPhone,
                          String planName, int months, LocalDate periodStart, LocalDate periodEnd, long amount,
                          String method, String payerPhone, String reference, String providerRef) {
        public String number() {
            return "AP-R-" + paidAt.atZoneSameInstant(KAMPALA).getYear() + "-" + String.format("%06d", paymentId);
        }
    }

    static final ZoneId KAMPALA = ZoneId.of("Africa/Kampala");
    private static final DateTimeFormatter LONG_DATE = DateTimeFormatter.ofPattern("d MMMM yyyy", Locale.ENGLISH);
    private static final DateTimeFormatter SHORT_DATE = DateTimeFormatter.ofPattern("d MMM yyyy", Locale.ENGLISH);
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm", Locale.ENGLISH);

    private static final Color NAVY = new Color(0x0B1F3A), BLUE = new Color(0x1D4ED8), INK = new Color(0x0F172A),
            BODY = new Color(0x334155), MUTED = new Color(0x64748B), LINE = new Color(0xE2E8F0), SOFT = new Color(0xF8FAFC),
            GREEN = new Color(0x15803D), GREEN_BG = new Color(0xECFDF3), GREEN_LINE = new Color(0xBBF7D0), WHITE = Color.WHITE;

    private static final String COMPANY = "Thewton Technologies";
    private static final String CONTACTS = "info@thewtontech.com  ·  +256 755 032 436  ·  www.thewtontech.com";

    private static final float W = PDRectangle.A4.getWidth(), H = PDRectangle.A4.getHeight();
    private static final float LEFT = 48, RIGHT = W - 48;

    private final PDFont regular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
    private final PDFont bold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);

    public synchronized byte[] render(Receipt r) {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            info(doc, r);
            try (PDPageContentStream c = new PDPageContentStream(doc, page)) {
                draw(doc, c, r);
            }
            doc.save(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException("Could not build receipt " + r.number(), e);
        }
    }

    private void info(PDDocument doc, Receipt r) {
        PDDocumentInformation info = doc.getDocumentInformation();
        info.setTitle("AirPairy receipt " + r.number());
        info.setAuthor(COMPANY);
        info.setSubject("Subscription payment receipt");
        info.setCreator("AirPairy");
        Calendar created = GregorianCalendar.from(r.paidAt().atZoneSameInstant(KAMPALA));
        created.setTimeZone(TimeZone.getTimeZone(KAMPALA));
        info.setCreationDate(created);
    }

    private void draw(PDDocument doc, PDPageContentStream c, Receipt r) throws IOException {
        var paid = r.paidAt().atZoneSameInstant(KAMPALA);
        String number = r.number();

        // Top and bottom brand bars
        rect(c, 0, H - 6, W, 6, NAVY);
        rect(c, 0, 0, W, 6, NAVY);

        // Letterhead
        float top = 40;
        PDImageXObject logo = logo(doc);
        if (logo != null) c.drawImage(logo, LEFT, y(top + 52), 52, 52);
        float textX = LEFT + (logo != null ? 64 : 0);
        text(c, bold, 15, INK, textX, top + 20, COMPANY);
        text(c, regular, 9.5f, MUTED, textX, top + 35, "AirPairy  ·  WiFi billing platform");
        text(c, regular, 8.5f, MUTED, textX, top + 50, "Kampala, Uganda  \u00b7  +256 755 032 436");
        text(c, regular, 8.5f, MUTED, textX, top + 62, "info@thewtontech.com  \u00b7  www.thewtontech.com");

        spacing(c, 2.5f);
        textRight(c, bold, 26, NAVY, RIGHT, top + 24, "RECEIPT");
        spacing(c, 0);
        textRight(c, bold, 10, INK, RIGHT, top + 44, "No. " + number);
        textRight(c, regular, 9, MUTED, RIGHT, top + 58, "Date paid: " + LONG_DATE.format(paid) + ", " + TIME.format(paid) + " EAT");

        hline(c, LEFT, RIGHT, top + 86, LINE, 1);

        // Status band
        float band = top + 102;
        roundRect(c, LEFT, y(band + 44), RIGHT - LEFT, 44, 8, GREEN_BG, GREEN_LINE);
        roundRect(c, LEFT + 14, y(band + 30), 52, 16, 8, GREEN, null);
        textCentered(c, bold, 8.5f, WHITE, LEFT + 14 + 26, band + 25.5f, "PAID");
        text(c, bold, 10, GREEN, LEFT + 78, band + 19, "Payment received with thanks");
        text(c, regular, 9, BODY, LEFT + 78, band + 32,
                "Your AirPairy subscription is active until " + LONG_DATE.format(r.periodEnd()) + ".");

        // Billed to / Payment details
        float cols = band + 76;
        float right = W / 2 + 12;
        label(c, LEFT, cols, "BILLED TO");
        text(c, bold, 11.5f, INK, LEFT, cols + 18, fit(clean(r.tenantName()), bold, 11.5f, right - LEFT - 30));
        float ly = cols + 33;
        if (present(r.tenantEmail())) { text(c, regular, 9.5f, BODY, LEFT, ly, fit(clean(r.tenantEmail()), regular, 9.5f, right - LEFT - 30)); ly += 14; }
        if (present(r.tenantPhone())) text(c, regular, 9.5f, BODY, LEFT, ly, clean(r.tenantPhone()));

        label(c, right, cols, "PAYMENT DETAILS");
        List<String[]> rows = new ArrayList<>();
        boolean wallet = "WALLET".equalsIgnoreCase(r.method());
        rows.add(new String[]{"Method", wallet ? "AirPairy wallet" : "Mobile money"});
        if (!wallet && present(r.payerPhone())) rows.add(new String[]{"Paid from", maskPhone(r.payerPhone())});
        if (present(r.reference())) rows.add(new String[]{"Reference", clean(r.reference())});
        if (present(r.providerRef())) rows.add(new String[]{"Provider ID", clean(r.providerRef())});
        rows.add(new String[]{"Date", SHORT_DATE.format(paid) + ", " + TIME.format(paid)});
        float ry = cols + 18;
        for (String[] row : rows) {
            text(c, regular, 9, MUTED, right, ry, row[0]);
            textRight(c, bold, 9, INK, RIGHT, ry, fit(row[1], bold, 9, RIGHT - right - 80));
            ry += 15;
        }

        // Line item table
        float table = Math.max(ly, ry) + 26;
        float periodX = LEFT + 270;
        rect(c, LEFT, y(table + 26), RIGHT - LEFT, 26, SOFT);
        hline(c, LEFT, RIGHT, table, LINE, 0.8f);
        hline(c, LEFT, RIGHT, table + 26, LINE, 0.8f);
        labelAt(c, LEFT + 12, table + 16.5f, "DESCRIPTION");
        labelAt(c, periodX, table + 16.5f, "PERIOD");
        spacing(c, 0.8f);
        textRight(c, bold, 7.5f, MUTED, RIGHT - 12, table + 16.5f, "AMOUNT (UGX)");
        spacing(c, 0);

        float row = table + 26;
        String plan = present(r.planName()) ? clean(r.planName()) : "Standard";
        text(c, bold, 10.5f, INK, LEFT + 12, row + 22, fit("AirPairy " + plan + " subscription", bold, 10.5f, periodX - LEFT - 24));
        text(c, regular, 8.5f, MUTED, LEFT + 12, row + 36,
                "WiFi billing platform  ·  " + r.months() + (r.months() == 1 ? " month" : " months"));
        text(c, regular, 9.5f, BODY, periodX, row + 22, SHORT_DATE.format(r.periodStart()) + "  –  " + SHORT_DATE.format(r.periodEnd()));
        textRight(c, bold, 10.5f, INK, RIGHT - 12, row + 22, money(r.amount()));
        hline(c, LEFT, RIGHT, row + 52, LINE, 0.8f);

        // Totals
        float totals = row + 72;
        float tx = RIGHT - 220;
        text(c, regular, 9.5f, MUTED, tx + 14, totals, "Subtotal");
        textRight(c, regular, 9.5f, BODY, RIGHT - 14, totals, money(r.amount()));
        roundRect(c, tx, y(totals + 46), 220, 34, 8, NAVY, null);
        text(c, bold, 10, WHITE, tx + 14, totals + 33.5f, "Total paid");
        textRight(c, bold, 14, WHITE, RIGHT - 14, totals + 34.5f, "UGX " + money(r.amount()));

        // Notes
        float notes = totals + 84;
        label(c, LEFT, notes, "NOTES");
        text(c, bold, 10, INK, LEFT, notes + 18, "Thank you for choosing AirPairy.");
        float ny = notes + 33;
        for (String line : wrap("Please keep this receipt for your records. If you have a question about this payment, "
                + "contact us at info@thewtontech.com or +256 755 032 436 and quote receipt number " + number + ".", regular, 9, RIGHT - LEFT)) {
            text(c, regular, 9, BODY, LEFT, ny, line);
            ny += 13;
        }

        // Footer
        float foot = H - 62;
        hline(c, LEFT, RIGHT, foot, LINE, 0.8f);
        textCentered(c, regular, 8, MUTED, W / 2, foot + 16, "This is a computer-generated receipt and is valid without a signature.");
        textCentered(c, regular, 8, MUTED, W / 2, foot + 29, COMPANY + "  ·  Kampala, Uganda  ·  " + CONTACTS);
    }

    // ---------- drawing helpers (positions are measured from the top of the page) ----------

    private static float y(float fromTop) { return H - fromTop; }

    private void text(PDPageContentStream c, PDFont font, float size, Color color, float x, float top, String s) throws IOException {
        String safe = clean(s);
        if (safe.isEmpty()) return;
        c.beginText();
        c.setFont(font, size);
        c.setNonStrokingColor(color);
        c.newLineAtOffset(x, y(top));
        c.showText(safe);
        c.endText();
    }

    private void textRight(PDPageContentStream c, PDFont font, float size, Color color, float right, float top, String s) throws IOException {
        String safe = clean(s);
        text(c, font, size, color, right - width(safe, font, size) - spacingWidth(safe), top, safe);
    }

    private void textCentered(PDPageContentStream c, PDFont font, float size, Color color, float center, float top, String s) throws IOException {
        String safe = clean(s);
        text(c, font, size, color, center - (width(safe, font, size) + spacingWidth(safe)) / 2, top, safe);
    }

    private float currentSpacing = 0;
    private void spacing(PDPageContentStream c, float value) throws IOException { c.setCharacterSpacing(value); currentSpacing = value; }
    private float spacingWidth(String s) { return currentSpacing * Math.max(0, s.length() - 1); }

    private void label(PDPageContentStream c, float x, float top, String s) throws IOException {
        labelAt(c, x, top, s);
    }

    private void labelAt(PDPageContentStream c, float x, float top, String s) throws IOException {
        spacing(c, 0.8f);
        text(c, bold, 7.5f, MUTED, x, top, s);
        spacing(c, 0);
    }

    private static void rect(PDPageContentStream c, float x, float y, float w, float h, Color fill) throws IOException {
        c.setNonStrokingColor(fill);
        c.addRect(x, y, w, h);
        c.fill();
    }

    private static void hline(PDPageContentStream c, float x1, float x2, float top, Color color, float width) throws IOException {
        c.setStrokingColor(color);
        c.setLineWidth(width);
        c.moveTo(x1, y(top));
        c.lineTo(x2, y(top));
        c.stroke();
    }

    /** Rounded rectangle; {@code y} is the bottom edge in PDF space. */
    private static void roundRect(PDPageContentStream c, float x, float y, float w, float h, float r, Color fill, Color stroke) throws IOException {
        float k = 0.5523f * r;
        c.moveTo(x + r, y);
        c.lineTo(x + w - r, y);
        c.curveTo(x + w - r + k, y, x + w, y + r - k, x + w, y + r);
        c.lineTo(x + w, y + h - r);
        c.curveTo(x + w, y + h - r + k, x + w - r + k, y + h, x + w - r, y + h);
        c.lineTo(x + r, y + h);
        c.curveTo(x + r - k, y + h, x, y + h - r + k, x, y + h - r);
        c.lineTo(x, y + r);
        c.curveTo(x, y + r - k, x + r - k, y, x + r, y);
        c.closePath();
        c.setNonStrokingColor(fill);
        if (stroke != null) {
            c.setStrokingColor(stroke);
            c.setLineWidth(0.8f);
            c.fillAndStroke();
        } else {
            c.fill();
        }
    }

    private static PDImageXObject logo(PDDocument doc) {
        try (InputStream in = SubscriptionReceiptPdf.class.getResourceAsStream("/receipt/thewton-logo.png")) {
            return in == null ? null : PDImageXObject.createFromByteArray(doc, in.readAllBytes(), "thewton-logo");
        } catch (IOException e) {
            return null; // the receipt is still valid without the logo
        }
    }

    // ---------- text helpers ----------

    private static boolean present(String s) { return s != null && !s.isBlank(); }

    private float width(String s, PDFont font, float size) {
        try { return font.getStringWidth(s) / 1000f * size; }
        catch (IOException | IllegalArgumentException e) { return s.length() * size * 0.5f; }
    }

    /** Keeps only characters the built-in fonts can print (names with emoji or other scripts never break the receipt). */
    String clean(String s) {
        if (s == null) return "";
        StringBuilder out = new StringBuilder(s.length());
        s.codePoints().forEach(cp -> {
            String ch = new String(Character.toChars(cp));
            if (Character.isISOControl(cp)) { out.append(' '); return; }
            try { regular.encode(ch); bold.encode(ch); out.append(ch); }
            catch (IOException | IllegalArgumentException ignored) { /* not printable in WinAnsi */ }
        });
        return out.toString().replaceAll(" {3,}", "  ").trim();
    }

    /** Shortens text with an ellipsis so it never runs past {@code max} points. */
    String fit(String s, PDFont font, float size, float max) {
        String safe = clean(s);
        if (width(safe, font, size) <= max) return safe;
        String cut = safe;
        while (!cut.isEmpty() && width(cut + "…", font, size) > max) cut = cut.substring(0, cut.length() - 1);
        return cut.stripTrailing() + "…";
    }

    private List<String> wrap(String s, PDFont font, float size, float max) {
        List<String> lines = new ArrayList<>();
        StringBuilder line = new StringBuilder();
        for (String word : clean(s).split(" ")) {
            String next = line.isEmpty() ? word : line + " " + word;
            if (width(next, font, size) > max && !line.isEmpty()) { lines.add(line.toString()); line = new StringBuilder(word); }
            else line = new StringBuilder(next);
        }
        if (!line.isEmpty()) lines.add(line.toString());
        return lines;
    }

    static String money(long amount) { return String.format(Locale.ENGLISH, "%,d", amount); }

    /** "+256700123456" → "0700 ••• 456": enough for the tenant to recognise their number, not enough to reuse it. */
    static String maskPhone(String phone) {
        String digits = phone.replaceAll("\\D", "");
        if (digits.startsWith("256") && digits.length() == 12) digits = "0" + digits.substring(3);
        if (digits.length() < 7) return "•••";
        return digits.substring(0, 4) + " ••• " + digits.substring(digits.length() - 3);
    }
}
