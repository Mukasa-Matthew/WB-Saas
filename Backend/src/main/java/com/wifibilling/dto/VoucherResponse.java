package com.wifibilling.dto;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

public record VoucherResponse(
        Long id,
        String code,
        String status,
        Long packageId,
        String packageName,
        BigDecimal price,
        String claimedMac,
        OffsetDateTime firstLogin,
        OffsetDateTime expiresAt,
        OffsetDateTime createdAt,
        Long customerId, String customerName, String customerPhone,
        String batchReference, String saleType, String delivery, Boolean archived,
        OffsetDateTime printedAt) {

    public VoucherResponse(Long id, String code, String status, Long packageId, String packageName, BigDecimal price,
                           String claimedMac, OffsetDateTime firstLogin, OffsetDateTime expiresAt, OffsetDateTime createdAt,
                           Long customerId, String customerName, String customerPhone,
                           String batchReference, String saleType, String delivery, Boolean archived) {
        this(id, code, status, packageId, packageName, price, claimedMac, firstLogin, expiresAt, createdAt,
                customerId, customerName, customerPhone, batchReference, saleType, delivery, archived, null);
    }
}
