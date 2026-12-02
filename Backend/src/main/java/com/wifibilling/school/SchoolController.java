package com.wifibilling.school;

import com.wifibilling.security.TenantPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** The school tenant owner's school settings, visitor log and staff-exception approvals. Never student records. */
@RestController
@RequestMapping("/api/school")
@Validated
public class SchoolController {
    private final SchoolManagementService schools;
    private final IdentityClient identity;

    public SchoolController(SchoolManagementService schools, IdentityClient identity) { this.schools = schools; this.identity = identity; }

    /** Lets the dashboard decide whether to show the School page; safe for every tenant. */
    @GetMapping("/status")
    public Map<String, Object> status(@AuthenticationPrincipal TenantPrincipal principal) {
        try { schools.school(principal.getTenantId()); return Map.of("school", true); }
        catch (org.springframework.web.server.ResponseStatusException notSchool) { return Map.of("school", false); }
    }

    @GetMapping
    public Map<String, Object> overview(@AuthenticationPrincipal TenantPrincipal principal) {
        return schools.overview(schools.school(principal.getTenantId()));
    }

    @PutMapping("/settings")
    public Map<String, Object> settings(@AuthenticationPrincipal TenantPrincipal principal, @Valid @RequestBody SchoolManagementService.SettingsRequest body) {
        return schools.updateSettings(schools.school(principal.getTenantId()), body);
    }

    @PostMapping("/network/enlarge")
    public Map<String, Object> enlargeNetwork(@AuthenticationPrincipal TenantPrincipal principal) {
        return Map.of("routers", schools.enlargeNetwork(schools.school(principal.getTenantId())));
    }

    @GetMapping("/visitor-passes")
    public JsonNode visitorPasses(@AuthenticationPrincipal TenantPrincipal principal, @RequestParam(defaultValue = "0") int page) {
        return identity.visitorPasses(schools.school(principal.getTenantId()).getId(), Math.max(0, page));
    }

    @GetMapping("/staff-exceptions")
    public JsonNode staffExceptions(@AuthenticationPrincipal TenantPrincipal principal,
            @RequestParam(required = false) @jakarta.validation.constraints.Pattern(regexp = "PENDING|APPROVED|REJECTED") String status) {
        return identity.staffExceptions(schools.school(principal.getTenantId()).getId(), status);
    }

    public record ItAccess(@NotNull Boolean blocked) {}

    public record NewItAccount(@NotBlank @Email @Size(max = 254) String email,
                               @NotBlank @Size(max = 200) String fullName,
                               @NotNull @Pattern(regexp = "ADMIN|HELPDESK") String role) {}

    /** Adds another IT account so the owner isn't dependent on the existing IT person. Returns its one-time temporary password. */
    @PostMapping("/it-accounts")
    public JsonNode addItAccount(@AuthenticationPrincipal TenantPrincipal principal, @Valid @RequestBody NewItAccount body) {
        return identity.addAdmin(schools.school(principal.getTenantId()).getId(), body.email(), body.fullName(), body.role());
    }

    /** Pauses or restores an IT person's sign-in to the identity dashboard. A pause signs them out at once. */
    @PostMapping("/it-accounts/{id}/access")
    public JsonNode itAccess(@AuthenticationPrincipal TenantPrincipal principal, @PathVariable UUID id, @Valid @RequestBody ItAccess body) {
        return identity.setAdminOwnerBlocked(schools.school(principal.getTenantId()).getId(), id, body.blocked());
    }

    public record Decision(@NotNull Boolean approve) {}

    @PostMapping("/staff-exceptions/{id}/decision")
    public JsonNode decide(@AuthenticationPrincipal TenantPrincipal principal, @PathVariable UUID id, @Valid @RequestBody Decision body) {
        var tenant = schools.school(principal.getTenantId());
        return identity.decideStaffException(tenant.getId(), id, body.approve(), principal.getName() + " (" + principal.getUsername() + ")");
    }

    /** Students waiting for IT's approval, so the owner can stand in when IT is busy. */
    @GetMapping("/registrations")
    public JsonNode registrations(@AuthenticationPrincipal TenantPrincipal principal,
            @RequestParam(defaultValue = "PENDING") @Pattern(regexp = "PENDING|APPROVED|REJECTED") String status,
            @RequestParam(defaultValue = "") @Size(max = 128) String q,
            @RequestParam(defaultValue = "0") @Min(0) int page) {
        return identity.registrations(schools.school(principal.getTenantId()).getId(), status, q, page);
    }

