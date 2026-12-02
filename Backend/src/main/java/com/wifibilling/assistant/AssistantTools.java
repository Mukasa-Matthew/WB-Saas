package com.wifibilling.assistant;

import com.anthropic.core.JsonValue;
import com.anthropic.models.messages.Tool;
import com.wifibilling.controller.PackagePlanController;
import com.wifibilling.controller.RouterController;
import com.wifibilling.controller.WalletController;
import com.wifibilling.dto.FinancialAnalysisDto;
import com.wifibilling.dto.VoucherResponse;
import com.wifibilling.security.TenantPrincipal;
import com.wifibilling.service.FinancialAnalysisService;
import com.wifibilling.service.ReportingClock;
import com.wifibilling.service.TenantDashboardService;
import com.wifibilling.service.VoucherService;
import com.wifibilling.service.WalletService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * The business assistant's tools. Every tool only reads, and every one is scoped to the
 * signed-in business through the {@link TenantPrincipal} the request came with — the model
 * never chooses which business. Where a dashboard page already computes a figure, the tool
 * calls that same code, so the assistant's numbers match the page the owner can open.
 *
 * Results leave out secrets and customers' personal details (phone numbers are masked).
 */
@Component
@RequiredArgsConstructor
public class AssistantTools {

    static final int MAX_STATEMENT_ENTRIES = 30;
    static final int MAX_RANGE_DAYS = 366;

    private final FinancialAnalysisService financialAnalysis;
    private final WalletController walletController;
    private final WalletService walletService;
    private final RouterController routerController;
    private final PackagePlanController packageController;
    private final VoucherService voucherService;
    private final TenantDashboardService dashboardService;
    private final ReportingClock clock;
    private final ObjectMapper objectMapper;

    /** A tool failure the model should see and recover from (bad dates, unknown period). */
    public static class ToolInputException extends RuntimeException {
        public ToolInputException(String message) { super(message); }
    }

    private static final List<String> PERIODS = FinancialAnalysisService.PERIODS;

    public List<Tool> definitions() {
        return List.of(
                tool("get_sales_analysis",
                        "Sales for one period: gross money collected, gateway and platform fees, net, number of sales, "
                                + "customers, and the same totals for the previous period of equal length. Also breaks sales "
                                + "down by payment channel (MTN, Airtel, other mobile money, walk-in/cash), by customer type, "
                                + "by package/plan and by router; a time series (hourly, daily, weekly or monthly points); "
                                + "new vs returning customers and the top customers; failed and abandoned mobile money "
                                + "payments; money flow (fees, withdrawals, subscription paid, wallet balances); and progress "
                                + "towards the monthly sales target. Use period 'custom' with from and to for exact dates.",
                        Map.of(
                                "period", Map.of("type", "string", "enum", PERIODS,
                                        "description", "today, yesterday, 7d (last 7 days), 30d, week (this week), lastweek, "
                                                + "month (this month), lastmonth, quarter, year, lastyear, or custom."),
                                "from", Map.of("type", "string", "description", "Start date YYYY-MM-DD, only with period custom."),
                                "to", Map.of("type", "string", "description", "End date YYYY-MM-DD (inclusive), only with period custom.")),
                        List.of("period")),
                tool("get_wallet",
                        "The business's AirPairy wallet right now: available balance (can be withdrawn), pending, money "
                                + "held for withdrawals, total ever collected, total fees, total withdrawn, open withdrawal "
                                + "requests, withdrawal limits and the platform fee percent.",
                        Map.of(), List.of()),
                tool("get_wallet_statement",
                        "Wallet statement between two dates: opening balance, money in, money out, closing balance, and "
                                + "the most recent entries (type, amount, date).",
                        Map.of(
                                "from", Map.of("type", "string", "description", "Start date YYYY-MM-DD."),
                                "to", Map.of("type", "string", "description", "End date YYYY-MM-DD (inclusive).")),
                        List.of("from", "to")),
                tool("list_routers",
                        "The business's routers right now: name, status (online/offline), Wi-Fi name, customers "
                                + "connected, CPU and memory load, uptime, when it was last seen, and whether hotspot, "
                                + "RADIUS and the login page are set up.",
                        Map.of(), List.of()),
                tool("list_packages",
                        "The business's packages (plans) customers can buy: name, price, speed limit, duration, how many "
                                + "devices can share it, which router it is on, and whether it is featured.",
                        Map.of(), List.of()),
                tool("get_voucher_summary",
                        "Voucher counts: how many vouchers exist in each status (unused, active, used, expired, revoked "
                                + "and so on), and per package how many are unused and ready to sell.",
                        Map.of(), List.of()),
                tool("get_data_usage",
                        "Internet data used by the business's customers: download and upload bytes, number of users, "
                                + "the previous period's total, a breakdown by hour (today) or day (week, month), and by "
                                + "customer category.",
                        Map.of("period", Map.of("type", "string", "enum", List.of("today", "week", "month"),
                                "description", "today, week (this week) or month (this month).")),
                        List.of("period")));
    }

