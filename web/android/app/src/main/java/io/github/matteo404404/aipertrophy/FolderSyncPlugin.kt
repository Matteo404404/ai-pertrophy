package io.github.matteo404404.aipertrophy

import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import androidx.documentfile.provider.DocumentFile
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * A folder the user picks once (for example a Syncthing folder), kept with a persisted
 * permission. The app reads the other devices' files there and writes only its own.
 */
@CapacitorPlugin(name = "FolderSync")
class FolderSyncPlugin : Plugin() {
    private val io = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    @PluginMethod
    fun pick(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
        startActivityForResult(call, intent, "onPicked")
    }

    @ActivityCallback
    fun onPicked(call: PluginCall, result: ActivityResult) {
        val uri = result.data?.data ?: return call.resolve(JSObject().put("uri", null as String?))
        context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        val name = DocumentFile.fromTreeUri(context, uri)?.name ?: "folder"
        call.resolve(JSObject().put("uri", uri.toString()).put("name", name))
    }

    private fun dir(call: PluginCall): DocumentFile? {
        val uri = call.getString("uri") ?: return null
        return DocumentFile.fromTreeUri(context, Uri.parse(uri))?.takeIf { it.canRead() }
    }

    @PluginMethod
    fun list(call: PluginCall) {
        io.launch {
            try {
                val d = dir(call) ?: return@launch call.reject("The sync folder is not accessible; choose it again", "no_access")
                call.resolve(JSObject().put("names", JSArray(d.listFiles().filter { it.isFile }.mapNotNull { it.name })))
            } catch (e: Exception) {
                call.reject(e.message ?: "list failed", "error", e)
            }
        }
    }

    @PluginMethod
    fun read(call: PluginCall) {
        val name = call.getString("name") ?: return call.reject("name is required", "bad_request")
        io.launch {
            try {
                val f = dir(call)?.findFile(name) ?: return@launch call.reject("$name not found", "not_found")
                val text = context.contentResolver.openInputStream(f.uri)!!.bufferedReader().use { it.readText() }
                call.resolve(JSObject().put("text", text))
            } catch (e: Exception) {
                call.reject(e.message ?: "read failed", "error", e)
            }
        }
    }

    @PluginMethod
    fun write(call: PluginCall) {
        val name = call.getString("name") ?: return call.reject("name is required", "bad_request")
        val text = call.getString("text") ?: return call.reject("text is required", "bad_request")
        io.launch {
            try {
                val d = dir(call) ?: return@launch call.reject("The sync folder is not accessible; choose it again", "no_access")
                val f = d.findFile(name) ?: d.createFile("application/json", name) ?: return@launch call.reject("could not create $name", "error")
                context.contentResolver.openOutputStream(f.uri, "wt")!!.bufferedWriter().use { it.write(text) }
                call.resolve()
            } catch (e: Exception) {
                call.reject(e.message ?: "write failed", "error", e)
            }
        }
    }
}
