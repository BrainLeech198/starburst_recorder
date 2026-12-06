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
    private Context context;
    private CloudCredentialVault vault;

    @Before
    public void setUp() throws Exception {
        context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        vault = new CloudCredentialVault(context);
        vault.clearAccessToken();
    }

    @After
    public void tearDown() throws Exception {
        vault.clearAccessToken();
    }

    @Test
    public void tokenRoundTripsAsCiphertextAndCanBeCleared() throws Exception {
        String token = "synthetic-cloud-session-token-1234567890";

        vault.setAccessToken(token);

        SharedPreferences preferences = context.getSharedPreferences(
                CloudCredentialVault.PREFERENCES_FILE,
                Context.MODE_PRIVATE
        );
        String stored = preferences.getString(CloudCredentialVault.ACCESS_TOKEN_KEY, null);
        assertNotNull(stored);
        assertFalse(stored.contains(token));
        assertEquals(token, vault.getAccessToken());

        vault.clearAccessToken();
        assertNull(vault.getAccessToken());
    }
}
