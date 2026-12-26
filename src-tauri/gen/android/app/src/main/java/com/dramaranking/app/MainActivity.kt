package com.dramaranking.app

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import okhttp3.Dns
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import org.json.JSONObject

class MainActivity : TauriActivity() {
  private var webViewRef: WebView? = null
  private var safeTopDp: Float = 0f
  private var safeBottomDp: Float = 0f
  private var safeLeftDp: Float = 0f
  private var safeRightDp: Float = 0f
  private val downloading = AtomicBoolean(false)
  private val checking = AtomicBoolean(false)
  private val learnedIps = ConcurrentHashMap<InetAddress, Pair<Boolean, Long>>()
  private val lastPickedIp = ConcurrentHashMap<String, InetAddress>()

  private fun learnIp(addr: InetAddress, good: Boolean) {
    learnedIps[addr] = good to SystemClock.elapsedRealtime()
  }

  private fun getLearnedIp(addr: InetAddress): Boolean? {
    val entry = learnedIps[addr] ?: return null
    return if (SystemClock.elapsedRealtime() - entry.second < IP_CACHE_TTL_MS) entry.first else null
  }

  private val steadyDns = object : Dns {
    override fun lookup(hostname: String): List<InetAddress> {
      val found = Dns.SYSTEM.lookup(hostname)
      if (found.size < 2) {
        found.firstOrNull()?.let { lastPickedIp[hostname] = it }
        return found
      }

      if (found.none { getLearnedIp(it) == true }) {
        val latch = CountDownLatch(found.size)
        val firstWinnerAt = AtomicLong(0L)
        for (addr in found) {
          Thread {
            var ok = false
            try {
              Socket().use { s ->
                s.connect(InetSocketAddress(addr, 443), IP_PROBE_TIMEOUT_MS)
                ok = true
              }
            } catch (_: Exception) {
              ok = false
            } finally {
              if (ok && getLearnedIp(addr) != false) {
                learnIp(addr, true)
                firstWinnerAt.compareAndSet(0L, SystemClock.elapsedRealtime())
              }
              latch.countDown()
            }
          }.apply { isDaemon = true; start() }
        }

        val deadline = SystemClock.elapsedRealtime() + IP_PROBE_TIMEOUT_MS + IP_PROBE_GRACE_MS
        while (latch.count > 0 && SystemClock.elapsedRealtime() < deadline) {
          val wonAt = firstWinnerAt.get()
          if (wonAt > 0L && SystemClock.elapsedRealtime() - wonAt >= IP_PROBE_GRACE_MS) {
            break
          }
          try {
            latch.await(20L, TimeUnit.MILLISECONDS)
          } catch (_: InterruptedException) {
            break
          }
        }
      }

      val sorted = found.sortedBy {
        when (getLearnedIp(it)) {
          true -> 0
          null -> 1
          false -> 2
        }
      }
      sorted.firstOrNull()?.let { lastPickedIp[hostname] = it }
      return sorted
    }
  }

  private val steadyHttp: OkHttpClient by lazy {
    OkHttpClient.Builder()
      .dns(steadyDns)
      .followRedirects(false)
      .followSslRedirects(false)
      .connectTimeout(6, TimeUnit.SECONDS)
      .readTimeout(12, TimeUnit.SECONDS)
      .build()
  }

