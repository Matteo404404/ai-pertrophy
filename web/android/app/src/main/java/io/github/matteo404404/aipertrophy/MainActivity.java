package io.github.matteo404404.aipertrophy;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HealthConnectPlugin.class);
        registerPlugin(BarcodeScannerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
