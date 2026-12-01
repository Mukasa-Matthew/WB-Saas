package com.wifibilling.school;

import com.sun.net.httpserver.HttpServer;
import com.wifibilling.model.Tenant;
import com.wifibilling.security.TenantPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * The owner changes when a school person's access ends (e.g. a course end typed as 2026 instead of 2028).
 * Runs the real controller and HTTP client against a stand-in identity server.
 */
class OwnerAccessUntilTest {
    private static final String SECRET = "0123456789abcdef0123456789abcdef";
    private HttpServer server;
    private final AtomicReference<String> request = new AtomicReference<>();

    private SchoolController controller(int status, String body) throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            String sent = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            request.set(exchange.getRequestMethod() + " " + exchange.getRequestURI().getRawPath() + " " + sent);
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", status < 300 ? "application/json" : "application/problem+json");
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        SchoolManagementService schools = mock(SchoolManagementService.class);
        when(schools.school(11L)).thenReturn(Tenant.builder().id(11L).name("SYNERGY INSTITUTE").build());
        return new SchoolController(schools, new IdentityClient("http://127.0.0.1:" + server.getAddress().getPort(), SECRET));
    }

    @AfterEach
    void stop() { if (server != null) server.stop(0); }

    private final TenantPrincipal owner = new TenantPrincipal(11L, "owner@example.test", "Owner Name", "ROLE_ADMIN", false);

    @Test
    void sendsTheNewDateForTheOwnersOwnSchoolAndNamesWhoChangedIt() throws Exception {
        var c = controller(200, "{\"person\":{\"accessUntil\":\"2028-11-30\"}}");

        var result = c.setPersonAccessUntil(owner, "synergyinstitutewifi-29b4941b",
                new SchoolController.PersonAccessUntil(LocalDate.of(2028, 11, 30)));

        assertThat(result.path("person").path("accessUntil").asString()).isEqualTo("2028-11-30");
        assertThat(request.get())
                .startsWith("PATCH /api/platform/schools/11/people/synergyinstitutewifi-29b4941b/access-until ")
                .contains("\"accessUntil\":\"2028-11-30\"")
                .contains("\"decidedBy\":\"Owner Name (owner@example.test)\"");
    }

    @Test
    void personIdsAreEncodedSoTheyCannotReachAnotherPath() throws Exception {
        var c = controller(200, "{}");
        c.setPersonAccessUntil(owner, "x/../../other", new SchoolController.PersonAccessUntil(LocalDate.of(2028, 1, 1)));
        assertThat(request.get()).startsWith("PATCH /api/platform/schools/11/people/x%2F..%2F..%2Fother/access-until ");
    }

    @Test
    void theSchoolSystemsReasonReachesTheOwner() throws Exception {
        var c = controller(400, "{\"code\":\"STAFF_PERIOD_TOO_LONG\",\"detail\":\"Staff access lasts at most one year. Renew it each year.\"}");
        IdentityException error = catchThrowableOfType(IdentityException.class, () -> c.setPersonAccessUntil(owner, "p1",
                new SchoolController.PersonAccessUntil(LocalDate.of(2030, 1, 1))));
        assertThat(error.getMessage()).contains("Staff access lasts at most one year");
    }
}
