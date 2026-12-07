package com.starburst.recorder;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.MessageDigest;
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
    private static final String SCOPED_TOKEN_PREFIX = "access_token_v2_";
    private static final String KEY_ALIAS = "starburst.cloud.session.v1";
    private static final int MAX_TOKEN_LENGTH = 8192;
    private static final int GCM_TAG_BITS = 128;
    private static final int GCM_IV_BYTES = 12;

    private final Context context;

    CloudCredentialVault(Context context) {
        this.context = context.getApplicationContext();
    }

    String getAccessToken(String serviceOrigin, String legacyOrigin) throws GeneralSecurityException {
        String origin = normalizeOrigin(serviceOrigin);
        if (legacyOrigin != null && origin.equals(normalizeOrigin(legacyOrigin))) {
            return getLegacyToken();
        }
        String stored = preferences().getString(scopedTokenKey(origin), null);
        if (stored != null) return decrypt(stored, origin);
        return null;
    }

    private String getLegacyToken() throws GeneralSecurityException {
        String stored = preferences().getString(ACCESS_TOKEN_KEY, null);
        if (stored == null) return null;
        return decrypt(stored, null);
    }

    private String decrypt(String stored, String origin) throws GeneralSecurityException {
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
            if (origin != null) cipher.updateAAD(origin.getBytes(StandardCharsets.UTF_8));
            byte[] plaintext = cipher.doFinal(ciphertext);
            try {
                String token = new String(plaintext, StandardCharsets.UTF_8);
                validateToken(token);
                return token;
            } finally {
                Arrays.fill(plaintext, (byte) 0);
            }
        } catch (IllegalArgumentException error) {
            throw new GeneralSecurityException("Stored cloud credential is malformed.", error);
        }
    }

    void setAccessToken(String serviceOrigin, String token, String legacyOrigin) throws GeneralSecurityException {
        String origin = normalizeOrigin(serviceOrigin);
        if (token == null) throw new GeneralSecurityException("Cloud credential is required.");
        String value = validateToken(token);
        boolean legacyService = legacyOrigin != null && origin.equals(normalizeOrigin(legacyOrigin));

        byte[] plaintext = value.getBytes(StandardCharsets.UTF_8);
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
            if (!legacyService) cipher.updateAAD(origin.getBytes(StandardCharsets.UTF_8));
            byte[] iv = cipher.getIV();
            if (iv == null || iv.length != GCM_IV_BYTES) {
                throw new GeneralSecurityException("Secure encryption returned an invalid nonce.");
            }
            byte[] ciphertext = cipher.doFinal(plaintext);
            String stored = Base64.encodeToString(iv, Base64.NO_WRAP)
                    + "."
                    + Base64.encodeToString(ciphertext, Base64.NO_WRAP);
            SharedPreferences.Editor editor = preferences().edit();
            if (legacyService) {
                editor.putString(ACCESS_TOKEN_KEY, stored).remove(scopedTokenKey(origin));
            } else {
                editor.putString(scopedTokenKey(origin), stored);
            }
            if (!editor.commit()) {
                throw new GeneralSecurityException("Could not persist encrypted cloud credential.");
            }
        } finally {
            Arrays.fill(plaintext, (byte) 0);
        }
    }

    void clearAccessToken(String serviceOrigin, String legacyOrigin) throws GeneralSecurityException {
        String origin = normalizeOrigin(serviceOrigin);
        SharedPreferences.Editor editor = preferences().edit().remove(scopedTokenKey(origin));
        if (legacyOrigin != null && origin.equals(normalizeOrigin(legacyOrigin))) editor.remove(ACCESS_TOKEN_KEY);
        if (!editor.commit()) {
            throw new GeneralSecurityException("Could not clear cloud credential.");
        }
    }

    private String scopedTokenKey(String origin) throws GeneralSecurityException {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(origin.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(digest.length * 2);
            for (byte value : digest) hex.append(String.format("%02x", value & 0xff));
            return SCOPED_TOKEN_PREFIX + hex;
        } catch (java.security.NoSuchAlgorithmException error) {
            throw new GeneralSecurityException("Could not scope cloud credential.", error);
        }
    }

    private static String normalizeOrigin(String value) throws GeneralSecurityException {
        if (value == null || value.length() == 0 || value.length() > 2048) {
            throw new GeneralSecurityException("Cloud service origin is invalid.");
        }
        try {
            java.net.URI uri = new java.net.URI(value);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            boolean loopback = "localhost".equalsIgnoreCase(host)
                    || "127.0.0.1".equals(host)
                    || "::1".equals(host)
                    || "[::1]".equals(host);
            if (
                    host == null
                    || uri.getUserInfo() != null
                    || uri.getQuery() != null
                    || uri.getFragment() != null
                    || (uri.getPath() != null && !uri.getPath().isEmpty() && !"/".equals(uri.getPath()))
                    || !("https".equalsIgnoreCase(scheme) || ("http".equalsIgnoreCase(scheme) && loopback))
            ) {
                throw new GeneralSecurityException("Cloud service origin is invalid.");
            }
            int port = uri.getPort();
            String normalized = scheme.toLowerCase() + "://" + uri.getRawAuthority();
            if (("https".equalsIgnoreCase(scheme) && port == 443) || ("http".equalsIgnoreCase(scheme) && port == 80)) {
                normalized = scheme.toLowerCase() + "://" + host;
            }
            if (!normalized.equals(value)) throw new GeneralSecurityException("Cloud service origin is not normalized.");
            return normalized;
        } catch (java.net.URISyntaxException error) {
            throw new GeneralSecurityException("Cloud service origin is invalid.", error);
        }
    }

    private static String validateToken(String token) throws GeneralSecurityException {
        if (token == null) throw new GeneralSecurityException("Cloud credential is required.");
        String value = token.trim();
        if (value.isEmpty() || value.length() > MAX_TOKEN_LENGTH || value.indexOf('\r') >= 0 || value.indexOf('\n') >= 0) {
            throw new GeneralSecurityException("Cloud credential is invalid.");
        }
        return value;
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
