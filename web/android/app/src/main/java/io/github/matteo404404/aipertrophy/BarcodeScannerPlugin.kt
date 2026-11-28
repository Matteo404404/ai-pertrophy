package io.github.matteo404404.aipertrophy

import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanIntentResult
import com.journeyapps.barcodescanner.ScanOptions

/**
 * Camera barcode scanning with ZXing (zxing-android-embedded, Apache-2.0). Runs fully on
 * the device: no Google Play services and no ML Kit. Resolves { code } or { code: null }
 * when the user backs out.
 */
@CapacitorPlugin(name = "BarcodeScanner")
class BarcodeScannerPlugin : Plugin() {
    @PluginMethod
    fun scan(call: PluginCall) {
        val options = ScanOptions()
            .setDesiredBarcodeFormats(ScanOptions.EAN_13, ScanOptions.EAN_8, ScanOptions.UPC_A, ScanOptions.UPC_E)
            .setPrompt("Point the camera at the barcode")
            .setBeepEnabled(false)
            .setOrientationLocked(false)
        startActivityForResult(call, ScanContract().createIntent(context, options), "onScanResult")
    }

    @ActivityCallback
    fun onScanResult(call: PluginCall, result: ActivityResult) {
        val scan = ScanIntentResult.parseActivityResult(result.resultCode, result.data)
        call.resolve(JSObject().put("code", scan.contents))
    }
}
