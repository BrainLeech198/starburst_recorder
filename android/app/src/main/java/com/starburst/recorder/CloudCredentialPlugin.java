package com.starburst.recorder;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Narrow bridge for the cloud bearer token; never accepts phone numbers or OTP codes. */
@CapacitorPlugin(name = "CloudCredential")
public class CloudCredentialPlugin extends Plugin {
    @PluginMethod
    public void getAccessToken(PluginCall call) {
        String serviceOrigin = call.getString("serviceOrigin");
        String legacyOrigin = call.getString("legacyOrigin");
        try {
            JSObject result = new JSObject();
            result.put("accessToken", new CloudCredentialVault(getContext()).getAccessToken(serviceOrigin, legacyOrigin));
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Secure cloud credential is unavailable.", error);
        }
    }

    @PluginMethod
    public void setAccessToken(PluginCall call) {
        String serviceOrigin = call.getString("serviceOrigin");
        String legacyOrigin = call.getString("legacyOrigin");
        String accessToken = call.getString("accessToken");
        try {
            new CloudCredentialVault(getContext()).setAccessToken(serviceOrigin, accessToken, legacyOrigin);
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not store secure cloud credential.", error);
        }
    }

    @PluginMethod
    public void clearAccessToken(PluginCall call) {
        String serviceOrigin = call.getString("serviceOrigin");
        String legacyOrigin = call.getString("legacyOrigin");
        try {
            new CloudCredentialVault(getContext()).clearAccessToken(serviceOrigin, legacyOrigin);
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not clear secure cloud credential.", error);
        }
    }
}
