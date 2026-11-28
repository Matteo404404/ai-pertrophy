package io.github.matteo404404.aipertrophy

import android.content.Intent
import android.net.Uri
import android.util.Log
import android.os.Build
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.aggregate.AggregationResultGroupedByPeriod
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.BodyFatRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.time.Instant
import java.time.LocalDateTime
import java.time.Period
import java.time.ZoneId
import kotlin.reflect.KClass
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Read-only bridge to Health Connect. Raw records go to the web layer unchanged
 * apart from units; mapping, de-duplication and baselines live in TypeScript where
 * they are tested (web/src/health/core.ts).
 */
@CapacitorPlugin(name = "HealthConnect")
class HealthConnectPlugin : Plugin() {
    // Health Connect calls are suspending and do not block the main thread. With the
    // coroutine on Dispatchers.IO (build 0c7d13e8) no request reached Health Connect on
    // the test phone, so the calls stay on Main as in the build that worked; turning
    // records into JSON, the only heavy work, runs on Dispatchers.Default (see off()).
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val client by lazy { HealthConnectClient.getOrCreate(context) }

    companion object {
        /** Logcat tag. Only types, time ranges, counts and durations are logged, never values. */
        const val TAG = "AIP-HC"
        const val PROVIDER = "com.google.android.apps.healthdata"
        const val HISTORY = "android.permission.health.READ_HEALTH_DATA_HISTORY"
        val PERMISSIONS: Map<String, String> = mapOf(
            "steps" to HealthPermission.getReadPermission(StepsRecord::class),
            "sleep" to HealthPermission.getReadPermission(SleepSessionRecord::class),
            "heartRate" to HealthPermission.getReadPermission(HeartRateRecord::class),
            "restingHeartRate" to HealthPermission.getReadPermission(RestingHeartRateRecord::class),
            "hrv" to HealthPermission.getReadPermission(HeartRateVariabilityRmssdRecord::class),
            "weight" to HealthPermission.getReadPermission(WeightRecord::class),
            "bodyFat" to HealthPermission.getReadPermission(BodyFatRecord::class),
            "exercise" to HealthPermission.getReadPermission(ExerciseSessionRecord::class),
            "activeCalories" to HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
            "totalCalories" to HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class),
            "history" to HISTORY,
        )
    }

    @PluginMethod
    fun availability(call: PluginCall) {
        val status = when (HealthConnectClient.getSdkStatus(context, PROVIDER)) {
            HealthConnectClient.SDK_AVAILABLE -> "available"
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "update_required"
            else -> if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) "unsupported" else "not_installed"
        }
        call.resolve(JSObject().put("status", status))
    }

    /** Opens Health Connect: its settings when present, else its app page for installing. */
    @PluginMethod
    fun openHealthConnect(call: PluginCall) {
        val installed = HealthConnectClient.getSdkStatus(context, PROVIDER) == HealthConnectClient.SDK_AVAILABLE
        val intent = if (installed) {
            HealthConnectClient.getHealthConnectManageDataIntent(context, PROVIDER)
        } else {
            Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$PROVIDER&url=healthconnect%3A%2F%2Fonboarding"))
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(intent)
            call.resolve()
        } catch (e: Exception) {
            call.reject("Could not open Health Connect", "open_failed", e)
        }
    }

    @PluginMethod
    fun grantedPermissions(call: PluginCall) {
        scope.launch {
            try {
                call.resolve(JSObject().put("granted", grantedTypes()))
            } catch (e: Exception) {
                fail(call, e)
            }
        }
    }

    @PluginMethod
    fun requestHealthPermissions(call: PluginCall) {
        val types = call.getArray("types")?.toList<String>() ?: emptyList()
        val wanted = types.mapNotNull { PERMISSIONS[it] }.toSet()
        if (wanted.isEmpty()) return call.reject("No known permission types", "bad_request")
        val intent = PermissionController.createRequestPermissionResultContract().createIntent(context, wanted)
        startActivityForResult(call, intent, "onPermissionResult")
    }

    @ActivityCallback
    fun onPermissionResult(call: PluginCall, @Suppress("UNUSED_PARAMETER") result: ActivityResult) {
        // The result intent is not reliable across Android versions; ask Health Connect instead.
        grantedPermissions(call)
    }

    private suspend fun grantedTypes(): JSArray {
        val granted = client.permissionController.getGrantedPermissions()
        return JSArray(PERMISSIONS.filterValues { it in granted }.keys.toList())
    }

    /** read({ type, startMs, endMs }) -> { records: [...] } */
    @PluginMethod
    fun read(call: PluginCall) {
        val type = call.getString("type") ?: return call.reject("type is required", "bad_request")
        val start = Instant.ofEpochMilli(call.getLong("startMs") ?: return call.reject("startMs is required", "bad_request"))
        val end = Instant.ofEpochMilli(call.getLong("endMs") ?: System.currentTimeMillis())
        Log.d(TAG, "read $type ${start}..${end}")
        val t0 = System.currentTimeMillis()
        scope.launch {
            try {
                // The web layer asks for bounded chunks (about 30 days) and times each one out.
                val records = when (type) {
                    "sleep" -> off(readAll(SleepSessionRecord::class, start, end)) { r ->
                        base(r, r.startTime, r.endTime).put("title", r.title).put("stages", JSArray(r.stages.map { s ->
                            JSObject().put("start", s.startTime.toEpochMilli()).put("end", s.endTime.toEpochMilli()).put("stage", s.stage)
                        }))
                    }
                    "restingHeartRate" -> off(readAll(RestingHeartRateRecord::class, start, end)) { r ->
                        base(r, r.time, r.time).put("bpm", r.beatsPerMinute)
                    }
                    "hrv" -> off(readAll(HeartRateVariabilityRmssdRecord::class, start, end)) { r ->
                        base(r, r.time, r.time).put("rmssdMs", r.heartRateVariabilityMillis)
                    }
                    "weight" -> off(readAll(WeightRecord::class, start, end)) { r ->
                        base(r, r.time, r.time).put("kg", r.weight.inKilograms)
                    }
                    "bodyFat" -> off(readAll(BodyFatRecord::class, start, end)) { r ->
                        base(r, r.time, r.time).put("percent", r.percentage.value)
                    }
                    "exercise" -> off(readAll(ExerciseSessionRecord::class, start, end)) { r ->
                        base(r, r.startTime, r.endTime).put("exerciseType", r.exerciseType).put("title", r.title)
                    }
                    "steps" -> daily(start, end, setOf(StepsRecord.COUNT_TOTAL)) { g ->
                        JSObject().put("steps", g.result[StepsRecord.COUNT_TOTAL])
                    }
                    "heartRate" -> daily(start, end, setOf(HeartRateRecord.BPM_AVG, HeartRateRecord.BPM_MIN, HeartRateRecord.BPM_MAX)) { g ->
                        JSObject().put("avg", g.result[HeartRateRecord.BPM_AVG]).put("min", g.result[HeartRateRecord.BPM_MIN])
                            .put("max", g.result[HeartRateRecord.BPM_MAX])
                    }
                    "activeCalories" -> daily(start, end, setOf(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL)) { g ->
                        JSObject().put("kcal", g.result[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.inKilocalories)
                    }
                    "totalCalories" -> daily(start, end, setOf(TotalCaloriesBurnedRecord.ENERGY_TOTAL)) { g ->
                        JSObject().put("kcal", g.result[TotalCaloriesBurnedRecord.ENERGY_TOTAL]?.inKilocalories)
                    }
                    else -> null
                }
                if (records == null) return@launch call.reject("Unknown type $type", "bad_request")
                Log.d(TAG, "read $type ok, ${records.size} records, ${System.currentTimeMillis() - t0} ms")
                call.resolve(JSObject().put("records", JSArray(records)))
            } catch (e: Exception) {
                Log.d(TAG, "read $type failed: ${e.javaClass.simpleName}, ${System.currentTimeMillis() - t0} ms")
                fail(call, e)
            }
        }
    }

    private suspend fun <T> off(list: List<T>, f: (T) -> JSObject): List<JSObject> =
        withContext(Dispatchers.Default) { list.map(f) }

    private fun base(r: Record, start: Instant, end: Instant): JSObject = JSObject()
        .put("id", r.metadata.id)
        .put("start", start.toEpochMilli())
        .put("end", end.toEpochMilli())
        .put("origin", r.metadata.dataOrigin.packageName)

    private suspend fun <T : Record> readAll(type: KClass<T>, start: Instant, end: Instant): List<T> {
        val out = mutableListOf<T>()
        var token: String? = null
        do {
            val resp = client.readRecords(ReadRecordsRequest(type, TimeRangeFilter.between(start, end), pageToken = token))
            out += resp.records
            token = resp.pageToken
        } while (!token.isNullOrEmpty())
        return out
    }

    /** Daily totals in the phone's time zone. Health Connect merges overlapping sources itself. */
    private suspend fun daily(
        start: Instant, end: Instant,
        metrics: Set<androidx.health.connect.client.aggregate.AggregateMetric<*>>,
        pick: (AggregationResultGroupedByPeriod) -> JSObject,
    ): List<JSObject> {
        val zone = ZoneId.systemDefault()
        val from = LocalDateTime.ofInstant(start, zone).toLocalDate().atStartOfDay()
        val to = LocalDateTime.ofInstant(end, zone)
        return client.aggregateGroupByPeriod(
            AggregateGroupByPeriodRequest(metrics, TimeRangeFilter.between(from, to), Period.ofDays(1)),
        ).map { g ->
            pick(g).put("date", g.startTime.toLocalDate().toString())
                .put("origins", JSArray(g.result.dataOrigins.map { it.packageName }))
        }
    }

    private fun fail(call: PluginCall, e: Exception) {
        when (e) {
            is SecurityException -> call.reject("Permission not granted", "permission_denied", e)
            is IllegalStateException -> call.reject("Health Connect is not available", "not_installed", e)
            else -> call.reject(e.message ?: "Health Connect error", "error", e)
        }
    }
}
