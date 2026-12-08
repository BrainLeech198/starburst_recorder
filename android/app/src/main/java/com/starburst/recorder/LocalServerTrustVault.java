package com.starburst.recorder;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.Locale;

/** Keeps a user-confirmed LAN root CA scoped to one exact HTTPS origin. */
final class LocalServerTrustVault {
    static final String PREFERENCES_FILE = "local_server_trust_v1";
    private static final String ROOT_PREFIX = "root_ca_";
    private static final String FINGERPRINT_PREFIX = "fingerprint_";
    private static final int MAX_CERTIFICATE_BASE64_LENGTH = 32 * 1024;

    private final Context context;

    LocalServerTrustVault(Context context) {
        this.context = context.getApplicationContext();
    }

    String trustRootCertificate(
            String origin,
            String certificateBase64,
            String expectedFingerprint,
            boolean fingerprintConfirmed
    ) throws GeneralSecurityException {
        String normalizedOrigin = normalizeOrigin(origin);
        if (!fingerprintConfirmed) throw new GeneralSecurityException("LOCAL_SERVER_FINGERPRINT_CONFIRMATION_REQUIRED");
        if (certificateBase64 == null || certificateBase64.isEmpty()
                || certificateBase64.length() > MAX_CERTIFICATE_BASE64_LENGTH) {
            throw new GeneralSecurityException("LOCAL_SERVER_CERTIFICATE_INVALID");
        }

        X509Certificate certificate = parseCertificate(certificateBase64);
        validateRootCertificate(certificate);
        String fingerprint = certificateFingerprint(certificate);
        if (!fingerprint.equals(normalizeFingerprint(expectedFingerprint))) {
            throw new GeneralSecurityException("LOCAL_SERVER_FINGERPRINT_MISMATCH");
        }

        String scope = originScope(normalizedOrigin);
        SharedPreferences.Editor editor = preferences().edit()
                .putString(ROOT_PREFIX + scope, Base64.encodeToString(certificate.getEncoded(), Base64.NO_WRAP))
                .putString(FINGERPRINT_PREFIX + scope, fingerprint);
        if (!editor.commit()) throw new GeneralSecurityException("LOCAL_SERVER_TRUST_SAVE_FAILED");
        return fingerprint;
    }

    String inspectRootCertificate(String certificateBase64) throws GeneralSecurityException {
        X509Certificate certificate = parseCertificate(certificateBase64);
        validateRootCertificate(certificate);
        return certificateFingerprint(certificate);
    }

    X509Certificate getTrustedRootCertificate(String origin) throws GeneralSecurityException {
        String normalizedOrigin = normalizeOrigin(origin);
        String scope = originScope(normalizedOrigin);
        String encoded = preferences().getString(ROOT_PREFIX + scope, null);
        String expectedFingerprint = preferences().getString(FINGERPRINT_PREFIX + scope, null);
        if (encoded == null && expectedFingerprint == null) return null;
        if (encoded == null || expectedFingerprint == null) {
            throw new GeneralSecurityException("LOCAL_SERVER_TRUST_STORE_CORRUPT");
        }

        try {
            X509Certificate certificate = parseCertificate(encoded);
            validateRootCertificate(certificate);
            if (!certificateFingerprint(certificate).equals(expectedFingerprint)) {
                throw new GeneralSecurityException("LOCAL_SERVER_TRUST_STORE_CORRUPT");
            }
            return certificate;
        } catch (IllegalArgumentException error) {
            throw new GeneralSecurityException("LOCAL_SERVER_TRUST_STORE_CORRUPT", error);
        }
    }

    String getTrustedFingerprint(String origin) throws GeneralSecurityException {
        X509Certificate certificate = getTrustedRootCertificate(origin);
        return certificate == null ? null : certificateFingerprint(certificate);
    }

    void clearTrustedRootCertificate(String origin) throws GeneralSecurityException {
        String scope = originScope(normalizeOrigin(origin));
        if (!preferences().edit()
                .remove(ROOT_PREFIX + scope)
                .remove(FINGERPRINT_PREFIX + scope)
                .commit()) {
            throw new GeneralSecurityException("LOCAL_SERVER_TRUST_CLEAR_FAILED");
        }
    }

    private X509Certificate parseCertificate(String encoded) throws GeneralSecurityException {
        try {
            byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
            if (bytes.length == 0 || bytes.length > 24 * 1024) {
                throw new GeneralSecurityException("LOCAL_SERVER_CERTIFICATE_INVALID");
            }
            return (X509Certificate) CertificateFactory.getInstance("X.509")
                    .generateCertificate(new ByteArrayInputStream(bytes));
        } catch (IllegalArgumentException error) {
            throw new GeneralSecurityException("LOCAL_SERVER_CERTIFICATE_INVALID", error);
        }
    }

