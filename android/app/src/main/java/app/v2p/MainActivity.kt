package app.v2p

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import android.os.Build

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val store = Store(applicationContext)
        setContent {
            V2PTheme {
                // Screens: "home", "create", "settings", "job:<id>"
                var screen by rememberSaveable { mutableStateOf(if (store.configured) "home" else "settings") }
                var refreshKey by remember { mutableStateOf(0) }
                BackHandler(enabled = screen != "home" && store.configured) { screen = "home" }
                when {
                    screen == "settings" -> SettingsScreen(store, onDone = { screen = "home"; refreshKey++ })
                    screen == "create" -> CreateScreen(store, onBack = { screen = "home" }, onCreated = { screen = "job:$it" })
                    screen.startsWith("job:") -> JobScreen(store, screen.removePrefix("job:"), onBack = { screen = "home"; refreshKey++ })
                    else -> HomeScreen(
                        store,
                        refreshKey,
                        onCreate = { screen = "create" },
                        onOpen = { screen = "job:$it" },
                        onSettings = { screen = "settings" },
                    )
                }
            }
        }
    }
}

@Composable
fun V2PTheme(content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    val ctx = LocalContext.current
    val colors = when {
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> if (dark) dynamicDarkColorScheme(ctx) else dynamicLightColorScheme(ctx)
        dark -> darkColorScheme()
        else -> lightColorScheme()
    }
    MaterialTheme(colorScheme = colors, content = content)
}
