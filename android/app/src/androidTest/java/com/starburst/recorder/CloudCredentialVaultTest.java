package com.starburst.recorder;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;

import android.content.Context;
import android.content.SharedPreferences;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class CloudCredentialVaultTest {
    private static final String CLOUD_ORIGIN = "https://cloud.example";
    private static final String LOCAL_ORIGIN = "https://192.168.1.20:48375";
    private Context context;
    private CloudCredentialVault vault;

    @Before
    public void setUp() throws Exception {
        context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        vault = new CloudCredentialVault(context);
        vault.clearAccessToken(CLOUD_ORIGIN, CLOUD_ORIGIN);
        vault.clearAccessToken(LOCAL_ORIGIN, null);
    }

    @After
    public void tearDown() throws Exception {
        vault.clearAccessToken(CLOUD_ORIGIN, CLOUD_ORIGIN);
        vault.clearAccessToken(LOCAL_ORIGIN, null);
    }

    @Test
    public void tokenRoundTripsAsCiphertextAndCanBeCleared() throws Exception {
        String token = "synthetic-cloud-session-token-1234567890";

        vault.setAccessToken(CLOUD_ORIGIN, token, CLOUD_ORIGIN);

        SharedPreferences preferences = context.getSharedPreferences(
                CloudCredentialVault.PREFERENCES_FILE,
                Context.MODE_PRIVATE
        );
        String stored = preferences.getString(CloudCredentialVault.ACCESS_TOKEN_KEY, null);
        assertNotNull(stored);
        assertFalse(stored.contains(token));
        assertEquals(token, vault.getAccessToken(CLOUD_ORIGIN, CLOUD_ORIGIN));
        assertNull(vault.getAccessToken(LOCAL_ORIGIN, null));
        assertEquals(64, sha256Hex(CLOUD_ORIGIN).length());

        vault.clearAccessToken(CLOUD_ORIGIN, CLOUD_ORIGIN);
        assertNull(vault.getAccessToken(CLOUD_ORIGIN, CLOUD_ORIGIN));
    }

    @Test
    public void keepsLocalAndOfficialServiceTokensSeparate() throws Exception {
        vault.setAccessToken(CLOUD_ORIGIN, "cloud-session-token-1234567890", CLOUD_ORIGIN);
        vault.setAccessToken(LOCAL_ORIGIN, "local-session-token-1234567890", null);

        SharedPreferences preferences = context.getSharedPreferences(
                CloudCredentialVault.PREFERENCES_FILE,
                Context.MODE_PRIVATE
        );
        assertNotNull(preferences.getString("access_token_v2_" + sha256Hex(LOCAL_ORIGIN), null));
        assertEquals("cloud-session-token-1234567890", vault.getAccessToken(CLOUD_ORIGIN, CLOUD_ORIGIN));
        assertEquals("local-session-token-1234567890", vault.getAccessToken(LOCAL_ORIGIN, null));

        vault.clearAccessToken(CLOUD_ORIGIN, CLOUD_ORIGIN);
        assertNull(vault.getAccessToken(CLOUD_ORIGIN, CLOUD_ORIGIN));
        assertEquals("local-session-token-1234567890", vault.getAccessToken(LOCAL_ORIGIN, null));
    }

    private static String sha256Hex(String value) throws Exception {
        byte[] digest = java.security.MessageDigest.getInstance("SHA-256")
                .digest(value.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        StringBuilder hex = new StringBuilder(digest.length * 2);
        for (byte item : digest) hex.append(String.format("%02x", item & 0xff));
        return hex.toString();
    }
}
