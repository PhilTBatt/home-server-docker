package home.hub.app

import android.graphics.Bitmap
import android.net.http.SslError
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.ByteArrayInputStream

private const val ERROR_PAGE = "\"chrome-error:\""

class HubPages(private val app: MainActivity) : WebViewClient() {
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        val address = request.url.toString()
        when (whereGoes(address, !request.isForMainFrame)) {
            Goes.HERE -> return false
            Goes.CHROME -> app.openInChrome(address)
            Goes.BROWSER -> app.openOutside(address)
            Goes.NOWHERE -> Unit
        }
        return true
    }

    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        val scheme = request.url.scheme
        if (isHub(request.url.toString()) || scheme == "blob" || scheme == "data") return null
        return WebResourceResponse("text/plain", "utf-8", 403, "Not the hub", emptyMap(), ByteArrayInputStream(ByteArray(0)))
    }

    override fun onPageCommitVisible(view: WebView, url: String) {
        view.evaluateJavascript("location.protocol") { if (it == ERROR_PAGE) app.couldNotReach("hub.home isn\u2019t answering", url) else app.arrived() }
    }

    override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
        view.evaluateJavascript("delete Navigator.prototype.usb; delete window.NDEFReader", null)
        app.moved(url)
    }

    override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) = app.moved(url)

    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
        if (request.isForMainFrame) app.couldNotReach(reasonFor(error.errorCode), request.url.toString())
    }

    override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
        if (request.isForMainFrame && response.statusCode >= 500) app.couldNotReach("The server\u2019s up, but the hub didn\u2019t answer", request.url.toString())
    }

    override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
        handler.cancel()
        app.couldNotReach("Something answered as hub.home, but not with your server\u2019s own certificate", error.url)
    }

    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        app.engineStopped()
        return true
    }

    private fun reasonFor(code: Int): String = when (code) {
        ERROR_HOST_LOOKUP -> "This phone can\u2019t find hub.home. Check you\u2019re on the home Wi-Fi or Tailscale"
        ERROR_CONNECT, ERROR_TIMEOUT, ERROR_IO -> "hub.home isn\u2019t answering"
        ERROR_FAILED_SSL_HANDSHAKE -> "Something answered as hub.home, but not with your server\u2019s own certificate"
        else -> "Something went wrong on the way"
    }
}

class HubAsks(private val app: MainActivity) : WebChromeClient() {
    override fun onPermissionRequest(request: PermissionRequest) {
        if (isHub(request.origin.toString().removeSuffix("/"))) app.askFor(request) else request.deny()
    }

    override fun onPermissionRequestCanceled(request: PermissionRequest) = app.stopAskingFor(request)

    override fun onShowFileChooser(view: WebView, answer: ValueCallback<Array<android.net.Uri>>, wanted: FileChooserParams): Boolean = app.choose(wanted, answer)

    override fun onGeolocationPermissionsShowPrompt(origin: String, answer: GeolocationPermissions.Callback) = answer.invoke(origin, false, false)
}
