package com.starburst.recorder;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import androidx.activity.result.ActivityResult;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/** Narrow bridge for explicitly confirmed, per-origin LAN root certificates. */
@CapacitorPlugin(name = "LocalServerTrust")
public class LocalServerTrustPlugin extends Plugin {
    private static final int MAX_CERTIFICATE_BYTES = 24 * 1024;

    @PluginMethod
    public void pickRootCertificate(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[] {
                "application/pkix-cert",
                "application/x-x509-ca-cert",
                "application/octet-stream",
        });
        startActivityForResult(call, intent, "pickRootCertificateResult");
    }

    @ActivityCallback
    private void pickRootCertificateResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject canceled = new JSObject();
            canceled.put("canceled", true);
            call.resolve(canceled);
            return;
        }

        Uri uri = result.getData().getData();
        if (uri == null) {
            JSObject canceled = new JSObject();
            canceled.put("canceled", true);
            call.resolve(canceled);
            return;
        }

        try (InputStream input = getContext().getContentResolver().openInputStream(uri)) {
            if (input == null) throw new IllegalArgumentException("LOCAL_SERVER_CERTIFICATE_INVALID");
            byte[] bytes = readCertificate(input);
            String certificateBase64 = Base64.encodeToString(bytes, Base64.NO_WRAP);
            String fingerprint = new LocalServerTrustVault(getContext()).inspectRootCertificate(certificateBase64);
            JSObject selected = new JSObject();
            selected.put("canceled", false);
            selected.put("certificateBase64", certificateBase64);
            selected.put("fingerprint", fingerprint);
            call.resolve(selected);
        } catch (Exception error) {
            call.reject(error.getMessage() == null ? "LOCAL_SERVER_CERTIFICATE_INVALID" : error.getMessage(), error);
        }
    }

    @PluginMethod
    public void trustRootCertificate(PluginCall call) {
        String origin = call.getString("origin");
        String certificateBase64 = call.getString("certificateBase64");
        String expectedFingerprint = call.getString("expectedFingerprint");
        boolean fingerprintConfirmed = Boolean.TRUE.equals(call.getBoolean("fingerprintConfirmed"));
        try {
            String fingerprint = new LocalServerTrustVault(getContext()).trustRootCertificate(
                    origin,
                    certificateBase64,
                    expectedFingerprint,
                    fingerprintConfirmed
            );
            JSObject result = new JSObject();
            result.put("fingerprint", fingerprint);
            call.resolve(result);
        } catch (Exception error) {
            call.reject(error.getMessage() == null ? "LOCAL_SERVER_TRUST_REJECTED" : error.getMessage(), error);
        }
    }

    @PluginMethod
    public void getTrustedRootFingerprint(PluginCall call) {
        String origin = call.getString("origin");
        try {
            String fingerprint = new LocalServerTrustVault(getContext()).getTrustedFingerprint(origin);
            JSObject result = new JSObject();
            result.put("trusted", fingerprint != null);
            if (fingerprint != null) result.put("fingerprint", fingerprint);
            call.resolve(result);
        } catch (Exception error) {
            call.reject(error.getMessage() == null ? "LOCAL_SERVER_TRUST_UNAVAILABLE" : error.getMessage(), error);
        }
    }

    @PluginMethod
    public void clearTrustedRootCertificate(PluginCall call) {
        String origin = call.getString("origin");
        try {
            new LocalServerTrustVault(getContext()).clearTrustedRootCertificate(origin);
            call.resolve();
        } catch (Exception error) {
            call.reject(error.getMessage() == null ? "LOCAL_SERVER_TRUST_CLEAR_FAILED" : error.getMessage(), error);
        }
    }

    private static byte[] readCertificate(InputStream input) throws Exception {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        int count;
        while ((count = input.read(buffer)) != -1) {
            if (output.size() + count > MAX_CERTIFICATE_BYTES) {
                throw new IllegalArgumentException("LOCAL_SERVER_CERTIFICATE_INVALID");
            }
            output.write(buffer, 0, count);
        }
        if (output.size() == 0) throw new IllegalArgumentException("LOCAL_SERVER_CERTIFICATE_INVALID");
        return output.toByteArray();
    }
}
