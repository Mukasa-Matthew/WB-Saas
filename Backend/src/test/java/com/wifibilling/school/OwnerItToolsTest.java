package com.wifibilling.school;

import com.sun.net.httpserver.HttpServer;
import com.wifibilling.model.Tenant;
import com.wifibilling.security.TenantPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * The owner fixes a school person's sign-in themselves when the school's IT person is away: a wrong registration
 * number, a forgotten PIN, a locked account, a stuck device. Runs the real controller and HTTP client against a
 * stand-in identity server, and checks every call is for the owner's own school and names who made it.
 */
class OwnerItToolsTest {
    private static final String SECRET = "test-only-signing-key-".repeat(2); // placeholder, at least 32 characters
    private static final String BY = "\"decidedBy\":\"Owner Name (owner@example.test)\"";
    private HttpServer server;
    private final AtomicReference<String> request = new AtomicReference<>();
    private final TenantPrincipal owner = new TenantPrincipal(11L, "owner@example.test", "Owner Name", "ROLE_ADMIN", false);

    private SchoolController controller(int status, String body) throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            String sent = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            request.set(exchange.getRequestMethod() + " " + exchange.getRequestURI().getRawPath() + " " + sent);
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            if (status == 204) { exchange.sendResponseHeaders(204, -1); exchange.close(); return; }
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

    @Test
    void changesAStudentsRegistrationNumber() throws Exception {
        var c = controller(200, "{\"person\":{\"identifiers\":[{\"type\":\"REG\",\"raw\":\"SNAHP/2024/10\"}]}}");
        var result = c.changePersonNumber(owner, "synergy-29b4941b", new SchoolController.PersonNumber(" SNAHP/2024/10 "));
        assertThat(result.path("person").path("identifiers").path(0).path("raw").asString()).isEqualTo("SNAHP/2024/10");
        assertThat(request.get())
                .startsWith("PATCH /api/platform/schools/11/people/synergy-29b4941b/registration-number ")
                .contains("\"registrationNumber\":\"SNAHP/2024/10\"")
                .contains(BY);
    }

    @Test
    void resetsAPinAndHandsBackTheOneTimePin() throws Exception {
        var c = controller(200, "{\"person\":{\"id\":\"p1\"},\"pin\":\"4826\"}");
        var result = c.resetPersonPin(owner, "p1");
        assertThat(result.path("pin").asString()).isEqualTo("4826");
        assertThat(request.get()).startsWith("POST /api/platform/schools/11/people/p1/reset-pin ").contains(BY);
    }

    @Test
    void unlocksAPersonAndNamesWhoDidIt() throws Exception {
        var c = controller(204, "");
        c.unlockPerson(owner, "p1");
        assertThat(request.get()).startsWith("POST /api/platform/schools/11/people/p1/unlock ").contains(BY);
    }

    @Test
    void disconnectsAPerson() throws Exception {
        var c = controller(200, "{\"disconnectJobId\":\"5f0c1d4e-1a2b-4c3d-8e9f-001122334455\"}");
        var result = c.disconnectPerson(owner, "p1");
        assertThat(result.path("disconnectJobId").asString()).isEqualTo("5f0c1d4e-1a2b-4c3d-8e9f-001122334455");
        assertThat(request.get()).startsWith("POST /api/platform/schools/11/people/p1/disconnect ").contains(BY);
    }

    @Test
    void addsAPersonAndHandsBackTheirFirstPin() throws Exception {
        var c = controller(201, "{\"person\":{\"id\":\"p9\"},\"pin\":\"5173\"}");
        var result = c.addPerson(owner, new SchoolController.NewPerson(" Nakato Aisha ", "student", " SNAHP/2026/044 ", "0772000134", java.time.LocalDate.of(2029, 11, 30)));
        assertThat(result.path("pin").asString()).isEqualTo("5173");
        assertThat(request.get())
                .startsWith("POST /api/platform/schools/11/people ")
                .contains("\"fullName\":\"Nakato Aisha\"", "\"groupCode\":\"student\"", "\"number\":\"SNAHP/2026/044\"",
                        "\"accessUntil\":\"2029-11-30\"", "\"phone\":\"0772000134\"")
                .contains(BY);
    }

    @Test
    void staffNeedNoEndDateOrPhone() throws Exception {
        var c = controller(201, "{}");
        c.addPerson(owner, new SchoolController.NewPerson("Mr Okello", "staff", "ST/02", null, null));
        assertThat(request.get()).doesNotContain("accessUntil").doesNotContain("\"phone\"");
    }

    @Test
    void editsANameAndPhone() throws Exception {
        var c = controller(200, "{\"person\":{\"fullName\":\"Nakato Aisha B.\"}}");
        c.editPerson(owner, "p1", new SchoolController.PersonDetails(" Nakato Aisha B. ", ""));
        assertThat(request.get())
                .startsWith("PATCH /api/platform/schools/11/people/p1/details ")
                .contains("\"fullName\":\"Nakato Aisha B.\"", "\"phone\":\"\"")
                .contains(BY);
    }

    @Test
    void issuesAndRevokesVisitorPasses() throws Exception {
        var c = controller(201, "{\"pass\":{\"id\":\"5f0c1d4e-1a2b-4c3d-8e9f-001122334455\"},\"code\":\"K7Q2-M9XA\"}");
        var issued = c.issueVisitorPass(owner, new SchoolController.NewVisitorPass("Guest Speaker", "0700136136", "Career day", "HOURS", 6));
        assertThat(issued.path("code").asString()).isEqualTo("K7Q2-M9XA");
        assertThat(request.get()).startsWith("POST /api/platform/schools/11/visitor-passes ")
                .contains("\"durationUnit\":\"HOURS\"", "\"duration\":6", "\"reason\":\"Career day\"").contains(BY);
        c.revokeVisitorPass(owner, java.util.UUID.fromString("5f0c1d4e-1a2b-4c3d-8e9f-001122334455"));
        assertThat(request.get()).startsWith("POST /api/platform/schools/11/visitor-passes/5f0c1d4e-1a2b-4c3d-8e9f-001122334455/revoke ").contains(BY);
    }

    @Test
    void personIdsAreEncodedSoTheyCannotReachAnotherPath() throws Exception {
        var c = controller(200, "{}");
        c.resetPersonPin(owner, "x/../../other");
        assertThat(request.get()).startsWith("POST /api/platform/schools/11/people/x%2F..%2F..%2Fother/reset-pin ");
    }

    @Test
    void theSchoolSystemsReasonReachesTheOwner() throws Exception {
        var c = controller(409, "{\"code\":\"IDENTIFIER_OWNED_BY_OTHER\",\"detail\":\"This identifier belongs to Amina Nakato.\"}");
        IdentityException error = catchThrowableOfType(IdentityException.class,
                () -> c.changePersonNumber(owner, "p1", new SchoolController.PersonNumber("SNAHP/2024/11")));
        assertThat(error.getMessage()).contains("belongs to Amina Nakato");
    }
}