    private static void validateRootCertificate(X509Certificate certificate) throws GeneralSecurityException {
        try {
            certificate.checkValidity();
        } catch (java.security.cert.CertificateException error) {
            throw new GeneralSecurityException("LOCAL_SERVER_CERTIFICATE_EXPIRED", error);
        }
        if (certificate.getBasicConstraints() < 0) {
            throw new GeneralSecurityException("LOCAL_SERVER_CERTIFICATE_NOT_CA");
        }
        boolean[] keyUsage = certificate.getKeyUsage();
        if (keyUsage == null || keyUsage.length <= 5 || !keyUsage[5]) {
            throw new GeneralSecurityException("LOCAL_SERVER_CERTIFICATE_NOT_CA");
        }
        if (!certificate.getIssuerX500Principal().equals(certificate.getSubjectX500Principal())) {
            throw new GeneralSecurityException("LOCAL_SERVER_CERTIFICATE_NOT_ROOT");
        }
        try {
            certificate.verify(certificate.getPublicKey());
        } catch (Exception error) {
            throw new GeneralSecurityException("LOCAL_SERVER_CERTIFICATE_NOT_ROOT", error);
        }
    }

    static String normalizeOrigin(String value) throws GeneralSecurityException {
        if (value == null || value.isEmpty() || value.length() > 128) {
            throw new GeneralSecurityException("LOCAL_SERVER_ORIGIN_INVALID");
        }
        try {
            URI uri = new URI(value);
            String host = uri.getHost();
            int port = uri.getPort();
            if (!"https".equals(uri.getScheme())
                    || host == null
                    || uri.getUserInfo() != null
                    || uri.getQuery() != null
                    || uri.getFragment() != null
                    || (uri.getRawPath() != null && !uri.getRawPath().isEmpty())
                    || port < 1024
                    || port > 65535
                    || !isPrivateIpv4(host)) {
                throw new GeneralSecurityException("LOCAL_SERVER_ORIGIN_INVALID");
            }
            String normalized = "https://" + host + ":" + port;
            if (!normalized.equals(value)) throw new GeneralSecurityException("LOCAL_SERVER_ORIGIN_INVALID");
            return normalized;
        } catch (java.net.URISyntaxException error) {
            throw new GeneralSecurityException("LOCAL_SERVER_ORIGIN_INVALID", error);
        }
    }

    private static boolean isPrivateIpv4(String value) {
        String[] parts = value.split("\\.", -1);
        if (parts.length != 4) return false;
        int[] octets = new int[4];
        for (int index = 0; index < parts.length; index += 1) {
            if (!parts[index].matches("\\d{1,3}")) return false;
            try {
                octets[index] = Integer.parseInt(parts[index]);
            } catch (NumberFormatException error) {
                return false;
            }
            if (octets[index] < 0 || octets[index] > 255
                    || !Integer.toString(octets[index]).equals(parts[index])) return false;
        }
        return octets[0] == 10
                || (octets[0] == 172 && octets[1] >= 16 && octets[1] <= 31)
                || (octets[0] == 192 && octets[1] == 168);
    }

    private static String normalizeFingerprint(String value) throws GeneralSecurityException {
        if (value == null) throw new GeneralSecurityException("LOCAL_SERVER_FINGERPRINT_INVALID");
        String compact = value.trim().replace(":", "").toUpperCase(Locale.ROOT);
        if (!compact.matches("[0-9A-F]{64}")) {
            throw new GeneralSecurityException("LOCAL_SERVER_FINGERPRINT_INVALID");
        }
        StringBuilder result = new StringBuilder(95);
        for (int index = 0; index < compact.length(); index += 2) {
            if (result.length() > 0) result.append(':');
            result.append(compact, index, index + 2);
        }
        return result.toString();
    }

    private static String certificateFingerprint(X509Certificate certificate) throws GeneralSecurityException {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(certificate.getEncoded());
        StringBuilder result = new StringBuilder(digest.length * 3 - 1);
        for (byte value : digest) {
            if (result.length() > 0) result.append(':');
            result.append(String.format(Locale.ROOT, "%02X", value & 0xff));
        }
        return result.toString();
    }

    private static String originScope(String origin) throws GeneralSecurityException {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(origin.getBytes(StandardCharsets.UTF_8));
        StringBuilder result = new StringBuilder(digest.length * 2);
        for (byte value : digest) result.append(String.format(Locale.ROOT, "%02x", value & 0xff));
        return result.toString();
    }

    private SharedPreferences preferences() {
        return context.getSharedPreferences(PREFERENCES_FILE, Context.MODE_PRIVATE);
    }
}
