// Launcher widget: two quick actions (Scan to pay, Get paid) that open ASSAY through its own deep-link scheme.
// The portfolio value line is OPT-IN (off by default, toggled in More) so balances are not exposed on a home screen unless the user chooses.
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins')
const fs = require('fs')
const path = require('path')

module.exports = function withAssayWidget(config) {
  const pkg = config.android.package
  const scheme = config.scheme
  config = withDangerousMod(config, ['android', async (cfg) => {
    const root = cfg.modRequest.platformProjectRoot
    const main = path.join(root, 'app/src/main')
    const jdir = path.join(main, 'java', ...pkg.split('.'))
    fs.mkdirSync(jdir, { recursive: true })
    fs.mkdirSync(path.join(main, 'res/layout'), { recursive: true })
    fs.mkdirSync(path.join(main, 'res/xml'), { recursive: true })
    fs.mkdirSync(path.join(main, 'res/drawable'), { recursive: true })
    fs.writeFileSync(path.join(jdir, 'AssayWidget.kt'), `package ${pkg}

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

class AssayWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    for (id in ids) {
      val views = RemoteViews(context.packageName, R.layout.assay_widget)
      // Portfolio value is shown only when the user opted in inside the app (stored on-device); otherwise the line stays hidden.
      val prefs = context.getSharedPreferences("assay_widget", Context.MODE_PRIVATE)
      val portfolio = prefs.getString("portfolio", null)
      if (portfolio != null) {
        views.setTextViewText(R.id.assay_widget_value, portfolio)
        views.setViewVisibility(R.id.assay_widget_value, android.view.View.VISIBLE)
      } else {
        views.setViewVisibility(R.id.assay_widget_value, android.view.View.GONE)
      }
      views.setOnClickPendingIntent(R.id.assay_widget_value, link(context, 3, "${scheme}://"))
      views.setOnClickPendingIntent(R.id.assay_widget_scan, link(context, 1, "${scheme}://scan"))
      views.setOnClickPendingIntent(R.id.assay_widget_get_paid, link(context, 2, "${scheme}://merchant"))
      manager.updateAppWidget(id, views)
    }
  }
  private fun link(context: Context, code: Int, uri: String): PendingIntent {
    val i = Intent(Intent.ACTION_VIEW, Uri.parse(uri)).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(context, code, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }
}
`)
    fs.writeFileSync(path.join(main, 'res/layout/assay_widget.xml'), `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:layout_width="match_parent" android:layout_height="match_parent"
  android:orientation="vertical" android:background="@drawable/assay_widget_bg" android:padding="8dp" android:gravity="center">
  <TextView android:id="@+id/assay_widget_value" android:layout_width="match_parent" android:layout_height="wrap_content"
    android:gravity="center" android:textColor="#FFFFFF" android:textStyle="bold" android:textSize="18sp" android:visibility="gone"
    android:contentDescription="ASSAY portfolio reference value" />
  <LinearLayout android:layout_width="match_parent" android:layout_height="0dp" android:layout_weight="1" android:orientation="horizontal" android:gravity="center">
  <TextView android:id="@+id/assay_widget_scan" android:layout_width="0dp" android:layout_height="match_parent" android:layout_weight="1"
    android:gravity="center" android:text="Scan to pay" android:textColor="#FFFFFF" android:textStyle="bold" android:textSize="15sp"
    android:contentDescription="ASSAY: scan a payment QR code" />
  <TextView android:id="@+id/assay_widget_get_paid" android:layout_width="0dp" android:layout_height="match_parent" android:layout_weight="1"
    android:gravity="center" android:text="Get paid" android:textColor="#F2B63C" android:textStyle="bold" android:textSize="15sp"
    android:contentDescription="ASSAY: create a payment request" />
  </LinearLayout>
</LinearLayout>
`)
    fs.writeFileSync(path.join(main, 'res/drawable/assay_widget_bg.xml'), `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle"><solid android:color="#3F26D0" /><corners android:radius="16dp" /></shape>
`)
    fs.writeFileSync(path.join(main, 'res/xml/assay_widget_info.xml'), `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
  android:minWidth="180dp" android:minHeight="72dp" android:updatePeriodMillis="0"
  android:initialLayout="@layout/assay_widget" android:resizeMode="horizontal|vertical" android:widgetCategory="home_screen" />
`)
    return cfg
  }])
  return withAndroidManifest(config, (cfg) => {
    const m = cfg.modResults.manifest
    m['uses-feature'] = (m['uses-feature'] || []).filter((f) => f.$['android:name'] !== 'android.hardware.nfc')
    m['uses-feature'].push({ $: { 'android:name': 'android.hardware.nfc', 'android:required': 'false' } })
    const app = m.application[0]
    app.receiver = (app.receiver || []).filter((r) => r.$['android:name'] !== `${pkg}.AssayWidget`)
    app.receiver.push({
      $: { 'android:name': `${pkg}.AssayWidget`, 'android:exported': 'false', 'android:label': 'ASSAY quick actions' },
      'intent-filter': [{ action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }] }],
      'meta-data': [{ $: { 'android:name': 'android.appwidget.provider', 'android:resource': '@xml/assay_widget_info' } }],
    })
    return cfg
  })
}
