package com.wifibilling;

import com.jayway.jsonpath.JsonPath;
import com.wifibilling.model.Tenant;
import com.wifibilling.repository.TenantRepository;
import com.wifibilling.repository.VoucherRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Printing physical cards marks vouchers so the same code is never printed for two shops. */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:voucher_print;MODE=PostgreSQL;NON_KEYWORDS=VALUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "jwt.secret=test-only-jwt-secret-with-at-least-32-characters",
        "wireguard.server.endpoint=203.0.113.10:443",
        "wireguard.server.public-key=yoay+E/LyCqRq0xxqsIRJdRoqe8XjRVmkMe3nDx5wEc=",
        "wireguard.server.subnet=10.9.0.0/16",
        "radius.server.ip=10.9.0.1",
        "provisioning.public-base-url=http://localhost:8080"
})
@AutoConfigureMockMvc
@Transactional
class VoucherPrintIntegrationTest {

    @Autowired MockMvc mockMvc;
    @Autowired TenantRepository tenantRepository;
    @Autowired VoucherRepository voucherRepository;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired com.wifibilling.service.SubscriptionService subscriptionService;

    private String actor(String suffix) throws Exception {
        String email = suffix + "@example.test";
        Tenant t = tenantRepository.save(Tenant.builder().name(suffix).email(email).phone("+256700000010")
                .passwordHash(passwordEncoder.encode("testing-password")).role("ROLE_ADMIN").status("ACTIVE").build());
        subscriptionService.grantTrialIfEligible(t);
        return JsonPath.read(mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"testing-password\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.token");
    }

    private String post2xx(String jwt, String path, String body) throws Exception {
        return mockMvc.perform(post(path).header("Authorization", "Bearer " + jwt).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().is2xxSuccessful()).andReturn().getResponse().getContentAsString();
    }

    private Number plan(String jwt, String name) throws Exception {
        return JsonPath.read(post2xx(jwt, "/api/packages",
                "{\"name\":\"" + name + "\",\"price\":1000,\"rateLimit\":\"5M/5M\",\"sessionTimeout\":86400,\"sharedUsers\":1}"), "$.id");
    }

    private List<String> generate(String jwt, Number planId, int count, boolean giveaway) throws Exception {
        return JsonPath.read(post2xx(jwt, "/api/vouchers",
                "{\"packageId\":" + planId + ",\"count\":" + count + ",\"giveaway\":" + giveaway + "}"), "$[*].code");
    }

    private List<String> printPlan(String jwt, Number planId, int count) throws Exception {
        return JsonPath.read(post2xx(jwt, "/api/vouchers/print", "{\"packageId\":" + planId + ",\"count\":" + count + "}"), "$[*].code");
    }

    @Test
    void printingAPlanMarksCardsAndNeverPrintsTheSameCodeTwice() throws Exception {
        String jwt = actor("print-plan");
        Number daily = plan(jwt, "DAILY"), weekly = plan(jwt, "WEEKLY");
        List<String> dailyCodes = generate(jwt, daily, 5, false);
        generate(jwt, weekly, 4, false);

        List<String> first = printPlan(jwt, daily, 3);
        List<String> second = printPlan(jwt, daily, 3);

        assertEquals(3, first.size());
        assertEquals(2, second.size(), "only the 2 unprinted Daily cards are left");
        var all = new HashSet<>(first); all.addAll(second);
        assertEquals(new HashSet<>(dailyCodes), all, "every Daily code printed exactly once, no Weekly codes");
        assertTrue(first.stream().allMatch(c -> voucherRepository.findByCode(c).orElseThrow().getPrintedAt() != null));

        mockMvc.perform(post("/api/vouchers/print").header("Authorization", "Bearer " + jwt).contentType(MediaType.APPLICATION_JSON)
                .content("{\"packageId\":" + daily + ",\"count\":3}"))
                .andExpect(status().isConflict());
    }

    @Test
    void printingAPlanSkipsSoldAssignedRevokedAndGiveawayCodes() throws Exception {
        String jwt = actor("print-skip");
        Number daily = plan(jwt, "DAILY");
        List<String> codes = generate(jwt, daily, 4, false);
        generate(jwt, daily, 2, true);
        Number customer = JsonPath.read(post2xx(jwt, "/api/customers", "{\"name\":\"Shop Customer\",\"phone\":\"256700002222\"}"), "$.id");
        post2xx(jwt, "/api/vouchers/assign", "{\"customerId\":" + customer + ",\"codes\":[\"" + codes.get(0) + "\"]}");
        post2xx(jwt, "/api/vouchers/" + codes.get(1) + "/revoke", "");
        var online = voucherRepository.findByCode(codes.get(2)).orElseThrow();
        online.setSaleType("ONLINE"); voucherRepository.save(online);

        assertEquals(List.of(codes.get(3)), printPlan(jwt, daily, 10));
    }

    @Test
    void printingTickedCodesAllowsReprintsButNeverAnotherTenantsOrSoldCodes() throws Exception {
        String jwt = actor("print-codes"), other = actor("print-codes-other");
        Number daily = plan(jwt, "DAILY");
        List<String> codes = generate(jwt, daily, 3, false);
        String foreign = generate(other, plan(other, "DAILY"), 1, false).getFirst();
        String gift = generate(jwt, daily, 1, true).getFirst();
        var sold = voucherRepository.findByCode(codes.get(2)).orElseThrow();
        sold.setSaleType("WALK_IN"); voucherRepository.save(sold);

        printPlan(jwt, daily, 1); // codes[0] is now printed
        var firstPrintedAt = voucherRepository.findByCode(codes.get(0)).orElseThrow().getPrintedAt();
        assertNotNull(firstPrintedAt);

        String body = "{\"codes\":[\"" + codes.get(0) + "\",\"" + codes.get(1) + "\",\"" + codes.get(2) + "\",\"" + foreign + "\",\"" + gift + "\"]}";
        List<String> printed = JsonPath.read(post2xx(jwt, "/api/vouchers/print", body), "$[*].code");

        assertEquals(List.of(codes.get(0), codes.get(1), gift), printed, "reprint + fresh + giveaway, in the order asked");
        assertEquals(firstPrintedAt, voucherRepository.findByCode(codes.get(0)).orElseThrow().getPrintedAt(), "a reprint keeps the first print date");
        assertNull(voucherRepository.findByCode(foreign).orElseThrow().getPrintedAt());
        assertNull(voucherRepository.findByCode(codes.get(2)).orElseThrow().getPrintedAt());
    }

    @Test
    void anotherTenantsPlanCannotBePrintedAndTheListShowsPrintedAt() throws Exception {
        String jwt = actor("print-own"), other = actor("print-own-other");
        Number foreignPlan = plan(other, "DAILY");
        generate(other, foreignPlan, 2, false);
        mockMvc.perform(post("/api/vouchers/print").header("Authorization", "Bearer " + jwt).contentType(MediaType.APPLICATION_JSON)
                .content("{\"packageId\":" + foreignPlan + ",\"count\":1}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/vouchers/print").header("Authorization", "Bearer " + jwt).contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
                .andExpect(status().isBadRequest());

        Number mine = plan(jwt, "DAILY");
        String code = generate(jwt, mine, 1, false).getFirst();
        printPlan(jwt, mine, 1);
        mockMvc.perform(get("/api/vouchers").header("Authorization", "Bearer " + jwt))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.code=='" + code + "')].printedAt").isNotEmpty());
    }
}
