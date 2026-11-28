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
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.CyclingPedalingCadenceRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ElevationGainedRecord
import androidx.health.connect.client.records.ExerciseSegment
import androidx.health.connect.client.records.HydrationRecord
import androidx.health.connect.client.records.NutritionRecord
import androidx.health.connect.client.records.PowerRecord
import androidx.health.connect.client.records.SpeedRecord
import androidx.health.connect.client.records.Vo2MaxRecord
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.units.Energy
import androidx.health.connect.client.units.Length
import androidx.health.connect.client.units.Mass
import androidx.health.connect.client.units.Percentage
import androidx.health.connect.client.units.Power
import androidx.health.connect.client.units.Velocity
import androidx.health.connect.client.units.Volume
import org.json.JSONObject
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
 * Bridge to Health Connect. Raw records go to the web layer unchanged apart from
 * units; mapping, de-duplication and baselines live in TypeScript where they are
 * tested (web/src/health/core.ts). Writes come ready-made from web/src/health/write.ts
 * with the app's id as clientRecordId, so writing again replaces instead of duplicating.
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
            "distance" to HealthPermission.getReadPermission(DistanceRecord::class),
            "speed" to HealthPermission.getReadPermission(SpeedRecord::class),
            "power" to HealthPermission.getReadPermission(PowerRecord::class),
            "elevation" to HealthPermission.getReadPermission(ElevationGainedRecord::class),
            "vo2Max" to HealthPermission.getReadPermission(Vo2MaxRecord::class),
            "history" to HISTORY,
            "write:exercise" to HealthPermission.getWritePermission(ExerciseSessionRecord::class),
            "write:distance" to HealthPermission.getWritePermission(DistanceRecord::class),
            "write:speed" to HealthPermission.getWritePermission(SpeedRecord::class),
            "write:power" to HealthPermission.getWritePermission(PowerRecord::class),
            "write:nutrition" to HealthPermission.getWritePermission(NutritionRecord::class),
            "write:hydration" to HealthPermission.getWritePermission(HydrationRecord::class),
            "write:weight" to HealthPermission.getWritePermission(WeightRecord::class),
            "write:bodyFat" to HealthPermission.getWritePermission(BodyFatRecord::class),
        )
        val WRITE_TYPES: Map<String, KClass<out Record>> = mapOf(
            "exercise" to ExerciseSessionRecord::class, "distance" to DistanceRecord::class, "speed" to SpeedRecord::class,
            "power" to PowerRecord::class, "nutrition" to NutritionRecord::class, "hydration" to HydrationRecord::class,
            "weight" to WeightRecord::class, "bodyFat" to BodyFatRecord::class,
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
                    "exercise" -> {
                        val granted = client.permissionController.getGrantedPermissions()
                        readAll(ExerciseSessionRecord::class, start, end).map { r ->
                            base(r, r.startTime, r.endTime).put("exerciseType", r.exerciseType).put("title", r.title)
                                .put("detail", sessionDetail(r, granted))
                        }
                    }
                    "vo2Max" -> off(readAll(Vo2MaxRecord::class, start, end)) { r ->
                        base(r, r.time, r.time).put("vo2", r.vo2MillilitersPerMinuteKilogram)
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

    /**
     * What Health Connect holds inside one exercise session: segments and laps of the
     * record, totals and averages aggregated over its time range (Health Connect picks
     * one source where several overlap), and the heart-rate samples. Only types whose
     * read permission is granted are asked for.
     */
    private suspend fun sessionDetail(r: ExerciseSessionRecord, granted: Set<String>): JSObject {
        val d = JSObject()
        d.put("segments", JSArray(r.segments.map { s ->
            JSObject().put("start", s.startTime.toEpochMilli()).put("end", s.endTime.toEpochMilli()).put("type", s.segmentType).put("reps", s.repetitions)
        }))
        d.put("laps", JSArray(r.laps.map { l ->
            JSObject().put("start", l.startTime.toEpochMilli()).put("end", l.endTime.toEpochMilli()).put("lengthM", l.length?.inMeters)
        }))
        val has = { key: String -> PERMISSIONS[key] in granted }
        val metrics = mutableSetOf<AggregateMetric<*>>()
        if (has("distance")) metrics += DistanceRecord.DISTANCE_TOTAL
        if (has("elevation")) metrics += ElevationGainedRecord.ELEVATION_GAINED_TOTAL
        if (has("steps")) metrics += StepsRecord.COUNT_TOTAL
        if (has("totalCalories")) metrics += TotalCaloriesBurnedRecord.ENERGY_TOTAL
        if (has("power")) { metrics += PowerRecord.POWER_AVG; metrics += PowerRecord.POWER_MAX }
        if (has("speed")) metrics += SpeedRecord.SPEED_AVG
        if (has("exercise")) metrics += CyclingPedalingCadenceRecord.RPM_AVG
        val range = TimeRangeFilter.between(r.startTime, r.endTime)
        if (metrics.isNotEmpty()) {
            val a = client.aggregate(AggregateRequest(metrics, range))
            d.put("distanceM", a[DistanceRecord.DISTANCE_TOTAL]?.inMeters)
            d.put("elevationM", a[ElevationGainedRecord.ELEVATION_GAINED_TOTAL]?.inMeters)
            d.put("steps", a[StepsRecord.COUNT_TOTAL])
            d.put("kcal", a[TotalCaloriesBurnedRecord.ENERGY_TOTAL]?.inKilocalories)
            d.put("avgWatts", a[PowerRecord.POWER_AVG]?.inWatts)
            d.put("maxWatts", a[PowerRecord.POWER_MAX]?.inWatts)
            d.put("avgSpeed", a[SpeedRecord.SPEED_AVG]?.inMetersPerSecond)
            d.put("avgCadence", a[CyclingPedalingCadenceRecord.RPM_AVG])
        }
        if (has("heartRate")) {
            d.put("hr", JSArray(readAll(HeartRateRecord::class, r.startTime, r.endTime).flatMap { h ->
                h.samples.filter { it.time >= r.startTime && it.time <= r.endTime }.map { JSArray(listOf(it.time.toEpochMilli(), it.beatsPerMinute)) }
            }))
        }
        return d
    }

    /** write({ records: [...] }) -> { ok: [clientId], failed: [clientId] }. Logs counts only. */
    @PluginMethod
    fun write(call: PluginCall) {
        val arr = call.getArray("records") ?: return call.reject("records is required", "bad_request")
        val t0 = System.currentTimeMillis()
        scope.launch {
            val built = mutableListOf<Pair<String, Record>>()
            val failed = mutableListOf<String>()
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val id = o.optString("clientId")
                try {
                    built += id to toRecord(o)
                } catch (e: IllegalArgumentException) {
                    failed += id
                }
            }
            try {
                if (built.isNotEmpty()) client.insertRecords(built.map { it.second })
                Log.d(TAG, "write ok, ${built.size} records, ${failed.size} refused, ${System.currentTimeMillis() - t0} ms")
                call.resolve(JSObject().put("ok", JSArray(built.map { it.first })).put("failed", JSArray(failed)))
            } catch (e: Exception) {
                Log.d(TAG, "write failed: ${e.javaClass.simpleName}, ${built.size} records")
                fail(call, e)
            }
        }
    }

    /** remove({ kind, clientIds }) deletes records this app wrote, by clientRecordId. */
    @PluginMethod
    fun remove(call: PluginCall) {
        val type = WRITE_TYPES[call.getString("kind") ?: ""] ?: return call.reject("Unknown kind", "bad_request")
        val ids = call.getArray("clientIds")?.toList<String>() ?: emptyList()
        scope.launch {
            try {
                if (ids.isNotEmpty()) client.deleteRecords(type, emptyList(), ids)
                Log.d(TAG, "remove ok, ${ids.size} records")
                call.resolve()
            } catch (e: Exception) {
                Log.d(TAG, "remove failed: ${e.javaClass.simpleName}")
                fail(call, e)
            }
        }
    }

    private fun JSONObject.num(k: String): Double? = if (has(k) && !isNull(k)) optDouble(k).takeIf { !it.isNaN() } else null
    private fun offset(t: Instant) = ZoneId.systemDefault().rules.getOffset(t)

    /** One app record to a Health Connect record. Throws IllegalArgumentException when Health Connect would refuse it. */
    private fun toRecord(o: JSONObject): Record {
        val meta = Metadata.manualEntry(clientRecordId = o.getString("clientId"), clientRecordVersion = o.getLong("version"))
        val start = Instant.ofEpochMilli(o.getLong("start"))
        val end = Instant.ofEpochMilli(o.getLong("end"))
        val g = { k: String -> o.num(k)?.let { Mass.grams(it) } }
        val mg = { k: String -> o.num(k)?.let { Mass.milligrams(it) } }
        val ug = { k: String -> o.num(k)?.let { Mass.micrograms(it) } }
        return when (o.getString("kind")) {
            "exercise" -> {
                val segs = o.optJSONArray("segments")?.let { a -> (0 until a.length()).map { a.getJSONObject(it) } } ?: emptyList()
                fun session(withSegments: Boolean) = ExerciseSessionRecord(
                    startTime = start, startZoneOffset = offset(start), endTime = end, endZoneOffset = offset(end), metadata = meta,
                    exerciseType = o.getInt("exerciseType"), title = o.optString("title").ifEmpty { null },
                    notes = if (o.isNull("notes")) null else o.optString("notes").ifEmpty { null },
                    segments = if (!withSegments) emptyList() else segs.map { s ->
                        ExerciseSegment(Instant.ofEpochMilli(s.getLong("start")), Instant.ofEpochMilli(s.getLong("end")), s.getInt("type"), s.optInt("reps", 0))
                    },
                )
                // A segment type Health Connect does not allow in this session type: keep the session without segments.
                try { session(true) } catch (e: IllegalArgumentException) { session(false) }
            }
            "distance" -> DistanceRecord(startTime = start, startZoneOffset = offset(start), endTime = end, endZoneOffset = offset(end),
                distance = Length.meters(o.getDouble("meters")), metadata = meta)
            "speed" -> SpeedRecord(startTime = start, startZoneOffset = offset(start), endTime = end, endZoneOffset = offset(end),
                samples = listOf(SpeedRecord.Sample(start, Velocity.metersPerSecond(o.getDouble("metersPerSecond")))), metadata = meta)
            "power" -> PowerRecord(startTime = start, startZoneOffset = offset(start), endTime = end, endZoneOffset = offset(end),
                samples = listOf(PowerRecord.Sample(start, Power.watts(o.getDouble("watts")))), metadata = meta)
            "nutrition" -> NutritionRecord(
                startTime = start, startZoneOffset = offset(start), endTime = end, endZoneOffset = offset(end), metadata = meta,
                energy = o.num("energyKcal")?.let { Energy.kilocalories(it) }, protein = g("protein"), totalCarbohydrate = g("totalCarbohydrate"),
                totalFat = g("totalFat"), dietaryFiber = g("dietaryFiber"), sugar = g("sugar"), saturatedFat = g("saturatedFat"),
                sodium = mg("sodium"), potassium = mg("potassium"), calcium = mg("calcium"), iron = mg("iron"), magnesium = mg("magnesium"),
                zinc = mg("zinc"), vitaminC = mg("vitaminC"), vitaminD = ug("vitaminD"), vitaminB12 = ug("vitaminB12"), folate = ug("folate"),
                vitaminA = ug("vitaminA"), vitaminE = mg("vitaminE"), vitaminK = ug("vitaminK"), thiamin = mg("thiamin"), riboflavin = mg("riboflavin"),
                vitaminB6 = mg("vitaminB6"), niacin = mg("niacin"), phosphorus = mg("phosphorus"), selenium = ug("selenium"), iodine = ug("iodine"),
                copper = mg("copper"), name = o.optString("name").ifEmpty { null }, mealType = o.optInt("mealType", 0),
            )
            "hydration" -> HydrationRecord(startTime = start, startZoneOffset = offset(start), endTime = end, endZoneOffset = offset(end),
                volume = Volume.milliliters(o.getDouble("ml")), metadata = meta)
            "weight" -> WeightRecord(time = start, zoneOffset = offset(start), weight = Mass.kilograms(o.getDouble("kg")), metadata = meta)
            "bodyFat" -> BodyFatRecord(time = start, zoneOffset = offset(start), percentage = Percentage(o.getDouble("percent")), metadata = meta)
            else -> throw IllegalArgumentException("unknown kind")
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
        metrics: Set<AggregateMetric<*>>,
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