  private val prefs by lazy {
    getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
      navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT)
    )
    super.onCreate(savedInstanceState)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      window.isNavigationBarContrastEnforced = false
    }

    cleanupStaleApks()

    ViewCompat.setOnApplyWindowInsetsListener(window.decorView) { _, insets ->
      val bars = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
      )
      val density = resources.displayMetrics.density.coerceAtLeast(1f)
      safeTopDp = bars.top / density
      safeBottomDp = bars.bottom / density
      safeLeftDp = bars.left / density
      safeRightDp = bars.right / density
      pushInsetsToWebView()
      insets
    }

    val backCallback = object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        val wv = webViewRef
        if (wv == null) {
          isEnabled = false
          onBackPressedDispatcher.onBackPressed()
          isEnabled = true
          return
        }
        wv.evaluateJavascript("window.__handleNativeBack ? window.__handleNativeBack() : 'unknown'") { rawResult ->
          val res = rawResult?.trim('"')
          if (res == "handled") {
            return@evaluateJavascript
          }
          if (res == "unknown" && wv.canGoBack()) {
            wv.goBack()
            return@evaluateJavascript
          }
          isEnabled = false
          onBackPressedDispatcher.onBackPressed()
          isEnabled = true
        }
      }
    }
    onBackPressedDispatcher.addCallback(this, backCallback)
  }

  @SuppressLint("AddJavascriptInterface")
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webView.settings.mediaPlaybackRequiresUserGesture = false
    webView.settings.domStorageEnabled = true
    webViewRef = webView
    webView.addJavascriptInterface(DramaAndroidBridge(), "DramaAndroidBridge")
    ViewCompat.requestApplyInsets(window.decorView)
    pushInsetsToWebView()
  }

  override fun onResume() {
    super.onResume()
    val pendingPath = prefs.getString(KEY_PENDING_PATH, null) ?: return
    val file = File(pendingPath)
    if (!file.exists()) {
      clearPendingPrefs()
      return
    }

    val pendingVersion = prefs.getString(KEY_PENDING_VERSION, "") ?: ""
    val awaitingPerm = prefs.getBoolean(KEY_AWAITING_PERMISSION, false)
    val installerLaunched = prefs.getBoolean(KEY_INSTALLER_LAUNCHED, false)

    if (pendingVersion.isNotBlank() && compareSemver(pendingVersion, BuildConfig.VERSION_NAME) <= 0) {
      clearPendingApkAndFile()
      return
    }

    if (awaitingPerm && canRequestPackageInstallsCompat()) {
      prefs.edit().putBoolean(KEY_AWAITING_PERMISSION, false).apply()
      launchApkInstaller(file, pendingVersion)
    } else if (installerLaunched) {
      prefs.edit().putBoolean(KEY_INSTALLER_LAUNCHED, false).apply()
      emitUpdaterEvent("installer-returned", 0L, -1L, pendingVersion)
    }
  }

  private fun cleanupStaleApks() {
    runCatching {
      val updatesDir = File(cacheDir, "updates")
      if (!updatesDir.exists()) return
      val pendingPath = prefs.getString(KEY_PENDING_PATH, null)
      val pendingVersion = prefs.getString(KEY_PENDING_VERSION, "") ?: ""
      val keepPending =
        pendingPath != null &&
          File(pendingPath).exists() &&
          (pendingVersion.isBlank() || compareSemver(pendingVersion, BuildConfig.VERSION_NAME) > 0)

      if (!keepPending) {
        clearPendingPrefs()
      }

      val keepCanonical = if (keepPending) File(pendingPath!!).canonicalPath else null
      updatesDir.listFiles()?.forEach { f ->
        if (keepCanonical == null || f.canonicalPath != keepCanonical) {
          f.delete()
        }
      }
    }
  }

  private fun savePendingApk(path: String, version: String, sha256: String) {
    prefs.edit()
      .putString(KEY_PENDING_PATH, path)
      .putString(KEY_PENDING_VERSION, version)
      .putString(KEY_PENDING_SHA256, sha256)
      .putBoolean(KEY_AWAITING_PERMISSION, false)
      .putBoolean(KEY_INSTALLER_LAUNCHED, false)
      .apply()
  }

  private fun clearPendingPrefs() {
    prefs.edit()
      .remove(KEY_PENDING_PATH)
      .remove(KEY_PENDING_VERSION)
      .remove(KEY_PENDING_SHA256)
      .remove(KEY_AWAITING_PERMISSION)
      .remove(KEY_INSTALLER_LAUNCHED)
      .apply()
  }

  private fun clearPendingApkAndFile() {
    runCatching {
      val path = prefs.getString(KEY_PENDING_PATH, null)
      if (path != null) {
        val f = File(path)
        if (f.exists()) f.delete()
      }
      val updatesDir = File(cacheDir, "updates")
      if (updatesDir.exists()) {
        updatesDir.listFiles()?.forEach { it.delete() }
      }
    }
    clearPendingPrefs()
  }

  private fun compareSemver(aRaw: String, bRaw: String): Int {
    val aParts = aRaw.trim().removePrefix("v").removePrefix("V").split('+', '-')[0]
      .split('.').map { it.toIntOrNull() ?: 0 }
    val bParts = bRaw.trim().removePrefix("v").removePrefix("V").split('+', '-')[0]
      .split('.').map { it.toIntOrNull() ?: 0 }
    val len = maxOf(aParts.size, bParts.size, 3)
    for (i in 0 until len) {
      val av = aParts.getOrElse(i) { 0 }
      val bv = bParts.getOrElse(i) { 0 }
      if (av != bv) return if (av > bv) 1 else -1
    }
    return 0
  }

  private fun insetsJson(): String {
    return JSONObject()
      .put("top", safeTopDp)
      .put("bottom", safeBottomDp)
      .put("left", safeLeftDp)
      .put("right", safeRightDp)
      .toString()
  }

  private fun pushInsetsToWebView() {
    val wv = webViewRef ?: return
    val payload = insetsJson()
    wv.post {
      wv.evaluateJavascript("window.__applyNativeSafeInsets && window.__applyNativeSafeInsets($payload);", null)
    }
  }

  private fun emitUpdaterEvent(event: String, done: Long = 0L, total: Long = -1L, message: String = "") {
    val wv = webViewRef ?: return
    val escapedMsg = JSONObject.quote(message)
    val escapedEvent = JSONObject.quote(event)
    wv.post {
      wv.evaluateJavascript(
        "window.__onAndroidUpdateEvent && window.__onAndroidUpdateEvent($escapedEvent, $done, $total, $escapedMsg);",
        null
      )
    }
  }

  private fun canRequestPackageInstallsCompat(): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      packageManager.canRequestPackageInstalls()
    } else {
      true
    }
  }

  private fun openInstallUnknownAppsSettings() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      try {
        val intent = Intent(
          Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
          Uri.parse("package:$packageName")
        )
        startActivity(intent)
      } catch (_: ActivityNotFoundException) {
        emitUpdaterEvent(
          "error",
          0L,
          -1L,
          "Open Android Settings > Apps > Drama Ranking > Install unknown apps manually."
        )
      }
    }
  }

  private fun isAllowedGitHubHost(rawUrl: String, allowApi: Boolean = false): Boolean {
    val uri = Uri.parse(rawUrl)
    if (!uri.scheme.equals("https", ignoreCase = true)) return false
    val host = uri.host?.lowercase() ?: return false
    return host == "github.com" ||
      (allowApi && host == "api.github.com") ||
      host == "objects.githubusercontent.com" ||
      host == "release-assets.githubusercontent.com" ||
      host.endsWith(".githubusercontent.com")
  }

  private fun openResponseFollowingRedirects(
    rawUrl: String,
    allowApi: Boolean = false,
    rangeStart: Long = 0L
  ): Response {
    var currentUrl = rawUrl
    var redirects = 0
    while (true) {
      if (!isAllowedGitHubHost(currentUrl, allowApi = allowApi)) {
        throw SecurityException("Refused redirect to untrusted host")
      }
      val reqBuilder = Request.Builder()
        .url(currentUrl)
        .header("User-Agent", "DramaRanking-Android/${BuildConfig.VERSION_NAME}")
      if (allowApi && currentUrl.contains("api.github.com")) {
        reqBuilder.header("Accept", "application/vnd.github+json")
      }
      if (rangeStart > 0L) {
        reqBuilder.header("Range", "bytes=$rangeStart-")
      }
      val response = steadyHttp.newCall(reqBuilder.build()).execute()
      val code = response.code
      if (code in 301..308 && code != 304) {
        val nextLoc = response.header("Location")
          ?: run {
            response.close()
            throw IllegalStateException("Missing redirect location")
          }
        val resolved = URL(URL(currentUrl), nextLoc).toString()
        response.close()
        redirects += 1
        if (redirects > 8) throw IllegalStateException("Too many redirects")
        currentUrl = resolved
        continue
      }
      if (!response.isSuccessful && code != 416) {
        response.close()
        throw IllegalStateException("HTTP $code")
      }
      return response
    }
  }

  private fun fetchText(url: String, allowApi: Boolean = false): String {
    openResponseFollowingRedirects(url, allowApi = allowApi).use { response ->
      return response.body?.string() ?: throw IllegalStateException("Empty response")
    }
  }

  private fun pickApkAssetFromRelease(releaseJson: JSONObject, deviceAbi: String): JSONObject? {
    val assets = releaseJson.optJSONArray("assets") ?: return null
    val signed = mutableListOf<JSONObject>()
    val allApks = mutableListOf<JSONObject>()
    for (i in 0 until assets.length()) {
      val a = assets.optJSONObject(i) ?: continue
      val name = a.optString("name", "")
      val url = a.optString("browser_download_url", "")
      if (name.endsWith(".apk", ignoreCase = true) && url.startsWith("https://")) {
        allApks.add(a)
        if (!name.contains("unsigned", ignoreCase = true)) {
          signed.add(a)
        }
      }
    }
    val pool = if (signed.isNotEmpty()) signed else allApks
    if (pool.isEmpty()) return null
    val abi = deviceAbi.lowercase()
    val matcher: (String) -> Boolean = when {
      abi.contains("arm64") || abi.contains("aarch64") -> { n -> n.contains("arm64", true) || n.contains("aarch64", true) }
      abi.contains("armeabi") -> { n -> n.contains("armv7", true) || n.contains("armeabi", true) }
      abi.contains("x86_64") -> { n -> n.contains("x86_64", true) || n.contains("x64", true) }
      else -> { n -> n.contains("universal", true) }
    }
    return pool.firstOrNull { matcher(it.optString("name", "")) }
      ?: pool.firstOrNull { it.optString("name", "").contains("universal", true) }
      ?: pool.first()
  }

  private fun hasZipHeader(file: File): Boolean {
    if (!file.exists() || file.length() < 4) return false
    val magic = ByteArray(4)
    FileInputStream(file).use { input ->
      val n = input.read(magic)
      if (n < 4) return false
    }
    return magic[0] == 0x50.toByte() &&
      magic[1] == 0x4B.toByte() &&
      magic[2] == 0x03.toByte() &&
      magic[3] == 0x04.toByte()
  }

  private fun computeSha256(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    FileInputStream(file).use { input ->
      val buf = ByteArray(16 * 1024)
      while (true) {
        val n = input.read(buf)
        if (n <= 0) break
        digest.update(buf, 0, n)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }

  private fun launchApkInstaller(apkFile: File, targetVersion: String) {
    runOnUiThread {
      try {
        if (!apkFile.exists()) {
          clearPendingPrefs()
          emitUpdaterEvent("error", 0L, -1L, "Downloaded update file is missing. Please retry.")
          return@runOnUiThread
        }
        if (!canRequestPackageInstallsCompat()) {
          prefs.edit()
            .putString(KEY_PENDING_PATH, apkFile.absolutePath)
            .putString(KEY_PENDING_VERSION, targetVersion)
            .putBoolean(KEY_AWAITING_PERMISSION, true)
            .putBoolean(KEY_INSTALLER_LAUNCHED, false)
            .apply()
          emitUpdaterEvent(
            "needs-permission",
            0L,
            -1L,
            "Allow \"Install unknown apps\" for Drama Ranking, then return to finish updating."
          )
          openInstallUnknownAppsSettings()
          return@runOnUiThread
        }

        val contentUri = FileProvider.getUriForFile(
          this,
          "${packageName}.fileprovider",
          apkFile
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
          setDataAndType(contentUri, "application/vnd.android.package-archive")
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        prefs.edit()
          .putBoolean(KEY_AWAITING_PERMISSION, false)
          .putBoolean(KEY_INSTALLER_LAUNCHED, true)
          .apply()
        startActivity(installIntent)
        emitUpdaterEvent("installer-launched", 0L, -1L, targetVersion)
      } catch (e: ActivityNotFoundException) {
        prefs.edit().putBoolean(KEY_INSTALLER_LAUNCHED, false).apply()
        emitUpdaterEvent("error", 0L, -1L, "No Android package installer available on this device.")
      } catch (e: Exception) {
        prefs.edit().putBoolean(KEY_INSTALLER_LAUNCHED, false).apply()
        emitUpdaterEvent("error", 0L, -1L, e.message ?: "Could not launch Android installer")
      }
    }
  }

  private fun deriveApkUrl(version: String, repoSlug: String): Pair<String, String> {
    val cleanVer = version.trim().removePrefix("v").removePrefix("V")
    val assetName = "Drama-Ranking-$cleanVer-arm64.apk"
    val url = "https://github.com/$repoSlug/releases/download/v$cleanVer/$assetName"
    return url to assetName
  }

  private inner class DramaAndroidBridge {
    @JavascriptInterface
    fun getSafeAreaInsets(): String = insetsJson()

    @JavascriptInterface
    fun setSystemBarLight(isLight: Boolean) {
      runOnUiThread {
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = isLight
        controller.isAppearanceLightNavigationBars = isLight
      }
    }

    @JavascriptInterface
    fun getDeviceAbi(): String = Build.SUPPORTED_ABIS.firstOrNull() ?: ""

    @JavascriptInterface
    fun canInstallPackages(): Boolean = canRequestPackageInstallsCompat()

    @JavascriptInterface
    fun openInstallPermissionSettings() {
      runOnUiThread { openInstallUnknownAppsSettings() }
    }

    @JavascriptInterface
    fun getPendingApkInfo(): String {
      val path = prefs.getString(KEY_PENDING_PATH, null) ?: return ""
      val file = File(path)
      if (!file.exists()) {
        clearPendingPrefs()
        return ""
      }
      val version = prefs.getString(KEY_PENDING_VERSION, "") ?: ""
      if (version.isNotBlank() && compareSemver(version, BuildConfig.VERSION_NAME) <= 0) {
        clearPendingApkAndFile()
        return ""
      }
      return JSONObject()
        .put("version", version)
        .put("fileName", file.name)
        .put("size", file.length())
        .put("sha256", prefs.getString(KEY_PENDING_SHA256, "") ?: "")
        .put("awaitingPermission", prefs.getBoolean(KEY_AWAITING_PERMISSION, false))
        .toString()
    }

    @JavascriptInterface
    fun clearPendingApk() {
      clearPendingApkAndFile()
    }

    @JavascriptInterface
    fun installPendingApk(): Boolean {
      val path = prefs.getString(KEY_PENDING_PATH, null) ?: return false
      val file = File(path)
      if (!file.exists() || !hasZipHeader(file)) {
        clearPendingApkAndFile()
        return false
      }
      val version = prefs.getString(KEY_PENDING_VERSION, "") ?: ""
      launchApkInstaller(file, version)
      return true
    }

    @JavascriptInterface
    fun checkLatestAndroidUpdate(
      androidManifestUrl: String,
      desktopLatestJsonUrl: String,
      githubApiUrl: String,
      repoSlug: String
    ) {
      if (!checking.compareAndSet(false, true)) return
      Thread {
        val checkBegan = SystemClock.elapsedRealtime()
        var lastError = "Could not check for Android updates"
        try {
          // 1. Primary: CDN android-latest.json (steady DNS skips dead GitHub IPs immediately)
          try {
            val raw = fetchText(androidManifestUrl, allowApi = false)
            val json = JSONObject(raw)
            val ver = json.optString("version", "").trim().removePrefix("v").removePrefix("V")
            val dlUrl = json.optString("url", "").trim()
            if (ver.isNotBlank() && dlUrl.startsWith("https://")) {
              val result = JSONObject()
                .put("source", "android-manifest")
                .put("version", ver)
                .put("notes", json.optString("notes", "").trim())
                .put("downloadUrl", dlUrl)
                .put("assetName", json.optString("assetName", "Drama-Ranking-$ver-arm64.apk"))
                .put("releaseUrl", json.optString("releaseUrl", "https://github.com/$repoSlug/releases/tag/v$ver"))
                .put("sha256", json.optString("sha256", "").trim())
                .put("size", json.optLong("size", 0L))
                .put("elapsedMs", SystemClock.elapsedRealtime() - checkBegan)
              emitUpdaterEvent("check-result", 0L, -1L, result.toString())
              return@Thread
            }
          } catch (e: Exception) {
            lastError = "Manifest check failed: ${e.message ?: "error"}"
          }

          // 2. Secondary: GitHub Releases REST API (native, no CORS)
          try {
            val raw = fetchText(githubApiUrl, allowApi = true)
            val data = JSONObject(raw)
            val ver = data.optString("tag_name", data.optString("name", ""))
              .trim().removePrefix("v").removePrefix("V")
            if (ver.isNotBlank()) {
              val asset = pickApkAssetFromRelease(data, getDeviceAbi())
              val fallbackPair = deriveApkUrl(ver, repoSlug)
              val dlUrl = asset?.optString("browser_download_url", "")?.takeIf { it.isNotBlank() }
                ?: fallbackPair.first
              val assetName = asset?.optString("name", "")?.takeIf { it.isNotBlank() }
                ?: fallbackPair.second
              val result = JSONObject()
                .put("source", "github-api")
                .put("version", ver)
                .put("notes", data.optString("body", "").trim())
                .put("downloadUrl", dlUrl)
                .put("assetName", assetName)
                .put("releaseUrl", data.optString("html_url", "https://github.com/$repoSlug/releases/tag/v$ver"))
                .put("sha256", "")
                .put("size", asset?.optLong("size", 0L) ?: 0L)
                .put("elapsedMs", SystemClock.elapsedRealtime() - checkBegan)
              emitUpdaterEvent("check-result", 0L, -1L, result.toString())
              return@Thread
            }
          } catch (e: Exception) {
            lastError = "GitHub Releases responded with ${e.message ?: "error"}"
          }

          // 3. Tertiary: desktop updater/latest.json (native, zero CORS, derive deterministic arm64 APK URL)
          try {
            val raw = fetchText(desktopLatestJsonUrl, allowApi = false)
            val json = JSONObject(raw)
            val ver = json.optString("version", "").trim().removePrefix("v").removePrefix("V")
            if (ver.isNotBlank()) {
              val (dlUrl, assetName) = deriveApkUrl(ver, repoSlug)
              val result = JSONObject()
                .put("source", "updater-json")
                .put("version", ver)
                .put("notes", json.optString("notes", "").trim())
                .put("downloadUrl", dlUrl)
                .put("assetName", assetName)
                .put("releaseUrl", "https://github.com/$repoSlug/releases/tag/v$ver")
                .put("sha256", "")
                .put("size", 0L)
                .put("elapsedMs", SystemClock.elapsedRealtime() - checkBegan)
              emitUpdaterEvent("check-result", 0L, -1L, result.toString())
              return@Thread
            }
          } catch (e: Exception) {
            lastError = "$lastError (fallback failed: ${e.message ?: "error"})"
          }

          emitUpdaterEvent("check-error", 0L, -1L, lastError)
        } finally {
          checking.set(false)
        }
      }.start()
    }

    @JavascriptInterface
    fun downloadAndInstallApk(rawUrl: String, fileName: String) {
      downloadAndInstallApkVerified(rawUrl, fileName, "", "")
    }

    @JavascriptInterface
    fun downloadAndInstallApkVerified(
      rawUrl: String,
      fileName: String,
      expectedSha256: String,
      targetVersion: String
    ) {
      if (!isAllowedGitHubHost(rawUrl, allowApi = false)) {
        emitUpdaterEvent("error", 0L, -1L, "Refused download from untrusted host")
        return
      }
      if (!downloading.compareAndSet(false, true)) {
        return
      }

      Thread {
        try {
          val updatesDir = File(cacheDir, "updates").apply { mkdirs() }
          val safeName = fileName.replace(Regex("[^A-Za-z0-9._-]"), "_")
            .let { if (it.endsWith(".apk", ignoreCase = true)) it else "$it.apk" }
          val partFile = File(updatesDir, "$safeName.part")
          val finalFile = File(updatesDir, safeName)

          // Clean stale updates from other versions, but preserve matching .part to resume!
          val keepPart = partFile.canonicalPath
          updatesDir.listFiles()?.forEach { f ->
            if (f.canonicalPath != keepPart) f.delete()
          }
          clearPendingPrefs()

          var totalBytes = -1L
          var emptyHanded = 0
          var swaps = 0
          var downloaded = if (partFile.exists()) partFile.length() else 0L

          while (true) {
            emitUpdaterEvent("connecting", downloaded, totalBytes, targetVersion.trim())
            val before = downloaded
            var attemptErr: String? = null
            var lastHost: String? = null

            try {
              openResponseFollowingRedirects(rawUrl, allowApi = false, rangeStart = downloaded).use { response ->
                lastHost = response.request.url.host
                val code = response.code
                if (code == 416) {
                  // Already have all bytes (or stale range); verify below.
                  if (totalBytes <= 0L) totalBytes = downloaded
                } else {
                  val append = (code == 206 && downloaded > 0L)
                  if (!append) {
                    downloaded = 0L
                    if (partFile.exists()) partFile.delete()
                  }
                  val body = response.body ?: throw IllegalStateException("Empty APK response")
                  val remaining = body.contentLength()
                  totalBytes = if (remaining >= 0L) downloaded + remaining else totalBytes

                  var lastEmit = 0L
                  var watchAt = SystemClock.elapsedRealtime()
                  var watchBytes = downloaded
                  emitUpdaterEvent("progress", downloaded, totalBytes)

                  body.byteStream().use { input ->
                    FileOutputStream(partFile, append).use { output ->
                      val buffer = ByteArray(16 * 1024)
                      while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        output.write(buffer, 0, read)
                        downloaded += read
                        val now = SystemClock.elapsedRealtime()
                        if (now - lastEmit >= 80L) {
                          lastEmit = now
                          emitUpdaterEvent("progress", downloaded, totalBytes)
                        }
                        val elapsed = now - watchAt
                        if (elapsed >= DL_WATCH_MS) {
                          val rate = ((downloaded - watchBytes) * 1000L) / elapsed.coerceAtLeast(1L)
                          val nearlyDone = totalBytes > 0L && (totalBytes - downloaded) < DL_MIN_BYTES_PER_SEC
                          if (rate < DL_MIN_BYTES_PER_SEC && !nearlyDone && swaps < DL_MAX_SWAPS) {
                            swaps += 1
                            lastHost?.let { h -> lastPickedIp[h]?.let { learnIp(it, false) } }
                            throw IllegalStateException("Connection too slow, switching")
                          }
                          watchAt = now
                          watchBytes = downloaded
                        }
                      }
                      output.fd.sync()
                    }
                  }
                }
              }
            } catch (e: Exception) {
              attemptErr = e.message ?: "Connection interrupted"
              if (e is SecurityException) throw e
              lastHost?.let { h -> lastPickedIp[h]?.let { learnIp(it, false) } }
            }

            if (attemptErr == null && downloaded > 0L && (totalBytes <= 0L || downloaded == totalBytes)) {
              break
            }
            emptyHanded = if (downloaded > before) 0 else emptyHanded + 1
            if (emptyHanded >= DL_MAX_RETRIES) {
              throw IllegalStateException(attemptErr ?: "Download incomplete ($downloaded of $totalBytes bytes)")
            }
            Thread.sleep(350L * emptyHanded)
          }

          if (downloaded <= 0L) {
            throw IllegalStateException("Downloaded APK is empty")
          }
          if (totalBytes > 0L && downloaded != totalBytes) {
            throw IllegalStateException("Download incomplete ($downloaded of $totalBytes bytes)")
          }
          if (!hasZipHeader(partFile)) {
            partFile.delete()
            throw IllegalStateException("Downloaded file is not a valid APK package")
          }
          val expectedHash = expectedSha256.trim().lowercase()
          val actualHash = if (expectedHash.isNotBlank()) computeSha256(partFile) else ""
          if (expectedHash.isNotBlank() && actualHash != expectedHash) {
            partFile.delete()
            throw IllegalStateException("APK integrity verification failed (SHA-256 mismatch)")
          }

          if (finalFile.exists()) finalFile.delete()
          if (!partFile.renameTo(finalFile)) {
            partFile.copyTo(finalFile, overwrite = true)
            partFile.delete()
          }

          savePendingApk(finalFile.absolutePath, targetVersion.trim(), actualHash)
          emitUpdaterEvent("progress", downloaded, if (totalBytes > 0L) totalBytes else downloaded)
          downloading.set(false)
          launchApkInstaller(finalFile, targetVersion.trim())
        } catch (e: Exception) {
          downloading.set(false)
          emitUpdaterEvent("error", 0L, -1L, e.message ?: "APK download failed")
        }
      }.start()
    }
  }

  companion object {
    private const val PREFS_NAME = "drama_ranking_updater"
    private const val KEY_PENDING_PATH = "pending_apk_path"
    private const val KEY_PENDING_VERSION = "pending_apk_version"
    private const val KEY_PENDING_SHA256 = "pending_apk_sha256"
    private const val KEY_AWAITING_PERMISSION = "awaiting_permission"
    private const val KEY_INSTALLER_LAUNCHED = "installer_launched"
    private const val IP_PROBE_TIMEOUT_MS = 1500
    private const val IP_PROBE_GRACE_MS = 80L
    private const val IP_CACHE_TTL_MS = 5L * 60L * 1000L
    private const val DL_WATCH_MS = 8000L
    private const val DL_MIN_BYTES_PER_SEC = 60L * 1024L
    private const val DL_MAX_RETRIES = 4
    private const val DL_MAX_SWAPS = 8
  }
}
