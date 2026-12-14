const fs = require('fs');
const path = require('path');

const mwaAndroidDir = path.join(
  __dirname,
  '..',
  'node_modules',
  '@solana-mobile',
  'mobile-wallet-adapter-protocol',
  'android',
  'src',
  'main',
  'java',
  'com',
  'solanamobile',
  'mobilewalletadapter',
  'reactnative'
);

const moduleKtPath = path.join(mwaAndroidDir, 'SolanaMobileWalletAdapterModule.kt');
const jsonKtPath = path.join(mwaAndroidDir, 'JSONSerializationUtils.kt');

if (!fs.existsSync(moduleKtPath) || !fs.existsSync(jsonKtPath)) {
  console.error('[patch-mwa] ERROR: MWA Kotlin files not found at', mwaAndroidDir);
  process.exit(1);
}

// 1. Overwrite JSONSerializationUtils.kt (idempotent):
//    - Omit ReadableType.Null keys (prevents JS `undefined` options bridging as `"min_context_slot": null`)
//    - Serialize integer doubles as Long (prevents `385123456` becoming `"3.85123456E8"` in org.json.JSONObject)
const patchedJsonKt = `package com.solanamobile.mobilewalletadapter.reactnative

import com.facebook.react.bridge.*
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import kotlin.math.floor

object JSONSerializationUtils {
    @Throws(JSONException::class)
    fun convertMapToJson(readableMap: ReadableMap?): JSONObject {
        val json = JSONObject()
        readableMap?.keySetIterator()?.let { iterator ->
            while (iterator.hasNextKey()) {
                val key = iterator.nextKey()
                when (readableMap.getType(key)) {
                    ReadableType.Array -> json.put(
                        key,
                        readableMap.getArray(key)?.let { convertArrayToJson(it) }
                    )
                    ReadableType.Boolean -> json.put(key, readableMap.getBoolean(key))
                    ReadableType.Map -> json.put(key, convertMapToJson(readableMap.getMap(key)))
                    ReadableType.Null -> {
                        // Omit null/undefined optional fields so wallets don't fail strict JSON-RPC schema checks
                    }
                    ReadableType.Number -> {
                        val num = readableMap.getDouble(key)
                        if (num.isFinite() && floor(num) == num) {
                            json.put(key, num.toLong())
                        } else {
                            json.put(key, num)
                        }
                    }
                    ReadableType.String -> json.put(key, readableMap.getString(key))
                }
            }
        }
        return json
    }

    @Throws(JSONException::class)
    private fun convertArrayToJson(readableArray: ReadableArray?): JSONArray {
        val array = JSONArray()
        readableArray?.let {
            for (i in 0 until readableArray.size()) {
                when (readableArray.getType(i)) {
                    ReadableType.Array -> array.put(convertArrayToJson(readableArray.getArray(i)))
                    ReadableType.Boolean -> array.put(readableArray.getBoolean(i))
                    ReadableType.Map -> array.put(convertMapToJson(readableArray.getMap(i)))
                    ReadableType.Null -> {}
                    ReadableType.Number -> {
                        val num = readableArray.getDouble(i)
                        if (num.isFinite() && floor(num) == num) {
                            array.put(num.toLong())
                        } else {
                            array.put(num)
                        }
                    }
                    ReadableType.String -> array.put(readableArray.getString(i))
                }
            }
        }
        return array
    }

    @Throws(JSONException::class)
    fun convertJsonToMap(jsonObject: JSONObject): ReadableMap {
        val map: WritableMap = WritableNativeMap()
        val iterator = jsonObject.keys()
        while (iterator.hasNext()) {
            val key = iterator.next()
            when (val value = jsonObject[key]) {
                is Boolean -> map.putBoolean(key, value)
                is Double -> map.putDouble(key, value)
                is Int -> map.putInt(key, value)
                is Long -> map.putDouble(key, value.toDouble())
                is JSONArray -> map.putArray(key, convertJsonToArray(value))
                is JSONObject -> map.putMap(key, convertJsonToMap(value))
                is String -> map.putString(key, value)
                else -> map.putString(key, value.toString())
            }
        }
        return map
    }

    @Throws(JSONException::class)
    private fun convertJsonToArray(jsonArray: JSONArray): ReadableArray {
        val array: WritableArray = WritableNativeArray()
        for (i in 0 until jsonArray.length()) {
            when (val value = jsonArray[i]) {
                is Boolean -> array.pushBoolean(value)
                is Double -> array.pushDouble(value)
                is Int -> array.pushInt(value)
                is Long -> array.pushDouble(value.toDouble())
                is JSONArray -> array.pushArray(convertJsonToArray(value))
                is JSONObject -> array.pushMap(convertJsonToMap(value))
                is String -> array.pushString(value)
                else -> array.pushString(value.toString())
            }
        }
        return array
    }
}
`;