    private static Tool tool(String name, String description, Map<String, Object> properties, List<String> required) {
        Tool.InputSchema.Properties.Builder props = Tool.InputSchema.Properties.builder();
        properties.forEach((k, v) -> props.putAdditionalProperty(k, JsonValue.from(v)));
        return Tool.builder()
                .name(name)
                .description(description)
                .inputSchema(Tool.InputSchema.builder()
                        .properties(props.build())
                        .required(required)
                        .putAdditionalProperty("additionalProperties", JsonValue.from(false))
                        .build())
                .build();
    }

    /** Runs one tool for the signed-in business and returns its result as JSON text. */
    public String run(String name, Map<String, Object> input, TenantPrincipal principal) {
        Long tenantId = principal.getTenantId();
        Object result = switch (name) {
            case "get_sales_analysis" -> salesAnalysis(tenantId, input);
            case "get_wallet" -> walletController.summary(principal);
            case "get_wallet_statement" -> walletStatement(tenantId, input);
            case "list_routers" -> routerController.list(principal).stream().map(r -> {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("name", r.name());
                m.put("status", r.status());
                m.put("wifiName", r.wifiSsid());
                m.put("customersConnected", r.activeUsers());
                m.put("cpuLoadPercent", r.cpuLoad());
                m.put("memoryUsagePercent", r.memoryUsage());
                m.put("uptime", r.uptime());
                m.put("lastSeen", r.lastSeen());
                m.put("hotspotReady", r.hotspotReady());
                m.put("radiusReady", r.radiusReady());
                m.put("loginPageReady", r.portalReady());
                m.put("added", r.createdAt());
                return m;
            }).toList();
            case "list_packages" -> packageController.list(principal).stream().map(p -> {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("name", p.name());
                m.put("priceUgx", p.price());
                m.put("speedLimit", p.rateLimit());
                m.put("durationSeconds", p.sessionTimeout());
                m.put("devicesPerVoucher", p.sharedUsers());
                m.put("description", p.description());
                m.put("availability", p.availability());
                m.put("featured", p.featured());
                m.put("router", p.routerName() == null ? "All routers" : p.routerName());
                return m;
            }).toList();
            case "get_voucher_summary" -> voucherSummary(voucherService.list(tenantId, null));
            case "get_data_usage" -> {
                String period = requiredString(input, "period");
                if (!List.of("today", "week", "month").contains(period)) {
                    throw new ToolInputException("period must be today, week or month");
                }
                yield dashboardService.getDataUsage(tenantId, period);
            }
            default -> throw new ToolInputException("Unknown tool: " + name);
        };
        return objectMapper.writeValueAsString(result);
    }

