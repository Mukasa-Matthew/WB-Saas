package com.wifibilling.service;

import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * AirPairy's transactional emails, all built on one layout:
 * a navy header band with the AirPairy mark, a white card (eyebrow, title, greeting, message,
 * then optional code box, details, button, steps and notice), a sign-off, and a footer signed by
 * Thewton Technologies.
 *
 * Email-client safe: tables and inline styles only, a hidden preview line for the inbox list,
 * a VML button for Outlook, and images hosted on app.airpairy.com. All text is HTML-escaped
 * here; only {@link #shell}'s body is caller-supplied HTML.
 */
@Component
public class EmailTemplates {

    public static final String MARK_URL = "https://app.airpairy.com/logos/wifi-mail-mark.png";
    public static final String THEWTON_LOGO_URL = "https://app.airpairy.com/logos/thewton-logo.png";

    static final String NAVY = "#0B1F3A", BLUE = "#1D4ED8", INK = "#0F172A", BODY = "#334155",
            MUTED = "#64748B", FAINT = "#94A3B8", LINE = "#E2E8F0", CANVAS = "#F1F4F8";
    private static final String FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
    private static final String MONO = "'SFMono-Regular',Menlo,Consolas,'Courier New',monospace";

    /** Frames caller-built HTML (router alerts, receipts) in the AirPairy layout. */
    public String shell(String title, String body, String accent) {
        return new Mail("Notification", title, title).raw(body).html();
    }

    public String otpEmail(String businessName, String code, int minutes, String context) {
        return new Mail("Security", "Your sign-in code", "Your sign-in code is " + code)
                .greeting(businessName)
                .text("Use this code to continue. It expires in " + minutes + " minutes.")
                .code("Sign-in code", code)
                .text(context)
                .notice("If you didn't try to sign in, you can ignore this email. Nothing happens without the code, but consider changing your password.")
                .html();
    }

    public String passwordResetEmail(String businessName, String code, int minutes) {
        return new Mail("Security", "Reset your password", "Your password reset code is " + code)
                .greeting(businessName)
                .text("We received a request to reset the password for your AirPairy account. Enter this code to choose a new one. It expires in " + minutes + " minutes.")
                .code("Reset code", code)
                .notice("If you didn't ask to reset your password, ignore this email. Your password stays the same.")
                .html();
    }

    public String tenantWelcomeEmail(String businessName, String email, String temporaryPassword, String loginUrl) {
        return new Mail("Welcome", "Your AirPairy account is ready", "Your AirPairy business account is ready. Sign in with the temporary password inside.")
                .greeting(businessName)
                .text("Welcome to AirPairy. Your business account has been created, so you can start selling WiFi packages, managing routers and tracking payments.")
                .detail("Sign-in email", email)
                .detail("Temporary password", temporaryPassword)
                .button("Sign in to AirPairy", loginUrl)
                .steps("Getting started", List.of(
                        "Sign in with the email and temporary password above.",
                        "Choose your own password when asked.",
                        "Add your router and create your first WiFi packages."))
                .notice("Keep this email private: anyone with the temporary password can sign in until you change it.")
                .html();
    }

    /** Thanks the tenant for a subscription payment; the PDF receipt travels as an attachment. */
    public String subscriptionReceiptEmail(String businessName, String planName, long amount, String receiptNumber,
                                           java.time.LocalDate activeUntil) {
        String until = activeUntil.format(java.time.format.DateTimeFormatter.ofPattern("d MMMM yyyy", java.util.Locale.ENGLISH));
        return new Mail("Billing", "Payment received. Thank you!", "We received UGX " + String.format(java.util.Locale.ENGLISH, "%,d", amount)
                + ". Your receipt " + receiptNumber + " is attached.")
                .greeting(businessName)
                .text("We've received your AirPairy subscription payment. Your receipt is attached to this email as a PDF; keep it for your records.")
                .detail("Receipt number", receiptNumber)
                .detail("Plan", planName)
                .detail("Amount paid", "UGX " + String.format(java.util.Locale.ENGLISH, "%,d", amount))
                .detail("Active until", until)
                .text("Your hotspot keeps selling WiFi and collecting payments without interruption.")
                .notice("Questions about this payment? Contact us at info@thewtontech.com and quote the receipt number.")
                .html();
    }

    /** Sent to a school's IT person when their identity dashboard account is created or reset. */
    public String schoolItAccountEmail(String fullName, String schoolName, String email, String temporaryPassword, String dashboardUrl) {
        return new Mail("School WiFi", "Your school WiFi dashboard account", "You can now manage " + schoolName + "'s WiFi users.")
                .greeting(fullName)
                .text("You can now manage " + schoolName + "'s students, staff and visitor passes for the school WiFi. Sign in with the temporary details below.")
                .detail("School", schoolName)
                .detail("Sign-in email", email)
                .detail("Temporary password", temporaryPassword)
                .button("Open the school dashboard", dashboardUrl)
                .notice("The first time you sign in you will choose a new password and set up an authenticator app.")
                .html();
    }

    /** One email's content; every value is escaped when the HTML is built (except {@link #raw}). */
    static final class Mail {
        private final String eyebrow, title, preview;
        private String name;
        private final List<String> blocks = new ArrayList<>();

        Mail(String eyebrow, String title, String preview) { this.eyebrow = eyebrow; this.title = title; this.preview = preview; }

        Mail greeting(String value) { name = value; return this; }

        Mail text(String value) {
            if (value != null && !value.isBlank())
                blocks.add("<p style=\"margin:0 0 20px;font-size:15px;line-height:1.65;color:" + BODY + "\">" + e(value) + "</p>");
            return this;
        }

        Mail raw(String html) {
            blocks.add("<div style=\"font-size:15px;line-height:1.65;color:" + BODY + "\">" + (html == null ? "" : html) + "</div>");
            return this;
        }

        Mail code(String label, String code) {
            blocks.add("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin:4px 0 24px\"><tr>"
                    + "<td align=\"center\" bgcolor=\"#EFF6FF\" style=\"background:#EFF6FF;border:1px solid #BFDBFE;border-radius:14px;padding:22px 12px\">"
                    + "<div style=\"font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:" + BLUE + ";margin:0 0 10px\">" + e(label) + "</div>"
                    + "<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr><td style=\"font-family:" + MONO + ";font-size:34px;font-weight:700;letter-spacing:.3em;color:" + INK + ";padding-left:.3em\">" + e(code) + "</td></tr></table>"
                    + "</td></tr></table>");
            return this;
        }

        private final Map<String, String> details = new LinkedHashMap<>();
        Mail detail(String label, String value) {
            if (details.isEmpty()) blocks.add("\u0000details");
            details.put(label, value);
            return this;
        }

        Mail button(String label, String href) {
            String url = e(href), text = e(label);
            blocks.add("<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin:4px 0 26px\"><tr><td>"
                    + "<!--[if mso]><v:roundrect xmlns:v=\"urn:schemas-microsoft-com:vml\" href=\"" + url + "\" style=\"height:48px;v-text-anchor:middle;width:280px\" arcsize=\"20%\" stroke=\"f\" fillcolor=\"" + BLUE + "\">"
                    + "<w:anchorlock/><center style=\"color:#FFFFFF;font-family:Arial,sans-serif;font-size:15px;font-weight:bold\">" + text + "</center></v:roundrect><![endif]-->"
                    + "<!--[if !mso]><!-- --><a href=\"" + url + "\" target=\"_blank\" rel=\"noopener\" style=\"display:inline-block;background:" + BLUE + ";color:#FFFFFF;"
                    + "font-family:" + FONT + ";font-size:15px;font-weight:700;line-height:48px;padding:0 28px;border-radius:10px;text-decoration:none\">" + text + "</a><!--<![endif]-->"
                    + "</td></tr></table>");
            return this;
        }

        Mail steps(String heading, List<String> items) {
            var html = new StringBuilder("<div style=\"font-size:14px;font-weight:700;color:" + INK + ";margin:0 0 12px\">" + e(heading) + "</div>"
                    + "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin:0 0 22px\">");
            for (int i = 0; i < items.size(); i++) {
                html.append("<tr><td valign=\"top\" width=\"38\" style=\"padding:0 0 12px\">")
                        .append("<div style=\"width:26px;height:26px;border-radius:13px;background:").append(NAVY)
                        .append(";color:#FFFFFF;font-size:13px;font-weight:700;line-height:26px;text-align:center\">").append(i + 1).append("</div></td>")
                        .append("<td valign=\"top\" style=\"padding:3px 0 12px;font-size:14px;line-height:1.55;color:").append(BODY).append("\">")
                        .append(e(items.get(i))).append("</td></tr>");
            }
            blocks.add(html.append("</table>").toString());
            return this;
        }

        Mail notice(String value) {
            blocks.add("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin:4px 0 8px\"><tr>"
                    + "<td bgcolor=\"#F8FAFC\" style=\"background:#F8FAFC;border-left:3px solid " + BLUE + ";border-radius:8px;padding:12px 16px;font-size:13px;line-height:1.55;color:" + MUTED + "\">"
                    + e(value) + "</td></tr></table>");
            return this;
        }

        private String detailsTable() {
            var html = new StringBuilder("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin:4px 0 24px;border:1px solid " + LINE + ";border-radius:12px;border-collapse:separate\">");
            int i = 0;
            for (var entry : details.entrySet()) {
                String top = i++ == 0 ? "" : "border-top:1px solid " + LINE + ";";
                html.append("<tr><td style=\"").append(top).append("padding:13px 16px;font-size:13px;color:").append(MUTED).append("\">").append(e(entry.getKey())).append("</td>")
                        .append("<td align=\"right\" style=\"").append(top).append("padding:13px 16px;font-size:14px;font-weight:600;color:").append(INK)
                        .append(";font-family:").append(MONO).append(";word-break:break-all\">").append(e(entry.getValue())).append("</td></tr>");
            }
            return html.append("</table>").toString();
        }

        String html() {
            var body = new StringBuilder();
            for (String block : blocks) body.append("\u0000details".equals(block) ? detailsTable() : block);
            String hello = name == null || name.isBlank() ? "Hello," : "Hello " + e(name) + ",";
            return "<!DOCTYPE html><html lang=\"en\" xmlns=\"http://www.w3.org/1999/xhtml\" xmlns:v=\"urn:schemas-microsoft-com:vml\" xmlns:o=\"urn:schemas-microsoft-com:office:office\"><head>"
                    + "<meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"x-apple-disable-message-reformatting\">"
                    + "<meta name=\"color-scheme\" content=\"light only\"><meta name=\"supported-color-schemes\" content=\"light only\"><title>" + e(title) + "</title>"
                    + "<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>"
                    + "<style>body,table,td,div,p,a{font-family:Arial,sans-serif!important}</style><![endif]--></head>"
                    + "<body style=\"margin:0;padding:0;background:" + CANVAS + ";-webkit-text-size-adjust:100%\">"
                    // Inbox preview line, padded so body text doesn't leak into it.
                    + "<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;color:transparent\">" + e(preview)
                    + "&#8199;&#65279;&#847;".repeat(40) + "</div>"
                    + "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" bgcolor=\"" + CANVAS + "\" style=\"background:" + CANVAS + "\"><tr><td align=\"center\" style=\"padding:32px 14px\">"
                    + "<!--[if mso]><table role=\"presentation\" width=\"600\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr><td><![endif]-->"
                    + "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"max-width:600px;font-family:" + FONT + "\">"
                    // Header band
                    + "<tr><td bgcolor=\"" + NAVY + "\" style=\"background:" + NAVY + ";background-image:linear-gradient(135deg," + NAVY + " 0%,#163A6B 100%);border-radius:16px 16px 0 0;padding:26px 36px\">"
                    + "<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr>"
                    + "<td valign=\"middle\" width=\"48\"><img src=\"" + MARK_URL + "\" width=\"48\" height=\"48\" alt=\"\" style=\"display:block;border:0;border-radius:12px\"></td>"
                    + "<td valign=\"middle\" style=\"padding-left:14px\">"
                    + "<div style=\"font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#7DD3FC\">" + e(eyebrow) + "</div>"
                    + "<div style=\"font-size:21px;font-weight:700;color:#FFFFFF;margin-top:2px;letter-spacing:-.01em\">AirPairy</div>"
                    + "</td></tr></table></td></tr>"
                    // Card
                    + "<tr><td bgcolor=\"#FFFFFF\" style=\"background:#FFFFFF;border:1px solid " + LINE + ";border-top:0;border-radius:0 0 16px 16px;padding:36px 36px 30px\">"
                    + "<h1 style=\"margin:0 0 18px;font-size:24px;line-height:1.3;font-weight:700;color:" + INK + ";letter-spacing:-.01em\">" + e(title) + "</h1>"
                    + "<p style=\"margin:0 0 14px;font-size:15px;line-height:1.65;color:" + BODY + "\">" + hello + "</p>"
                    + body
                    + "<p style=\"margin:26px 0 0;font-size:15px;line-height:1.6;color:" + BODY + "\">Regards,<br><strong style=\"color:" + INK + "\">The AirPairy team</strong></p>"
                    + "</td></tr>"
                    // Footer
                    + "<tr><td style=\"padding:26px 36px 8px\">"
                    + "<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr>"
                    + "<td valign=\"top\" width=\"36\"><a href=\"https://thewtontech.com\" target=\"_blank\" rel=\"noopener\"><img src=\"" + THEWTON_LOGO_URL + "\" width=\"36\" height=\"36\" alt=\"Thewton Technologies\" style=\"display:block;border:0;border-radius:9px\"></a></td>"
                    + "<td valign=\"top\" style=\"padding-left:12px;font-size:12px;line-height:1.65;color:" + FAINT + "\">"
                    + "AirPairy is built by <a href=\"https://thewtontech.com\" target=\"_blank\" rel=\"noopener\" style=\"color:" + MUTED + ";font-weight:700;text-decoration:none\">Thewton Technologies</a>, Kampala, Uganda.<br>"
                    + "Need help? <a href=\"mailto:info@thewtontech.com\" style=\"color:" + MUTED + ";text-decoration:underline\">info@thewtontech.com</a> &middot; +256 755 032 436<br>"
                    + "This is an automatic message. Replies to this address aren't read."
                    + "</td></tr></table></td></tr>"
                    + "</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>";
        }

        private static String e(String value) { return HtmlUtils.htmlEscape(value == null ? "" : value); }
    }
}