fs.writeFileSync(jsonKtPath, patchedJsonKt, 'utf8');

// 2. Overwrite SolanaMobileWalletAdapterModule.kt (idempotent):
//    - Non-blocking invoke(...) on Dispatchers.IO with AtomicBoolean promise guard
//    - Fast 600ms clean endSession(...) that cancels pending invoke & resolves true
//    - Mid-session Activity cancel detection: if the wallet Activity closes while an invoke() is pending,
//      gracefully cancel & reject after 1500ms instead of hanging 90s on CLIENT_TIMEOUT_MS
//    - Stale session mutex recovery in startSession(...) so retries never deadlock
const patchedModuleKt = `package com.solanamobile.mobilewalletadapter.reactnative

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.util.Log
import com.facebook.react.bridge.*
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import com.solana.mobilewalletadapter.clientlib.protocol.JsonRpc20Client
import com.solana.mobilewalletadapter.clientlib.protocol.MobileWalletAdapterClient
import com.solana.mobilewalletadapter.clientlib.scenario.LocalAssociationIntentCreator
import com.solana.mobilewalletadapter.clientlib.scenario.LocalAssociationScenario
import com.solana.mobilewalletadapter.common.protocol.SessionProperties.ProtocolVersion
import com.solanamobile.mobilewalletadapter.reactnative.JSONSerializationUtils.convertJsonToMap
import com.solanamobile.mobilewalletadapter.reactnative.JSONSerializationUtils.convertMapToJson
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import org.json.JSONObject

class SolanaMobileWalletAdapterModule(reactContext: ReactApplicationContext) :
    SolanaMobileWalletAdapterSpec(reactContext), CoroutineScope {

    data class SessionState(
        val client: MobileWalletAdapterClient,
        val localAssociation: LocalAssociationScenario,
    )

    override val coroutineContext =
        Dispatchers.IO + CoroutineName("SolanaMobileWalletAdapterModuleScope") + SupervisorJob()

    companion object {
        const val NAME = "SolanaMobileWalletAdapter"
        private const val TAG = "SolanaMobileWalletAdapterModule"
        private const val ASSOCIATION_TIMEOUT_MS = 10000
        private const val CLOSE_SESSION_TIMEOUT_MS = 600
        private const val CLIENT_TIMEOUT_MS = 90000
        private const val REQUEST_LOCAL_ASSOCIATION = 0
    }

    // Used to ensure that you can't start more than one session at a time.
    private val mutex: Mutex = Mutex()

    @Volatile
    private var sessionState: SessionState? = null

    @Volatile
    private var associationResultCallback: ((Int) -> Unit)? = null

    @Volatile
    private var sessionEstablished: Boolean = false

    @Volatile
    private var activeInvokeJob: Job? = null

    @Volatile
    private var activeInvokePromise: Promise? = null

    @Volatile
    private var activeInvokeSettled: AtomicBoolean? = null

    private val mActivityEventListener: ActivityEventListener =
        object : BaseActivityEventListener() {
            override fun onActivityResult(
                activity: Activity,
                requestCode: Int,
                resultCode: Int,
                data: Intent?
            ) {
                if (requestCode == REQUEST_LOCAL_ASSOCIATION)
                    associationResultCallback?.invoke(resultCode)
            }
        }

    private val sessionBackgroundTaskConfig
        get() = HeadlessJsTaskConfig(
            "SolanaMobileWalletAdapterSessionBackgroundTask",
            Arguments.createMap(),
            0,
            true
        )

    init {
        reactContext.addActivityEventListener(mActivityEventListener)
    }

    override fun getName(): String {
        return NAME
    }

    private fun settleActiveInvokeWithError(code: String, message: String) {
        val promise = activeInvokePromise
        val settled = activeInvokeSettled
        if (promise != null && settled != null && settled.compareAndSet(false, true)) {
            promise.reject(code, message)
        }
        activeInvokePromise = null
        activeInvokeSettled = null
    }

    private fun forceCloseStaleSession() {
        Log.w(TAG, "Recovering stale MWA session before starting a new session")
        activeInvokeJob?.cancel()
        activeInvokeJob = null
        settleActiveInvokeWithError("ERROR_SESSION_CLOSED", "Previous wallet session closed.")
        val stale = sessionState
        if (stale != null) {
            try {
                stale.localAssociation
                    .close()
                    .get(400L, TimeUnit.MILLISECONDS)
            } catch (_: Throwable) {
                // Ignore stale close failure
            }
        }
        cleanup()
    }

    @ReactMethod
    override fun startSession(config: ReadableMap?, promise: Promise): Unit {
        launch {
            val acquired = withTimeoutOrNull(1500L) {
                mutex.lock()
                true
            } ?: false
            if (!acquired) {
                forceCloseStaleSession()
                mutex.lock()
            }

            Log.d(TAG, "startSession with config $config")
            var sessionTaskId: Int? = null
            val startSettled = AtomicBoolean(false)
            val headlessJsTaskContext = HeadlessJsTaskContext.getInstance(reactApplicationContext)

            val rejectStart = { code: String, err: Throwable ->
                if (startSettled.compareAndSet(false, true)) {
                    promise.reject(code, err)
                }
            }
            val resolveStart = { map: WritableMap ->
                if (startSettled.compareAndSet(false, true)) {
                    promise.resolve(map)
                }
            }

            val finishHeadlessTask = { taskId: Int? ->
                try {
                    if (taskId != null && headlessJsTaskContext.isTaskRunning(taskId)) {
                        headlessJsTaskContext.finishTask(taskId)
                    }
                    Unit
                } catch (e: Exception) {
                    Log.w(TAG, "Failed to finish headless JS task", e)
                }
            }

            try {
                sessionEstablished = false
                val uriPrefix = config?.getString("baseUri")?.let { Uri.parse(it) }
                val localAssociation = LocalAssociationScenario(CLIENT_TIMEOUT_MS)
                val intent =
                    LocalAssociationIntentCreator.createAssociationIntent(
                        uriPrefix,
                        localAssociation.port,
                        localAssociation.session
                    )
                withContext(Dispatchers.Main) {
                    sessionTaskId = headlessJsTaskContext.startTask(sessionBackgroundTaskConfig)
                }
                associationResultCallback = { resultCode ->
                    finishHeadlessTask(sessionTaskId)

                    if (!sessionEstablished && resultCode == Activity.RESULT_CANCELED) {
                        Log.d(TAG, "Local association cancelled by user before session start")
                        rejectStart(
                            "ERROR_ASSOCIATION_CANCELLED",
                            LocalAssociationScenario.ConnectionFailedException(
                                "Local association cancelled by user"
                            )
                        )
                        launch {
                            try {
                                localAssociation.close().get(CLOSE_SESSION_TIMEOUT_MS.toLong(), TimeUnit.MILLISECONDS)
                            } catch (_: Throwable) {
                            }
                        }
                    } else if (sessionEstablished) {
                        // Wallet Activity closed mid-session. Give the local WebSocket 1500ms to deliver any final response,
                        // then cancel any hanging invoke() rather than freezing until CLIENT_TIMEOUT_MS (90s).
                        launch {
                            delay(1500L)
                            if (sessionState?.localAssociation === localAssociation && activeInvokePromise != null) {
                                Log.w(TAG, "Wallet Activity closed mid-invoke; cancelling hanging invoke")
                                activeInvokeJob?.cancel()
                                activeInvokeJob = null
                                settleActiveInvokeWithError(
                                    "ERROR_ASSOCIATION_CANCELLED",
                                    "Wallet closed before completing the request."
                                )
                                try {
                                    localAssociation.close().get(CLOSE_SESSION_TIMEOUT_MS.toLong(), TimeUnit.MILLISECONDS)
                                } catch (_: Throwable) {
                                }
                                cleanup(localAssociation)
                            }
                        }
                    }
                }
                reactApplicationContext.currentActivity?.apply {
                    startActivityForResult(intent, REQUEST_LOCAL_ASSOCIATION)
                } ?: throw NullPointerException(
                    "Could not find a current activity from which to launch a local association"
                )
                val client = localAssociation.start()
                    .get(ASSOCIATION_TIMEOUT_MS.toLong(), TimeUnit.MILLISECONDS)
                sessionState = SessionState(client, localAssociation)
                sessionEstablished = true
                val sessionPropertiesMap: WritableMap = WritableNativeMap()
                sessionPropertiesMap.putString(
                    "protocol_version",
                    when (localAssociation.session.sessionProperties.protocolVersion) {
                        ProtocolVersion.LEGACY -> "legacy"
                        ProtocolVersion.V1 -> "v1"
                    }
                )
                resolveStart(sessionPropertiesMap)
            } catch (e: ActivityNotFoundException) {
                Log.e(TAG, "Found no installed wallet that supports the mobile wallet protocol", e)
                finishHeadlessTask(sessionTaskId)
                cleanup()
                rejectStart("ERROR_WALLET_NOT_FOUND", e)
            } catch (e: TimeoutException) {
                Log.e(TAG, "Timed out waiting for local association to be ready", e)
                finishHeadlessTask(sessionTaskId)
                cleanup()
                rejectStart("ERROR_SESSION_TIMEOUT", e)
            } catch (e: InterruptedException) {
                Log.w(TAG, "Interrupted while waiting for local association to be ready", e)
                finishHeadlessTask(sessionTaskId)
                cleanup()
                rejectStart("ERROR_ASSOCIATION_CANCELLED", e)
            } catch (e: ExecutionException) {
                Log.e(TAG, "Failed establishing local association with wallet", e.cause)
                finishHeadlessTask(sessionTaskId)
                cleanup()
                rejectStart("ERROR_SESSION_CLOSED", e.cause ?: e)
            } catch (e: Throwable) {
                Log.e(TAG, "Failed to start session", e)
                finishHeadlessTask(sessionTaskId)
                cleanup()
                rejectStart("ERROR_SESSION_CLOSED", e)
            }
        }
    }

    @ReactMethod
    override fun invoke(method: String, params: ReadableMap?, promise: Promise): Unit {
        val activeSession = sessionState
        if (activeSession == null) {
            promise.reject("ERROR_SESSION_CLOSED", "Tried to invoke \`$method\` without an active session")
            return
        }
        val jsonParams = try {
            convertMapToJson(params)
        } catch (e: Throwable) {
            promise.reject(e)
            return
        }
        val settled = AtomicBoolean(false)
        activeInvokePromise = promise
        activeInvokeSettled = settled
        val job = launch {
            Log.d(TAG, "invoke \`$method\` with params $jsonParams")
            try {
                val result = activeSession.client
                    .methodCall(method, jsonParams, CLIENT_TIMEOUT_MS)
                    .get(CLIENT_TIMEOUT_MS.toLong(), TimeUnit.MILLISECONDS) as JSONObject
                if (settled.compareAndSet(false, true)) {
                    promise.resolve(convertJsonToMap(result))
                }
            } catch (e: ExecutionException) {
                val cause = e.cause
                if (settled.compareAndSet(false, true)) {
                    if (cause is JsonRpc20Client.JsonRpc20RemoteException) {
                        val userInfo = Arguments.createMap()
                        userInfo.putInt("jsonRpcErrorCode", cause.code)
                        promise.reject("JSON_RPC_ERROR", cause, userInfo)
                    } else if (cause is TimeoutException) {
                        promise.reject("ERROR_SESSION_TIMEOUT", cause)
                    } else {
                        promise.reject("ERROR_SESSION_CLOSED", cause ?: e)
                    }
                }
            } catch (e: TimeoutException) {
                if (settled.compareAndSet(false, true)) {
                    promise.reject("ERROR_SESSION_TIMEOUT", e)
                }
            } catch (e: CancellationException) {
                if (settled.compareAndSet(false, true)) {
                    promise.reject("ERROR_ASSOCIATION_CANCELLED", e)
                }
            } catch (e: InterruptedException) {
                if (settled.compareAndSet(false, true)) {
                    promise.reject("ERROR_ASSOCIATION_CANCELLED", e)
                }
            } catch (e: Throwable) {
                Log.e(TAG, "Failed to invoke \`$method\`", e)
                if (settled.compareAndSet(false, true)) {
                    promise.reject(e)
                }
            } finally {
                if (activeInvokePromise === promise) {
                    activeInvokeJob = null
                    activeInvokePromise = null
                    activeInvokeSettled = null
                }
            }
        }
        activeInvokeJob = job
    }

    @ReactMethod
    override fun endSession(promise: Promise): Unit {
        activeInvokeJob?.cancel()
        activeInvokeJob = null
        settleActiveInvokeWithError("ERROR_SESSION_CLOSED", "Wallet session ended.")

        val activeSession = sessionState
        if (activeSession == null) {
            cleanup()
            promise.resolve(true)
            return
        }
        launch {
            Log.d(TAG, "endSession")
            try {
                activeSession.localAssociation
                    .close()
                    .get(CLOSE_SESSION_TIMEOUT_MS.toLong(), TimeUnit.MILLISECONDS)
            } catch (_: TimeoutException) {
                Log.w(TAG, "Wallet already closed association socket; completing endSession cleanly")
            } catch (e: Throwable) {
                Log.w(TAG, "Ignoring close exception during endSession", e)
            } finally {
                cleanup(activeSession.localAssociation)
                promise.resolve(true)
            }
        }
    }

    private fun cleanup(expectedAssociation: LocalAssociationScenario? = null) {
        if (expectedAssociation != null && sessionState != null && sessionState?.localAssociation !== expectedAssociation) {
            return
        }
        sessionState = null
        sessionEstablished = false
        associationResultCallback = null
        activeInvokeJob = null
        activeInvokePromise = null
        activeInvokeSettled = null
        try {
            if (mutex.isLocked) {
                mutex.unlock()
            }
        } catch (_: IllegalStateException) {
            // Mutex already unlocked
        }
    }
}
`;

fs.writeFileSync(moduleKtPath, patchedModuleKt, 'utf8');

console.log('[patch-mwa] Successfully patched MWA Android Kotlin module (idempotent full-file patch with mid-session cancel & stale mutex recovery).');