    public record RegistrationDecision(@NotEmpty @Size(max = 500) List<@NotNull UUID> ids, @NotNull Boolean approve, @Size(max = 500) String reason) {}

    @PostMapping("/registrations/decision")
    public JsonNode decideRegistrations(@AuthenticationPrincipal TenantPrincipal principal, @Valid @RequestBody RegistrationDecision body) {
        var tenant = schools.school(principal.getTenantId());
        return identity.decideRegistrations(tenant.getId(), body.ids(), body.approve(), body.reason(), principal.getName() + " (" + principal.getUsername() + ")");
    }

    /** Fixes a waiting registration's name, registration number or leaving date, the same correction IT can make before approving. */
    public record RegistrationCorrection(@Size(max = 200) String fullName, @Size(max = 128) String registrationNumber, java.time.LocalDate accessUntil) {}

    @PatchMapping("/registrations/{id}")
    @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    public void correctRegistration(@AuthenticationPrincipal TenantPrincipal principal, @PathVariable UUID id, @Valid @RequestBody RegistrationCorrection body) {
        var tenant = schools.school(principal.getTenantId());
        if (body.fullName() == null && body.registrationNumber() == null && body.accessUntil() == null) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST, "Nothing to change");
        }
        identity.correctRegistration(tenant.getId(), id, body.fullName(), body.registrationNumber(), body.accessUntil(), principal.getName() + " (" + principal.getUsername() + ")");
    }

    /** Fixes an approved student's registration number when it was approved with a typo. The old number stops signing in; the PIN stays the same. */
    public record ApprovedNumberCorrection(@NotBlank @Size(max = 128) String registrationNumber) {}

    @PatchMapping("/registrations/{id}/number")
    @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    public void correctApprovedNumber(@AuthenticationPrincipal TenantPrincipal principal, @PathVariable UUID id, @Valid @RequestBody ApprovedNumberCorrection body) {
        var tenant = schools.school(principal.getTenantId());
        identity.correctApprovedNumber(tenant.getId(), id, body.registrationNumber(), principal.getName() + " (" + principal.getUsername() + ")");
    }

    /** Sends an approved student's PIN email again — to their address, or a corrected one when they mistyped it. */
    public record RegistrationResend(@Email @Size(max = 254) String email) {}

    @PostMapping("/registrations/{id}/resend")
    public JsonNode resendRegistration(@AuthenticationPrincipal TenantPrincipal principal, @PathVariable UUID id,
            @Valid @RequestBody(required = false) RegistrationResend body) {
        var tenant = schools.school(principal.getTenantId());
        return identity.resendRegistration(tenant.getId(), id, body == null ? null : body.email(), principal.getName() + " (" + principal.getUsername() + ")");
    }

    /** The school's people (students and staff), searchable, so the owner can fix mistakes themselves. */
    @GetMapping("/people")
    public JsonNode people(@AuthenticationPrincipal TenantPrincipal principal,
            @RequestParam(defaultValue = "") @Size(max = 128) String q,
            @RequestParam(defaultValue = "0") @Min(0) int page) {
        return identity.people(schools.school(principal.getTenantId()).getId(), q, page);
    }

    /** Moves a person between groups — e.g. a staff member IT accidentally placed in the student group. */
    public record PersonGroup(@NotBlank @Size(max = 64) String groupCode, @Size(max = 128) String staffId) {}

    @PostMapping("/people/{id}/group")
    public JsonNode setPersonGroup(@AuthenticationPrincipal TenantPrincipal principal, @PathVariable String id,
            @Valid @RequestBody PersonGroup body) {
        var tenant = schools.school(principal.getTenantId());
        return identity.setPersonGroup(tenant.getId(), id, body.groupCode(), body.staffId(), principal.getName() + " (" + principal.getUsername() + ")");
    }

    /**
     * Changes when a person's access ends — e.g. a course end typed as the wrong year — without waiting for the
     * school's IT person. The identity system applies the same rules as an IT edit and records who did it.
     */
    public record PersonAccessUntil(@NotNull java.time.LocalDate accessUntil) {}

    @PatchMapping("/people/{id}/access-until")
    public JsonNode setPersonAccessUntil(@AuthenticationPrincipal TenantPrincipal principal, @PathVariable String id,
            @Valid @RequestBody PersonAccessUntil body) {
        var tenant = schools.school(principal.getTenantId());
        return identity.setPersonAccessUntil(tenant.getId(), id, body.accessUntil(), principal.getName() + " (" + principal.getUsername() + ")");
    }

    /** Corrects a student's registration number — typed wrong at registration or by IT. They sign in with the new number. */
    public record PersonNumber(@NotBlank @Size(max = 128) String registrationNumber) {}

    @PatchMapping("/people/{id}/registration-number")
    public JsonNode changePersonNumber(@AuthenticationPrincipal TenantPrincipal principal, @PathVariable String id, @Valid @RequestBody PersonNumber body) {
        return identity.changePersonNumber(schools.school(principal.getTenantId()).getId(), id, body.registrationNumber(), decidedBy(principal));
    }

    /** A new one-time PIN for a person who forgot theirs. The owner sees it once to hand over; the person picks their own at next sign-in. */
    @PostMapping("/people/{id}/reset-pin")
    public JsonNode resetPersonPin(@AuthenticationPrincipal TenantPrincipal principal, @PathVariable String id) {
        return identity.resetPersonPin(schools.school(principal.getTenantId()).getId(), id, decidedBy(principal));
    }

    /** Lets a person locked out by too many wrong PINs try again straight away. */
    @PostMapping("/people/{id}/unlock")
    @org.springframework.web.bind.annotation.ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    public void unlockPerson(@AuthenticationPrincipal TenantPrincipal principal, @PathVariable String id) {
        identity.unlock(schools.school(principal.getTenantId()).getId(), id, decidedBy(principal));
    }

    /** Ends a person's WiFi sessions on every device, e.g. a stuck or lost phone. */
    @PostMapping("/people/{id}/disconnect")
    public JsonNode disconnectPerson(@AuthenticationPrincipal TenantPrincipal principal, @PathVariable String id) {
        return identity.disconnectPerson(schools.school(principal.getTenantId()).getId(), id, decidedBy(principal));
    }

    /** Adds a student or staff member when IT is away. Students need a leaving date; staff get at most a year. */
    public record NewPerson(@NotBlank @Size(max = 200) String fullName, @NotBlank @Pattern(regexp = "student|staff") String groupCode,
                            @NotBlank @Size(max = 128) String number, @Size(max = 32) String phone, java.time.LocalDate accessUntil) {}

    @PostMapping("/people")
    @org.springframework.web.bind.annotation.ResponseStatus(org.springframework.http.HttpStatus.CREATED)
    public JsonNode addPerson(@AuthenticationPrincipal TenantPrincipal principal, @Valid @RequestBody NewPerson body) {
        return identity.addPerson(schools.school(principal.getTenantId()).getId(), body.fullName(), body.groupCode(), body.number(), body.phone(), body.accessUntil(), decidedBy(principal));
    }

    /** Corrects a person's name or phone. */
    public record PersonDetails(@Size(max = 200) String fullName, @Size(max = 32) String phone) {}

    @PatchMapping("/people/{id}/details")
    public JsonNode editPerson(@AuthenticationPrincipal TenantPrincipal principal, @PathVariable String id, @Valid @RequestBody PersonDetails body) {
        return identity.editPerson(schools.school(principal.getTenantId()).getId(), id, body.fullName(), body.phone(), decidedBy(principal));
    }

    /** Issues a visitor pass (within the school's visitors switch and daily cap); the code is shown once. */
    public record NewVisitorPass(@NotBlank @Size(max = 200) String fullName, @NotBlank @Size(max = 32) String phone, @NotBlank @Size(max = 500) String reason,
                                 @NotNull @Pattern(regexp = "HOURS|DAYS") String durationUnit, @Min(1) @Max(48) int duration) {}

    @PostMapping("/visitor-passes")
    @org.springframework.web.bind.annotation.ResponseStatus(org.springframework.http.HttpStatus.CREATED)
    public JsonNode issueVisitorPass(@AuthenticationPrincipal TenantPrincipal principal, @Valid @RequestBody NewVisitorPass body) {
        return identity.issueVisitorPass(schools.school(principal.getTenantId()).getId(), body.fullName(), body.phone(), body.reason(), body.durationUnit(), body.duration(), decidedBy(principal));
    }

    /** Cancels a visitor pass; a device using it is signed out. */
    @PostMapping("/visitor-passes/{id}/revoke")
    public JsonNode revokeVisitorPass(@AuthenticationPrincipal TenantPrincipal principal, @PathVariable UUID id) {
        return identity.revokeVisitorPass(schools.school(principal.getTenantId()).getId(), id, decidedBy(principal));
    }

    private static String decidedBy(TenantPrincipal principal) { return principal.getName() + " (" + principal.getUsername() + ")"; }
}
