package expo.modules.orcaquickactions

import android.content.Intent
import android.net.Uri
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class OrcaQuickAction : Record {
  @Field val title: String = ""
  @Field val subtitle: String = ""
  @Field val url: String = ""
}

// A shortcut is an ordinary link into the app, so React Native's Linking receives the tap.
class OrcaQuickActionsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("OrcaQuickActions")
    Events("onQuickAction")

    AsyncFunction("setItems") { items: List<OrcaQuickAction> ->
      val context = appContext.reactContext ?: return@AsyncFunction
      val shortcuts = items.filter { it.title.isNotBlank() }.mapIndexed { index, item ->
        val uri = Uri.parse(item.url)
        // Stable across a rename, so a pinned shortcut is updated and not duplicated.
        val id = listOf("pairedHostId", "executionHost", "botId")
          .joinToString("/") { uri.getQueryParameter(it).orEmpty() }
        ShortcutInfoCompat.Builder(context, id)
          .setShortLabel(item.title)
          .setLongLabel(if (item.subtitle.isEmpty()) item.title else "${item.title} · ${item.subtitle}")
          .setIcon(IconCompat.createWithResource(context, context.applicationInfo.icon))
          .setIntent(Intent(Intent.ACTION_VIEW, uri).setPackage(context.packageName))
          .setRank(index)
          .build()
      }
      ShortcutManagerCompat.setDynamicShortcuts(context, shortcuts)
      // Also relabels one the user pinned to the home screen.
      ShortcutManagerCompat.updateShortcuts(context, shortcuts)
    }

    Function("takePending") { -> null as String? }
  }
}
