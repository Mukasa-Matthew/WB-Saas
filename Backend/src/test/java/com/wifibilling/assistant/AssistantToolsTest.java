package com.wifibilling.assistant;

import com.anthropic.models.messages.Tool;
import com.wifibilling.controller.PackagePlanController;
import com.wifibilling.controller.RouterController;
import com.wifibilling.controller.WalletController;
import com.wifibilling.dto.FinancialAnalysisDto;
import com.wifibilling.dto.RouterDto;
import com.wifibilling.dto.VoucherResponse;
import com.wifibilling.security.TenantPrincipal;
import com.wifibilling.service.FinancialAnalysisService;
import com.wifibilling.service.ReportingClock;
import com.wifibilling.service.TenantDashboardService;
import com.wifibilling.service.VoucherService;
import com.wifibilling.service.WalletService;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AssistantToolsTest {

    private final FinancialAnalysisService analysis = mock(FinancialAnalysisService.class);
    private final WalletController walletController = mock(WalletController.class);
    private final WalletService walletService = mock(WalletService.class);
    private final RouterController routerController = mock(RouterController.class);
    private final PackagePlanController packageController = mock(PackagePlanController.class);
    private final VoucherService voucherService = mock(VoucherService.class);
    private final TenantDashboardService dashboard = mock(TenantDashboardService.class);
    private final ReportingClock clock = new ReportingClock(ZoneId.of("Africa/Kampala"),
            Clock.fixed(Instant.parse("2026-11-27T09:00:00Z"), ZoneOffset.UTC));
    private final AssistantTools tools = new AssistantTools(analysis, walletController, walletService,
            routerController, packageController, voucherService, dashboard, clock, JsonMapper.builder().build());
    private final TenantPrincipal owner = new TenantPrincipal(7L, "owner@example.test", "Owner", "ROLE_ADMIN", false);

    @Test
    void onlyReadOnlyToolsAreOffered() {
        // Adding a tool here must be a deliberate choice: every one of them only reads.
        Set<String> names = tools.definitions().stream().map(Tool::name).collect(Collectors.toSet());
        assertEquals(Set.of("get_sales_analysis", "get_wallet", "get_wallet_statement", "list_routers",
                "list_packages", "get_voucher_summary", "get_data_usage"), names);
    }

    @Test
    void salesAnalysisRunsForTheSignedInBusinessAndMasksCustomerPhones() {
        var customers = new FinancialAnalysisDto.Customers(3, 1, 2, 0, 0, 1, 0, 0, 2,
                List.of(new FinancialAnalysisDto.TopCustomer("0772123456", "Amina", 50000, 5, "2026-11-26")));
        var dto = new FinancialAnalysisDto(null, false, null, null, null, List.of(), List.of(), List.of(), List.of(),
                List.of(), null, null, customers, null, null, null);
        when(analysis.analyse(eq(7L), eq("7d"), isNull(), isNull(), any())).thenReturn(dto);

        String json = tools.run("get_sales_analysis", Map.of("period", "7d"), owner);

        verify(analysis).analyse(eq(7L), eq("7d"), isNull(), isNull(), any());
        assertTrue(json.contains("***456"), json);
        assertFalse(json.contains("0772123456"), json);
        assertTrue(json.contains("Amina"), json);
    }

    @Test
    void customPeriodsNeedValidDatesWithinAYear() {
        assertThrows(AssistantTools.ToolInputException.class,
                () -> tools.run("get_sales_analysis", Map.of("period", "custom"), owner));
        assertThrows(AssistantTools.ToolInputException.class,
                () -> tools.run("get_sales_analysis", Map.of("period", "custom", "from", "2026-11-20", "to", "2026-11-01"), owner));
        assertThrows(AssistantTools.ToolInputException.class,
                () -> tools.run("get_sales_analysis", Map.of("period", "custom", "from", "2024-01-01", "to", "2026-01-01"), owner));
        assertThrows(AssistantTools.ToolInputException.class,
                () -> tools.run("get_sales_analysis", Map.of("period", "custom", "from", "1 Nov", "to", "2026-11-01"), owner));
        assertThrows(AssistantTools.ToolInputException.class,
                () -> tools.run("get_sales_analysis", Map.of("period", "forever"), owner));

        when(analysis.analyse(anyLong(), any(), any(), any(), any())).thenReturn(new FinancialAnalysisDto(null, false,
                null, null, null, List.of(), List.of(), List.of(), List.of(), List.of(), null, null, null, null, null, null));
        tools.run("get_sales_analysis", Map.of("period", "custom", "from", "2026-11-01", "to", "2026-11-26"), owner);
        verify(analysis).analyse(eq(7L), eq("custom"), eq(LocalDate.of(2026, 11, 1)), eq(LocalDate.of(2026, 11, 26)), any());
    }

    @Test
    void routersLeaveOutNetworkInternals() {
        when(routerController.list(owner)).thenReturn(List.of(new RouterDto.Response(1L, "Gate", "10.66.0.5", true,
                "ether1", List.of("bridge"), "Campus WiFi", "ONLINE", 12, 40, "3d", 17, true, true, true, null, null)));
        String json = tools.run("list_routers", Map.of(), owner);
        assertTrue(json.contains("Gate") && json.contains("\"customersConnected\":17"), json);
        assertFalse(json.contains("10.66.0.5"), json);
        assertFalse(json.contains("ether1"), json);
    }

    @Test
    void voucherSummaryCountsStatusesAndUnusedPerPackageSkippingArchived() {
        Map<String, Object> s = AssistantTools.voucherSummary(List.of(
                voucher("unused", "Daily", false), voucher("unused", "Daily", false), voucher("unused", "Weekly", false),
                voucher("active", "Daily", false), voucher("expired", "Daily", false), voucher("unused", "Daily", true)));
        assertEquals(5L, s.get("total"));
        assertEquals(Map.of("active", 1L, "expired", 1L, "unused", 3L), s.get("byStatus"));
        assertEquals(Map.of("Daily", 2L, "Weekly", 1L), s.get("unusedByPackage"));
    }

    @Test
    void dataUsageOnlyForKnownPeriods() {
        assertThrows(AssistantTools.ToolInputException.class, () -> tools.run("get_data_usage", Map.of("period", "year"), owner));
        tools.run("get_data_usage", Map.of("period", "week"), owner);
        verify(dashboard).getDataUsage(7L, "week");
    }

    @Test
    void unknownToolsAreRefused() {
        assertThrows(AssistantTools.ToolInputException.class, () -> tools.run("withdraw_money", Map.of(), owner));
    }

    @Test
    void phoneMasking() {
        assertEquals("***456", AssistantTools.maskPhone("+256 772 123 456"));
        assertEquals("***", AssistantTools.maskPhone("12"));
        assertNull(AssistantTools.maskPhone(null));
    }

    private static VoucherResponse voucher(String status, String pkg, boolean archived) {
        return new VoucherResponse(1L, "CODE", status, 1L, pkg, null, null, null, null, null,
                null, null, null, null, null, null, archived);
    }
}
