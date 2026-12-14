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

// 1. Patch JSONSerializationUtils.kt:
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

// 2. Patch SolanaMobileWalletAdapterModule.kt:
//    - Run `invoke(...)` inside `launch { ... }` (Dispatchers.IO) so `.get()` never blocks RN's NativeModules thread
//    - Cap `endSession()` close wait to 600ms and resolve(true) even if the wallet already closed its socket
//      (fixes the 10-second ASSOCIATION_TIMEOUT_MS freeze + "Failed to end session" rejection after Confirm!)
let moduleKt = fs.readFileSync(moduleKtPath, 'utf8');

if (!moduleKt.includes('CLOSE_SESSION_TIMEOUT_MS')) {
  moduleKt = moduleKt.replace(
    'private const val ASSOCIATION_TIMEOUT_MS = 10000',
    'private const val ASSOCIATION_TIMEOUT_MS = 10000\n        private const val CLOSE_SESSION_TIMEOUT_MS = 600'
  );

  const oldInvokeAndEnd = `    @ReactMethod
    override fun invoke(method: String, params: ReadableMap?, promise: Promise): Unit =
        sessionState?.let {
            Log.d(TAG, "invoke \`$method\` with params $params")
            try {
                val result = it.client
                    .methodCall(method, convertMapToJson(params), CLIENT_TIMEOUT_MS)
                    .get() as JSONObject
                promise.resolve(convertJsonToMap(result))
            } catch (e: ExecutionException) {
                val cause = e.cause
                if (cause is JsonRpc20Client.JsonRpc20RemoteException) {
                    val userInfo = Arguments.createMap()
                    userInfo.putInt("jsonRpcErrorCode", cause.code)
                    promise.reject("JSON_RPC_ERROR", cause, userInfo)
                } else if (cause is TimeoutException) {
                    promise.reject("Timed out waiting for response", e)
                } else {
                    throw e
                }
            } catch (e: Throwable) {
                Log.e(TAG, "Failed to invoke \`$method\` with params $params", e)
                promise.reject(e)
            }
        } ?: throw NullPointerException(
            "Tried to invoke \`$method\` without an active session"
        )

    @ReactMethod
    override fun endSession(promise: Promise): Unit {
        sessionState?.let {
            launch {
                Log.d(TAG, "endSession")
                try {
                    it.localAssociation
                        .close()
                        .get(ASSOCIATION_TIMEOUT_MS.toLong(), TimeUnit.MILLISECONDS)
                    cleanup()
                    promise.resolve(true)
                } catch (e: TimeoutException) {
                    Log.e(TAG, "Timed out waiting for local association to close", e)
                    cleanup()
                    promise.reject("Failed to end session", e)
                } catch (e: Throwable) {
                    Log.e(TAG, "Failed to end session", e)
                    cleanup()
                    promise.reject("Failed to end session", e)
                }
            }
        } ?: throw NullPointerException("Tried to end a session without an active session")
    }`;

  const newInvokeAndEnd = `    @ReactMethod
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
        launch {
            Log.d(TAG, "invoke \`$method\` with params $jsonParams")
            try {
                val result = activeSession.client
                    .methodCall(method, jsonParams, CLIENT_TIMEOUT_MS)
                    .get() as JSONObject
                promise.resolve(convertJsonToMap(result))
            } catch (e: ExecutionException) {
                val cause = e.cause
                if (cause is JsonRpc20Client.JsonRpc20RemoteException) {
                    val userInfo = Arguments.createMap()
                    userInfo.putInt("jsonRpcErrorCode", cause.code)
                    promise.reject("JSON_RPC_ERROR", cause, userInfo)
                } else if (cause is TimeoutException) {
                    promise.reject("Timed out waiting for response", e)
                } else {
                    promise.reject(cause ?: e)
                }
            } catch (e: Throwable) {
                Log.e(TAG, "Failed to invoke \`$method\`", e)
                promise.reject(e)
            }
        }
    }

    @ReactMethod
    override fun endSession(promise: Promise): Unit {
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
            } catch (e: TimeoutException) {
                Log.w(TAG, "Wallet already closed association socket; completing endSession cleanly")
            } catch (e: Throwable) {
                Log.w(TAG, "Ignoring close exception during endSession", e)
            } finally {
                cleanup()
                promise.resolve(true)
            }
        }
    }`;

  // Normalize CRLF -> LF for matching
  const normalized = moduleKt.replace(/\r\n/g, '\n');
  if (!normalized.includes(oldInvokeAndEnd)) {
    console.error('[patch-mwa] ERROR: Could not match invoke/endSession block in SolanaMobileWalletAdapterModule.kt');
    process.exit(1);
  }
  moduleKt = normalized.replace(oldInvokeAndEnd, newInvokeAndEnd);
  fs.writeFileSync(moduleKtPath, moduleKt, 'utf8');
}

console.log('[patch-mwa] Successfully patched MWA Android Kotlin module (non-blocking invoke, 600ms clean endSession, Long JSON serialization).');
