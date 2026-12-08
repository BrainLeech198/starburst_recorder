package com.starburst.recorder;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;

import android.content.Context;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.io.ByteArrayInputStream;

@RunWith(AndroidJUnit4.class)
public class LocalServerTrustVaultTest {
    private static final String LOCAL_ORIGIN = "https://192.168.1.20:48375";
    private static final String OTHER_ORIGIN = "https://192.168.1.20:48376";
    private static final String ROOT_CA_BASE64 =
            "MIIDGDCCAgCgAwIBAgIQImp33J1ck9qpOSTLy49xjTANBgkqhkiG9w0BAQsFADAmMSQwIgYDVQQDDBtTdGFyYnVyc3QgUmVjb3JkZXIgTEFOIFJvb3QwHhcNMjYxMjA3MTY1MzU5WhcNMzYxMjA0MTY1ODU5WjAmMSQwIgYDVQQDDBtTdGFyYnVyc3QgUmVjb3JkZXIgTEFOIFJvb3QwggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQCZXZrh5UGV3SKwpofcN1RDWB9aalWjC23G8CS0VEVlgWXwy1JQb5z3OnoTqCOWfzYF+zG6z44oh4A+gXRZriW/SZbgfZnkj0aq8vYhY99VovkA8XiuQJPLakDBU+ST6AaAlooN/ANwjYiSrH8wt9VdDILT3B9awY4gHD479WrT2mDt4ry9ejnEt/0QdD8PIWjXj9poeelTiQvr1s6PFK1340J62AQ/ptNDCBeB5JU+PCf+clN/onuFVVn3Jv0XNKwz9Fkg8JQ3cTUYTuc4iXUbtAkAmD4gmHH1sJVJbtcgywUJMbFL69pY1JNMwQ+BTcm0/UdOvjERtypvXT5WTDE/AgMBAAGjQjBAMA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgGGMB0GA1UdDgQWBBRfSE/u2LMP/CvA3QZ2A31ggO4pnzANBgkqhkiG9w0BAQsFAAOCAQEANTgyocb1RU/Q1g1rNXDa8hVRnlQtw84w9TiT+raBESJzCCZmoJTOWtSkNjsNauYyKNdGPY4S6EEPkZJfQ2KxFWl1zJ1TZnZBIamrZu52INsS9NoJOJnpPKezfUGe3EYU6R8Q8CES+yC+00BE7y3P4H8AsbXyTs2lKqZXstJRnJ1J3GDS7in5dgPvvOt87k5QVq8O3ykANoKmmYjR9zzADJyQ+8EG6V6lOLoXPyAh7TloeBX7BtqQ4sTTq+0UJ2mzhohw5ncOzRJJ3VBQ6SsDBY720t4BE650AaTz/OhHJjc6eOyyxMzVi7NKiihoQ8D5PaeHc1mA5Tb7/kC7YCeXmQ==";

    private Context context;
    private LocalServerTrustVault vault;

    @Before
    public void setUp() throws Exception {
        context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        vault = new LocalServerTrustVault(context);
        vault.clearTrustedRootCertificate(LOCAL_ORIGIN);
        vault.clearTrustedRootCertificate(OTHER_ORIGIN);
    }

    @After
    public void tearDown() throws Exception {
        vault.clearTrustedRootCertificate(LOCAL_ORIGIN);
        vault.clearTrustedRootCertificate(OTHER_ORIGIN);
    }

    @Test
    public void storesTheConfirmedRootOnlyForItsExactOriginAndCanRevokeIt() throws Exception {
        String fingerprint = fingerprintOfFixture();

        assertEquals(fingerprint, vault.trustRootCertificate(LOCAL_ORIGIN, ROOT_CA_BASE64, fingerprint, true));
        assertEquals(fingerprint, vault.getTrustedFingerprint(LOCAL_ORIGIN));
        assertNotNull(vault.getTrustedRootCertificate(LOCAL_ORIGIN));
        assertNull(vault.getTrustedRootCertificate(OTHER_ORIGIN));

        vault.clearTrustedRootCertificate(LOCAL_ORIGIN);
        assertNull(vault.getTrustedFingerprint(LOCAL_ORIGIN));
    }

    @Test
    public void refusesUnconfirmedOrMismatchedFingerprintsWithoutSaving() throws Exception {
        String fingerprint = fingerprintOfFixture();
        String mismatch = (fingerprint.startsWith("00") ? "01" : "00") + fingerprint.substring(2);

        assertThrows(GeneralSecurityException.class, () ->
                vault.trustRootCertificate(LOCAL_ORIGIN, ROOT_CA_BASE64, fingerprint, false));
        assertThrows(GeneralSecurityException.class, () ->
                vault.trustRootCertificate(LOCAL_ORIGIN, ROOT_CA_BASE64, mismatch, true));
        assertNull(vault.getTrustedRootCertificate(LOCAL_ORIGIN));
    }

    @Test
    public void inspectsCertificateFingerprintWithoutSavingTrust() throws Exception {
        String fingerprint = fingerprintOfFixture();

        assertEquals(fingerprint, vault.inspectRootCertificate(ROOT_CA_BASE64));
        assertNull(vault.getTrustedRootCertificate(LOCAL_ORIGIN));
    }

    @Test
    public void acceptsOnlyCanonicalPrivateHttpsOriginsWithExplicitServerPorts() throws Exception {
        for (String origin : new String[] {
                "https://cloud.example:48375",
                "http://192.168.1.20:48375",
                "https://192.168.1.20",
                "https://192.168.1.20:443",
                "https://192.168.001.020:48375",
                "https://172.15.0.1:48375",
                "https://8.8.8.8:48375",
        }) {
            assertThrows(GeneralSecurityException.class, () -> vault.getTrustedFingerprint(origin));
        }
    }

    private static String fingerprintOfFixture() throws Exception {
        byte[] der = android.util.Base64.decode(ROOT_CA_BASE64, android.util.Base64.DEFAULT);
        X509Certificate certificate = (X509Certificate) CertificateFactory.getInstance("X.509")
                .generateCertificate(new ByteArrayInputStream(der));
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(certificate.getEncoded());
        StringBuilder result = new StringBuilder(digest.length * 3 - 1);
        for (byte value : digest) {
            if (result.length() > 0) result.append(':');
            result.append(String.format(java.util.Locale.ROOT, "%02X", value & 0xff));
        }
        return result.toString();
    }
}
