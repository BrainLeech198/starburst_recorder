package com.starburst.recorder;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // 自定义插件必须在 super.onCreate 之前登记，否则 Bridge 创建时收不到它
        registerPlugin(SaveFilePlugin.class);
        registerPlugin(CloudCredentialPlugin.class);
        registerPlugin(LocalServerTrustPlugin.class);
        registerPlugin(LocalServerHttpPlugin.class);
        registerPlugin(UpdatePlugin.class);
        registerPlugin(CachePlugin.class);
        registerPlugin(ScheduleReminderPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
