package com.starburst.recorder;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Arrays;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;

/** Stores only the encrypted bearer token; the AES key remains inside Android Keystore. */
final class CloudCredentialVault {
    static final String PREFERENCES_FILE = "cloud_credentials";
    static final String ACCESS_TOKEN_KEY = "access_token_v1";
    private static final String KEY_ALIAS = "starburst.cloud.session.v1";
    private static final int MAX_TOKEN_LENGTH = 8192;
    private static final int GCM_TAG_BITS = 128;
    private static final int GCM_IV_BYTES = 12;

    private final Context context;

    CloudCredentialVault(Context context) {
        this.context = context.getApplicationContext();
    }

    String getAccessToken() throws GeneralSecurityException {
        String stored = preferences().getString(ACCESS_TOKEN_KEY, null);
        if (stored == null) return null;

        int separator = stored.indexOf('.');
        if (separator <= 0 || separator == stored.length() - 1) {
            throw new GeneralSecurityException("Stored cloud credential is malformed.");
        }

        try {
            byte[] iv = Base64.decode(stored.substring(0, separator), Base64.NO_WRAP);
            byte[] ciphertext = Base64.decode(stored.substring(separator + 1), Base64.NO_WRAP);
            if (iv.length != GCM_IV_BYTES || ciphertext.length <= GCM_TAG_BITS / 8) {
                throw new GeneralSecurityException("Stored cloud credential is malformed.");
            }
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, loadKey(), new GCMParameterSpec(GCM_TAG_BITS, iv));
            byte[] plaintext = cipher.doFinal(ciphertext);
            try {
                return new String(plaintext, StandardCharsets.UTF_8);
            } finally {
                Arrays.fill(plaintext, (byte) 0);
            }
        } catch (IllegalArgumentException error) {
            throw new GeneralSecurityException("Stored cloud credential is malformed.", error);
        }
    }

    void setAccessToken(String token) throws GeneralSecurityException {
        if (token == null) throw new GeneralSecurityException("Cloud credential is required.");
        String value = token.trim();
        if (value.isEmpty() || value.length() > MAX_TOKEN_LENGTH || value.indexOf('\r') >= 0 || value.indexOf('\n') >= 0) {
            throw new GeneralSecurityException("Cloud credential is invalid.");
        }

        byte[] plaintext = value.getBytes(StandardCharsets.UTF_8);
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
            byte[] iv = cipher.getIV();
            if (iv == null || iv.length != GCM_IV_BYTES) {
                throw new GeneralSecurityException("Secure encryption returned an invalid nonce.");
            }
            byte[] ciphertext = cipher.doFinal(plaintext);
            String stored = Base64.encodeToString(iv, Base64.NO_WRAP)
                    + "."
                    + Base64.encodeToString(ciphertext, Base64.NO_WRAP);
            if (!preferences().edit().putString(ACCESS_TOKEN_KEY, stored).commit()) {
                throw new GeneralSecurityException("Could not persist encrypted cloud credential.");
            }
        } finally {
            Arrays.fill(plaintext, (byte) 0);
        }
    }

    void clearAccessToken() throws GeneralSecurityException {
        if (!preferences().edit().remove(ACCESS_TOKEN_KEY).commit()) {
            throw new GeneralSecurityException("Could not clear cloud credential.");
        }
    }

    private SharedPreferences preferences() {
        return context.getSharedPreferences(PREFERENCES_FILE, Context.MODE_PRIVATE);
    }

    private SecretKey loadKey() throws GeneralSecurityException {
        try {
            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
            keyStore.load(null);
            java.security.Key key = keyStore.getKey(KEY_ALIAS, null);
            if (!(key instanceof SecretKey)) {
                throw new GeneralSecurityException("Cloud credential encryption key is unavailable.");
            }
            return (SecretKey) key;
        } catch (java.io.IOException error) {
            throw new GeneralSecurityException("Could not load cloud credential encryption key.", error);
        } catch (java.security.cert.CertificateException error) {
            throw new GeneralSecurityException("Could not load cloud credential encryption key.", error);
        }
    }

    private SecretKey getOrCreateKey() throws GeneralSecurityException {
        try {
            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
            keyStore.load(null);
            java.security.Key existing = keyStore.getKey(KEY_ALIAS, null);
            if (existing instanceof SecretKey) return (SecretKey) existing;

            KeyGenerator generator = KeyGenerator.getInstance(
                    KeyProperties.KEY_ALGORITHM_AES,
                    "AndroidKeyStore"
            );
            generator.init(new KeyGenParameterSpec.Builder(
                    KEY_ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
            )
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setRandomizedEncryptionRequired(true)
                    .setKeySize(256)
                    .build());
            return generator.generateKey();
        } catch (java.io.IOException error) {
            throw new GeneralSecurityException("Could not load cloud credential encryption key.", error);
        } catch (java.security.cert.CertificateException error) {
            throw new GeneralSecurityException("Could not load cloud credential encryption key.", error);
        }
    }
}
