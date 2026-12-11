package expo.modules.assaywidget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Writes the user-opted-in portfolio summary to the widget's private SharedPreferences and asks the launcher widget to redraw.
 * Passing null clears it. Nothing is read back from the widget and nothing leaves the device.
 */
class AssayWidgetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AssayWidget")

    Function("setPortfolio") { text: String? ->
      val ctx = appContext.reactContext ?: return@Function false
      val prefs = ctx.getSharedPreferences("assay_widget", Context.MODE_PRIVATE).edit()
      if (text == null) prefs.remove("portfolio").remove("updated") else prefs.putString("portfolio", text).putLong("updated", System.currentTimeMillis())
      prefs.apply()
      val mgr = AppWidgetManager.getInstance(ctx)
      val cn = ComponentName(ctx.packageName, ctx.packageName + ".AssayWidget")
      val ids = mgr.getAppWidgetIds(cn)
      if (ids.isNotEmpty()) {
        ctx.sendBroadcast(Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE).setComponent(cn).putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids))
      }
      true
    }
  }
}