    private Object salesAnalysis(Long tenantId, Map<String, Object> input) {
        String period = requiredString(input, "period");
        if (!PERIODS.contains(period)) throw new ToolInputException("Unknown period: " + period);
        LocalDate from = null, to = null;
        if ("custom".equals(period)) {
            from = date(input, "from");
            to = date(input, "to");
            checkRange(from, to);
        }
        FinancialAnalysisDto a = financialAnalysis.analyse(tenantId, period, from, to,
                new FinancialAnalysisService.Filters(null, null, null, null));
        // Leave out the heatmaps and filter options (large, not needed to answer) and mask phones.
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("period", a.period());
        m.put("currency", "UGX");
        m.put("totals", a.totals());
        m.put("previousPeriodTotals", a.previous());
        m.put("series", a.series());
        m.put("byChannel", a.byChannel());
        m.put("byCustomerType", a.byGroup());
        m.put("byPackage", a.byPackage());
        m.put("byRouter", a.byRouter());
        FinancialAnalysisDto.Customers c = a.customers();
        if (c != null) {
            m.put("customers", new FinancialAnalysisDto.Customers(c.total(), c.newCustomers(), c.returning(),
                    c.newGross(), c.returningGross(), c.repeatBuyers(), c.lapsed(), c.lapsedPreviousGross(),
                    c.previousTotal(), c.top() == null ? List.of() : c.top().stream()
                    .map(t -> new FinancialAnalysisDto.TopCustomer(maskPhone(t.phone()), t.name(), t.gross(),
                            t.sales(), t.lastPurchase()))
                    .toList()));
        }
        m.put("failedAndAbandonedPayments", a.lost());
        m.put("moneyFlow", a.moneyFlow());
        m.put("monthlyTarget", a.target());
        return m;
    }

    private Object walletStatement(Long tenantId, Map<String, Object> input) {
        LocalDate from = date(input, "from"), to = date(input, "to");
        checkRange(from, to);
        WalletService.Statement s = walletService.statement(tenantId, clock.startOf(from), clock.startOf(to.plusDays(1)),
                PageRequest.of(0, MAX_STATEMENT_ENTRIES,
                        Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id"))));
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("from", from);
        m.put("to", to);
        m.put("currency", "UGX");
        m.put("openingBalance", s.opening());
        m.put("moneyIn", s.moneyIn());
        m.put("moneyOut", s.moneyOut());
        m.put("closingBalance", s.closing());
        m.put("entryCount", s.entries().getTotalElements());
        m.put("latestEntries", s.entries().getContent().stream().map(e -> Map.of(
                "type", e.getType(), "amount", e.getAmount(), "at", e.getCreatedAt())).toList());
        return m;
    }

    static Map<String, Object> voucherSummary(List<VoucherResponse> vouchers) {
        Map<String, Long> byStatus = new TreeMap<>();
        Map<String, Long> unusedByPackage = new TreeMap<>();
        for (VoucherResponse v : vouchers) {
            if (Boolean.TRUE.equals(v.archived())) continue;
            String status = v.status() == null ? "UNKNOWN" : v.status();
            byStatus.merge(status, 1L, Long::sum);
            if ("UNUSED".equalsIgnoreCase(status)) {
                unusedByPackage.merge(v.packageName() == null ? "No package" : v.packageName(), 1L, Long::sum);
            }
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("total", byStatus.values().stream().mapToLong(Long::longValue).sum());
        m.put("byStatus", byStatus);
        m.put("unusedByPackage", unusedByPackage);
        return m;
    }

    /** Keeps only the last three digits: enough to tell customers apart, not to contact them. */
    static String maskPhone(String phone) {
        if (phone == null || phone.isBlank()) return phone;
        String digits = phone.replaceAll("\\D", "");
        if (digits.length() <= 3) return "***";
        return "***" + digits.substring(digits.length() - 3);
    }

    private static String requiredString(Map<String, Object> input, String key) {
        Object v = input.get(key);
        if (!(v instanceof String s) || s.isBlank()) throw new ToolInputException(key + " is required");
        return s.trim();
    }

    private static LocalDate date(Map<String, Object> input, String key) {
        String s = requiredString(input, key);
        try {
            return LocalDate.parse(s);
        } catch (DateTimeParseException e) {
            throw new ToolInputException(key + " must be a date in the form YYYY-MM-DD");
        }
    }

    private static void checkRange(LocalDate from, LocalDate to) {
        if (to.isBefore(from)) throw new ToolInputException("to is before from");
        if (ChronoUnit.DAYS.between(from, to) >= MAX_RANGE_DAYS) {
            throw new ToolInputException("Choose a range of one year or less");
        }
    }
}
