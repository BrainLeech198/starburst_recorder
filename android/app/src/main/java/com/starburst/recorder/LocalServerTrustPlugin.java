package com.starburst.recorder;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Narrow bridge for explicitly confirmed, per-origin LAN root certificates. */
@CapacitorPlugin(name = "LocalServerTrust")
public class LocalServerTrustPlugin extends Plugin {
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
}
