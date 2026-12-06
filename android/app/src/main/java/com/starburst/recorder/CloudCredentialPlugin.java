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
        try {
            JSObject result = new JSObject();
            result.put("accessToken", new CloudCredentialVault(getContext()).getAccessToken());
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Secure cloud credential is unavailable.", error);
        }
    }

    @PluginMethod
    public void setAccessToken(PluginCall call) {
        String accessToken = call.getString("accessToken");
        if (accessToken == null) {
            call.reject("Cloud access token is required.");
            return;
        }
        try {
            new CloudCredentialVault(getContext()).setAccessToken(accessToken);
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not store secure cloud credential.", error);
        }
    }

    @PluginMethod
    public void clearAccessToken(PluginCall call) {
        try {
            new CloudCredentialVault(getContext()).clearAccessToken();
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not clear secure cloud credential.", error);
        }
    }
}
