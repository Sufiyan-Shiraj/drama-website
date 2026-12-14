package com.dramaranking.app

import android.annotation.SuppressLint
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
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONObject

class MainActivity : TauriActivity() {
  private var webViewRef: WebView? = null
  private var safeTopDp: Float = 0f
  private var safeBottomDp: Float = 0f
  private var safeLeftDp: Float = 0f
  private var safeRightDp: Float = 0f
  private val downloading = AtomicBoolean(false)
  @Volatile private var pendingApkPath: String? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
      navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT)
    )
    super.onCreate(savedInstanceState)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      window.isNavigationBarContrastEnforced = false
    }

    // Clear stale APK downloads from previous runs
    runCatching {
      val updatesDir = File(cacheDir, "updates")
      if (updatesDir.exists()) {
        updatesDir.listFiles()?.forEach { it.delete() }
      }
    }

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
    webViewRef = webView
    webView.addJavascriptInterface(DramaAndroidBridge(), "DramaAndroidBridge")
    ViewCompat.requestApplyInsets(window.decorView)
    pushInsetsToWebView()
  }

  override fun onResume() {
    super.onResume()
    val pending = pendingApkPath
    if (pending != null && canRequestPackageInstallsCompat()) {
      val file = File(pending)
      if (file.exists()) {
        pendingApkPath = null
        launchApkInstaller(file)
      }
    }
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
      val intent = Intent(
        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
        Uri.parse("package:$packageName")
      ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      startActivity(intent)
    }
  }

  private fun isAllowedApkUrl(rawUrl: String): Boolean {
    val uri = Uri.parse(rawUrl)
    if (!uri.scheme.equals("https", ignoreCase = true)) return false
    val host = uri.host?.lowercase() ?: return false
    return host == "github.com" ||
      host == "objects.githubusercontent.com" ||
      host == "release-assets.githubusercontent.com" ||
      host.endsWith(".githubusercontent.com")
  }

  private fun launchApkInstaller(apkFile: File) {
    try {
      if (!canRequestPackageInstallsCompat()) {
        pendingApkPath = apkFile.absolutePath
        emitUpdaterEvent(
          "needs-permission",
          0L,
          -1L,
          "Allow \"Install unknown apps\" for Drama Ranking, then return to finish updating."
        )
        runOnUiThread { openInstallUnknownAppsSettings() }
        return
      }

      pendingApkPath = null
      val contentUri = FileProvider.getUriForFile(
        this,
        "${packageName}.fileprovider",
        apkFile
      )
      val installIntent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(contentUri, "application/vnd.android.package-archive")
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      startActivity(installIntent)
      emitUpdaterEvent("installer-launched")
    } catch (e: Exception) {
      emitUpdaterEvent("error", 0L, -1L, e.message ?: "Could not launch Android installer")
    }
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
    fun installPendingApk(): Boolean {
      val path = pendingApkPath ?: return false
      val file = File(path)
      if (!file.exists()) {
        pendingApkPath = null
        return false
      }
      launchApkInstaller(file)
      return true
    }

    @JavascriptInterface
    fun downloadAndInstallApk(rawUrl: String, fileName: String) {
      if (!isAllowedApkUrl(rawUrl)) {
        emitUpdaterEvent("error", 0L, -1L, "Refused download from untrusted host")
        return
      }
      if (!downloading.compareAndSet(false, true)) {
        return
      }

      Thread {
        var conn: HttpURLConnection? = null
        try {
          val updatesDir = File(cacheDir, "updates").apply { mkdirs() }
          updatesDir.listFiles()?.forEach { it.delete() }

          val safeName = fileName.replace(Regex("[^A-Za-z0-9._-]"), "_")
            .let { if (it.endsWith(".apk", ignoreCase = true)) it else "$it.apk" }
          val partFile = File(updatesDir, "$safeName.part")
          val finalFile = File(updatesDir, safeName)

          var currentUrl = rawUrl
          var redirects = 0
          while (true) {
            if (!isAllowedApkUrl(currentUrl)) {
              throw SecurityException("Redirected to untrusted host")
            }
            conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
              instanceFollowRedirects = false
              connectTimeout = 15000
              readTimeout = 30000
              setRequestProperty("User-Agent", "DramaRanking-Android")
            }
            val code = conn.responseCode
            if (code in 301..308 && code != 304) {
              val nextLoc = conn.getHeaderField("Location")
                ?: throw IllegalStateException("Missing redirect location")
              val resolved = URL(URL(currentUrl), nextLoc).toString()
              conn.disconnect()
              redirects += 1
              if (redirects > 8) throw IllegalStateException("Too many redirects")
              currentUrl = resolved
              continue
            }
            if (code !in 200..299) {
              throw IllegalStateException("Download failed with HTTP $code")
            }
            break
          }

          val totalBytes = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            conn!!.contentLengthLong
          } else {
            conn!!.contentLength.toLong()
          }
          var downloaded = 0L
          var lastEmit = 0L

          emitUpdaterEvent("progress", 0L, totalBytes)

          conn.inputStream.use { input ->
            FileOutputStream(partFile).use { output ->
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
              }
              output.fd.sync()
            }
          }

          if (finalFile.exists()) finalFile.delete()
          if (!partFile.renameTo(finalFile)) {
            partFile.copyTo(finalFile, overwrite = true)
            partFile.delete()
          }

          emitUpdaterEvent("progress", downloaded, if (totalBytes > 0) totalBytes else downloaded)
          downloading.set(false)
          launchApkInstaller(finalFile)
        } catch (e: Exception) {
          downloading.set(false)
          emitUpdaterEvent("error", 0L, -1L, e.message ?: "APK download failed")
        } finally {
          conn?.disconnect()
        }
      }.start()
    }
  }
}
